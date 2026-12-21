/**
 * The figure — skeleton, bind pose, and the procedural locomotion that poses it.
 *
 * There is no rig file and no animation data. Everything here is solved from the
 * motion state the controller already produces. The one thing that buys has to
 * be paid for in exchange: **feet plant rather than slide**.
 *
 * Planting is not approximated. When a foot enters stance its world position is
 * recorded and then held absolutely fixed while the body travels over it; the
 * leg is solved by two-bone IK to reach that fixed point. A foot in this rig
 * cannot slide, because during stance nothing in the code is capable of moving
 * it. The gait phase itself is driven by distance travelled, not by a clock, so
 * the stride length and the ground speed are the same number by construction.
 *
 * Bone convention: a bone's local +Y runs from its own joint toward its child,
 * so a hanging arm has +Y pointing at the floor. Geometry is authored in
 * bind-pose world space and skinned by `world * inverseBind`.
 *
 * Allocation: none per frame. Everything lives in flat arrays sized at
 * construction.
 */

import { setFrameFromDir, invertRigid, mul, xformPoint } from "../core/mat4.js";

// --------------------------------------------------------------- bone indices
export const B_ROOT = 0;
export const B_SPINE = 1;
export const B_CHEST = 2;
export const B_NECK = 3;
export const B_HEAD = 4;
export const B_HOOD = 5;
export const B_UPPER_L = 6;
export const B_FORE_L = 7;
export const B_HAND_L = 8;
export const B_UPPER_R = 9;
export const B_FORE_R = 10;
export const B_HAND_R = 11;
export const B_THIGH_L = 12;
export const B_SHIN_L = 13;
export const B_FOOT_L = 14;
export const B_THIGH_R = 15;
export const B_SHIN_R = 16;
export const B_FOOT_R = 17;
export const BONE_COUNT = 18;

/**
 * Bind pose, nine floats per bone: joint position, bone direction, front
 * reference. A 1.79 m figure with the pelvis at 0.95 — deliberately a little
 * long in the leg and narrow in the shoulder, because the silhouette is read at
 * fifteen metres through a robe and slightly heroic proportions survive that
 * better than accurate ones.
 */
const BIND = new Float32Array([
    /* ROOT    */ 0, 0.95, 0, 0, 1, 0, 0, 0, 1,
    /* SPINE   */ 0, 1.06, 0, 0, 1, 0, 0, 0, 1,
    /* CHEST   */ 0, 1.26, 0, 0, 1, 0, 0, 0, 1,
    /* NECK    */ 0, 1.46, 0, 0, 1, 0, 0, 0, 1,
    /* HEAD    */ 0, 1.55, 0, 0, 1, 0, 0, 0, 1,
    /* HOOD    */ 0, 1.55, 0, 0, 1, 0, 0, 0, 1,

    /* UPPER_L */ -0.185, 1.400, 0.000, -0.16, -0.987, 0, 0, 0, 1,
    /* FORE_L  */ -0.230, 1.123, 0.000, -0.05, -0.997, 0.06, 0, 0, 1,
    /* HAND_L  */ -0.243, 0.866, 0.016, -0.02, -0.992, 0.12, 0, 0, 1,
    /* UPPER_R */ 0.185, 1.400, 0.000, 0.16, -0.987, 0, 0, 0, 1,
    /* FORE_R  */ 0.230, 1.123, 0.000, 0.05, -0.997, 0.06, 0, 0, 1,
    /* HAND_R  */ 0.243, 0.866, 0.016, 0.02, -0.992, 0.12, 0, 0, 1,

    /* THIGH_L */ -0.100, 0.900, 0, 0, -1, 0, 0, 0, 1,
    /* SHIN_L  */ -0.100, 0.460, 0, 0, -1, 0, 0, 0, 1,
    /* FOOT_L  */ -0.100, 0.090, 0, 0, 0, 1, 0, 1, 0,
    /* THIGH_R */ 0.100, 0.900, 0, 0, -1, 0, 0, 0, 1,
    /* SHIN_R  */ 0.100, 0.460, 0, 0, -1, 0, 0, 0, 1,
    /* FOOT_R  */ 0.100, 0.090, 0, 0, 0, 1, 0, 1, 0,
]);

/** Segment lengths implied by the bind table, metres. */
const THIGH_LEN = 0.44;
const SHIN_LEN = 0.37;
const UPPER_LEN = 0.28;
const FORE_LEN = 0.26;

/** Pelvis height above the feet in the bind pose. */
const HIP_HEIGHT = 0.935;
/** Ankle joint height above the flat boot sole in bind pose. */
const ANKLE_H = 0.090;
/** Subtle sole settle into loose sand / rigid worm hide, metres. */
const WALK_SINK = 0.002;
const RIDE_SINK = 0.000;
/** Maximum hip-to-ankle reach before dynamic pelvis lowering kicks in (THIGH+SHIN = 0.810). */
const MAX_LEG_REACH = 0.795;

