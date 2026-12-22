/**
 * Dual-kit Dune Ability & Spell System.
 *
 * Automatically switches between two distinct 5-ability kits (`1..5`) based on
 * `isRidingMode()` (`controller.emerge > 0.45`):
 *
 *   ON FOOT:
 *     1. SAND DASH     — wind-step lunge (+16.5 m/s) + golden crescent sand slash
 *     2. THUMPER       — hold to plant rhythmic seismic thumper; charges next Maker breach
 *     3. SPICE GEYSER  — molten spice blow under feet that vaults rider skyward
 *     4. GLASS SPIRES  — jagged arc of glowing amber desert-glass spires along aim
 *     5. KHAMSIN       — swirling desert dust-devil cyclone ahead of rider
 *
 *   RIDING THE MAKER:
 *     1. MAKER TURBO   — 3.0 s Leviathan overdrive + twin crescent sand arcs + plume blast
 *     2. DUNE JUMP     — heave the Maker skyward + colossal seismic slam crater on landing
 *     3. SEISMIC ROAR  — 28 m golden shockwave that shatters all destructibles in radius
 *     4. PRESCIENCE    — 5.5 s golden Spice Prescience aura + 24 m spice magnet harvest
 *     5. CORIOLIS      — raging 4.5 s Coriolis sandstorm vortex + blazing golden trail
 *
 * Reuses the existing WaterBody, CrystalField, SpellLights, DeformationField,
 * and SprayField pipelines — zero new shaders and zero per-frame allocations.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import { input } from "../core/input.js";
import { S } from "../core/settings.js";
import { expDamp } from "../core/camera.js";
import { SpellLights } from "./spellLights.js";
import { WaterBody } from "./waterBody.js";
import { CrystalField } from "./crystals.js";
import { Sweep } from "./sweep.js";
import { Ribbon } from "./ribbon.js";
import { Bloom } from "./bloom.js";
import { Crystallize } from "./crystallize.js";
import { Vortex } from "./vortex.js";
import { aimPoint, clamp01 } from "./bending.js";

export const ON_FOOT_ABILITIES = Object.freeze([
    Object.freeze({ key: 1, id: "sand_dash", name: "SAND DASH", cooldown: 2.0, hold: false }),
    Object.freeze({ key: 2, id: "thumper", name: "THUMPER", cooldown: 0.4, hold: true }),
    Object.freeze({ key: 3, id: "spice_geyser", name: "SPICE GEYSER", cooldown: 3.5, hold: false }),
    Object.freeze({ key: 4, id: "crystal_spire", name: "GLASS SPIRES", cooldown: 3.0, hold: false }),
    Object.freeze({ key: 5, id: "khamsin", name: "KHAMSIN", cooldown: 4.5, hold: false }),
]);

export const RIDING_ABILITIES = Object.freeze([
    Object.freeze({ key: 1, id: "maker_turbo", name: "MAKER TURBO", cooldown: 4.5, hold: false }),
    Object.freeze({ key: 2, id: "breach_jump", name: "DUNE JUMP", cooldown: 4.0, hold: false }),
    Object.freeze({ key: 3, id: "seismic_roar", name: "SEISMIC ROAR", cooldown: 5.5, hold: false }),
    Object.freeze({ key: 4, id: "prescience", name: "PRESCIENCE", cooldown: 7.0, hold: false }),
    Object.freeze({ key: 5, id: "coriolis", name: "CORIOLIS", cooldown: 6.5, hold: false }),
]);

const THUMPER_INTERVAL = 0.42;
const SEISMIC_ROAR_RADIUS = 28.0;
const PRESCIENCE_DURATION = 5.5;
const CORIOLIS_DURATION = 4.5;

/**
 * @typedef {{
 *   controller: import("../character/controller.js").CharacterController,
 *   figure: import("../character/figure.js").Figure|null,
 *   rig: import("../core/camera.js").CameraRig,
 *   terrain: import("../terrain/terrain.js").Terrain,
 *   deform: import("../terrain/deformation.js").DeformationField,
 *   spray: import("../vfx/particles.js").SprayField,
 *   water: WaterBody,
 *   crystals: CrystalField,
 *   lights: SpellLights,
 *   time: number,
 *   sprayScale: number,
 *   handPosition: (which:number, out:Float32Array, off:number) => void,
 * }} SpellContext
 */

const _aim = new Float32Array(3);

