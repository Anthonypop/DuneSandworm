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
 * rides the trauma system: callers add trauma on launch and landing. The
 * rig also watches vertical velocity to shape the arc itself, with a
 * launch kick, a wider and higher frame mid-flight, and a touchdown dip.
 * Mouse look drains through a short smoothing reservoir, speed response
 * runs on a shaped curve, and zoom spans 6 m to 44 m for the full worm.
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
// The worm runs about 63 m from mouth to tail tip, with 15 m of head ahead
// of the rider. The zoom range matches that scale: 6 m frames the rider and
// the head, 16 m is the everyday ride view, and 44 m pulls back far enough
// to read most of the body snaking through the dunes.
const DIST_MIN = 6.0;
const DIST_MAX = 44.0;
const DIST_DEFAULT = 16.0;

/**
 * Speed response curve shared by FOV, arm stretch, lead, and banking.
 * speed01 is normalised against the highest boost cap, so plain cruise
 * already sits near 0.69 and a linear response leaves almost no headroom
 * between cruise and full boost. This curve keeps braking speed calm,
 * gives cruise a clear sense of pace, and saves the strongest kick for
 * W plus Shift. Anchors: brake 11 m/s reads 0.01, cruise 26 m/s reads
 * 0.64, W boost 30.5 m/s reads 0.84, full boost 37.5 m/s reads 1.
 * @param {number} speed01 normalised speed, 0..1
 * @returns {number} shaped response, 0..1
 */
export function speedCurve(speed01) {
    const t = Scalar.Clamp((speed01 - 0.25) / 0.75, 0, 1);
    return t * t * (3 - 2 * t);
}