// ------------------------------------------------------- module-scope scratch
const _axes = new Float32Array(9);   // X, Y, Z of a composed basis
const _p = new Float32Array(3);
const _knee = new Float32Array(3);
const _hip = new Float32Array(3);
const _sh = new Float32Array(3);
const _nrm = {
    x: 0, y: 1, z: 0,
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; },
    normalize() {
        const l = Math.hypot(this.x, this.y, this.z) || 1;
        this.x /= l; this.y /= l; this.z /= l;
        return this;
    },
};

/**
 * Compose an orthonormal basis from yaw, then pitch about its own right axis,
 * then roll about its own forward axis. Writes X, Y, Z into `_axes`.
 *
 * Positive pitch leans forward, positive roll tips the head to the character's
 * right — which is the sign the controller's `lean` already uses.
 */
function composeBasis(yaw, pitch, roll) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    let xx = cy, xy = 0, xz = -sy;
    let yx = 0, yy = 1, yz = 0;
    let zx = sy, zy = 0, zz = cy;

    if (pitch !== 0) {
        const c = Math.cos(pitch), s = Math.sin(pitch);
        const nyx = yx * c + zx * s, nyy = yy * c + zy * s, nyz = yz * c + zz * s;
        const nzx = zx * c - yx * s, nzy = zy * c - yy * s, nzz = zz * c - yz * s;
        yx = nyx; yy = nyy; yz = nyz; zx = nzx; zy = nzy; zz = nzz;
    }
    if (roll !== 0) {
        const c = Math.cos(roll), s = Math.sin(roll);
        const nxx = xx * c - yx * s, nxy = xy * c - yy * s, nxz = xz * c - yz * s;
        const nyx = yx * c + xx * s, nyy = yy * c + xy * s, nyz = yz * c + xz * s;
        xx = nxx; xy = nxy; xz = nxz; yx = nyx; yy = nyy; yz = nyz;
    }

    _axes[0] = xx; _axes[1] = xy; _axes[2] = xz;
    _axes[3] = yx; _axes[4] = yy; _axes[5] = yz;
    _axes[6] = zx; _axes[7] = zy; _axes[8] = zz;
}

/**
 * Two-bone IK. Given a root joint, an end target and a pole direction, writes
 * the middle joint's world position into `out`.
 *
 * The target is pulled inside reach rather than clamped at it: a fully extended
 * leg reads as a stiff peg, and the last centimetre of reach is where all the
 * knee-lock artefacts live.
 */
function solveTwoBone(rx, ry, rz, tx, ty, tz, px, py, pz, l1, l2, out) {
    let dx = tx - rx, dy = ty - ry, dz = tz - rz;
    let dist = Math.hypot(dx, dy, dz);
    const maxReach = (l1 + l2) * 0.995;
    if (dist < 1e-4) { dx = 0; dy = -1; dz = 0; dist = 1e-4; }
    if (dist > maxReach) dist = maxReach;
    const inv = 1 / Math.hypot(dx, dy, dz);
    dx *= inv; dy *= inv; dz *= inv;

    // Cosine rule: how far along the root→target axis the middle joint projects.
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));

    // Pole, orthogonalised against the axis — this is what decides which way the
    // knee or elbow bends, and it has to be re-derived every frame because the
    // axis swings through it during a stride.
    const d = px * dx + py * dy + pz * dz;
    let ox = px - dx * d, oy = py - dy * d, oz = pz - dz * d;
    let ol = Math.hypot(ox, oy, oz);
    if (ol < 1e-5) { ox = 0; oy = 0; oz = 1; ol = 1; }
    ox /= ol; oy /= ol; oz /= ol;

    out[0] = rx + dx * a + ox * h;
    out[1] = ry + dy * a + oy * h;
    out[2] = rz + dz * a + oz * h;
}

/** Framerate-independent exponential approach. */
function damp(cur, target, rate, dt) {
    return target + (cur - target) * Math.exp(-rate * dt);
}

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

