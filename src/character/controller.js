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
 * Round 2 feel pass:
 *  - Breach arc rises fast, hangs near the peak, then falls with growing
 *    speed, so touchdown carries real weight.
 *  - Landing sets landingImpact and land01, dips the rig on a spring, and
 *    plants the grip while thrust recovers.
 *  - Space presses buffer for a short window, so a press just before
 *    touchdown chains into the next breach.
 *  - Boost, sprint and brake amounts ease in and out. Caps and thrust
 *    follow the eased amounts, so speed changes roll on and roll off.
 *  - Lean anticipates from steer input and follows lateral acceleration.
 *    Carve attacks faster than lean and releases slower, which gives the
 *    wake and worm body a loaded, heavy turn signal.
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
const BRAKE_THRUST = 13.0;
const SURF_DRAG = 0.0062; // quadratic term, plus a small constant below
const SURF_TURN = 2.0; // rad/s at full steer and low speed
const SLOPE_ASSIST = 12;

/** Breach arc tuning. Faster launches fly higher and stay up longer. */
const BREACH_MIN_TIME = 1.15;
const BREACH_MAX_TIME = 1.75;
const BREACH_MIN_HEIGHT = 3.2;
const BREACH_MAX_HEIGHT = 8.5;
const BREACH_COOLDOWN = 0.25;
const BREACH_BUFFER = 0.45; // seconds a Space press stays queued
const BREACH_PEAK_AT = 0.4; // arc fraction where the peak sits
const DIVE_RATE = 1.9; // S during a breach speeds the arc up toward this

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
        /** Current speed cap in m/s, eased with W, Shift and S. */
        this.topSpeed = SURF_MAX;
        /** 0..1 eased boost amount: half for W, half for Shift. */
        this.boost01 = 0;
        /** 0..1 eased W amount on its own. */
        this.boostW01 = 0;
        /** 0..1 eased Shift amount on its own. */
        this.sprint01 = 0;
        /** 0..1 eased brake amount while S is held. */
        this.brake01 = 0;
        /** 0..1 eased dive amount while S is held. Same value as brake01. */
        this.dive01 = 0;
        /** Signed smoothed steer, -1..1, right positive. */
        this.steer = 0;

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
        /** 0..1 height as a fraction of this arc peak. */
        this.air01 = 0;
        /** Vertical arc speed in m/s. Positive rising, negative falling. */
        this.breachVel = 0;
        /** 0..1 touchdown strength, set on the landing frame. */
        this.landingImpact = 0;
        /** Landing settle envelope. Jumps to landingImpact, then decays. */
        this.land01 = 0;
        this._breachTime = BREACH_MIN_TIME;
        this._breachPeak = BREACH_MIN_HEIGHT;
        this._breachCooldown = 0;
        this._breachBuffer = 0;
        this._breachHeldPrev = false;
        this._launch01 = 0;
        this._dip = 0; // metres the rig sinks after touchdown
        this._dipVel = 0;

        /**
         * 0 = not casting, 1 = fully in the bending stance. Written by the
         * spell system, read by the figure. It lives here because the figure
         * already reads the controller for everything else it poses from.
         */
        this.cast = 0;
        this.castAimX = 0;
        this.castAimY = 0;
        this.castAimZ = 1;

        /** Signed lean, -1..1 (right positive), from steer and lateral accel. */
        this.lean = 0;
        /** Signed carve amount for wake shaping. Positive = turning right. */
        this.carve = 0;
        /** 0..1 carve load: carve magnitude weighted by speed, for shaders. */
        this.carveLoad01 = 0;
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
        this._breachBuffer = Math.max(0, this._breachBuffer - h);
        this.land01 *= Math.exp(-3.4 * h);
        if (this.land01 < 0.001) this.land01 = 0;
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
        this._advanceDip(h);
        this.position.y = this._groundSmoothY + this.breachHeight - this._dip;
        this.velocity.y = h > 0 ? (this.position.y - prevY) / h : 0;

        // --------------------------------------------------------- bookkeeping
        this.speed = Math.hypot(this.velocity.x, this.velocity.z);
        this.speed01 = Scalar.Clamp(this.speed / SPRINT_BOOST_MAX, 0, 1);

        this.acceleration.x = (this.velocity.x - this.prevVelocity.x) / h;
        this.acceleration.z = (this.velocity.z - this.prevVelocity.z) / h;

        // Lean blends two signals. Steer input anticipates the turn, so the
        // rider and worm roll in as the carve starts. Lateral acceleration
        // confirms the load once the velocity actually swings.
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const latAcc = this.acceleration.x * rx + this.acceleration.z * rz;
        const speedK = Scalar.Clamp(this.speed / SURF_MAX, 0, 1);
        const leanWant = Scalar.Clamp(
            (latAcc / 30) * 0.55 + this.steer * (0.2 + 0.8 * speedK) * 0.42,
            -1,
            1
        ) * (0.35 + 0.65 * this.surf);
        // Roll in fast, settle back slower. A sign flip counts as attack,
        // so direction changes stay responsive.
        this.lean = dampAsym(this.lean, leanWant, 7.5, 4.2, h);
        this.carve = dampAsym(this.carve, leanWant, 11, 5.5, h);
        this.carveLoad01 = Math.abs(this.carve) * speedK;

        const streakBase = smooth01((this.speed - 10) / 20);
        this.streak01 = Scalar.Clamp(
            this.surf * streakBase * (0.78 + 0.22 * this.boost01) +
                0.18 * this.air01 * streakBase,
            0,
            1
        );

        // Legs hold the surf stance for the whole ride.
        this.stepping = false;
        this.footfall = false;
        this.gaitPhase = 0;
    }

    /**
     * Space breach with input buffering. A press queues for BREACH_BUFFER
     * seconds and fires as soon as the worm can launch, so pressing just
     * before touchdown chains cleanly. Holding Space launches once per
     * press, through edge detection on the held signal.
     */
    _readBreachInput(rig) {
        const held = input.breachPressed === true || input.breach === true;
        const pressed = held && !this._breachHeldPrev;
        this._breachHeldPrev = held;
        if (pressed) this._breachBuffer = BREACH_BUFFER;
        if (this._breachBuffer <= 0 || this.airborne || this._breachCooldown > 0) return;

        this._breachBuffer = 0;
        const launch01 = Scalar.Clamp(this.speed / SURF_MAX, 0, 1);
        this._launch01 = launch01;
        this.airborne = true;
        this.breach01 = 0;
        this.breachHeight = 0;
        this.air01 = 0;
        this._breachTime = BREACH_MIN_TIME + (BREACH_MAX_TIME - BREACH_MIN_TIME) * launch01;
        this._breachPeak = BREACH_MIN_HEIGHT + (BREACH_MAX_HEIGHT - BREACH_MIN_HEIGHT) * launch01;
        // Launch surge: the breach throws the worm forward as it leaves.
        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);
        const surge = 0.8 + 1.5 * launch01;
        this.velocity.x += fx * surge;
        this.velocity.z += fz * surge;
        if (rig && rig.addTrauma) rig.addTrauma(0.1 + 0.12 * launch01);
    }

    /** Advance the breach arc, land, and pulse for one frame. */
    _advanceBreach(h, rig) {
        if (!this.airborne) {
            this.breachHeight = 0;
            this.air01 = 0;
            this.breachVel = 0;
            return;
        }
        // Dive amount eases in, so S rolls the arc faster over a beat.
        // The falling half takes extra rate, which steepens touchdown.
        const fallK = this.breach01 > BREACH_PEAK_AT ? 1.25 : 1;
        const rate = 1 + (DIVE_RATE * fallK - 1) * this.dive01;
        this.breach01 += (h / this._breachTime) * rate;

        if (this.breach01 >= 1) {
            this.breach01 = 1;
            this.breachHeight = 0;
            this.air01 = 0;
            this.airborne = false;
            this.landedPulse = true;
            this._breachCooldown = BREACH_COOLDOWN;
            // Impact grows with arc height, launch speed and dive amount.
            const peak01 = (this._breachPeak - BREACH_MIN_HEIGHT) /
                (BREACH_MAX_HEIGHT - BREACH_MIN_HEIGHT);
            this.landingImpact = Scalar.Clamp(
                0.22 + 0.34 * peak01 + 0.18 * this._launch01 + 0.38 * this.dive01,
                0,
                1
            );
            this.land01 = this.landingImpact;
            this.breachVel = -(4 + 9 * this.landingImpact);
            // Landing scrubs speed in proportion to impact. A dived landing
            // at full speed pays the most, a gentle hop barely pays.
            const keep = 1 - (0.02 + 0.055 * this.landingImpact);
            this.velocity.x *= keep;
            this.velocity.z *= keep;
            // Kick the dip spring. The rig sinks, then springs back level.
            this._dipVel += 2.4 + 2.6 * this.landingImpact;
            if (rig && rig.addTrauma) {
                rig.addTrauma(0.16 + 0.3 * this.landingImpact);
            }
            return;
        }

        this.air01 = breachCurve(this.breach01);
        this.breachHeight = this._breachPeak * this.air01;
        this.breachVel = this._breachPeak * breachSlope(this.breach01) /
            this._breachTime * rate;
    }

    /** Landing dip spring: sink on touchdown, recover with a small lift. */
    _advanceDip(h) {
        const accel = -70 * this._dip - 9.5 * this._dipVel;
        this._dipVel += accel * h;
        this._dip += this._dipVel * h;
        this._dip = Scalar.Clamp(this._dip, -0.12, 0.5);
    }

    _surfStep(h, rig) {
        const boost = input.moveZ > 0;
        const braking = input.moveZ < 0;
        const sprint = input.sprint === true;

        // Eased pedal amounts. Boost builds over about a third of a second
        // and releases slower, so lifting off W glides. Brake bites fast
        // and releases over a beat. Caps and thrust read these amounts.
        this.boostW01 = dampAsym(this.boostW01, boost ? 1 : 0, 3.4, 1.1, h);
        this.sprint01 = dampAsym(this.sprint01, sprint ? 1 : 0, 2.8, 0.9, h);
        this.brake01 = dampAsym(this.brake01, braking ? 1 : 0, 5.0, 3.2, h);
        this.boost01 = 0.5 * this.boostW01 + 0.5 * this.sprint01;
        this.dive01 = this.brake01;

        // Steer from A/D plus mouse yaw drift. A giant worm turns slower at
        // full speed, and slower still while airborne. Steer input smooths
        // over a few frames so taps feather the carve.
        const steerRaw = Scalar.Clamp(
            input.moveX * 0.9 + angleDelta(this.facing, rig.yaw) * 1.15,
            -1,
            1
        );
        this.steer = expDamp(this.steer, steerRaw, 10, h);
        const speedK = Scalar.Clamp(this.speed / SURF_MAX, 0, 1);
        const turnRate =
            SURF_TURN *
            (1 - 0.4 * speedK * speedK) *
            (this.airborne ? 0.5 : 1);
        this.facing += this.steer * turnRate * h;

        // Camera shake from a loaded carve at speed, kept gentle.
        const load = Math.abs(this.steer) * speedK;
        if (load > 0.25 && rig.addTrauma) rig.addTrauma((load - 0.25) * 1.1 * h);

        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);

        // Slope: heading downhill adds speed, uphill scrubs it. The assist
        // fades at high speed so descents settle near the cap. Airborne
        // flight keeps its momentum and ignores the slope below.
        let slopeAssist = 0;
        if (!this.airborne) {
            this.terrain.normalAt(this.position.x, this.position.z, _n);
            slopeAssist = -(_n.x * fx + _n.z * fz) * SLOPE_ASSIST *
                (1 - 0.35 * speedK);
        }

        // Top speed cap from the eased pedal amounts. The cross term keeps
        // W plus Shift at SPRINT_BOOST_MAX. Brake pulls the cap down toward
        // BRAKE_MAX on the sand. In the air S is a dive, and the arc keeps
        // its speed.
        let cap = SURF_MAX +
            (BOOST_MAX - SURF_MAX) * this.boostW01 +
            (SPRINT_MAX - SURF_MAX) * this.sprint01 -
            1.0 * this.boostW01 * this.sprint01;
        if (!this.airborne) {
            cap += (BRAKE_MAX - cap) * this.brake01;
        }
        this.topSpeed = cap;

        let thrust = SURF_THRUST + slopeAssist +
            BOOST_THRUST * this.boostW01 +
            SPRINT_THRUST * this.sprint01;
        // Brake force scales with how far speed sits above the brake cruise.
        // Hard bite at full speed, gentle hold near BRAKE_MAX, so S settles
        // into a slow cruise and holds it. The worm keeps moving.
        if (!this.airborne && this.brake01 > 0.01) {
            const bite = Scalar.Clamp((this.speed - BRAKE_MAX + 2) / 10, 0.2, 1);
            thrust -= BRAKE_THRUST * this.brake01 * bite;
        }
        // Landing recovery: thrust comes back as land01 decays.
        thrust *= 1 - 0.45 * this.land01;
        if (this.airborne) {
            thrust *= 0.35;
            // A dived fall carries forward. Gravity through the arc reads
            // as a surge on the way down.
            if (this.breach01 > BREACH_PEAK_AT) thrust += 3.2 * this.dive01;
        }
        // Forward thrust tapers smoothly near the cap, so stacked boosts
        // settle at the cap instead of pushing past it.
        if (thrust > 0) {
            thrust *= smooth01((cap + 3 - this.speed) / 6);
        }

        this.velocity.x += fx * thrust * h;
        this.velocity.z += fz * thrust * h;

        // Lateral grip kills sideways velocity. Grip eases off at speed, so
        // a hard carve drifts a little, and firms up after landing while
        // the worm plants itself. Airborne grip stays weak on purpose.
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const lat = this.velocity.x * rx + this.velocity.z * rz;
        const gripRate = this.airborne
            ? 1.0
            : (10.5 - 3.5 * speedK) * (1 + 0.4 * this.land01);
        const grip = Math.min(1, gripRate * h);
        this.velocity.x -= rx * lat * grip;
        this.velocity.z -= rz * lat * grip;

        // Quadratic drag gives a natural terminal speed under the cap.
        // A loaded carve adds scrub drag, so turning hard at speed costs
        // speed and straightening out gives it back through thrust.
        let s = Math.hypot(this.velocity.x, this.velocity.z);
        if (s > 0.0001) {
            const carveScrub = Math.abs(this.steer) * s * 0.05 * speedK;
            const drag = ((SURF_DRAG * s * s + 0.55) *
                (this.airborne ? 0.45 : 1)) + carveScrub;
            const k = Math.max(0, s - drag * h) / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
            s = Math.hypot(this.velocity.x, this.velocity.z);
        }
        // Excess speed bleeds off over time, so releasing a boost or
        // braking never snaps the velocity. Bigger overshoot bleeds faster.
        if (s > cap) {
            const over = Scalar.Clamp((s - cap) / 8, 0, 1);
            const base = (this.brake01 > 0.5 && !this.airborne) ? 9 : 7;
            const bleed = (base + 9 * over) * h;
            const target = Math.max(cap, s - bleed);
            const k = target / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
    }
}