export class SpellSystem {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../character/controller.js").CharacterController} controller
     * @param {import("../character/figure.js").Figure|null} figure
     * @param {import("../core/camera.js").CameraRig} rig
     * @param {import("../vfx/particles.js").SprayField} spray
     */
    constructor(scene, sky, shadows, terrain, controller, figure, rig, spray) {
        this.lights = new SpellLights();
        this.water = new WaterBody(scene, sky, shadows, this.lights);
        this.crystals = new CrystalField(scene, sky, shadows, this.lights);

        /** @type {SpellContext} */
        this.ctx = {
            controller,
            figure: figure || null,
            rig,
            terrain,
            deform: terrain.deform,
            spray,
            water: this.water,
            crystals: this.crystals,
            lights: this.lights,
            time: 0,
            sprayScale: 1,
            handPosition: (which, out, off) => this._handPosition(which, out, off),
        };

        this.sweep = new Sweep(this.ctx);
        this.ribbon = new Ribbon(this.ctx);
        this.bloom = new Bloom(this.ctx);
        this.crystallize = new Crystallize(this.ctx);
        this.vortex = new Vortex(this.ctx);

        this.spells = [this.sweep, this.ribbon, this.bloom, this.crystallize, this.vortex];

        /** @type {import("@babylonjs/core/Materials/shaderMaterial").ShaderMaterial[]} */
        this._consumers = [];

        /** External hooks wired by main.js / SpiceGame. */
        this.audio = null;
        this.onFeat = null;
        this.onShockwave = null;
        this.extraLight = null;

        /** Aim direction, refreshed each frame from the rig. */
        this.aim = new Vector3(0, 0, 1);
        /** 0..1 eased: how far into a casting stance the figure should be. */
        this.castBlend = 0;
        this._lastCast = -99;
        this._time = 0;
        /** Console override for holding slot 2. */
        this.debugRibbon = false;

        // Per-mode cooldowns (seconds remaining, index 0..4 for keys 1..5).
        this._footCd = new Float32Array(5);
        this._rideCd = new Float32Array(5);
        this._footCastAt = new Float32Array(5).fill(-99);
        this._rideCastAt = new Float32Array(5).fill(-99);

        // On-foot Thumper hold state.
        this._thumperHeld = false;
        this._thumperPulseAcc = 0;
        this._thumperLight = 0;
        this._thumperRingStep = 0;
        this._thumperChargedFeat = false;

        // Riding Maker Turbo sustained state.
        this._turboTrailAcc = 0;
        this._turboSecondSweep = 0;

        // Riding Spice Prescience sustained state.
        this.prescienceTimer = 0;
        this.prescienceActive = false;
        this._prescienceMoteAcc = 0;

        // Riding Coriolis Tempest sustained state.
        this._coriolisTimer = 0;
        this._coriolisSprayAcc = 0;

        // Transient golden impact/cast light flash.
        this._flashTimer = 0;
        this._flashDur = 0.6;
        this._flashX = 0;
        this._flashY = 0;
        this._flashZ = 0;
        this._flashRad = 16;
        this._flashInt = 20;

        // Pre-allocated HUD state (zero per-frame allocations).
        this._hudState = {
            mode: "foot",
            riding: false,
            prescienceActive: false,
            prescienceTimer: 0,
            thumperCharge: 0,
            turboTimer: 0,
            slots: Array.from({ length: 5 }, (_, i) => ({
                key: i + 1,
                id: ON_FOOT_ABILITIES[i].id,
                name: ON_FOOT_ABILITIES[i].name,
                hold: ON_FOOT_ABILITIES[i].hold,
                cooldown: ON_FOOT_ABILITIES[i].cooldown,
                remaining: 0,
                ready: true,
                active: false,
                progress: 1,
            })),
        };

        // Hook controller landing callback for Dune Jump slam & Spice Geyser touchdown.
        if (controller) {
            const prevOnLand = controller.onLand;
            controller.onLand = (impactSpeed, wasRiding) => {
                this._onControllerLand(impactSpeed, wasRiding);
                if (typeof prevOnLand === "function") prevOnLand(impactSpeed, wasRiding);
            };
        }
    }

    /** True when the rider is mounted on the emerged Maker. */
    isRidingMode() {
        const em = this.ctx.controller.emerge;
        return Number.isFinite(em) && em > 0.45;
    }

    /**
     * Declare a material that reads `snowSpellLights`.
     * @param {...import("@babylonjs/core/Materials/shaderMaterial").ShaderMaterial} mats
     */
    addConsumers(...mats) {
        for (let i = 0; i < mats.length; i++) {
            if (mats[i]) this._consumers.push(mats[i]);
        }
    }

    /** Where a hand is, in world space. */
    _handPosition(which, out, off) {
        const fig = this.ctx.figure;
        if (fig && S.showCharacter !== false) {
            fig.handPosition(which, out, off);
            return;
        }
        const ch = this.ctx.controller;
        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        const side = which === 0 ? -0.28 : 0.28;
        out[off] = ch.position.x + fx * 0.35 + Math.cos(ch.facing) * side;
        out[off + 1] = ch.position.y + 1.25;
        out[off + 2] = ch.position.z + fz * 0.35 - Math.sin(ch.facing) * side;
    }

    /** Safe feat announcer. */
    _emitFeat(label, points) {
        if (typeof this.onFeat === "function") {
            this.onFeat(label, points);
        }
    }

