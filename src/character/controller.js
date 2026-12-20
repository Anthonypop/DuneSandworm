/**
 * Worm riding physics.
 *
 * The rider is always on the worm. This module owns motion only. The visual
 * rig, cloth, worm body and wake read the state produced here.
 *
 * Controls:
 *  - A/D and mouse yaw steer the worm.
 *  - W boosts. S brakes on the sand and dives during a breach.
 *  - Shift is a sprint boost with a higher top speed.
 *  - Space breaches: the worm leaves the sand in one long arc and lands
 *    with a one frame landedPulse for spray, shake and sound.
 *
 * The old surf fields keep their names and meanings. surf eases to 1 at
 * spawn and stays there, so every system that keys off surf keeps working.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scalar } from "@babylonjs/core/Maths/math.scalar";
import { input } from "../core/input.js";
import { expDamp } from "../core/camera.js";

const _fwd = new Vector3();
const _right = new Vector3();
const _n = new Vector3();

/** Cruise top speed in m/s. Boosts raise the cap above this. */
const SURF_MAX = 26;
const BOOST_MAX = 30.5; // W held
const SPRINT_MAX = 34; // Shift held
const SPRINT_BOOST_MAX = 37.5; // W and Shift held
const BRAKE_MAX = 11; // S held: speed bleeds down toward this

const SURF_THRUST = 6.8;
const BOOST_THRUST = 5.0;
const SPRINT_THRUST = 6.0;
const BRAKE_THRUST = 15.0;
const SURF_DRAG = 0.0062; // quadratic term, plus a small constant below
const SURF_TURN = 2.0; // rad/s at full steer and low speed
const SURF_GRIP = 9.0;
const SLOPE_ASSIST = 12;