export class Figure {
    /**
     * @param {{heightAt(x:number,z:number):number, normalAt(x:number,z:number,out:any):any}} terrain
     */
    constructor(terrain) {
        this.terrain = terrain;

        /** World matrix per bone. */
        this.world = new Float32Array(BONE_COUNT * 16);
        /** Bind-pose world matrix per bone. */
        this.bind = new Float32Array(BONE_COUNT * 16);
        /** Inverse of the above. */
        this.invBind = new Float32Array(BONE_COUNT * 16);
        /** `world * invBind` — the matrix geometry is actually skinned by. */
        this.skin = new Float32Array(BONE_COUNT * 16);

        /** World joint positions, three floats per bone. Cloth collision reads these. */
        this.joint = new Float32Array(BONE_COUNT * 3);

        for (let b = 0; b < BONE_COUNT; b++) {
            const o = b * 9;
            setFrameFromDir(
                this.bind, b * 16,
                BIND[o], BIND[o + 1], BIND[o + 2],
                BIND[o + 3], BIND[o + 4], BIND[o + 5],
                BIND[o + 6], BIND[o + 7], BIND[o + 8]
            );
            invertRigid(this.invBind, b * 16, this.bind, b * 16);
        }

        // ------------------------------------------------------------- gait
        /** Where each foot is planted, world. Frozen for the whole stance phase. */
        this.plant = new Float32Array(6);
        /** Live foot position (equals `plant` during stance). */
        this.footPos = new Float32Array(6);
        /** Ground normal under each planted foot. */
        this.footNormal = new Float32Array([0, 1, 0, 0, 1, 0]);
        /** 1 while the foot carries weight, 0 mid-swing. Eased. */
        this.footWeight = new Float32Array([1, 1]);
        this._swingToe = new Float32Array(2);
        this._wasStance = [true, true];
        /** Set for one frame when a foot touches down. Drives spray and splats. */
        this.touchdown = [false, false];
        this._feetInited = false;
        /** World boot sole centers + weights: [lx,ly,lz,lw, rx,ry,rz,rw]. */
        this.bootContact = new Float32Array([0, -1e6, 0, 0, 0, -1e6, 0, 0]);
        /** World boot forward XZ axes: [lfx,lfz, rfx,rfz]. */
        this.bootAxes = new Float32Array([0, 1, 0, 1]);

        // ------------------------------------------------- smoothed pose state
        this.hipY = HIP_HEIGHT;
        this.pitch = 0;
        this.roll = 0;
        this.bob = 0;
        this.headYaw = 0;
        this.headPitch = 0;
        this.hoodYaw = 0;
        this.hoodPitch = 0;
        this.armPhase = 0;
        /** How far the figure settles into sand, metres. */
        this.sink = WALK_SINK;

        this._t = 0;
        this._prevGait = 0;
    }

    _sampleHeight(x, z) {
        return this.terrain.surfaceHeightAt
            ? this.terrain.surfaceHeightAt(x, z)
            : this.terrain.heightAt(x, z);
    }

    _sampleNormal(x, z, out) {
        if (this.terrain.surfaceNormalAt) return this.terrain.surfaceNormalAt(x, z, out);
        return this.terrain.normalAt(x, z, out);
    }

    /**
     * Pose the skeleton for this frame.
     * @param {number} dt
     * @param {import("./controller.js").CharacterController} ch
     */
    update(dt, ch) {
        const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1 / 30) : 0;
        this._t += h;

        const surf = ch.surf;
        const speed = ch.speed;
        const run = Math.min(1, speed / 5.4);

        // ---------------------------------------------------------- footfalls
        // Stance/swing is derived from the same distance-driven phase the
        // controller uses to fire footfall events, so the visual plant and the
        // snow splat are the same instant by construction.
        this._updateFeet(h, ch);

        // -------------------------------------------------------- body attitude
        // Lean forward with speed, and *into* acceleration — the classic read
        // that a figure is pushing rather than being dragged.
        const fwdAcc =
            ch.acceleration.x * Math.sin(ch.facing) + ch.acceleration.z * Math.cos(ch.facing);
        // Clamped, because the accelerations at either end of a surf run are an
        // order of magnitude larger than anything walking produces: letting go at
        // top speed decelerates at 30 m/s^2, which unclamped throws the torso
        // twenty degrees backwards and reads as a fall rather than as a scrub.
        const pitchWant =
            0.10 * run
            + 0.012 * clamp(fwdAcc, -9, 22)
            + surf * (0.30 + 0.16 * ch.speed01);
        this.pitch = damp(this.pitch, pitchWant, 7, h);

        const rollWant = ch.lean * (0.16 + 0.34 * surf);
        this.roll = damp(this.roll, rollWant, 8, h);

        // Vertical bob: the pelvis drops through each stance and rises over the
        // supporting leg, twice per stride. Suppressed while surfing, where the
        // stance is a static crouch.
        const bobWant =
            (1 - surf) * (-0.028 * run * (0.5 - 0.5 * Math.cos(4 * Math.PI * ch.gaitPhase)));
        this.bob = damp(this.bob, bobWant, 18, h);

        // Crouch: a little at running speed, a lot on the worm saddle.
        const crouch = 0.035 * run + surf * (0.13 + 0.05 * ch.speed01);
        this.hipY = damp(this.hipY, HIP_HEIGHT - crouch, 9, h);
        this.sink = ch.onWorm ? RIDE_SINK : WALK_SINK;

        // ------------------------------------------------------------- spine
        const rgtX = Math.cos(ch.facing);
        const rgtZ = -Math.sin(ch.facing);
        const hipShift = ch.lean * 0.06 * surf;
        const gx = ch.position.x + rgtX * hipShift;
        const gz = ch.position.z + rgtZ * hipShift;
        const surfaceY = Number.isFinite(ch.surfaceY)
            ? ch.surfaceY
            : this._sampleHeight(ch.position.x, ch.position.z);

        let rootY = surfaceY + this.hipY + this.bob;

        composeBasis(ch.facing, this.pitch, this.roll);
        const rX = _axes[0], rY = _axes[1], rZ = _axes[2];
        const uX = _axes[3], uY = _axes[4], uZ = _axes[5];
        const fX = _axes[6], fY = _axes[7], fZ = _axes[8];