export class CameraRig {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {HTMLCanvasElement} canvas
     */
    constructor(scene, canvas) {
        const cam = new UniversalCamera("cam", new Vector3(0, 8, -16), scene);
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
        // Look smoothing reservoir. Raw mouse delta lands here and drains
        // into yaw and pitch over a few frames, which removes pointer
        // jitter while keeping the total rotation exact.
        this._lookRemainX = 0;
        this._lookRemainY = 0;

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

        // Breach feel, inferred from vertical velocity inside update.
        // The public update signature stays fixed, so the rig watches the
        // arc itself: strong rise, strong fall, then the fall easing out
        // near the sand marks launch and touchdown.
        this.breachBlend = 0; // eased 0..1 while the arc is live
        this._launchPulse = 0; // brief FOV and arm kick on launch
        this._landPulse = 0; // brief dip and FOV squeeze on touchdown
        this._vySmooth = 0;
        this._airPhase = 0; // 0 grounded, 1 rising, 2 falling
        this._airTime = 0;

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
        const curve = speedCurve(sp);

        // ------------------------------------------------------------- look
        // Drain the reservoir at a high rate: about 40 percent of the
        // pending turn lands each frame at 60 fps and the rest settles
        // within roughly 100 ms. Fast flicks keep their full angle, and
        // single-frame mouse spikes spread out instead of snapping.
        this._lookRemainX += input.lookX;
        this._lookRemainY += input.lookY;
        const takeX = drainLook(this._lookRemainX, 30, dt);
        const takeY = drainLook(this._lookRemainY, 26, dt);
        this._lookRemainX -= takeX;
        this._lookRemainY -= takeY;
        this.yaw += takeX;
        this.pitch = Scalar.Clamp(this.pitch + takeY, PITCH_MIN, PITCH_MAX);
        // Clear stored pitch push at the limits so reversing direction
        // answers on the very next mouse move.
        if ((this.pitch >= PITCH_MAX && this._lookRemainY > 0) ||
            (this.pitch <= PITCH_MIN && this._lookRemainY < 0)) {
            this._lookRemainY = 0;
        }

        // ------------------------------------------------------------- zoom
        // Multiplicative zoom: each wheel notch moves the arm by a fixed
        // fraction of its current length, so close framing adjusts finely
        // and the long pull back to 44 m still takes about 14 notches.
        if (input.zoomDelta !== 0) {
            this.distanceTarget = Scalar.Clamp(
                this.distanceTarget * Math.exp(input.zoomDelta * 0.85),
                DIST_MIN,
                DIST_MAX
            );
        }
        // Eased zoom. expDamp keeps it framerate independent.
        this.distance = expDamp(this.distance, this.distanceTarget, 9, dt);

        // ----------------------------------------------------------- breach
        // Watch the vertical arc. A full breach peaks near 15 m/s of
        // vertical speed, far above dune-following motion, so thresholds
        // at 5 m/s separate the arc cleanly. Touchdown shows up as the
        // strong fall easing back toward zero near the sand.
        this._vySmooth = expDamp(this._vySmooth, targetVel.y, 18, dt);
        if (this._airPhase === 0) {
            if (this._vySmooth > 5) {
                this._airPhase = 1;
                this._airTime = 0;
                this._launchPulse = 1;
            }
        } else {
            this._airTime += dt;
            if (this._airPhase === 1 && this._vySmooth < -5) {
                this._airPhase = 2;
            } else if (this._airPhase === 2 && this._vySmooth > -2.5) {
                this._airPhase = 0;
                this._landPulse = 1;
            } else if (this._airTime > 2.6) {
                // Safety reset for odd terrain or a dive that ends early.
                this._airPhase = 0;
            }
        }
        const airWant = this._airPhase === 0 ? 0 : 1;
        this.breachBlend = expDamp(
            this.breachBlend, airWant, airWant > this.breachBlend ? 3.2 : 2.4, dt
        );
        this._launchPulse *= Math.exp(-4.0 * dt);
        this._landPulse *= Math.exp(-5.5 * dt);

        // ------------------------------------------------------------ pivot
        _pivot.copyFrom(targetPos);
        _pivot.y += this.pivotHeight;

        // Lead the camera into the direction of travel so fast motion shows
        // more of what lies ahead. Lead time grows with the shaped curve,
        // reaching about 6 m at full boost.
        const leadTime = 0.05 + 0.11 * curve;
        _pivot.x += targetVel.x * leadTime;
        _pivot.z += targetVel.z * leadTime;

        if (this._first) {
            this.pivot.copyFrom(_pivot);
            this._first = false;
        } else {
            // Horizontal spring stays firm for steering feel. The vertical
            // spring runs softer with a touch of under-damping, so the eye
            // trails the breach rise, then settles with a small weighty
            // overshoot on landing. Dune ripples stay filtered either way.
            springDamp(this.pivot, this.pivotVel, _pivot, 6.4, 4.4, 1.0, 0.82, dt);
        }

        // -------------------------------------------------------------- fov
        // Speed FOV kick on the shaped curve: roughly +17 percent at
        // cruise, +22 percent on W boost, +26 percent at full boost,
        // near zero while braking. Widening runs faster than relaxing,
        // so pressing boost surges and releasing it exhales. The breach
        // arc adds a small extra widening, launch kicks a little more,
        // and touchdown squeezes briefly for the thump.
        const fovWant = this.baseFov * (1 + curve * 0.26)
            + this.breachBlend * 0.045
            + this._launchPulse * 0.035
            - this._landPulse * 0.04;
        this.fov = expDamp(this.fov, fovWant, fovWant > this.fov ? 4.6 : 2.3, dt);

        // Arm stretch at speed and through the breach arc. Pulling back
        // keeps more worm in frame and sells velocity. User zoom stays
        // untouched in this.distance.
        const stretchWant = curve * 0.20 + this.breachBlend * 0.10
            + this._launchPulse * 0.05;
        this.speedStretch = expDamp(
            this.speedStretch, stretchWant,
            stretchWant > this.speedStretch ? 3.4 : 2.0, dt
        );

        // ------------------------------------------------------------- bank
        // Banking grows with speed: gentle while braking, committed at
        // full pace. Rolling in runs faster than rolling back out.
        this.rollTarget = -lean * (0.07 + 0.06 * curve);
        this.roll = expDamp(
            this.roll, this.rollTarget,
            Math.abs(this.rollTarget) > Math.abs(this.roll) ? 6.0 : 3.5, dt
        );

        // ------------------------------------------------------------ shake
        // Decay speeds up while trauma runs high, so a hard landing hits
        // hard and clears, leaving a short low rumble behind it.
        this.trauma = Math.max(0, this.trauma - dt * (0.75 + 0.9 * this.trauma));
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
        // Shoulder and height offsets scale with zoom so the composition
        // holds across the whole range: close framing keeps the rider
        // near centre, the long pull back keeps the spine readable beside
        // them. Through a breach the eye also rises a little, which keeps
        // the full arc and the landing sand in frame.
        const frameScale = Scalar.Clamp(this.distance / DIST_DEFAULT, 0.65, 1.6);
        _desired.copyFrom(this.pivot);
        _desired.addInPlace(_tmp.copyFrom(_fwd).scaleInPlace(-armLength));
        _desired.addInPlace(_tmp.copyFrom(_right).scaleInPlace(this.shoulder * frameScale));
        _desired.addInPlace(_tmp.copyFrom(_up).scaleInPlace(
            0.6 * frameScale + this.breachBlend * 0.9
        ));
        // Touchdown dip: the eye drops half a metre and recovers over
        // about a third of a second, selling the worm mass hitting sand.
        _desired.y -= this._landPulse * 0.5;

        // ---- keep the arm out of the sand --------------------------------
        // The lift rises quickly and relaxes slowly. Snapping down the
        // instant a crest passes under the arm reads as a jolt, and rising
        // slowly would put the eye inside the dune for a frame or two.
        if (this.groundAt) {
            // Worst case over the whole arm. A crest between the rider and
            // the camera can fill the view while the eye itself sits legally
            // above the sand.
            // Longer arms probe more points, so a crest between samples
            // at 44 m zoom still lifts the eye in time.
            const samples = armLength > 26 ? ARM_SAMPLES * 2 : ARM_SAMPLES;
            let need = 0;
            for (let i = 0; i <= samples; i++) {
                const t = i / samples;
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
            // Position amplitude scales with arm length, so the thump
            // reads at the long pull back and stays civilised up close.
            // Noise runs slower than round 1 for a deep rumble feel.
            const amp = 0.28 * Scalar.Clamp(this.distance / DIST_DEFAULT, 0.7, 2.2);
            const t = this.shakeTime * 19;
            _desired.x += (noise1(t) * 2 - 1) * shake * amp;
            _desired.y += (noise1(t + 31.7) * 2 - 1) * shake * amp;
            _desired.z += (noise1(t + 71.3) * 2 - 1) * shake * amp * 0.65;
        }

        const cam = this.camera;
        cam.position.copyFrom(_desired);
        cam.fov = this.fov;
        cam.rotation.set(
            this.pitch + (shake > 0.0001 ? (noise1(this.shakeTime * 24 + 11) * 2 - 1) * shake * 0.028 : 0),
            this.yaw + (shake > 0.0001 ? (noise1(this.shakeTime * 22 + 53) * 2 - 1) * shake * 0.028 : 0),
            this.roll + (shake > 0.0001 ? (noise1(this.shakeTime * 17 + 97) * 2 - 1) * shake * 0.055 : 0)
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
 * Take one frame of smoothed look from a pending reservoir. The fraction
 * taken depends on dt alone, so the settle time stays constant across
 * refresh rates. Tiny remainders drain in full to end the tail cleanly.
 * @param {number} pending radians waiting to apply
 * @param {number} rate settle rate per second
 * @param {number} dt seconds
 * @returns {number} radians to apply this frame
 */
function drainLook(pending, rate, dt) {
    if (Math.abs(pending) < 0.00005) return pending;
    return pending * (1 - Math.exp(-rate * Math.max(dt, 0)));
}

/**
 * Semi-implicit damped spring toward `target`, mutating `pos` and `vel`.
 * Horizontal and vertical axes tune separately: steering wants a firm
 * horizontal chase, breach arcs want a softer vertical one.
 * @param {Vector3} pos @param {Vector3} vel @param {Vector3} target
 * @param {number} freqXZ horizontal natural frequency (rad/s-ish)
 * @param {number} freqY vertical natural frequency
 * @param {number} dampingXZ horizontal damping, 1 = critical
 * @param {number} dampingY vertical damping
 */
function springDamp(pos, vel, target, freqXZ, freqY, dampingXZ, dampingY, dt) {
    const kXZ = freqXZ * freqXZ;
    const cXZ = 2 * dampingXZ * freqXZ;
    const kY = freqY * freqY;
    const cY = 2 * dampingY * freqY;
    // Clamp dt so a hitch stays stable in the integrator.
    const h = Math.min(dt, 1 / 45);
    vel.x += (kXZ * (target.x - pos.x) - cXZ * vel.x) * h;
    vel.y += (kY * (target.y - pos.y) - cY * vel.y) * h;
    vel.z += (kXZ * (target.z - pos.z) - cXZ * vel.z) * h;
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
