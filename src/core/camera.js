/**
 * Third-person spring-arm rig — action-MMO framing.
 *
 * The arm is deliberately *not* rigid: the pivot chases the character through a
 * critically-damped spring, so hard acceleration pulls the camera back and the
 * character drifts forward in frame. FOV widens with speed, the rig banks into
 * carves, and everything eases. Nothing here snaps.
 *
 * Open snow field, so there is no obstacle collision solve — only the ground
 * itself pushes the arm up, which buys a rig that never pops through a drift.
 */

import { Vector3, Matrix, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { Scalar } from "@babylonjs/core/Maths/math.scalar";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { input } from "./input.js";

// ------------------------------------------------------- module-scope scratch
const _pivot = new Vector3();
const _desired = new Vector3();
const _fwd = new Vector3();
const _right = new Vector3();
const _up = new Vector3();
const _tmp = new Vector3();
const _menuPos = new Vector3();
const _menuLook = new Vector3();
const _gameLook = new Vector3();
const _blendPos = new Vector3();
const _blendLook = new Vector3();

/** Height probes taken along the spring arm each frame. */
const ARM_SAMPLES = 8;

const PITCH_MIN = -0.62; // looking up
const PITCH_MAX = 1.05; // looking down
const DIST_MIN = 2.6;
const DIST_MAX = 11.0;

/** Menu portrait showcase framing constants. */
const MENU_RADIUS = 3.55;
const MENU_HEIGHT = 1.32;
const MENU_LOOK_HEIGHT = 1.08;
const MENU_LOOK_RIGHT_OFFSET = 0.78;
const MENU_ORBIT_SWING = 0.36;
const MENU_ORBIT_SPEED = 0.14;
const MENU_FOV = 0.90;

export class CameraRig {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {HTMLCanvasElement} canvas
     */
    constructor(scene, canvas) {
        const cam = new UniversalCamera("cam", new Vector3(0, 3, -6), scene);
        cam.minZ = 0.12;
        cam.maxZ = 4200;
        cam.fov = 1.02; // ~58deg vertical
        cam.inertia = 0;
        cam.rotation.set(0, 0, 0);
        // No attachControl — this rig drives the transform itself.

        this.camera = cam;
        this.scene = scene;

        this.yaw = 2.4;
        this.pitch = 0.17;

        this.distance = 6.2;
        this.distanceTarget = 6.2;

        /** Smoothed pivot position (the thing the spring chases). */
        this.pivot = new Vector3(0, 0, 0);
        this.pivotVel = new Vector3(0, 0, 0);

        /** Over-the-shoulder offset, in camera space. */
        this.shoulder = 0.85;
        this.pivotHeight = 1.62;

        this.baseFov = 1.02;
        this.fov = 1.02;

        this.roll = 0;
        this.rollTarget = 0;

        /**
         * The rig's basis, republished every frame. The spells aim with the
         * same three vectors, so there is only one place the convention for
         * "forward" is written down.
         */
        this.forward = new Vector3(0, 0, 1);
        this.right = new Vector3(1, 0, 0);
        this.up = new Vector3(0, 1, 0);

        // Trauma-based shake (Squirrel Eiserloh style): shake = trauma^2, so it
        // falls off perceptually rather than linearly.
        this.trauma = 0;
        this.shakeTime = 0;

        /**
         * Height sampler, injected once the terrain exists.
         * @type {((x:number, z:number) => number)|null}
         */
        this.groundAt = null;
        /** Optional obstacle surface ceiling sampler (e.g. sandworm body). */
        this.obstacleCeilingAt = null;
        /** Optional hard 3D capsule push-out callback mutating camera pos in place. */
        this.pushOutObstacle = null;
        /** Metres of snow the camera must keep beneath it. */
        this.groundClearance = 1.35;
        /** Eased lift currently being applied to stay above the surface. */
        this.groundLift = 0;

        /** Portrait showcase orbit mode for the Start Menu wardrobe. */
        this.menuMode = false;
        this._menuAngle = 0.55;
        this._menuBlend = 0;
        this._smoothPos = new Vector3(0, 3, -6);
        this._smoothLook = new Vector3(0, 1, 0);

        this._first = true;
    }

    /** @param {number} amount 0..1 */
    addTrauma(amount) {
        this.trauma = Math.min(1, this.trauma + amount);
    }

    /**
     * @param {number} dt seconds
     * @param {Vector3} targetPos character world position (feet)
     * @param {Vector3} targetVel character world velocity
     * @param {number} lean signed lean amount, -1..1, for banking
     * @param {number} speed01 normalised speed for FOV widening
     */
    update(dt, targetPos, targetVel, lean, speed01, surf01 = 0) {
        const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
        lean = Number.isFinite(lean) ? lean : 0;
        speed01 = Number.isFinite(speed01) ? speed01 : 0;
        surf01 = Number.isFinite(surf01) ? surf01 : 0;

        const tx = targetPos && Number.isFinite(targetPos.x) ? targetPos.x : 0;
        const ty = targetPos && Number.isFinite(targetPos.y) ? targetPos.y : 0;
        const tz = targetPos && Number.isFinite(targetPos.z) ? targetPos.z : 0;
        const vx = targetVel && Number.isFinite(targetVel.x) ? targetVel.x : 0;
        const vz = targetVel && Number.isFinite(targetVel.z) ? targetVel.z : 0;

        const wasFirst = this._first;

        // ------------------------------------------------------------- look
        if (!this.menuMode) {
            this.yaw += input.lookX;
            this.pitch = Scalar.Clamp(this.pitch + input.lookY, PITCH_MIN, PITCH_MAX);

            // --------------------------------------------------------- zoom
            this.distanceTarget = Scalar.Clamp(
                this.distanceTarget + input.zoomDelta * (this.distanceTarget * 0.35),
                DIST_MIN,
                DIST_MAX
            );
        }
        // Eased zoom — expDamp is framerate-independent.
        if (safeDt > 0) {
            this.distance = expDamp(this.distance, this.distanceTarget, 9, safeDt);
        }

        // ------------------------------------------------------------ pivot
        _pivot.set(tx, ty + this.pivotHeight, tz);

        // Lead the camera slightly into the direction of travel so fast motion
        // shows more of what's ahead.
        const lead = Math.min(1, speed01) * 1.35;
        _pivot.x += vx * lead * 0.09;
        _pivot.z += vz * lead * 0.09;

        if (wasFirst) {
            this.pivot.copyFrom(_pivot);
            this._menuBlend = this.menuMode ? 1 : 0;
            this._first = false;
        } else if (safeDt > 0) {
            // Softer spring under acceleration = the arm stretches, then recovers.
            springDamp(this.pivot, this.pivotVel, _pivot, 7.5, 1.0, safeDt);
            const blendTarget = this.menuMode ? 1 : 0;
            this._menuBlend = expDamp(this._menuBlend, blendTarget, 4.8, safeDt);
            if (Math.abs(this._menuBlend - blendTarget) < 0.0005) {
                this._menuBlend = blendTarget;
            }
        }

        // -------------------------------------------------------------- fov
        const ease = this._menuBlend * this._menuBlend * (3 - 2 * this._menuBlend);
        const gameFovWant = this.baseFov * (1 + speed01 * 0.19);
        const fovWant = gameFovWant * (1 - ease) + MENU_FOV * ease;
        if (wasFirst) {
            this.fov = fovWant;
        } else if (safeDt > 0) {
            this.fov = expDamp(this.fov, fovWant, 3.6, safeDt);
        }

        // ------------------------------------------------------------- bank
        this.rollTarget = -lean * 0.085;
        if (safeDt > 0) {
            this.roll = expDamp(this.roll, this.rollTarget, 5.0, safeDt);
        }

        // ------------------------------------------------------------ shake
        if (safeDt > 0) {
            this.trauma = Math.max(0, this.trauma - safeDt * 1.15);
            this.shakeTime += safeDt;
        }
        const shake = this.trauma * this.trauma * (1 - ease);

        // ------------------------------------------------------ compose xform
        const cp = Math.cos(this.pitch);
        _fwd.set(
            Math.sin(this.yaw) * cp,
            -Math.sin(this.pitch),
            Math.cos(this.yaw) * cp
        );
        _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        Vector3.CrossToRef(_right, _fwd, _up);
        _up.normalize();

        this.forward.copyFrom(_fwd);
        this.right.copyFrom(_right);
        this.up.copyFrom(_up);

        _desired.copyFrom(this.pivot);
        _desired.addInPlace(_tmp.copyFrom(_fwd).scaleInPlace(-this.distance * (1 + 0.38 * Math.min(Math.max(surf01, 0), 1))));
        _desired.addInPlace(_tmp.copyFrom(_right).scaleInPlace(this.shoulder));
        _desired.addInPlace(_tmp.copyFrom(_up).scaleInPlace(0.22));

        // ---- keep the arm out of the sand and worm body ------------------
        // The lift rises quickly and relaxes slowly: snapping down the instant a
        // crest passes under the arm reads as a jolt, while being slow to rise
        // means a frame or two actually inside the sand or worm hide.
        if (this.groundAt || this.obstacleCeilingAt) {
            let need = 0;
            const surfClamped = Math.min(Math.max(surf01, 0), 1);
            for (let i = 0; i <= ARM_SAMPLES; i++) {
                const t = i / ARM_SAMPLES;
                const x = this.pivot.x + (_desired.x - this.pivot.x) * t;
                const z = this.pivot.z + (_desired.z - this.pivot.z) * t;
                const y = this.pivot.y + (_desired.y - this.pivot.y) * t;
                // Clearance eases in along the arm so it does not shove the
                // camera up merely for being near the player's own feet.
                const gh = this.groundAt
                    ? this.groundAt(x, z) + (this.groundClearance + 0.9 * surfClamped) * (0.35 + 0.65 * t)
                    : -Infinity;
                const obsCeil = this.obstacleCeilingAt ? this.obstacleCeilingAt(x, z) : -Infinity;
                const floor = Math.max(gh, obsCeil);
                const d = floor - y;
                if (d > need) need = d;
            }

            if (safeDt > 0) {
                this.groundLift = expDamp(
                    this.groundLift, need, need > this.groundLift ? 26 : 4.5, safeDt
                );
            }
            _desired.y += this.groundLift;
        }

        if (this.pushOutObstacle) {
            this.pushOutObstacle(_desired);
        }
        if (this.groundAt) {
            const minY = this.groundAt(_desired.x, _desired.z) + 0.45;
            if (_desired.y < minY) _desired.y = minY;
        }

        if (shake > 0.0001) {
            const t = this.shakeTime * 26;
            _desired.x += (noise1(t) * 2 - 1) * shake * 0.16;
            _desired.y += (noise1(t + 31.7) * 2 - 1) * shake * 0.16;
            _desired.z += (noise1(t + 71.3) * 2 - 1) * shake * 0.10;
            if (this.pushOutObstacle) {
                this.pushOutObstacle(_desired);
            }
            if (this.groundAt) {
                const minY = this.groundAt(_desired.x, _desired.z) + 0.45;
                if (_desired.y < minY) _desired.y = minY;
            }
        }

        const cam = this.camera;

        // Gameplay look target along the exact gameplay camera forward ray
        _gameLook.copyFrom(_desired).addInPlace(_tmp.copyFrom(_fwd).scaleInPlace(this.distance));

        if (this._menuBlend > 0) {
            if (this.menuMode && safeDt > 0) {
                const nextAngle = this._menuAngle + safeDt * MENU_ORBIT_SPEED;
                this._menuAngle = Number.isFinite(nextAngle) ? nextAngle : 0.55;
            }

            // Gentle portrait showcase orbit around the rider, framing rider on left-center
            // third while Gate Pylons, Spice Blow Beacon & skimmers sit in the sunlit desert behind.
            const orbitYaw = this.yaw + Math.sin(this._menuAngle) * MENU_ORBIT_SWING;
            const sinO = Math.sin(orbitYaw);
            const cosO = Math.cos(orbitYaw);

            _menuPos.set(
                tx - sinO * MENU_RADIUS,
                ty + MENU_HEIGHT,
                tz - cosO * MENU_RADIUS
            );
            if (this.pushOutObstacle) {
                this.pushOutObstacle(_menuPos);
            }
            if (this.groundAt) {
                const minMenuY = this.groundAt(_menuPos.x, _menuPos.z) + 0.65;
                if (_menuPos.y < minMenuY) _menuPos.y = minMenuY;
            }

            // Shift look target toward camera-right so rider stands cleanly on left-center third
            const mrx = cosO;
            const mrz = -sinO;
            _menuLook.set(
                tx + mrx * MENU_LOOK_RIGHT_OFFSET,
                ty + MENU_LOOK_HEIGHT,
                tz + mrz * MENU_LOOK_RIGHT_OFFSET
            );

            _blendPos.set(
                _desired.x + (_menuPos.x - _desired.x) * ease,
                _desired.y + (_menuPos.y - _desired.y) * ease,
                _desired.z + (_menuPos.z - _desired.z) * ease
            );
            _blendLook.set(
                _gameLook.x + (_menuLook.x - _gameLook.x) * ease,
                _gameLook.y + (_menuLook.y - _gameLook.y) * ease,
                _gameLook.z + (_menuLook.z - _gameLook.z) * ease
            );

            if (wasFirst) {
                this._smoothPos.copyFrom(_blendPos);
                this._smoothLook.copyFrom(_blendLook);
            } else if (safeDt > 0) {
                this._smoothPos.x = expDamp(this._smoothPos.x, _blendPos.x, 7.5, safeDt);
                this._smoothPos.y = expDamp(this._smoothPos.y, _blendPos.y, 7.5, safeDt);
                this._smoothPos.z = expDamp(this._smoothPos.z, _blendPos.z, 7.5, safeDt);
                this._smoothLook.x = expDamp(this._smoothLook.x, _blendLook.x, 7.5, safeDt);
                this._smoothLook.y = expDamp(this._smoothLook.y, _blendLook.y, 7.5, safeDt);
                this._smoothLook.z = expDamp(this._smoothLook.z, _blendLook.z, 7.5, safeDt);
            }

            if (this.pushOutObstacle) {
                this.pushOutObstacle(this._smoothPos);
            }
            if (this.groundAt) {
                const minSmoothY = this.groundAt(this._smoothPos.x, this._smoothPos.z) + 0.45;
                if (this._smoothPos.y < minSmoothY) this._smoothPos.y = minSmoothY;
            }

            const dx = this._smoothLook.x - this._smoothPos.x;
            const dy = this._smoothLook.y - this._smoothPos.y;
            const dz = this._smoothLook.z - this._smoothPos.z;
            const horiz = Math.hypot(dx, dz);
            const camYaw = horiz > 1e-5 ? Math.atan2(dx, dz) : this.yaw;
            const camPitch = horiz > 1e-5 ? Math.atan2(-dy, horiz) : this.pitch;

            const cpm = Math.cos(camPitch);
            this.forward.set(Math.sin(camYaw) * cpm, -Math.sin(camPitch), Math.cos(camYaw) * cpm);
            this.right.set(Math.cos(camYaw), 0, -Math.sin(camYaw));
            Vector3.CrossToRef(this.right, this.forward, this.up);
            this.up.normalize();

            cam.position.copyFrom(this._smoothPos);
            cam.fov = this.fov;
            cam.rotation.set(camPitch, camYaw, this.roll * (1 - ease));
            return;
        }

        // Settled gameplay camera: keep showcase dampers synced for seamless future transitions
        this._smoothPos.copyFrom(_desired);
        this._smoothLook.copyFrom(_gameLook);

        cam.position.copyFrom(_desired);
        cam.fov = this.fov;
        cam.rotation.set(
            this.pitch + (shake > 0.0001 ? (noise1(this.shakeTime * 31 + 11) * 2 - 1) * shake * 0.02 : 0),
            this.yaw + (shake > 0.0001 ? (noise1(this.shakeTime * 29 + 53) * 2 - 1) * shake * 0.02 : 0),
            this.roll + (shake > 0.0001 ? (noise1(this.shakeTime * 23 + 97) * 2 - 1) * shake * 0.05 : 0)
        );
    }

    reset() { this._first = true; this.groundLift = 0; this.pivotVel.set(0, 0, 0); }

    /** Flat camera-space forward on the XZ plane, for movement. Writes to `out`. */
    getFlatForward(out) {
        out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        return out;
    }

    getFlatRight(out) {
        out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        return out;
    }
}

// ------------------------------------------------------------------ helpers

/** Framerate-independent exponential approach. */
export function expDamp(cur, target, rate, dt) {
    return target + (cur - target) * Math.exp(-rate * dt);
}

/**
 * Semi-implicit damped spring toward `target`, mutating `pos` and `vel`.
 * @param {Vector3} pos @param {Vector3} vel @param {Vector3} target
 * @param {number} freq natural frequency (rad/s-ish)
 * @param {number} damping 1 = critical
 */
function springDamp(pos, vel, target, freq, damping, dt) {
    const k = freq * freq;
    const c = 2 * damping * freq;
    // Clamp dt so a hitch can't blow the integrator up.
    const h = Math.min(dt, 1 / 45);
    vel.x += (k * (target.x - pos.x) - c * vel.x) * h;
    vel.y += (k * (target.y - pos.y) - c * vel.y) * h;
    vel.z += (k * (target.z - pos.z) - c * vel.z) * h;
    pos.x += vel.x * h;
    pos.y += vel.y * h;
    pos.z += vel.z * h;
}

/** Cheap smooth 1D value noise for shake. Deterministic, no allocation. */
function noise1(x) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return hash1(i) * (1 - u) + hash1(i + 1) * u;
}

function hash1(n) {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
}
