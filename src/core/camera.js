/**
 * Third-person spring-arm rig, framed for riding a giant sandworm.
 *
 * The arm stays soft: the pivot chases the rider through a critically damped
 * spring, so hard acceleration pulls the camera back and the rider drifts
 * forward in frame. The default arm is long and the pivot sits high, which
 * keeps the worm head, the rider, and a good length of body in frame at
 * once. FOV widens with speed, the arm stretches a little at full speed,
 * the rig banks into carves, and everything eases. Nothing here snaps.
 *
 * Open desert, so there is no obstacle collision solve. Only the ground
 * pushes the arm up, which keeps the eye clear of dune crests. Breach shake
 * rides the trauma system: callers add trauma on launch and landing.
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

/** Height probes taken along the spring arm each frame. */
const ARM_SAMPLES = 5;

const PITCH_MIN = -0.55; // looking up
const PITCH_MAX = 1.15; // looking down, far enough to see the worm body
const DIST_MIN = 5.0;
const DIST_MAX = 28.0;
const DIST_DEFAULT = 14.0;

export class CameraRig {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {HTMLCanvasElement} canvas
     */
    constructor(scene, canvas) {
        const cam = new UniversalCamera("cam", new Vector3(0, 7, -14), scene);
        cam.minZ = 0.12;
        cam.maxZ = 4200;
        cam.fov = 1.04; // ~60deg vertical
        cam.inertia = 0;
        cam.rotation.set(0, 0, 0);
        // No attachControl. This rig drives the transform itself.

        this.camera = cam;
        this.scene = scene;

        this.yaw = 2.4;
        this.pitch = 0.24;

        this.distance = DIST_DEFAULT;
        this.distanceTarget = DIST_DEFAULT;
        /** Eased extra arm length at speed, as a fraction of distance. */
        this.speedStretch = 0;

        /** Smoothed pivot position (the thing the spring chases). */
        this.pivot = new Vector3(0, 0, 0);
        this.pivotVel = new Vector3(0, 0, 0);

        /** Over-the-shoulder offset, in camera space. Wide enough that the
         *  worm spine reads beside the rider instead of hiding behind them. */
        this.shoulder = 1.5;
        /** Pivot height above the rider feet. High, so the rider sits low in
         *  frame and the worm body plus the dunes ahead fill the view. */
        this.pivotHeight = 3.2;

        this.baseFov = 1.04;
        this.fov = 1.04;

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
        /** Metres of sand the camera must keep beneath it. Generous, since a
         *  worm body also runs under the arm. */
        this.groundClearance = 2.0;
        /** Eased lift currently being applied to stay above the surface. */
        this.groundLift = 0;

        this._first = true;
    }