    /** Trigger a transient warm golden desert spell light flash. */
    _triggerFlash(x, y, z, radius, intensity, duration) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
        this._flashX = x;
        this._flashY = y;
        this._flashZ = z;
        this._flashRad = radius;
        this._flashInt = intensity;
        this._flashDur = Math.max(0.05, duration);
        this._flashTimer = this._flashDur;
    }

    /** Stamp crater safely using DeformationField.stampCrater or fallback brush. */
    _stampCrater(x, z, radius, strength) {
        const f = this.ctx.deform;
        if (!f || !Number.isFinite(x) || !Number.isFinite(z)) return;
        if (typeof f.stampCrater === "function") {
            f.stampCrater(x, z, radius, strength);
        } else {
            f.brush(x, z, radius, 0.55 * strength, 0.42 * strength, Math.min(1, 0.85 * strength), 0, 0, 1.0, 1.0);
        }
    }

    /** Emit a radial burst of desert sand/spice grains. */
    _emitRadialBurst(x, y, z, count, rMin, rMax, outMin, outMax, upMin, upMax, clodChance = 0.25) {
        const sp = this.ctx.spray;
        if (!sp) return;
        const n = Math.min(360, (count * this.ctx.sprayScale) | 0);
        for (let k = 0; k < n; k++) {
            const a = Math.random() * Math.PI * 2;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const r = rMin + Math.sqrt(Math.random()) * (rMax - rMin);
            const out = outMin + Math.random() * (outMax - outMin);
            const up = upMin + Math.random() * (upMax - upMin);
            const clod = Math.random() < clodChance ? 1 : 0;
            sp.emit(
                x + ca * r,
                y + 0.08 + Math.random() * 0.45,
                z + sa * r,
                ca * out,
                up * (clod ? 0.78 : 1.0),
                sa * out,
                clod ? 0.028 + Math.random() * 0.036 : 0.065 + Math.random() * 0.11,
                clod ? 0.85 + Math.random() * 0.65 : 1.1 + Math.random() * 1.2,
                clod,
                clod ? 0.65 : 1.25 + Math.random() * 0.8
            );
        }
    }

    /**
     * @param {number} dt
     * @param {Vector3} cameraPos
     */
    update(dt, cameraPos) {
        const ctx = this.ctx;
        const ch = ctx.controller;
        const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;

        if (safeDt > 0) {
            this._time += safeDt;
            ctx.time = this._time;
            for (let i = 0; i < 5; i++) {
                if (this._footCd[i] > 0) this._footCd[i] = Math.max(0, this._footCd[i] - safeDt);
                if (this._rideCd[i] > 0) this._rideCd[i] = Math.max(0, this._rideCd[i] - safeDt);
            }
        }

        ctx.sprayScale = S.spellSpray;
        this.lights.scale = S.spellLight;

        // Aim comes off the rig rather than the character.
        this.aim.copyFrom(ctx.rig.forward);

        this.lights.begin();

        if (S.showSpells !== false) {
            this._dispatch();
            if (safeDt > 0) this._updateSustained(safeDt);
        } else {
            this._cancelAll();
        }

        for (let i = 0; i < this.spells.length; i++) this.spells[i].update(safeDt);

        this._emitAbilityLights();
        if (this.extraLight) this.extraLight(this.lights);

        // Casting stance eases in while channeling or shortly after casting.
        const casting =
            this.ribbon.active || this._thumperHeld || this._time - this._lastCast < 0.55 ? 1 : 0;
        if (safeDt > 0) {
            this.castBlend = expDamp(this.castBlend, casting, casting ? 7.0 : 3.2, safeDt);
        }
        ch.cast = this.castBlend;
        ch.castAimX = this.aim.x;
        ch.castAimY = this.aim.y;
        ch.castAimZ = this.aim.z;

        for (let i = 0; i < this._consumers.length; i++) {
            this.lights.apply(this._consumers[i]);
        }

        this.water.update(safeDt, cameraPos);
        this.crystals.update(safeDt, cameraPos);
    }

    _dispatch() {
        const riding = this.isRidingMode();
        if (!riding) {
            this._setThumperHold(input.spellHeld2 || this.debugRibbon);
        } else if (this._thumperHeld) {
            this._setThumperHold(false);
        }

        const key = input.spellPressed;
        if (key) {
            if (!riding && key === 2) {
                // Handled continuously by _setThumperHold above.
                return;
            }
            this.cast(key);
        }
    }

    /** Update sustained ability timers, trails, and periodic pulses. */
    _updateSustained(dt) {
        const ctx = this.ctx;
        const ch = ctx.controller;
        const sp = ctx.spray;
        const px = ch.position.x;
        const py = ch.position.y;
        const pz = ch.position.z;
        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        const rx = Math.cos(ch.facing);
        const rz = -Math.sin(ch.facing);

        // 1. Thumper hold rhythmic pulse every 0.42 s
        if (this._thumperLight > 0) {
            this._thumperLight = Math.max(0, this._thumperLight - dt / 0.38);
        }
        if (this._thumperHeld) {
            this._thumperPulseAcc += dt;
            if (this._thumperPulseAcc >= THUMPER_INTERVAL) {
                this._thumperPulseAcc -= THUMPER_INTERVAL;
                this._pulseThumper();
            }
            this._lastCast = this._time;
        }

        // 2. Maker Turbo overdrive: twin crescent follow-up + blasting sand plume trail
        if (this._turboSecondSweep > 0) {
            this._turboSecondSweep -= dt;
            if (this._turboSecondSweep <= 0) {
                this._turboSecondSweep = 0;
                if (this.isRidingMode()) {
                    const ang = ch.facing + 0.14;
                    this.sweep.trigger(Math.sin(ang), Math.cos(ang));
                    ctx.rig.addTrauma(0.18);
                }
            }
        }
        if (ch.wormTurboTimer > 0 && sp) {
            this._turboTrailAcc += dt * 180 * ctx.sprayScale;
            let n = this._turboTrailAcc | 0;
            if (n > 0) {
                this._turboTrailAcc -= n;
                if (n > 45) n = 45;
                const gy = ch.groundY;
                for (let k = 0; k < n; k++) {
                    const side = (k & 1) === 0 ? -1 : 1;
                    const along = -3.0 + Math.random() * 8.0;
                    const spread = (1.8 + Math.random() * 1.4) * side;
                    sp.emit(
                        px + fx * along + rx * spread,
                        gy + 0.35 + Math.random() * 1.1,
                        pz + fz * along + rz * spread,
                        rx * side * (3.5 + Math.random() * 5.0) - fx * (2.5 + Math.random() * 4.0),
                        2.8 + Math.random() * 4.6,
                        rz * side * (3.5 + Math.random() * 5.0) - fz * (2.5 + Math.random() * 4.0),
                        0.065 + Math.random() * 0.095,
                        0.65 + Math.random() * 0.65,
                        Math.random() < 0.25 ? 1 : 0,
                        1.15
                    );
                }
            }
        }

        // 3. Spice Prescience timer + golden shimmer motes
        if (this.prescienceTimer > 0) {
            this.prescienceTimer = Math.max(0, this.prescienceTimer - dt);
            this.prescienceActive = this.prescienceTimer > 0;
            if (this.prescienceActive && sp) {
                this._prescienceMoteAcc += dt * 65 * ctx.sprayScale;
                let n = this._prescienceMoteAcc | 0;
                if (n > 0) {
                    this._prescienceMoteAcc -= n;
                    if (n > 20) n = 20;
                    for (let k = 0; k < n; k++) {
                        const a = Math.random() * Math.PI * 2;
                        const r = 0.8 + Math.random() * 4.2;
                        sp.emit(
                            px + Math.cos(a) * r,
                            py + 0.2 + Math.random() * 1.8,
                            pz + Math.sin(a) * r,
                            Math.cos(a) * 0.6 + ch.velocity.x * 0.35,
                            1.4 + Math.random() * 2.2,
                            Math.sin(a) * 0.6 + ch.velocity.z * 0.35,
                            0.025 + Math.random() * 0.045,
                            0.75 + Math.random() * 0.65,
                            0,
                            2.4
                        );
                    }
                }
            }
        } else {
            this.prescienceActive = false;
        }

        // 4. Coriolis Tempest: 4.5 s raging swirling sandstorm trail ahead of the Maker
        if (this._coriolisTimer > 0) {
            this._coriolisTimer = Math.max(0, this._coriolisTimer - dt);
            const env = clamp01(this._coriolisTimer / 0.8);
            const cx = px + fx * 7.5;
            const cz = pz + fz * 7.5;
            const cy = ctx.terrain.heightAt(cx, cz);

            if (sp && env > 0.02) {
                this._coriolisSprayAcc += dt * 320 * ctx.sprayScale * env;
                let n = this._coriolisSprayAcc | 0;
                if (n > 0) {
                    this._coriolisSprayAcc -= n;
                    if (n > 65) n = 65;
                    for (let k = 0; k < n; k++) {
                        const ang = Math.random() * Math.PI * 2;
                        const cs = Math.cos(ang);
                        const sn = Math.sin(ang);
                        const h = Math.random();
                        const rad = 1.6 + (1 - h) * 4.2;
                        const tanSpd = 9.0 + Math.random() * 6.5;
                        sp.emit(
                            cx + cs * rad,
                            cy + 0.2 + h * 7.5,
                            cz + sn * rad,
                            -sn * tanSpd + ch.velocity.x * 0.4,
                            2.8 + Math.random() * 5.2,
                            cs * tanSpd + ch.velocity.z * 0.4,
                            0.055 + Math.random() * 0.11,
                            0.55 + Math.random() * 0.55,
                            Math.random() < 0.18 ? 1 : 0,
                            0.95
                        );
                    }
                }
            }
        }

        // 5. Transient golden cast/impact flash decay
        if (this._flashTimer > 0) {
            this._flashTimer = Math.max(0, this._flashTimer - dt);
        }
    }

    /** Declare dynamic ability lights into the shared 4-slot SpellLights pool. */
    _emitAbilityLights() {
        const ch = this.ctx.controller;
        const px = ch.position.x;
        const py = ch.position.y;
        const pz = ch.position.z;

        // Blazing flash (Seismic Roar / Dune Slam / Spice Geyser / Glass Spires)
        if (this._flashTimer > 0) {
            const k = clamp01(this._flashTimer / this._flashDur);
            this.lights.add(
                this._flashX, this._flashY, this._flashZ,
                this._flashRad, 1.0, 0.52, 0.12, this._flashInt * k * k
            );
        }

        // Rhythmic Thumper golden pulse around rider
        if (this._thumperLight > 0.01) {
            const k = this._thumperLight * this._thumperLight;
            this.lights.add(
                px, py + 0.9, pz,
                14.0, 1.0, 0.58, 0.14, 18.0 * k
            );
        }

        // Spice Prescience warm golden radiance around rider & worm
        if (this.prescienceActive) {
            const fade = clamp01(this.prescienceTimer / 0.8);
            const shimmer = 0.85 + 0.15 * Math.sin(this._time * 6.5);
            this.lights.add(
                px, py + 1.8, pz,
                20.0, 1.0, 0.68, 0.20, 16.0 * fade * shimmer
            );
        }

        // Coriolis Tempest glowing golden storm light ahead of the Maker
        if (this._coriolisTimer > 0) {
            const fade = clamp01(this._coriolisTimer / 0.85);
            const fx = Math.sin(ch.facing);
            const fz = Math.cos(ch.facing);
            const tx = px + fx * 7.5;
            const tz = pz + fz * 7.5;
            const ty = this.ctx.terrain.heightAt(tx, tz);
            this.lights.add(
                tx, ty + 3.2, tz,
                22.0, 1.0, 0.54, 0.14, 19.0 * fade
            );
        }

        // Maker Turbo golden overdrive glow
        if (ch.wormTurboTimer > 0) {
            const fade = clamp01(ch.wormTurboTimer / 0.6);
            this.lights.add(
                px, py + 1.2, pz,
                15.0, 1.0, 0.50, 0.10, 13.0 * fade
            );
        }
    }

    /**
     * Fire one ability, by key (1..5), routed to the active On-Foot or Riding kit.
     * Returns true if triggered, false if invalid or on cooldown.
     *
     * @param {number} key 1..5
     */
    cast(key) {
        if (!Number.isInteger(key) || key < 1 || key > 5) return false;
        const riding = this.isRidingMode();
        const idx = key - 1;
        const kit = riding ? RIDING_ABILITIES : ON_FOOT_ABILITIES;
        const cds = riding ? this._rideCd : this._footCd;

        if (cds[idx] > 0) return false;

        this._lastCast = this._time;
        if (riding) {
            this._rideCastAt[idx] = this._time;
            cds[idx] = kit[idx].cooldown;
            this._castRiding(key);
        } else {
            this._footCastAt[idx] = this._time;
            cds[idx] = kit[idx].cooldown;
            this._castOnFoot(key);
        }
        return true;
    }

    // ========================================================= ON-FOOT KIT

    _castOnFoot(key) {
        const ctx = this.ctx;
        const ch = ctx.controller;
        const rig = ctx.rig;
        const px = ch.position.x;
        const py = ch.position.y;
        const pz = ch.position.z;
        const fl = Math.hypot(this.aim.x, this.aim.z) || 1;
        const fx = this.aim.x / fl;
        const fz = this.aim.z / fl;

        if (key === 1) {
            // 1. SAND DASH — wind-step lunge (+16.5 m/s) + golden crescent slash
            ch.applyDash(fx, fz, 16.5);
            this.sweep.trigger(fx, fz);
            this._emitRadialBurst(px, ch.groundY + 0.25, pz, 90, 0.2, 1.3, 2.5, 6.5, 1.2, 3.8, 0.2);
            this._triggerFlash(px + fx * 1.5, py + 0.9, pz + fz * 1.5, 11.0, 14.0, 0.35);
            rig.addTrauma(0.18);
            this.audio?.ability?.(1);
            this._emitFeat("SAND DASH", 75);
            return;
        }

        if (key === 2) {
            // 2. THUMPER (single console/edge trigger)
            this._pulseThumper();
            return;
        }

        if (key === 3) {
            // 3. SPICE GEYSER — molten spice blow right under feet launching rider skyward!
            const gy = ch.groundY;
            this.bloom.trigger(px, gy, pz);
            this._stampCrater(px, pz, 1.65, 1.15);
            this._emitRadialBurst(px, gy + 0.1, pz, 170, 0.25, 1.8, 2.2, 7.2, 5.5, 13.5, 0.28);
            this._triggerFlash(px, gy + 1.2, pz, 15.0, 22.0, 0.65);
            rig.addTrauma(0.28);
            ch.launchAir(13.5);
            this.audio?.ability?.(3);
            this._emitFeat("SPICE VAULT!", 120);
            return;
        }

        if (key === 4) {
            // 4. GLASS SPIRES — jagged arc of glowing amber desert-glass spires along aim line
            const eye = rig.camera.position;
            aimPoint(
                _aim, ctx.terrain,
                eye.x, eye.y, eye.z,
                this.aim.x, this.aim.y, this.aim.z,
                22, 12
            );
            this.crystallize.trigger(_aim[0], _aim[1], _aim[2]);

            // Extra jagged arc of glowing amber desert-glass spires leading along aim
            const dx = _aim[0] - px;
            const dz = _aim[2] - pz;
            const dist = Math.hypot(dx, dz) || 1;
            const adx = dx / dist;
            const adz = dz / dist;
            const arx = adz;
            const arz = -adx;
            for (let i = 0; i < 7; i++) {
                const u = (i + 1) / 8;
                const curve = Math.sin(u * Math.PI) * 1.35 * ((i & 1) === 0 ? 1 : -1);
                const sx = px + adx * (2.5 + u * Math.min(dist, 14)) + arx * curve;
                const sz = pz + adz * (2.5 + u * Math.min(dist, 14)) + arz * curve;
                const sy = ctx.terrain.heightAt(sx, sz) - 0.08;
                const h = 1.25 + u * 1.1 + Math.random() * 0.45;
                const rad = 0.14 + u * 0.08;
                ctx.crystals.plant(
                    sx, sy, sz,
                    adx * 0.28 + (Math.random() - 0.5) * 0.25,
                    1.0,
                    adz * 0.28 + (Math.random() - 0.5) * 0.25,
                    h, rad,
                    0.35 + i * 0.06,
                    24 + Math.random() * 6
                );
                ctx.deform.brush(sx, sz, 0.42, 0.08, 0.14, 0.6, 0.9, Math.atan2(adz, adx), 1.3, 1.0);
            }

            this._emitRadialBurst(_aim[0], _aim[1] + 0.15, _aim[2], 80, 0.3, 2.2, 1.5, 4.5, 2.0, 5.5, 0.3);
            this._triggerFlash(_aim[0], _aim[1] + 1.3, _aim[2], 13.0, 17.0, 0.55);
            rig.addTrauma(0.14);
            this.audio?.ability?.(4);
            this._emitFeat("GLASS SPIRES", 100);
            return;
        }

        if (key === 5) {
            // 5. KHAMSIN — towering swirling desert dust-devil cyclone ahead of you
            this.vortex.trigger();
            const vx = px + fx * 4.5;
            const vz = pz + fz * 4.5;
            const vy = ctx.terrain.heightAt(vx, vz);
            const sp = ctx.spray;
            if (sp) {
                const n = (150 * ctx.sprayScale) | 0;
                for (let k = 0; k < n; k++) {
                    const a = Math.random() * Math.PI * 2;
                    const cs = Math.cos(a);
                    const sn = Math.sin(a);
                    const r = 0.9 + Math.random() * 2.6;
                    const spd = 6.5 + Math.random() * 4.5;
                    sp.emit(
                        vx + cs * r,
                        vy + 0.15 + Math.random() * 3.5,
                        vz + sn * r,
                        -sn * spd,
                        2.5 + Math.random() * 5.0,
                        cs * spd,
                        0.048 + Math.random() * 0.085,
                        0.75 + Math.random() * 0.75,
                        0,
                        1.0
                    );
                }
            }
            this._triggerFlash(vx, vy + 2.2, vz, 14.0, 14.0, 0.65);
            rig.addTrauma(0.18);
            this.audio?.ability?.(5);
            this._emitFeat("KHAMSIN VORTEX", 150);
        }
    }

    /** Manage On-Foot Thumper hold state. */
    _setThumperHold(held) {
        if (held) {
            if (!this._thumperHeld) {
                if (this._footCd[1] > 0) return;
                this._thumperHeld = true;
                this._thumperPulseAcc = 0;
                this._thumperRingStep = 0;
                this._thumperChargedFeat = this.ctx.controller.thumperCharge >= 0.99;
                this._footCastAt[1] = this._time;
                this._lastCast = this._time;
                this._pulseThumper();
            }
        } else if (this._thumperHeld) {
            this._thumperHeld = false;
            this._footCd[1] = ON_FOOT_ABILITIES[1].cooldown;
        }
    }

    /** Emit one seismic Thumper beat: concentric deformation rings, golden light, spray, audio, charge. */
    _pulseThumper() {
        const ctx = this.ctx;
        const ch = ctx.controller;
        const px = ch.position.x;
        const pz = ch.position.z;
        const gy = ch.groundY;

        const step = this._thumperRingStep++;
        const ringR = 1.5 + (step % 3) * 1.15;

        // Central thumper stake impact
        ctx.deform.brush(px, pz, 0.48, 0.24, 0.20, 0.9, 0.15, 0, 1.0, 1.0);

        // Expanding concentric seismic ring in the sand
        const segs = 8;
        const rot = step * 0.39;
        for (let i = 0; i < segs; i++) {
            const a = (i / segs) * Math.PI * 2 + rot;
            const cx = px + Math.cos(a) * ringR;
            const cz = pz + Math.sin(a) * ringR;
            ctx.deform.brush(
                cx, cz,
                0.36,
                0.14,
                0.22,
                0.55,
                0.08,
                a + Math.PI * 0.5,
                2.1,
                0.9
            );
        }

        // Sand ring spray
        this._emitRadialBurst(px, gy + 0.08, pz, 56, ringR * 0.7, ringR * 1.05, 1.8, 4.2, 1.6, 4.0, 0.22);

        // Blazing golden spice light pulse & rhythmic camera thump
        this._thumperLight = 1.0;
        ctx.rig.addTrauma(0.09);
        this.audio?.thumper?.();

        // Charge controller.thumperCharge up to 1.0 to supercharge next worm breach
        const prev = ch.thumperCharge;
        ch.thumperCharge = Math.min(1.0, prev + 0.25);
        if (ch.thumperCharge >= 0.999 && !this._thumperChargedFeat) {
            this._thumperChargedFeat = true;
            this._emitFeat("THUMPER CHARGED!", 50);
        }
    }

    // ========================================================== RIDING KIT

    _castRiding(key) {
        const ctx = this.ctx;
        const ch = ctx.controller;
        const rig = ctx.rig;
        const px = ch.position.x;
        const py = ch.position.y;
        const pz = ch.position.z;
        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        const rx = Math.cos(ch.facing);
        const rz = -Math.sin(ch.facing);

        if (key === 1) {
            // 1. MAKER TURBO — 3.0 s overdrive + twin crescent sand arcs + blasting plumes
            ch.wormTurboTimer = 3.0;
            const angL = ch.facing - 0.14;
            this.sweep.trigger(Math.sin(angL), Math.cos(angL));
            this._turboSecondSweep = 0.95;
            this._emitRadialBurst(px + fx * 3.0, ch.groundY + 0.4, pz + fz * 3.0, 165, 1.2, 4.2, 4.5, 11.0, 3.0, 7.5, 0.28);
            this._triggerFlash(px + fx * 4.0, py + 1.4, pz + fz * 4.0, 18.0, 22.0, 0.55);
            rig.addTrauma(0.32);
            this.audio?.ability?.(1);
            this.audio?.breach?.();
            this._emitFeat("MAKER TURBO!", 150);
            return;
        }

        if (key === 2) {
            // 2. DUNE JUMP — heave the Maker skyward; colossal slam triggers on landing
            ch.launchAir(11.5);
            this._stampCrater(px, pz, 2.6, 1.35);
            this._emitRadialBurst(px, ch.groundY + 0.2, pz, 220, 0.8, 3.6, 3.8, 10.5, 5.0, 12.5, 0.30);
            this._triggerFlash(px, ch.groundY + 1.8, pz, 18.0, 22.0, 0.55);
            rig.addTrauma(0.30);
            this.audio?.breach?.();
            return;
        }

        if (key === 3) {
            // 3. SEISMIC ROAR — 28 m golden shockwave shattering all destructibles in range
            const tx = px + fx * 10.0;
            const tz = pz + fz * 10.0;
            const ty = ctx.terrain.heightAt(tx, tz);
            this.bloom.trigger(tx, ty, tz);
            this._stampCrater(tx, tz, 3.8, 1.6);
            this._stampCrater(px, pz, 2.5, 1.2);

            // Outer seismic shock ring in the dunes
            for (let i = 0; i < 10; i++) {
                const a = (i / 10) * Math.PI * 2;
                ctx.deform.brush(
                    px + Math.cos(a) * 6.5,
                    pz + Math.sin(a) * 6.5,
                    0.85, 0.26, 0.36, 0.8, 0.12, a + Math.PI * 0.5, 2.2, 1.0
                );
            }

            this._emitRadialBurst(tx, ty + 0.3, tz, 250, 0.8, 6.0, 6.0, 16.0, 4.5, 13.0, 0.32);
            this._triggerFlash(tx, ty + 2.5, tz, 28.0, 34.0, 0.90);
            rig.addTrauma(0.48);
            this.audio?.ability?.(3);
            this.audio?.impact?.("monolith", 1.3);

            let smashed = 0;
            if (typeof this.onShockwave === "function") {
                const res = this.onShockwave(px, pz, SEISMIC_ROAR_RADIUS);
                if (Number.isFinite(res) && res > 0) smashed = res | 0;
            }
            this._emitFeat("SEISMIC SHATTER!", 250 + smashed * 100);
            return;
        }

        if (key === 4) {
            // 4. PRESCIENCE — 5.5 s golden Spice Prescience aura + flanking crystal flares + 24 m spice magnet
            this.prescienceTimer = PRESCIENCE_DURATION;
            this.prescienceActive = true;

            // Flanking crystal aura cluster on right flank + mirrored spires on left flank
            const cxR = px + rx * 4.5 + fx * 4.0;
            const czR = pz + rz * 4.5 + fz * 4.0;
            const cyR = ctx.terrain.heightAt(cxR, czR);
            this.crystallize.trigger(cxR, cyR, czR);

            for (let i = 0; i < 8; i++) {
                const side = (i & 1) === 0 ? -1 : 1;
                const along = -1.5 + i * 1.4;
                const lat = (3.6 + Math.random() * 1.8) * side;
                const sx = px + fx * along + rx * lat;
                const sz = pz + fz * along + rz * lat;
                const sy = ctx.terrain.heightAt(sx, sz) - 0.08;
                ctx.crystals.plant(
                    sx, sy, sz,
                    rx * side * 0.32, 1.0, rz * side * 0.32,
                    1.6 + Math.random() * 0.9,
                    0.16 + Math.random() * 0.08,
                    0.35 + i * 0.05,
                    18 + Math.random() * 6
                );
            }

            this._emitRadialBurst(px, py + 0.4, pz, 95, 1.2, 4.5, 1.8, 5.0, 2.5, 6.0, 0.12);
            this._triggerFlash(px, py + 2.0, pz, 22.0, 24.0, 0.70);
            rig.addTrauma(0.14);
            this.audio?.ability?.(4);
            this._emitFeat("SPICE PRESCIENCE", 125);
            return;
        }

        if (key === 5) {
            // 5. CORIOLIS — raging 4.5 s Coriolis sandstorm vortex ahead of the Maker
            this.vortex.trigger();
            this._coriolisTimer = CORIOLIS_DURATION;
            const tx = px + fx * 7.5;
            const tz = pz + fz * 7.5;
            const ty = ctx.terrain.heightAt(tx, tz);
            this._emitRadialBurst(tx, ty + 0.5, tz, 180, 1.0, 5.2, 5.0, 12.5, 4.0, 11.0, 0.22);
            this._triggerFlash(tx, ty + 3.0, tz, 24.0, 24.0, 0.80);
            rig.addTrauma(0.28);
            this.audio?.ability?.(5);
            this._emitFeat("CORIOLIS TEMPEST", 200);
        }
    }

    /** Called by CharacterController when landing from a significant air-time (> 0.35 s). */
    _onControllerLand(impactSpeed, wasRiding) {
        const ctx = this.ctx;
        const ch = ctx.controller;
        const px = ch.position.x;
        const pz = ch.position.z;
        const gy = ch.groundY;
        const spd = Number.isFinite(impactSpeed) ? impactSpeed : 10;

        if (wasRiding) {
            // Colossal Maker Dune Slam!
            this._stampCrater(px, pz, 4.2, 1.8);
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2 + 0.25;
                ctx.deform.brush(
                    px + Math.cos(a) * 4.8,
                    pz + Math.sin(a) * 4.8,
                    0.95, 0.24, 0.38, 0.75, 0.1, a + Math.PI * 0.5, 2.0, 1.0
                );
            }
            this._emitRadialBurst(px, gy + 0.2, pz, 260, 0.8, 4.5, 5.5, 14.5, 4.0, 11.5, 0.34);
            this._triggerFlash(px, gy + 1.8, pz, 22.0, 28.0, 0.75);
            ctx.rig.addTrauma(Math.min(0.55, 0.32 + spd * 0.014));
            this.audio?.impact?.("monolith", 1.4);
            this._emitFeat("DUNE SLAM!", 200);
        } else {
            // On-Foot Spice Vault touchdown
            this._stampCrater(px, pz, 0.9, 0.65);
            this._emitRadialBurst(px, gy + 0.08, pz, 70, 0.2, 1.2, 1.8, 4.6, 1.2, 3.6, 0.22);
            ctx.rig.addTrauma(0.12);
            this.audio?.thumper?.();
        }
    }

    /** Snapshot of the active kit, cooldowns, and ability states (zero per-frame allocs). */
    getAbilityHUDState() {
        const riding = this.isRidingMode();
        const kit = riding ? RIDING_ABILITIES : ON_FOOT_ABILITIES;
        const cds = riding ? this._rideCd : this._footCd;
        const castAt = riding ? this._rideCastAt : this._footCastAt;
        const ch = this.ctx.controller;

        const out = this._hudState;
        out.mode = riding ? "riding" : "foot";
        out.riding = riding;
        out.prescienceActive = this.prescienceActive;
        out.prescienceTimer = this.prescienceTimer;
        out.thumperCharge = Number.isFinite(ch.thumperCharge) ? ch.thumperCharge : 0;
        out.turboTimer = Number.isFinite(ch.wormTurboTimer) ? ch.wormTurboTimer : 0;

        for (let i = 0; i < 5; i++) {
            const ab = kit[i];
            const rem = cds[i];
            const slot = out.slots[i];
            slot.key = ab.key;
            slot.id = ab.id;
            slot.name = ab.name;
            slot.hold = ab.hold;
            slot.cooldown = ab.cooldown;
            slot.remaining = rem;
            slot.ready = rem <= 0.001;
            slot.progress = ab.cooldown > 0 ? clamp01(1 - rem / ab.cooldown) : 1;

            let active = (this._time - castAt[i]) < 0.38;
            if (!riding && i === 1) active = this._thumperHeld;
            else if (!riding && i === 4) active = this.vortex.active;
            else if (riding && i === 0) active = ch.wormTurboTimer > 0;
            else if (riding && i === 1) active = ch.inAir;
            else if (riding && i === 3) active = this.prescienceActive;
            else if (riding && i === 4) active = this._coriolisTimer > 0 || this.vortex.active;
            slot.active = active;
        }

        return out;
    }

    /** Backwards-compatible console helper for holding slot 2. @param {boolean} held */
    holdRibbon(held) {
        if (!this.isRidingMode()) {
            this._setThumperHold(!!held);
            return;
        }
        if (held) {
            if (!this.ribbon.held) {
                this.ribbon.trigger();
                this._lastCast = this._time;
            }
        } else if (this.ribbon.held) {
            this.ribbon.release();
        }
    }

    /** Reset all cooldowns, sustained buffs, and active spells cleanly on restart. */
    reset() {
        this._cancelAll();
        this._footCd.fill(0);
        this._rideCd.fill(0);
        this._footCastAt.fill(-99);
        this._rideCastAt.fill(-99);
        this._thumperHeld = false;
        this._thumperPulseAcc = 0;
        this._thumperLight = 0;
        this._thumperRingStep = 0;
        this._thumperChargedFeat = false;
        this._turboTrailAcc = 0;
        this._turboSecondSweep = 0;
        this.prescienceTimer = 0;
        this.prescienceActive = false;
        this._prescienceMoteAcc = 0;
        this._coriolisTimer = 0;
        this._coriolisSprayAcc = 0;
        this._flashTimer = 0;
        this.castBlend = 0;
        this._lastCast = -99;
        if (this.ctx.controller) {
            this.ctx.controller.cast = 0;
            this.ctx.controller.wormTurboTimer = 0;
            this.ctx.controller.thumperCharge = 0;
        }
    }

    _cancelAll() {
        this._thumperHeld = false;
        for (let i = 0; i < this.spells.length; i++) this.spells[i].cancel();
    }

    /** Live spell/ability count, for the overlay. */
    get activeCount() {
        let n = 0;
        for (let i = 0; i < this.spells.length; i++) if (this.spells[i].active) n++;
        if (this._thumperHeld) n++;
        if (this.prescienceActive) n++;
        if (this._coriolisTimer > 0) n++;
        if (this.ctx.controller && this.ctx.controller.wormTurboTimer > 0) n++;
        return n;
    }

    /**
     * Register the crystal formations with the depth prepass.
     * @param {import("../render/depthPass.js").DepthPass} depth
     */
    registerPrepass(depth) {
        this.crystals.registerPrepass(depth);
    }

    get triangles() {
        return this.water.triangles + this.crystals.triangles;
    }

    /** Compile every spell pipeline behind the loading screen. */
    async warmUp(x, y, z) {
        await this.water.warmUp(x, y, z);
        await this.crystals.warmUp(x, y, z);
    }

    /** Clear the warm-up geometry after the warm-up frames draw it. */
    finishWarmUp() {
        this.water.finishWarmUp();
        this.crystals.finishWarmUp();
    }

    dispose() {
        this.water.dispose();
        this.crystals.dispose();
    }
}