        // Dynamic pelvis reach clamp: ensure neither stance/riding leg ever
        // exceeds MAX_LEG_REACH (0.795 m) on steep dunes or hard carves.
        for (let f = 0; f < 2; f++) {
            if (!this._wasStance[f] && surf < 0.01) continue;
            const fo = f * 3;
            const ax = this.footPos[fo] + this.footNormal[fo] * ANKLE_H;
            const ay = this.footPos[fo + 1] + this.footNormal[fo + 1] * ANKLE_H;
            const az = this.footPos[fo + 2] + this.footNormal[fo + 2] * ANKLE_H;
            const side = f === 0 ? -0.10 : 0.10;
            const hx = gx + rX * side - uX * 0.05;
            const hy = rootY + rY * side - uY * 0.05;
            const hz = gz + rZ * side - uZ * 0.05;
            const dx = ax - hx;
            const dy = hy - ay;
            const dz = az - hz;
            const dist = Math.hypot(dx, dy, dz);
            if (dist > MAX_LEG_REACH) {
                const horiz2 = dx * dx + dz * dz;
                const maxDy = horiz2 < MAX_LEG_REACH * MAX_LEG_REACH
                    ? Math.sqrt(MAX_LEG_REACH * MAX_LEG_REACH - horiz2)
                    : 0;
                const allowedRootY = ay + maxDy - rY * side + uY * 0.05;
                if (allowedRootY < rootY) rootY = allowedRootY;
            }
        }

        // Pelvis. Its yaw counter-rotates against the shoulders during a stride,
        // which is most of what stops a procedural walk reading as a shop dummy.
        const twist = (1 - surf) * 0.13 * run * Math.sin(2 * Math.PI * ch.gaitPhase);
        composeBasis(ch.facing + twist, this.pitch, this.roll);
        this._setBone(B_ROOT, gx, rootY, gz, _axes[3], _axes[4], _axes[5], _axes[6], _axes[7], _axes[8]);

        // Spine and chest lift along the pelvis up-axis, with the chest twisting
        // the opposite way and leaning a little further forward.
        const spineY = rootY + uY * 0.11;
        this._setBone(
            B_SPINE, gx + uX * 0.11, spineY, gz + uZ * 0.11,
            uX, uY, uZ, fX, fY, fZ
        );

        const chestTwist = -twist * 1.5;
        const chestPitch = this.pitch + 0.05 * run + surf * 0.10;
        composeBasis(ch.facing + chestTwist, chestPitch, this.roll * 1.15);
        const cUx = _axes[3], cUy = _axes[4], cUz = _axes[5];
        const cFx = _axes[6], cFy = _axes[7], cFz = _axes[8];
        const cRx = _axes[0], cRy = _axes[1], cRz = _axes[2];

        const chestX = gx + uX * 0.31, chestY = rootY + uY * 0.31, chestZ = gz + uZ * 0.31;
        this._setBone(B_CHEST, chestX, chestY, chestZ, cUx, cUy, cUz, cFx, cFy, cFz);

        const neckX = chestX + cUx * 0.20, neckY = chestY + cUy * 0.20, neckZ = chestZ + cUz * 0.20;
        this._setBone(B_NECK, neckX, neckY, neckZ, cUx, cUy, cUz, cFx, cFy, cFz);

        // ------------------------------------------------------------- head
        // Head stabilisation: the head stays much closer to level than the chest
        // it sits on. Real necks do this and it is very obvious when missing.
        this.headPitch = damp(this.headPitch, -chestPitch * 0.62 + surf * 0.10, 9, h);
        this.headYaw = damp(this.headYaw, ch.lean * -0.22, 6, h);
        composeBasis(ch.facing + chestTwist + this.headYaw, chestPitch + this.headPitch, this.roll * 0.5);
        const headX = neckX + cUx * 0.09, headY = neckY + cUy * 0.09, headZ = neckZ + cUz * 0.09;
        this._setBone(B_HEAD, headX, headY, headZ, _axes[3], _axes[4], _axes[5], _axes[6], _axes[7], _axes[8]);

        // The hood is a lagged copy. A hood that tracks the skull exactly reads
        // as a helmet; a few frames of lag reads as fabric.
        this.hoodYaw = damp(this.hoodYaw, ch.facing + chestTwist + this.headYaw, 11, h);
        this.hoodPitch = damp(this.hoodPitch, chestPitch + this.headPitch + 0.05, 9, h);
        composeBasis(this.hoodYaw, this.hoodPitch, this.roll * 0.5);
        this._setBone(B_HOOD, headX, headY, headZ, _axes[3], _axes[4], _axes[5], _axes[6], _axes[7], _axes[8]);

        // -------------------------------------------------------------- arms
        this._poseArms(h, ch, chestX, chestY, chestZ, cRx, cRy, cRz, cUx, cUy, cUz, cFx, cFy, cFz);

        // -------------------------------------------------------------- legs
        this._poseLeg(0, ch, gx, rootY, gz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ);
        this._poseLeg(1, ch, gx, rootY, gz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ);

