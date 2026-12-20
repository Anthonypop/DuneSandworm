/**
 * Spell 4: Crystal Shards.
 *
 * Amber crystal snaps up out of the dune at the aim point, and the patch it
 * grew from stays spice stained long after the shards have gone.
 *
 * Two mechanisms, and the split matters:
 *
 *   the formation   geometry, in `crystals.js`. It grows over about a second
 *                   and a half, stands for half a minute, and sinks back
 *                   into the dune. This is the thing the player looks at.
 *   the stain       the glazed channel of the terrain state buffer, which
 *                   decays on a fifteen-minute constant. This is the thing
 *                   that satisfies "permanently altering the surface": a
 *                   packed, spice stained patch stays visible from across
 *                   the field long after the shards crumble away.
 *
 * The shards are planted along a short *spiral*. A random scatter reads as
 * scattered. A spiral with the shards getting shorter as they go out reads
 * as something that grew from a centre, which is what it is.
 */

import { clamp01, smooth01 } from "./bending.js";

/** Seconds the whole cast takes to finish planting. */
const PLANT_TIME = 0.85;
/** Crystals in one formation. */
const COUNT = 34;
/** Seconds the formation stands at full size before sinking back. */
const STAND = 34;

export class Crystallize {
    /** @param {import("./spellSystem.js").SpellContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.active = false;
        this.t = 0;
        this.x = 0;
        this.y = 0;
        this.z = 0;
        this._planted = 0;
        this._seed = 0;
        this._flash = 0;
    }

    /** @param {number} x @param {number} y @param {number} z ground target */
    trigger(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.t = 0;
        this._planted = 0;
        this._seed = Math.random() * 1000;
        this._flash = 0;
        this.active = true;

        // The spice stain goes down immediately, under where the formation will be, so
        // the ground has already changed material by the time the first shard is
        // tall enough to see. Doing it as the crystals land instead leaves a
        // beat where amber is standing on ordinary sand.
        const f = this.ctx.deform;
        f.brush(x, z, 1.55, 0.10, 0.16, 0.85, 1.0, Math.random() * Math.PI, 1.2, 0.85);
        for (let i = 0; i < 3; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = 1.1 + Math.random() * 1.3;
            f.brush(
                x + Math.cos(a) * d, z + Math.sin(a) * d,
                0.55 + Math.random() * 0.5,
                0.04, 0.10, 0.5, 0.75, a, 1.5, 1.0
            );
        }
    }

    /** @param {number} dt */
    update(dt) {
        if (!this.active) return;
        const ctx = this.ctx;
        this.t += dt;

        // ---- planting ------------------------------------------------------
        // Spread over most of a second rather than all at once, so the formation
        // grows outward from the centre instead of appearing on one frame.
        const want = Math.min(COUNT, Math.ceil((this.t / PLANT_TIME) * COUNT));
        while (this._planted < want) {
            this._plantOne(this._planted);
            this._planted++;
            // Each shard breaking the surface kicks the light. Thirty four
            // small kicks over the planting window read as the ground
            // sparking where crystal comes through.
            this._flash = Math.min(1, this._flash + 0.55);
        }
        this._flash *= Math.exp(-dt * 7.0);

        // ---- light ---------------------------------------------------------
        // Bright spice orange while it is forming, then a low ember that lasts as
        // long as the formation does. Amber glows faintly, and the sand around a
        // cluster of refracting shards under a low sun genuinely does pick up
        // caustic light, and a small amount of it here is what stops the
        // formation looking like it was pasted on.
        const form = 1 - smooth01((this.t - PLANT_TIME) / 0.9);
        const ember = 0.10 + 0.06 * Math.sin(this.t * 1.7);
        // Ember tail: after forming, the cluster keeps a low caustic glow on
        // the sand around it for several seconds, decaying away so the shared
        // four light pool frees up for the next cast. The standing shards
        // carry their own glow in the crystal shader after that.
        const tail = Math.exp(-Math.max(0, this.t - PLANT_TIME - 0.9) / 2.6);
        const k = 0.35 + 12.0 * form + 5.5 * this._flash + 2.6 * tail;
        ctx.lights.add(this.x, this.y + 0.55, this.z, 7.5, 1.0, 0.50, 0.12, k * (1 + ember));

        // ---- amber dust ----------------------------------------------------
        if (this.t < PLANT_TIME + 0.4) this._dust(dt);

        // The spell stays alive while its ember tail burns, then hands over.
        // The crystals age on their own clock from there.
        if (this.t > PLANT_TIME + 7.5) this.active = false;
    }

