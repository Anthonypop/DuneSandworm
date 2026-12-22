/**
 * Character locomotion + snow-surf physics.
 *
 * This owns motion only — the visual rig, cloth and fur read the state this
 * produces. Two modes share one integrator:
 *
 *  - WALK: camera-relative desired velocity, eased facing, distance-driven gait
 *    phase so footfalls land where the feet actually are (no sliding).
 *  - SURF: momentum-carrying. Thrust along facing, steering from mouse yaw,
 *    strong lateral grip that bleeds into a drift as you push the carve, and
 *    slope-driven acceleration so dropping down a dune face feels like a gain.
 *
 * Blending between them is eased in both directions; there is no snap.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scalar } from "@babylonjs/core/Maths/math.scalar";
import { input } from "../core/input.js";
import { expDamp } from "../core/camera.js";
import { RIDE_CREST_ABOVE, WORM_BURY_DEPTH } from "../worm/wormGeometry.js";

const _wish = new Vector3();
const _fwd = new Vector3();
const _right = new Vector3();
const _tmp = new Vector3();
const _n = new Vector3();

const WALK_SPEED = 2.5;
const RUN_SPEED = 5.4;
const WALK_ACCEL = 26;
const WALK_DECEL = 30;

const SURF_MAX = 19.5;
const SURF_THRUST = 11.0;
const SURF_DRAG = 0.42;
const SURF_TURN = 2.35; // rad/s at full steer
const SURF_GRIP = 7.5;

/** Gait: metres of travel per full stride cycle, scaled by speed. */
const STRIDE_BASE = 1.55;

export class CharacterController {
    /**
     * @param {{ heightAt(x:number,z:number):number, normalAt(x:number,z:number,out:Vector3):Vector3 }} terrain
     */
    constructor(terrain) {
        this.terrain = terrain;

        this.position = new Vector3(0, 0, 0);
        this.velocity = new Vector3(0, 0, 0);
        this.prevVelocity = new Vector3(0, 0, 0);
        this.acceleration = new Vector3(0, 0, 0);

        this.facing = 0; // yaw, radians
        this.speed = 0;
        this.speed01 = 0; // normalised against SURF_MAX, for FOV/wind

        /** 0 = walking, 1 = fully surfing. Eased. */
        this.surf = 0;
        this.surfActive = false;

        /**
         * 0 = not casting, 1 = fully in the bending stance. Written by the spell
         * system, read by the figure.
         *
         * It lives here rather than on the spell system because the figure
         * already reads the controller for everything else it poses from, and a
         * second source of "what is this character doing" is how the arms and the
         * legs end up disagreeing about which frame it is.
         */
        this.cast = 0;
        this.castAimX = 0;
        this.castAimY = 0;
        this.castAimZ = 1;

        /** Signed lean, -1..1 (right positive), from lateral acceleration. */
        this.lean = 0;
        /** Signed carve amount for wake shaping. Positive = turning right. */
        this.carve = 0;
        /**
         * 0..1, how hard the screen-space speed streaks should read. Deadbanded
         * well above walking pace: streaks at a jog make the demo feel cheap.
         */
        this.streak01 = 0;

        // ------------------------------------------------------------- gait
        this.gaitPhase = 0;
        /**
         * True when the legs should be running a gait at all.
         *
         * One flag, read by the figure and by the contact system, because three
         * copies of "is this character walking" is three chances for the feet to
         * disagree with the footprints.
         */
        this.stepping = true;
        /** Set true for exactly one frame when a foot plants. */
        this.footfall = false;
        /** 0 = left foot, 1 = right foot — which foot just planted. */
        this.footIndex = 0;
        /** World position of the foot that just planted. */
        this.footPos = new Vector3();
        /** Impact strength 0..1, scales spray and deformation depth. */
        this.footImpact = 0;

        this.groundY = 0;
        this.groundNormal = new Vector3(0, 1, 0);

        /** Single source of truth for worm emergence (0 = buried, 1 = riding). */
        this.emerge = 0;
        this.wormCrestY = -WORM_BURY_DEPTH;
        this.wormSlope = 0;
        this.surfaceY = 0;
        this.onWorm = false;
        this.onWorm01 = 0;
        /** 0..1 temporary speed surge granted on spice harvest. */
        this.spiceBoost = 0;

        // ----------------------------------------------- air / dune ability state
        /** Vertical height above surfaceY during jumps/vaults, metres (>= 0). */
        this.airHeight = 0;
        /** Vertical air velocity, m/s. */
        this.airVel = 0;
        /** True while airborne above surfaceY. */
        this.inAir = false;
        /** Elapsed seconds in the current jump/vault. */
        this.airTime = 0;
        /** Optional landing callback: (impactSpeed: number, wasRiding: boolean) => void */
        this.onLand = null;

        /** Seconds remaining of Leviathan Maker Turbo overdrive. */
        this.wormTurboTimer = 0;
        /** 0..1 seismic charge built by On-Foot Thumper; consumed on next worm breach. */
        this.thumperCharge = 0;
        /** Internal decaying breach launch boost from consumed thumperCharge. */
        this._breachBoost = 0;

        this._prevSpeed = 0;
    }