    /**
     * Add shake. Suggested breach values: 0.35 on launch, 0.55 on landing.
     * @param {number} amount 0..1
     */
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
    update(dt, targetPos, targetVel, lean, speed01) {
        const sp = Scalar.Clamp(speed01, 0, 1);

        // ------------------------------------------------------------- look
        this.yaw += input.lookX;
        this.pitch = Scalar.Clamp(this.pitch + input.lookY, PITCH_MIN, PITCH_MAX);

        // ------------------------------------------------------------- zoom
        this.distanceTarget = Scalar.Clamp(
            this.distanceTarget + input.zoomDelta * (this.distanceTarget * 0.35),
            DIST_MIN,
            DIST_MAX
        );
        // Eased zoom. expDamp keeps it framerate independent.
        this.distance = expDamp(this.distance, this.distanceTarget, 9, dt);

        // ------------------------------------------------------------ pivot
        _pivot.copyFrom(targetPos);
        _pivot.y += this.pivotHeight;

        // Lead the camera into the direction of travel so fast motion shows
        // more of what lies ahead. Strong lead suits worm speed and scale.
        const lead = sp * 1.8;
        _pivot.x += targetVel.x * lead * 0.10;
        _pivot.z += targetVel.z * lead * 0.10;

        if (this._first) {
            this.pivot.copyFrom(_pivot);
            this._first = false;
        } else {
            // Softer spring under acceleration lets the arm stretch, then
            // recover. The mass of the worm should read in the lag.
            springDamp(this.pivot, this.pivotVel, _pivot, 6.0, 1.0, dt);
        }

        // -------------------------------------------------------------- fov
        // Speed FOV kick: about +24 percent at full speed, eased in fast
        // enough to feel the surge and slow enough to stay comfortable.
        const fovWant = this.baseFov * (1 + sp * 0.24);
        this.fov = expDamp(this.fov, fovWant, 3.8, dt);

        // Arm stretch at speed. Pulling back keeps more worm in frame and
        // sells velocity. User zoom stays untouched in this.distance.
        this.speedStretch = expDamp(this.speedStretch, sp * 0.18, 2.6, dt);

        // ------------------------------------------------------------- bank
        this.rollTarget = -lean * 0.11;
        this.roll = expDamp(this.roll, this.rollTarget, 5.0, dt);

        // ------------------------------------------------------------ shake
        // Slow decay, so a breach landing rumbles on for about a second.
        this.trauma = Math.max(0, this.trauma - dt * 0.9);
        this.shakeTime += dt;
        const shake = this.trauma * this.trauma;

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

        const armLength = this.distance * (1 + this.speedStretch);
        _desired.copyFrom(this.pivot);
        _desired.addInPlace(_tmp.copyFrom(_fwd).scaleInPlace(-armLength));
        _desired.addInPlace(_tmp.copyFrom(_right).scaleInPlace(this.shoulder));
        _desired.addInPlace(_tmp.copyFrom(_up).scaleInPlace(0.6));

        // ---- keep the arm out of the sand --------------------------------
        // The lift rises quickly and relaxes slowly. Snapping down the
        // instant a crest passes under the arm reads as a jolt, and rising
        // slowly would put the eye inside the dune for a frame or two.
        if (this.groundAt) {
            // Worst case over the whole arm. A crest between the rider and
            // the camera can fill the view while the eye itself sits legally
            // above the sand.
            let need = 0;
            for (let i = 0; i <= ARM_SAMPLES; i++) {
                const t = i / ARM_SAMPLES;
                const x = this.pivot.x + (_desired.x - this.pivot.x) * t;
                const z = this.pivot.z + (_desired.z - this.pivot.z) * t;
                const y = this.pivot.y + (_desired.y - this.pivot.y) * t;
                // Clearance eases in along the arm so it does not shove the
                // camera up merely for being near the rider.
                const gh = this.groundAt(x, z) + this.groundClearance * (0.35 + 0.65 * t);
                const d = gh - y;
                if (d > need) need = d;
            }

            this.groundLift = expDamp(
                this.groundLift, need, need > this.groundLift ? 26 : 4.5, dt
            );
            _desired.y += this.groundLift;
        }

        if (shake > 0.0001) {
            // Amplitude scaled for the long arm. A breach landing at trauma
            // 0.55 gives shake near 0.3, a heavy thump that settles fast.
            const t = this.shakeTime * 26;
            _desired.x += (noise1(t) * 2 - 1) * shake * 0.28;
            _desired.y += (noise1(t + 31.7) * 2 - 1) * shake * 0.28;
            _desired.z += (noise1(t + 71.3) * 2 - 1) * shake * 0.18;
        }

        const cam = this.camera;
        cam.position.copyFrom(_desired);
        cam.fov = this.fov;
        cam.rotation.set(
            this.pitch + (shake > 0.0001 ? (noise1(this.shakeTime * 31 + 11) * 2 - 1) * shake * 0.03 : 0),
            this.yaw + (shake > 0.0001 ? (noise1(this.shakeTime * 29 + 53) * 2 - 1) * shake * 0.03 : 0),
            this.roll + (shake > 0.0001 ? (noise1(this.shakeTime * 23 + 97) * 2 - 1) * shake * 0.07 : 0)
        );
    }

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