// ------------------------------------------------------------------ helpers

/**
 * Breach arc shape, 0..1 height over 0..1 progress. The rise covers the
 * first 40 percent with a fast launch that eases into the peak. The fall
 * starts gentle and steepens, so touchdown arrives with downward speed.
 */
function breachCurve(u) {
    if (u <= 0) return 0;
    if (u >= 1) return 0;
    if (u < BREACH_PEAK_AT) {
        const t = u / BREACH_PEAK_AT;
        return 1 - Math.pow(1 - t, 1.65);
    }
    const t = (u - BREACH_PEAK_AT) / (1 - BREACH_PEAK_AT);
    return 1 - Math.pow(t, 1.9);
}

/** Derivative of breachCurve with respect to arc progress. */
function breachSlope(u) {
    if (u <= 0 || u >= 1) return 0;
    if (u < BREACH_PEAK_AT) {
        const t = u / BREACH_PEAK_AT;
        return 1.65 * Math.pow(1 - t, 0.65) / BREACH_PEAK_AT;
    }
    const t = (u - BREACH_PEAK_AT) / (1 - BREACH_PEAK_AT);
    return -1.9 * Math.pow(t, 0.9) / (1 - BREACH_PEAK_AT);
}

/** Smoothstep clamped to 0..1. */
function smooth01(x) {
    const t = Scalar.Clamp(x, 0, 1);
    return t * t * (3 - 2 * t);
}

/**
 * Exponential damp with separate attack and release rates. Attack applies
 * while magnitude grows or the sign flips. Release applies while the
 * value settles back toward zero.
 */
function dampAsym(cur, target, attack, release, h) {
    const growing = Math.abs(target) > Math.abs(cur) ||
        (cur !== 0 && target !== 0 && Math.sign(cur) !== Math.sign(target));
    return expDamp(cur, target, growing ? attack : release, h);
}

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