    /** Sample fine surface height at (x, z), falling back to macro height. */
    _sampleHeight(x, z) {
        return this.terrain.surfaceHeightAt
            ? this.terrain.surfaceHeightAt(x, z)
            : this.terrain.heightAt(x, z);
    }

    /** Sample fine surface normal at (x, z), falling back to macro normal. */
    _sampleNormal(x, z, out) {
        if (this.terrain.surfaceNormalAt) return this.terrain.surfaceNormalAt(x, z, out);
        return this.terrain.normalAt(x, z, out);
    }

    /** Snap vertical state directly to the terrain surface (used at spawn / restart). */
    snapToGround() {
        const px = this.position.x;
        const pz = this.position.z;
        this.groundY = this._sampleHeight(px, pz);
        this._sampleNormal(px, pz, this.groundNormal);
        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);
        const hAhead = this._sampleHeight(px + fx * 1.2, pz + fz * 1.2);
        const hBehind = this._sampleHeight(px - fx * 1.2, pz - fz * 1.2);
        this.wormSlope = Scalar.Clamp((hAhead - hBehind) / 2.4, -0.45, 0.45);
        const eSmooth = this.emerge * this.emerge * (3 - 2 * this.emerge);
        this.wormCrestY = this.groundY - WORM_BURY_DEPTH + (WORM_BURY_DEPTH + RIDE_CREST_ABOVE) * eSmooth;
        this.surfaceY = Math.max(this.groundY, this.wormCrestY);
        this.position.y = this.surfaceY + this.airHeight;
        this.onWorm = this.wormCrestY >= this.groundY;
        this.onWorm01 = Scalar.Clamp((this.wormCrestY - this.groundY + 0.04) / 0.12, 0, 1);
    }

    /** Launch the rider (on-foot or riding the Maker) skyward. */
    launchAir(vy) {
        if (!Number.isFinite(vy) || vy <= 0) return;
        this.airVel = Math.max(this.airVel, vy);
        this.inAir = true;
    }

    /** Instant forward lunge burst on foot with smooth facing alignment. */
    applyDash(fx, fz, speed) {
        if (!Number.isFinite(fx) || !Number.isFinite(fz) || !Number.isFinite(speed)) return;
        const len = Math.hypot(fx, fz);
        if (len < 1e-5) return;
        const nx = fx / len;
        const nz = fz / len;
        this.velocity.x += nx * speed;
        this.velocity.z += nz * speed;
        const maxDash = Math.max(24, Math.abs(speed) + RUN_SPEED);
        const s = Math.hypot(this.velocity.x, this.velocity.z);
        if (s > maxDash) {
            const k = maxDash / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
        const want = Math.atan2(nx, nz);
        this.facing = this.facing + angleDelta(this.facing, want) * 0.75;
    }

    /** Reset riding/emergence/ability state cleanly on game restart. */
    reset() {
        this.emerge = 0;
        this.surf = 0;
        this.surfActive = false;
        this.lean = 0;
        this.carve = 0;
        this.streak01 = 0;
        this.spiceBoost = 0;
        this.airHeight = 0;
        this.airVel = 0;
        this.inAir = false;
        this.airTime = 0;
        this.wormTurboTimer = 0;
        this.thumperCharge = 0;
        this._breachBoost = 0;
        this.velocity.set(0, 0, 0);
        this.prevVelocity.set(0, 0, 0);
        this.acceleration.set(0, 0, 0);
        this.speed = 0;
        this.speed01 = 0;
        this.snapToGround();
    }

    /**
     * @param {number} dt
     * @param {import("../core/camera.js").CameraRig} rig
     */
    update(dt, rig) {
        // Hard guard: never feed dt <= 0 or NaN into damping or acceleration division.
        if (!Number.isFinite(dt) || dt <= 0) return;
        const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);

        this.prevVelocity.copyFrom(this.velocity);
        this.surfActive = input.surf;

        // Ease the surf blend — entering and exiting are transitions, not switches.
        const prevEmerge = this.emerge;
        this.surf = expDamp(this.surf, this.surfActive ? 1 : 0, this.surfActive ? 2.6 : 3.4, h);
        const emergeNext = expDamp(this.emerge, this.surfActive ? 1 : 0, this.surfActive ? 1.85 : 2.4, h);
        const maxEmergeStep = 0.60 * h;
        this.emerge = Scalar.Clamp(
            this.emerge + Scalar.Clamp(emergeNext - this.emerge, -maxEmergeStep, maxEmergeStep),
            0,
            1
        );

        rig.getFlatForward(_fwd);
        rig.getFlatRight(_right);

        if (this.spiceBoost > 0) {
            this.spiceBoost = Math.max(0, this.spiceBoost - h * 0.42);
        }
        if (this.wormTurboTimer > 0) {
            this.wormTurboTimer = Math.max(0, this.wormTurboTimer - h);
        }
        if (this._breachBoost > 0) {
            this._breachBoost = Math.max(0, this._breachBoost - h * 0.42);
        }

        // Consume Thumper seismic charge when the Maker breaches for a +35% launch boost.
        if (this.thumperCharge > 0.01 && prevEmerge <= 0.45 && this.emerge > 0.45) {
            const charge = Scalar.Clamp(this.thumperCharge, 0, 1);
            this.thumperCharge = 0;
            this._breachBoost = Math.max(this._breachBoost, charge);
            this.spiceBoost = Math.max(this.spiceBoost, charge * 0.85);
            const bfx = Math.sin(this.facing);
            const bfz = Math.cos(this.facing);
            const launchSpd = SURF_MAX * (1 + 0.35 * charge);
            const curFwd = this.velocity.x * bfx + this.velocity.z * bfz;
            if (curFwd < launchSpd) {
                const add = launchSpd - curFwd;
                this.velocity.x += bfx * add;
                this.velocity.z += bfz * add;
            }
            if (rig && rig.addTrauma) rig.addTrauma(0.24 * charge);
        }

        if (this.surf > 0.5) this._surfStep(h, rig);
        else this._walkStep(h);

        // ---------------------------------------------------- integrate + clamp + snap
        this.position.x += this.velocity.x * h;
        this.position.z += this.velocity.z * h;
        if (this.terrain.heightfield && this.terrain.heightfield.clampToPlayArea) {
            this.terrain.heightfield.clampToPlayArea(this.position);
        }

        const px = this.position.x;
        const pz = this.position.z;
        this.groundY = this._sampleHeight(px, pz);
        this._sampleNormal(px, pz, this.groundNormal);

        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);
        const hAhead = this._sampleHeight(px + fx * 1.2, pz + fz * 1.2);
        const hBehind = this._sampleHeight(px - fx * 1.2, pz - fz * 1.2);
        this.wormSlope = Scalar.Clamp((hAhead - hBehind) / 2.4, -0.45, 0.45);

        const eSmooth = this.emerge * this.emerge * (3 - 2 * this.emerge);
        this.wormCrestY = this.groundY - WORM_BURY_DEPTH + (WORM_BURY_DEPTH + RIDE_CREST_ABOVE) * eSmooth;
        this.surfaceY = Math.max(this.groundY, this.wormCrestY);

        // Gravity integration: ONLY active when airborne (airHeight > 0 || airVel > 0).
        // When grounded (airHeight === 0), position.y === surfaceY to 0.000 mm.
        if (this.airHeight > 0 || this.airVel > 0) {
            this.inAir = true;
            this.airTime += h;
            this.airVel -= 24.0 * h;
            this.airHeight += this.airVel * h;
            if (!Number.isFinite(this.airHeight) || !Number.isFinite(this.airVel) || this.airHeight <= 0) {
                const impactSpeed = Number.isFinite(this.airVel) ? Math.abs(this.airVel) : 0;
                const fireLand = this.airTime > 0.35;
                const wasRiding = this.emerge > 0.45;
                this.airHeight = 0;
                this.airVel = 0;
                this.airTime = 0;
                this.inAir = false;
                if (fireLand && typeof this.onLand === "function") {
                    this.onLand(impactSpeed, wasRiding);
                }
            }
        }

        this.position.y = this.surfaceY + this.airHeight;
        this.onWorm = this.wormCrestY >= this.groundY;
        this.onWorm01 = Scalar.Clamp((this.wormCrestY - this.groundY + 0.04) / 0.12, 0, 1);

        // --------------------------------------------------------- bookkeeping
        this.speed = Math.hypot(this.velocity.x, this.velocity.z);
        this.speed01 = Scalar.Clamp(this.speed / SURF_MAX, 0, 1);

        this.acceleration.x = (this.velocity.x - this.prevVelocity.x) / h;
        this.acceleration.z = (this.velocity.z - this.prevVelocity.z) / h;

        // Lateral acceleration → lean. Project accel onto the character's right.
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const latAcc = this.acceleration.x * rx + this.acceleration.z * rz;
        const leanWant = Scalar.Clamp(latAcc / 26, -1, 1) * (0.35 + 0.65 * this.surf);
        this.lean = expDamp(this.lean, leanWant, 6.5, h);
        this.carve = expDamp(this.carve, leanWant, 9, h);

        this.streak01 = this.wormTurboTimer > 0
            ? 1
            : Math.min(1, this.surf * Scalar.Clamp((this.speed - 7) / 11, 0, 1) + this.spiceBoost * 0.35 + this._breachBoost * 0.30);

        this._gait(h);
    }

    _walkStep(h) {
        const maxSpeed = input.sprint ? RUN_SPEED : WALK_SPEED;

        _wish.set(
            _fwd.x * input.moveZ + _right.x * input.moveX,
            0,
            _fwd.z * input.moveZ + _right.z * input.moveX
        );

        const wishLen = Math.hypot(_wish.x, _wish.z);
        if (wishLen > 0.001) {
            _wish.x = (_wish.x / wishLen) * maxSpeed;
            _wish.z = (_wish.z / wishLen) * maxSpeed;

            const a = WALK_ACCEL * (this.inAir ? 0.45 : 1.0) * h;
            this.velocity.x += Scalar.Clamp(_wish.x - this.velocity.x, -a, a);
            this.velocity.z += Scalar.Clamp(_wish.z - this.velocity.z, -a, a);

            // Face the direction of travel, eased.
            const want = Math.atan2(_wish.x, _wish.z);
            this.facing = angleDamp(this.facing, want, 11, h);
        } else {
            const d = WALK_DECEL * (this.inAir ? 0.25 : 1.0) * h;
            const s = Math.hypot(this.velocity.x, this.velocity.z);
            if (s > 0.0001) {
                const k = Math.max(0, s - d) / s;
                this.velocity.x *= k;
                this.velocity.z *= k;
            }
        }
    }

    _surfStep(h, rig) {
        // Steer from the mouse (camera yaw drift) plus explicit A/D.
        const steer = Scalar.Clamp(
            input.moveX * 0.85 + angleDelta(this.facing, rig.yaw) * 1.25,
            -1,
            1
        );
        this.facing += steer * SURF_TURN * h;

        // Camera shake, and only from the one thing that earns it: an edge
        // loaded up at speed. Added as a rate rather than as an impulse, so it
        // reaches an equilibrium against the rig's own decay — hard carve at top
        // speed settles around 0.4 trauma, which is a couple of centimetres of
        // rig movement. Anything you can consciously see here is too much.
        const load = Math.abs(steer) * (this.speed / SURF_MAX);
        if (load > 0.25) rig.addTrauma((load - 0.25) * 1.35 * h);

        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);

        // Slope: heading downhill adds speed, uphill scrubs it.
        this.terrain.normalAt(this.position.x, this.position.z, _n);
        const slopeAssist = -(_n.x * fx + _n.z * fz) * 26;

        const turboActive = this.wormTurboTimer > 0;
        let thrust = SURF_THRUST + slopeAssist + this.spiceBoost * 10.5
            + (turboActive ? 18.0 : 0) + this._breachBoost * 14.0;
        if (input.moveZ < 0) thrust -= 14; // pull back to scrub speed

        this.velocity.x += fx * thrust * h;
        this.velocity.z += fz * thrust * h;

        // Lateral grip: kill sideways velocity, but not entirely — the residual
        // is what reads as a drift when you overcook the turn.
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const lat = this.velocity.x * rx + this.velocity.z * rz;
        const grip = Math.min(1, SURF_GRIP * h);
        this.velocity.x -= rx * lat * grip;
        this.velocity.z -= rz * lat * grip;

        // Quadratic drag → a natural terminal speed.
        const maxSpd = Math.min(
            32.5,
            SURF_MAX * (1 + this.spiceBoost * 0.22 + (turboActive ? 0.45 : 0) + this._breachBoost * 0.35)
        );
        const s = Math.hypot(this.velocity.x, this.velocity.z);
        if (s > 0.0001) {
            const drag = SURF_DRAG * s * s * 0.02 + 0.9;
            const k = Math.max(0, s - drag * h) / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
        if (s > maxSpd) {
            const k = maxSpd / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
    }

    /**
     * Distance-driven gait. Phase advances with ground travelled, not with time,
     * which is what keeps feet planted instead of sliding.
     */
    _gait(h) {
        this.footfall = false;

        // Feet stay on the board while surfing — and for the run-out afterwards.
        //
        // The surf blend eases to zero in a fifth of a second, but the momentum
        // takes two thirds of one to bleed off, and in between the character is
        // travelling at nineteen metres a second. The gait is distance-driven, so
        // it answered that with a twelve-hertz cadence and the legs blurred. A
        // sprint is the fastest thing anyone walks at; above it, glide.
        this.stepping = this.surf <= 0.5 && !this.onWorm && !this.inAir && this.speed <= RUN_SPEED * 1.2;
        if (!this.stepping) {
            this.gaitPhase = 0;
            return;
        }

        const dist = this.speed * h;
        const stride = STRIDE_BASE * (0.72 + 0.28 * Math.min(1, this.speed / RUN_SPEED));
        const prev = this.gaitPhase;
        this.gaitPhase = (this.gaitPhase + dist / stride) % 1;

        if (this.speed < 0.15) return;

        // Two plants per cycle, at phase 0.0 and 0.5.
        const crossed =
            (prev < 0.5 && this.gaitPhase >= 0.5) || this.gaitPhase < prev;
        if (!crossed) return;

        this.footfall = true;
        this.footIndex = this.gaitPhase < 0.5 ? 0 : 1;
        this.footImpact = Scalar.Clamp(0.35 + this.speed / RUN_SPEED, 0, 1.3);

        // Offset the plant to the correct side of the body.
        const side = this.footIndex === 0 ? -0.17 : 0.17;
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        this.footPos.set(
            this.position.x + rx * side,
            this.position.y,
            this.position.z + rz * side
        );
    }
}

// ------------------------------------------------------------------ helpers

/** Shortest signed delta from a to b, wrapped to [-PI, PI]. */
export function angleDelta(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
}

/** Framerate-independent easing across the shortest arc. */
export function angleDamp(cur, target, rate, dt) {
    if (!Number.isFinite(dt) || dt <= 0) return cur;
    return cur + angleDelta(cur, target) * (1 - Math.exp(-rate * dt));
}