    /**
     * One shard, on the spiral.
     *
     * The golden angle is doing real work here: it is the one rotation that
     * never repeats a radial line, so no two shards in a formation line up
     * with each other however many there are. Any rational fraction of a turn
     * gives visible spokes.
     */
    _plantOne(i) {
        const ctx = this.ctx;
        const n01 = i / (COUNT - 1);
        const ang = i * 2.39996323 + this._seed;
        const r = 0.18 + Math.sqrt(n01) * 2.05;

        const x = this.x + Math.cos(ang) * r + (Math.random() - 0.5) * 0.16;
        const z = this.z + Math.sin(ang) * r + (Math.random() - 0.5) * 0.16;
        const y = ctx.terrain.heightAt(x, z) - 0.06;

        // Tall in the middle, low at the edges, with enough scatter that the
        // envelope is not a readable cone.
        //
        // The centre shards are chest height on the character, deliberately,
        // a knee-height cluster is something the player walks past. Scale is the
        // cheapest drama there is.
        const scale = (1 - n01 * 0.58) * (0.6 + Math.random() * 0.8);
        const height = 1.75 * scale;
        const radius = 0.15 * scale * (0.7 + Math.random() * 0.7);

        // Leaning outward, more so further out, the way a real cluster grows
        // toward the space it has.
        const tilt = 0.10 + n01 * 0.42 * (0.6 + Math.random() * 0.8);
        const ax = Math.cos(ang) * tilt + (Math.random() - 0.5) * 0.12;
        const az = Math.sin(ang) * tilt + (Math.random() - 0.5) * 0.12;

        ctx.crystals.plant(
            x, y, z, ax, 1, az,
            height, radius,
            0.45 + Math.random() * 0.55,
            STAND + Math.random() * 8
        );

        // A little sand pushed aside where each one broke the surface.
        if ((i & 1) === 0) {
            ctx.deform.brush(
                x, z, radius * 3.2,
                0.05, 0.09, 0.4, 0.9, ang, 1.2, 1.0
            );
        }
    }

    /** Amber dust thrown off as the shards break the surface. */
    _dust(dt) {
        const ctx = this.ctx;
        const sp = ctx.spray;
        if (!sp) return;
        const count = ((60 * ctx.sprayScale) * dt) | 0;
        for (let k = 0; k < count; k++) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * 1.8;
            sp.emit(
                this.x + Math.cos(a) * r,
                this.y + 0.05 + Math.random() * 0.5,
                this.z + Math.sin(a) * r,
                Math.cos(a) * (0.6 + Math.random() * 1.4),
                0.9 + Math.random() * 2.4,
                Math.sin(a) * (0.6 + Math.random() * 1.4),
                0.012 + Math.random() * 0.020,
                0.7 + Math.random() * 0.9,
                Math.random() < 0.55 ? 1 : 0,
                2.4
            );
        }
        // Rising amber motes over the centre, slow and high drag. They catch
        // the forming light and mark where the cluster heart is.
        const motes = ((26 * ctx.sprayScale) * dt) | 0;
        for (let k = 0; k < motes; k++) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * 0.9;
            sp.emit(
                this.x + Math.cos(a) * r,
                this.y + 0.15 + Math.random() * 0.8,
                this.z + Math.sin(a) * r,
                Math.cos(a) * 0.25,
                0.55 + Math.random() * 0.8,
                Math.sin(a) * 0.25,
                0.010 + Math.random() * 0.018,
                1.4 + Math.random() * 1.2,
                1,
                3.4
            );
        }
    }

    cancel() {
        this.active = false;
    }
}