/** Breach arc tuning. Faster launches fly higher and stay up longer. */
const BREACH_MIN_TIME = 1.15;
const BREACH_MAX_TIME = 1.75;
const BREACH_MIN_HEIGHT = 3.2;
const BREACH_MAX_HEIGHT = 8.5;
const BREACH_COOLDOWN = 0.4;
const DIVE_RATE = 1.75; // S during a breach speeds the arc up by this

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
        /** Normalised against the highest boost cap, so FOV keeps growing. */
        this.speed01 = 0;
        /** Current speed cap in m/s, after W, Shift and S are applied. */
        this.topSpeed = SURF_MAX;
        /** 0..1 eased boost amount: half for W, half for Shift. */
        this.boost01 = 0;
        /** 0..1 eased dive amount while S is held. */
        this.dive01 = 0;

        /** 0 at spawn, eases to 1, stays at 1. Riding is always on. */
        this.surf = 0;
        this.surfActive = true;

        // ------------------------------------------------------------ breach
        /** 0..1 progress through the breach arc. 1 on the landing frame. */
        this.breach01 = 0;
        /** True while the worm is off the sand. */
        this.airborne = false;
        /** True for exactly one frame, the frame the worm lands. */
        this.landedPulse = false;
        /** Metres above the smoothed ground right now. */
        this.breachHeight = 0;
        this._breachTime = BREACH_MIN_TIME;
        this._breachPeak = BREACH_MIN_HEIGHT;
        this._breachCooldown = 0;
        this._breachHeldPrev = false;

        /**
         * 0 = not casting, 1 = fully in the bending stance. Written by the
         * spell system, read by the figure. It lives here because the figure
         * already reads the controller for everything else it poses from.
         */
        this.cast = 0;
        this.castAimX = 0;
        this.castAimY = 0;
        this.castAimZ = 1;

        /** Signed lean, -1..1 (right positive), from lateral acceleration. */
        this.lean = 0;
        /** Signed carve amount for wake shaping. Positive = turning right. */
        this.carve = 0;
        /** 0..1 speed streak strength. Starts well above a gentle cruise. */
        this.streak01 = 0;

        // -------------------------------------------------------------- gait
        // The rider stands on the worm, so the legs hold the surf stance.
        // These fields stay for the figure and contact systems that read them.
        this.gaitPhase = 0;
        this.stepping = false;
        this.footfall = false;
        this.footIndex = 0;
        this.footPos = new Vector3();
        this.footImpact = 0;

        this.groundY = 0;
        this.groundNormal = new Vector3(0, 1, 0);
        this._groundSmoothY = 0;
    }

    /**
     * @param {number} dt
     * @param {import("../core/camera.js").CameraRig} rig
     */
    update(dt, rig) {
        const h = Math.min(dt, 1 / 30);
        const prevY = this.position.y;

        this.prevVelocity.copyFrom(this.velocity);
        this.landedPulse = false;
        if (!this.airborne) this.breach01 = 0;

        // Riding is the default state. Right mouse is no longer required.
        this.surfActive = true;
        this.surf = expDamp(this.surf, 1, 2.2, h);

        rig.getFlatForward(_fwd);
        rig.getFlatRight(_right);

        this._breachCooldown = Math.max(0, this._breachCooldown - h);
        this._readBreachInput(rig);

        this._surfStep(h, rig);

        // ---------------------------------------------------- integrate + snap
        this.position.x += this.velocity.x * h;
        this.position.z += this.velocity.z * h;

        this.groundY = this.terrain.heightAt(this.position.x, this.position.z);
        this.terrain.normalAt(this.position.x, this.position.z, this.groundNormal);
        // Smooth the ground line so micro-ripples never jitter the rig. The
        // breach arc rides on top of this line and returns to it on landing.
        this._groundSmoothY = expDamp(
            this._groundSmoothY,
            this.groundY,
            this.airborne ? 10 : 26,
            h
        );
        this._advanceBreach(h, rig);
        this.position.y = this._groundSmoothY + this.breachHeight;
        this.velocity.y = h > 0 ? (this.position.y - prevY) / h : 0;

        // --------------------------------------------------------- bookkeeping
        this.speed = Math.hypot(this.velocity.x, this.velocity.z);
        this.speed01 = Scalar.Clamp(this.speed / SPRINT_BOOST_MAX, 0, 1);

        this.acceleration.x = (this.velocity.x - this.prevVelocity.x) / h;
        this.acceleration.z = (this.velocity.z - this.prevVelocity.z) / h;

        // Lateral acceleration drives lean. Project accel onto the right axis.
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const latAcc = this.acceleration.x * rx + this.acceleration.z * rz;
        const leanWant = Scalar.Clamp(latAcc / 30, -1, 1) * (0.35 + 0.65 * this.surf);
        this.lean = expDamp(this.lean, leanWant, 6.5, h);
        this.carve = expDamp(this.carve, leanWant, 9, h);

        this.streak01 = this.surf * Scalar.Clamp((this.speed - 9) / 17, 0, 1);

        // Legs hold the surf stance for the whole ride.
        this.stepping = false;
        this.footfall = false;
        this.gaitPhase = 0;
    }

    /**
     * Space breach. Employee 10 adds input.breachPressed. Until that lands
     * the field is undefined and this stays quiet. input.breach is accepted
     * as a second spelling. Edge detection covers a held signal too, so
     * holding Space launches once per press.
     */
    _readBreachInput(rig) {
        const held = input.breachPressed === true || input.breach === true;
        const pressed = held && !this._breachHeldPrev;
        this._breachHeldPrev = held;
        if (!pressed || this.airborne || this._breachCooldown > 0) return;

        const launch01 = Scalar.Clamp(this.speed / SURF_MAX, 0, 1);
        this.airborne = true;
        this.breach01 = 0;
        this.breachHeight = 0;
        this._breachTime = BREACH_MIN_TIME + (BREACH_MAX_TIME - BREACH_MIN_TIME) * launch01;
        this._breachPeak = BREACH_MIN_HEIGHT + (BREACH_MAX_HEIGHT - BREACH_MIN_HEIGHT) * launch01;
        if (rig && rig.addTrauma) rig.addTrauma(0.12);
    }

    /** Advance the breach arc, land, and pulse for one frame. */
    _advanceBreach(h, rig) {
        if (!this.airborne) {
            this.breachHeight = 0;
            return;
        }
        const diving = input.moveZ < 0;
        this.breach01 += (h / this._breachTime) * (diving ? DIVE_RATE : 1);

        if (this.breach01 >= 1) {
            this.breach01 = 1;
            this.breachHeight = 0;
            this.airborne = false;
            this.landedPulse = true;
            this._breachCooldown = BREACH_COOLDOWN;
            // Landing scrubs a little speed. The sand takes its cut.
            this.velocity.x *= 0.97;
            this.velocity.z *= 0.97;
            if (rig && rig.addTrauma) rig.addTrauma(0.35);
            return;
        }

        // Squared sine: height and vertical speed both ease at launch and
        // touchdown, with the peak at the middle of the arc.
        const s = Math.sin(Math.PI * this.breach01);
        this.breachHeight = this._breachPeak * s * s;
    }

    _surfStep(h, rig) {
        const boost = input.moveZ > 0;
        const braking = input.moveZ < 0;
        const sprint = input.sprint === true;

        this.boost01 = expDamp(this.boost01, (boost ? 0.5 : 0) + (sprint ? 0.5 : 0), 5, h);
        this.dive01 = expDamp(this.dive01, braking ? 1 : 0, 5, h);

        // Steer from A/D plus mouse yaw drift. A giant worm turns slower at
        // full speed, and slower still while airborne.
        const steer = Scalar.Clamp(
            input.moveX * 0.9 + angleDelta(this.facing, rig.yaw) * 1.15,
            -1,
            1
        );
        const turnRate =
            SURF_TURN *
            (1 - 0.45 * Scalar.Clamp(this.speed / SURF_MAX, 0, 1)) *
            (this.airborne ? 0.55 : 1);
        this.facing += steer * turnRate * h;

        // Camera shake from a loaded carve at speed, kept gentle.
        const load = Math.abs(steer) * (this.speed / SURF_MAX);
        if (load > 0.25 && rig.addTrauma) rig.addTrauma((load - 0.25) * 1.1 * h);

        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);

        // Slope: heading downhill adds speed, uphill scrubs it. Airborne
        // flight keeps its momentum and ignores the slope below.
        let slopeAssist = 0;
        if (!this.airborne) {
            this.terrain.normalAt(this.position.x, this.position.z, _n);
            slopeAssist = -(_n.x * fx + _n.z * fz) * SLOPE_ASSIST;
        }

        // Top speed cap. W, Shift and S move the cap. S only caps speed on
        // the sand. In the air S is a dive, and the arc keeps its speed.
        let cap = SURF_MAX;
        if (boost && sprint) cap = SPRINT_BOOST_MAX;
        else if (sprint) cap = SPRINT_MAX;
        else if (boost) cap = BOOST_MAX;
        if (braking && !this.airborne) cap = Math.min(cap, BRAKE_MAX);
        this.topSpeed = cap;

        let thrust = SURF_THRUST + slopeAssist;
        if (boost) thrust += BOOST_THRUST;
        if (sprint) thrust += SPRINT_THRUST;
        // Braking eases off at BRAKE_MAX, so S settles into a slow cruise
        // and holds it. The worm keeps moving.
        if (braking && (this.airborne || this.speed > BRAKE_MAX + 0.5)) {
            thrust -= BRAKE_THRUST;
        }
        if (this.airborne) thrust *= 0.35;
        // Forward thrust tapers out near the cap, so stacked boosts settle
        // at the cap instead of pushing past it.
        if (thrust > 0) {
            const headroom = Scalar.Clamp((cap + 4 - this.speed) / 5, 0, 1);
            thrust *= headroom;
        }

        this.velocity.x += fx * thrust * h;
        this.velocity.z += fz * thrust * h;

        // Lateral grip kills sideways velocity. The residual reads as drift
        // when the turn is overcooked. Airborne grip is weak on purpose.
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const lat = this.velocity.x * rx + this.velocity.z * rz;
        const gripRate = this.airborne ? 1.2 : SURF_GRIP;
        const grip = Math.min(1, gripRate * h);
        this.velocity.x -= rx * lat * grip;
        this.velocity.z -= rz * lat * grip;

        // Excess speed bleeds off over time, so releasing a boost or
        // braking never snaps the velocity.
        // Quadratic drag gives a natural terminal speed under the cap.
        let s = Math.hypot(this.velocity.x, this.velocity.z);
        if (s > 0.0001) {
            const drag = (SURF_DRAG * s * s + 0.55) * (this.airborne ? 0.45 : 1);
            const k = Math.max(0, s - drag * h) / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
            s = Math.hypot(this.velocity.x, this.velocity.z);
        }
        if (s > cap) {
            const bleed = (braking && !this.airborne ? 16 : 9) * h;
            const target = Math.max(cap, s - bleed);
            const k = target / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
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
    return cur + angleDelta(cur, target) * (1 - Math.exp(-rate * dt));
}