        // ------------------------------------------------------------- skin
        for (let b = 0; b < BONE_COUNT; b++) {
            mul(this.skin, b * 16, this.world, b * 16, this.invBind, b * 16);
            this.joint[b * 3] = this.world[b * 16 + 12];
            this.joint[b * 3 + 1] = this.world[b * 16 + 13];
            this.joint[b * 3 + 2] = this.world[b * 16 + 14];
        }

        // Exact world boot sole centers & forward XZ axes for analytic contact shadows.
        for (let f = 0; f < 2; f++) {
            const s = f === 0 ? -1 : 1;
            const footB = f === 0 ? B_FOOT_L : B_FOOT_R;
            const mOff = footB * 16;
            xformPoint(this.skin, mOff, s * 0.102, 0.0, 0.065, _p, 0);
            const bo = f * 4;
            this.bootContact[bo] = _p[0];
            this.bootContact[bo + 1] = _p[1];
            this.bootContact[bo + 2] = _p[2];
            this.bootContact[bo + 3] = this.footWeight[f];
            const fxw = this.world[mOff + 4];
            const fzw = this.world[mOff + 6];
            const fl = Math.hypot(fxw, fzw) || 1;
            this.bootAxes[f * 2] = fxw / fl;
            this.bootAxes[f * 2 + 1] = fzw / fl;
        }
    }

    _setBone(b, px, py, pz, yx, yy, yz, zx, zy, zz) {
        // X = Y x Z, completing the frame from the bone axis and its front
        // reference. Both are already orthonormal at every call site.
        setFrameFromDir(this.world, b * 16, px, py, pz, yx, yy, yz, zx, zy, zz);
    }

    /**
     * Advance the stance/swing state machine and place both ankles.
     *
     * Stance is the whole point. `plant` is written exactly once, on touchdown,
     * and read unchanged for the rest of the stance — so no amount of body
     * motion, camera motion or frame-rate variation can move a planted foot.
     */
    _updateFeet(h, ch) {
        const surf = ch.surf;
        const speed = ch.speed;
        const run = Math.min(1, speed / 5.4);
        // Duty factor: a walk keeps both feet down for a moment, a run has a
        // flight phase. Interpolating between them is what makes the transition
        // from walk to run read as a gait change and not a speed change.
        const duty = 0.66 - 0.20 * run;

        const fwdX = Math.sin(ch.facing), fwdZ = Math.cos(ch.facing);
        const rgtX = Math.cos(ch.facing), rgtZ = -Math.sin(ch.facing);

        // Worm saddle normal (shared across both boots when riding).
        const wSlope = Number.isFinite(ch.wormSlope) ? ch.wormSlope : 0;
        const wCrestY = Number.isFinite(ch.wormCrestY) ? ch.wormCrestY : -1e6;
        const wNl = Math.hypot(-fwdX * wSlope, 1, -fwdZ * wSlope) || 1;
        const wNx = (-fwdX * wSlope) / wNl;
        const wNy = 1 / wNl;
        const wNz = (-fwdZ * wSlope) / wNl;

        // Frame-0 initialization: place both soles directly on the active surface
        // so the very first rendered frame has zero hover or sink.
        if (!this._feetInited) {
            for (let f = 0; f < 2; f++) {
                const side = f === 0 ? -0.105 : 0.105;
                const sx = ch.position.x + rgtX * side + fwdX * 0.02;
                const sz = ch.position.z + rgtZ * side + fwdZ * 0.02;
                const sandY = this._sampleHeight(sx, sz) - WALK_SINK;
                const alongLocal = (sx - ch.position.x) * fwdX + (sz - ch.position.z) * fwdZ;
                const wormY = wCrestY + alongLocal * wSlope - RIDE_SINK;
                const o = f * 3;
                const activeY = Math.max(sandY, wormY);
                this.plant[o] = sx;
                this.plant[o + 1] = activeY;
                this.plant[o + 2] = sz;
                this.footPos[o] = sx;
                this.footPos[o + 1] = activeY;
                this.footPos[o + 2] = sz;
                if (wormY >= sandY) {
                    this.footNormal[o] = wNx;
                    this.footNormal[o + 1] = wNy;
                    this.footNormal[o + 2] = wNz;
                } else {
                    this._sampleNormal(sx, sz, _nrm);
                    this.footNormal[o] = _nrm.x;
                    this.footNormal[o + 1] = _nrm.y;
                    this.footNormal[o + 2] = _nrm.z;
                }
                this.footWeight[f] = 1;
                this._wasStance[f] = true;
            }
            this._feetInited = true;
        }

        // Half a stance travel ahead, symmetric about the hip so stance runs
        // from +half at touchdown to ~-half at push-off without overstretching IK.
        const half = 0.24 + 0.14 * run;
        const maxFootHoriz = 0.48;
        // The controller owns this decision — see `stepping` there.
        const moving = speed > 0.2 && ch.stepping;

        for (let f = 0; f < 2; f++) {
            const side = f === 0 ? -0.105 : 0.105;
            const o = f * 3;
            // Left foot leads; the right is half a cycle behind.
            const ph = (ch.gaitPhase + (f === 0 ? 0 : 0.5)) % 1;
            const stance = !moving || ph < duty;

            // Where this foot would land if it touched down right now.
            const nx = ch.position.x + fwdX * half + rgtX * side;
            const nz = ch.position.z + fwdZ * half + rgtZ * side;

            let swingY = 0;
            if (stance) {
                if (!this._wasStance[f]) {
                    // Touchdown: freeze plant XZ on sand.
                    this.plant[o] = nx;
                    this.plant[o + 1] = this._sampleHeight(nx, nz) - WALK_SINK;
                    this.plant[o + 2] = nz;
                    this.touchdown[f] = !ch.onWorm;
                } else {
                    this.touchdown[f] = false;
                }
                if (!moving) {
                    const sx = ch.position.x + rgtX * side + fwdX * 0.02;
                    const sz = ch.position.z + rgtZ * side + fwdZ * 0.02;
                    if (!ch.stepping) {
                        // Riding or high-speed glide: keep base stance directly under
                        // the hips so easing out of surf never drags feet behind.
                        this.plant[o] = sx;
                        this.plant[o + 2] = sz;
                    } else {
                        // Standing: ease the feet back under the hips.
                        this.plant[o] = damp(this.plant[o], sx, 7, h);
                        this.plant[o + 2] = damp(this.plant[o + 2], sz, 7, h);
                    }
                    this.plant[o + 1] = this._sampleHeight(this.plant[o], this.plant[o + 2]) - WALK_SINK;
                }
                // Physical reach guard: on start-from-standstill or sharp acceleration,
                // keep the planted foot within anatomical leg reach of the hip so IK
                // never hyperextends.
                const hipRefX = ch.position.x + rgtX * side;
                const hipRefZ = ch.position.z + rgtZ * side;
                const pdx = this.plant[o] - hipRefX;
                const pdz = this.plant[o + 2] - hipRefZ;
                const pDist = Math.hypot(pdx, pdz);
                if (pDist > maxFootHoriz) {
                    const k = maxFootHoriz / pDist;
                    this.plant[o] = hipRefX + pdx * k;
                    this.plant[o + 2] = hipRefZ + pdz * k;
                    this.plant[o + 1] = this._sampleHeight(this.plant[o], this.plant[o + 2]) - WALK_SINK;
                }
                this.footPos[o] = this.plant[o];
                this.footPos[o + 2] = this.plant[o + 2];
                this.footWeight[f] = damp(this.footWeight[f], 1, 22, h);
            } else {
                this.touchdown[f] = false;
                // Swing: arc from previous plant to target landing.
                const s = (ph - duty) / (1 - duty);
                const e = s * s * (3 - 2 * s);
                const ny = this._sampleHeight(nx, nz) - WALK_SINK;
                const px = this.plant[o], py = this.plant[o + 1], pz = this.plant[o + 2];
                let fxS = px + (nx - px) * e;
                let fzS = pz + (nz - pz) * e;
                const hipRefX = ch.position.x + rgtX * side;
                const hipRefZ = ch.position.z + rgtZ * side;
                const sdx = fxS - hipRefX;
                const sdz = fzS - hipRefZ;
                const sDist = Math.hypot(sdx, sdz);
                if (sDist > maxFootHoriz) {
                    const k = maxFootHoriz / sDist;
                    fxS = hipRefX + sdx * k;
                    fzS = hipRefZ + sdz * k;
                }
                this.footPos[o] = fxS;
                this.footPos[o + 2] = fzS;
                swingY = py + (ny - py) * e + Math.sin(Math.PI * s) * (0.055 + 0.12 * run);
                this.footWeight[f] = damp(this.footWeight[f], 0, 22, h);
            }

            // Riding stance blends XZ smoothly onto the worm saddle deck.
            if (surf > 0.001) {
                const lateral = f === 0 ? -0.19 : 0.19;
                const along = f === 0 ? 0.14 : -0.14;
                const rx = ch.position.x + fwdX * along + rgtX * lateral;
                const rz = ch.position.z + fwdZ * along + rgtZ * lateral;
                this.footPos[o] += (rx - this.footPos[o]) * surf;
                this.footPos[o + 2] += (rz - this.footPos[o + 2]) * surf;
                this.footWeight[f] = Math.max(this.footWeight[f], surf);
            }

            // Evaluate BOTH sand and worm surfaces at the final foot XZ.
            const fx = this.footPos[o];
            const fz = this.footPos[o + 2];
            const sandY = this._sampleHeight(fx, fz) - WALK_SINK;
            const alongLocal = (fx - ch.position.x) * fwdX + (fz - ch.position.z) * fwdZ;
            const wormY = wCrestY + alongLocal * wSlope - RIDE_SINK;
            const activeY = Math.max(sandY, wormY);

            if (stance) {
                this.footPos[o + 1] = activeY;
                this._swingToe[f] = 0;
            } else {
                // Swing arc always clears both sand and any rising worm deck.
                const s = (ph - duty) / (1 - duty);
                const arcClear = activeY + Math.sin(Math.PI * s) * (0.055 + 0.12 * run);
                const liftedY = Math.max(swingY, arcClear);
                this.footPos[o + 1] = liftedY + (activeY - liftedY) * surf;
                this._swingToe[f] = Math.sin(Math.PI * s) * 0.55 * (1 - surf);
            }

            if (wormY >= sandY) {
                this.footNormal[o] = wNx;
                this.footNormal[o + 1] = wNy;
                this.footNormal[o + 2] = wNz;
            } else {
                this._sampleNormal(fx, fz, _nrm);
                this.footNormal[o] = _nrm.x;
                this.footNormal[o + 1] = _nrm.y;
                this.footNormal[o + 2] = _nrm.z;
            }

            this._wasStance[f] = stance;
        }
    }

    /**
     * Solve one leg. `f` is 0 for left, 1 for right.
     *
     * The knee pole tilts outward as well as forward, because a knee that bends
     * in a perfectly sagittal plane looks mechanical — real legs track slightly
     * wide of the hip.
     */
    _poseLeg(f, ch, rootX, rootY, rootZ, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ) {
        const side = f === 0 ? -0.10 : 0.10;
        const hipB = f === 0 ? B_THIGH_L : B_THIGH_R;
        const shinB = f === 0 ? B_SHIN_L : B_SHIN_R;
        const footB = f === 0 ? B_FOOT_L : B_FOOT_R;

        // Hip joint, carried by the pelvis frame.
        _hip[0] = rootX + rX * side - uX * 0.05;
        _hip[1] = rootY + rY * side - uY * 0.05;
        _hip[2] = rootZ + rZ * side - uZ * 0.05;

        const fo = f * 3;
        const nX = this.footNormal[fo];
        const nY = this.footNormal[fo + 1];
        const nZ = this.footNormal[fo + 2];

        // Offset ankle from sole along the active surface normal by ANKLE_H (0.090 m).
        let ax = this.footPos[fo] + nX * ANKLE_H;
        let ay = this.footPos[fo + 1] + nY * ANKLE_H;
        let az = this.footPos[fo + 2] + nZ * ANKLE_H;

        // Airborne swing foot reach guard: pull inside MAX_LEG_REACH along hip→ankle
        // so running downhill never hyperextends the swinging leg.
        if (!this._wasStance[f] && ch.surf < 0.01) {
            const dxA = ax - _hip[0], dyA = ay - _hip[1], dzA = az - _hip[2];
            const distA = Math.hypot(dxA, dyA, dzA);
            if (distA > MAX_LEG_REACH) {
                const k = MAX_LEG_REACH / distA;
                ax = _hip[0] + dxA * k;
                ay = _hip[1] + dyA * k;
                az = _hip[2] + dzA * k;
            }
        }

        const outward = f === 0 ? -0.22 : 0.22;
        solveTwoBone(
            _hip[0], _hip[1], _hip[2], ax, ay, az,
            fX + rX * outward, fY + rY * outward, fZ + rZ * outward,
            THIGH_LEN, SHIN_LEN, _knee
        );

        this._setBone(
            hipB, _hip[0], _hip[1], _hip[2],
            _knee[0] - _hip[0], _knee[1] - _hip[1], _knee[2] - _hip[2],
            fX, fY, fZ
        );
        this._setBone(
            shinB, _knee[0], _knee[1], _knee[2],
            ax - _knee[0], ay - _knee[1], az - _knee[2],
            fX, fY, fZ
        );

        // Build foot bone strictly from active surface normal + footYaw + swing toeDown
        // (never from torso pitch/roll), keeping soles 100% flush with sand and worm hide.
        const footYaw = ch.facing + (f === 0 ? -0.20 : 0.20) * ch.surf;
        const yFx = Math.sin(footYaw);
        const yFz = Math.cos(footYaw);
        const dDotN = yFx * nX + yFz * nZ;
        let tFx = yFx - nX * dDotN;
        let tFy = -nY * dDotN;
        let tFz = yFz - nZ * dDotN;
        const tFl = Math.hypot(tFx, tFy, tFz) || 1;
        tFx /= tFl; tFy /= tFl; tFz /= tFl;

        const toeDown = this._swingToe[f];
        const c = Math.cos(toeDown), s = Math.sin(toeDown);
        const dx = tFx * c - nX * s;
        const dy = tFy * c - nY * s;
        const dz = tFz * c - nZ * s;
        const ux = nX * c + tFx * s;
        const uy = nY * c + tFy * s;
        const uz = nZ * c + tFz * s;
        this._setBone(footB, ax, ay, az, dx, dy, dz, ux, uy, uz);
    }

    /**
     * Arms. Counter-swing against the legs while walking, and a wide, low
     * bending stance while surfing — hands out and forward, which is the
     * Water Tribe pose in the reference and also just what a person does at
     * twenty metres a second.
     */
    _poseArms(h, ch, cx, cy, cz, rX, rY, rZ, uX, uY, uZ, fX, fY, fZ) {
        const surf = ch.surf;
        const run = Math.min(1, ch.speed / 5.4);
        const swing = Math.sin(2 * Math.PI * ch.gaitPhase) * (0.20 + 0.42 * run) * (1 - surf);
        // Slow idle drift so a standing figure is never perfectly still.
        const idle = Math.sin(this._t * 0.9) * 0.02 + Math.sin(this._t * 1.7 + 1.3) * 0.012;

        for (let a = 0; a < 2; a++) {
            const sgn = a === 0 ? -1 : 1;
            const upperB = a === 0 ? B_UPPER_L : B_UPPER_R;
            const foreB = a === 0 ? B_FORE_L : B_FORE_R;
            const handB = a === 0 ? B_HAND_L : B_HAND_R;

            // Shoulder, on the chest frame.
            _sh[0] = cx + rX * (sgn * 0.185) + uX * 0.14;
            _sh[1] = cy + rY * (sgn * 0.185) + uY * 0.14;
            _sh[2] = cz + rZ * (sgn * 0.185) + uZ * 0.14;

            // ---- walk target: hand swings fore and aft below the hip --------
            //
            // Every offset here is kept comfortably inside the arm's 0.54 m
            // reach. Put the target at or past full extension and the IK solver
            // does exactly what it is told — locks the elbow — and the figure
            // walks around with two straight poles for arms.
            const sw = swing * -sgn;
            let tx = _sh[0] + fX * (sw * 0.38) - uX * 0.43 + rX * (sgn * 0.11);
            let ty = _sh[1] + fY * (sw * 0.38) - uY * 0.43 + rY * (sgn * 0.11);
            let tz = _sh[2] + fZ * (sw * 0.38) - uZ * 0.43 + rZ * (sgn * 0.11);
            ty += idle * sgn;

            // ---- cast target: both hands up and out along the aim -----------
            //
            // A wide base, the leading hand extended along the flow and the
            // trailing hand drawn back across the body, so the arms describe the
            // arc the water is about to take. The right hand leads because that
            // is the hand the ribbon is emitted from.
            //
            // Blended, not switched, and it composes with the walk swing rather
            // than replacing it — a character casting while walking still walks.
            const cast = ch.cast;
            if (cast > 0.001) {
                const ax = ch.castAimX, ay = ch.castAimY, az = ch.castAimZ;
                // The leading hand reaches along the aim; the trailing one sits
                // low and inboard, cocked back.
                const lead = a === 1 ? 1 : 0;
                const outward = lead ? 0.30 : -0.16;
                const along = lead ? 0.52 : 0.16;
                const lift = lead ? 0.26 : 0.02;
                const cx = _sh[0] + rX * (sgn * 0.30 + outward * sgn) + ax * along + uX * lift;
                const cy = _sh[1] + rY * (sgn * 0.30) + ay * along + uY * lift + lift * 0.6;
                const cz = _sh[2] + rZ * (sgn * 0.30 + outward * sgn) + az * along + uZ * lift;
                tx += (cx - tx) * cast;
                ty += (cy - ty) * cast;
                tz += (cz - tz) * cast;
            }

            // ---- surf target: out, forward and a little down ----------------
            if (surf > 0.001) {
                const carve = ch.carve;
                // Trailing arm rises, leading arm drops into the turn — the
                // same asymmetry a snowboarder holds through a carve.
                const rise = 0.02 + carve * sgn * 0.22;
                const sx = _sh[0] + rX * (sgn * 0.33) + fX * 0.24 + uX * rise;
                const sy = _sh[1] + rY * (sgn * 0.33) + fY * 0.24 + uY * rise;
                const sz = _sh[2] + rZ * (sgn * 0.33) + fZ * 0.24 + uZ * rise;
                tx += (sx - tx) * surf;
                ty += (sy - ty) * surf;
                tz += (sz - tz) * surf;
            }

            // Elbows point back and out.
            const px = -fX + rX * (sgn * 0.55), py = -fY + rY * (sgn * 0.55) - 0.35, pz = -fZ + rZ * (sgn * 0.55);
            solveTwoBone(
                _sh[0], _sh[1], _sh[2], tx, ty, tz, px, py, pz,
                UPPER_LEN, FORE_LEN, _p
            );

            this._setBone(
                upperB, _sh[0], _sh[1], _sh[2],
                _p[0] - _sh[0], _p[1] - _sh[1], _p[2] - _sh[2],
                fX, fY, fZ
            );
            this._setBone(
                foreB, _p[0], _p[1], _p[2],
                tx - _p[0], ty - _p[1], tz - _p[2],
                fX, fY, fZ
            );
            // The hand continues the forearm, rolled palm-inward.
            let hx = tx - _p[0], hy = ty - _p[1], hz = tz - _p[2];
            const hl = Math.hypot(hx, hy, hz) || 1;
            hx /= hl; hy /= hl; hz /= hl;
            this._setBone(handB, tx, ty, tz, hx, hy, hz, fX, fY, fZ);
        }
    }

    /** World position of a hand, for spell emitters. Writes 3 floats to `out`. */
    handPosition(which, out, od) {
        const b = which === 0 ? B_HAND_L : B_HAND_R;
        xformPoint(this.world, b * 16, 0, 0.09, 0, out, od);
    }
}

export { HIP_HEIGHT };
