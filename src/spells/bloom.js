/**
 * Spell 3: Spice Bloom.
 *
 * A targeted eruption. A column of sand and glowing spice bursts up out of
 * the dune, blowing a crater with a raised rim, then falls back as a slow
 * glittering curtain of spice fallout.
 *
 * Three things run on different clocks and that is the whole design:
 *
 *   the column   fast. Up in a third of a second, held for a beat, then it
 *                collapses back down its own axis. The mass goes back where
 *                it came from.
 *   the crater   instant, and permanent. One brush, at the moment of the burst.
 *   the fallout  slow. Four seconds of it, and it is what the player is
 *                actually looking at for most of the spell. A burst with no
 *                fallout is a flash. A burst with fallout is weather.
 *
 * The column leans. A perfectly vertical cylinder reads as a rendered
 * primitive, and two degrees of drift with a little sway takes that away.
 * Colour comes from the shared stream shader: spice orange absorption,
 * warm sand load, bright spice froth at the head and foot. The two spell
 * lights are spice orange, one in the crater and one riding the head.
 */

import { PROFILE_TUBE } from "./waterBody.js";
import { clamp01, smooth01, bell, transport } from "./bending.js";

const COLS = 34;
/** Full height of the column at peak, metres. */
const HEIGHT = 5.6;
/**
 * Radius of the column at its widest, metres.
 *
 * An eruption is a *mass* of material leaving the ground, and the aspect ratio
 * is most of what says so. The stream material's absorption is keyed to the
 * radius as well, so a thin column is also a pale one.
 */
const GIRTH = 0.66;
/** Seconds from cast to the column being gone. */
const LIFE = 1.75;
/** Seconds of fallout after that. */
const FALLOUT = 3.4;

const _rgt = new Float32Array(3);

export class Bloom {
    /** @param {import("./spellSystem.js").SpellContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.active = false;
        this.strand = -1;

        this.t = 0;
        this.x = 0;
        this.y = 0;
        this.z = 0;
        this._leanX = 0;
        this._leanZ = 0;
        this._burst = false;
        this._curtainOwed = 0;
    }

    /** @param {number} x @param {number} y @param {number} z ground target */
    trigger(x, y, z) {
        if (this.strand < 0) this.strand = this.ctx.water.acquire();
        this.x = x;
        this.y = y;
        this.z = z;
        this.t = 0;
        this._burst = false;
        this._curtainOwed = 0;
        // A different lean each cast, so two Spice Blooms in the same place are not
        // the same object twice.
        const a = Math.random() * Math.PI * 2;
        this._leanX = Math.cos(a) * 0.16;
        this._leanZ = Math.sin(a) * 0.16;
        this.active = true;
    }

    /** @param {number} dt */
    update(dt) {
        if (!this.active) return;
        const ctx = this.ctx;
        this.t += dt;

        if (this.t >= LIFE + FALLOUT) {
            this._end();
            return;
        }

        // ---- the burst ----------------------------------------------------
        // Fires once, on the frame the column reaches the surface. Everything
        // that happens at that instant, the crater, the ring of thrown sand,
        // the light spike, happens here rather than at trigger time, so they
        // are all the same event.
        if (!this._burst && this.t >= 0.10) {
            this._burst = true;
            this._crater();
            this._throw();
        }

        this._column();
        this._curtain(dt);
        this._ember();
    }

    /**
     * The column.
     *
     * Radius runs wide at the base, waists in the middle and flares at the head,
     * which is what a real ejection does: the mass at the top has had the
     * longest to spread and the least to hold it together.
     */
    _column() {
        const ctx = this.ctx;
        const water = ctx.water;
        const s = this.strand;
        if (s < 0) return;

        const t = this.t;
        // Rise, hold, collapse. The collapse runs the height back down rather
        // than fading the alpha, so the column withdraws into the crater.
        const rise = smooth01((t - 0.10) / 0.34);
        const drop = 1 - smooth01((t - 0.95) / 0.80);
        const env = rise * drop;
        if (env <= 0.002) {
            water.setParams(s, PROFILE_TUBE, 0.5, 0, 0);
            return;
        }

        const top = HEIGHT * env;
        const sway = Math.sin(t * 3.1) * 0.12;

        let px = 0, py = 0, pz = 0;
        let rx = 1, ry = 0, rz = 0;
        let t0x = 0, t0y = 1, t0z = 0;

        for (let c = 0; c < COLS; c++) {
            const u = c / (COLS - 1);
            // Column 0 is the *head*, so `u` runs downward. That matches every
            // other strand in the project, u is always "distance behind the
            // leading edge", and keeps the relief field drifting the right way.
            const h = 1 - u;
            const y = this.y + top * h;
            const lean = h * h;
            const x = this.x + (this._leanX + sway) * lean * top * 0.5;
            const z = this.z + (this._leanZ - sway * 0.6) * lean * top * 0.5;

            if (c > 0) {
                let t1x = x - px, t1y = y - py, t1z = z - pz;
                const l = Math.hypot(t1x, t1y, t1z) || 1e-4;
                t1x /= l; t1y /= l; t1z /= l;
                transport(_rgt, 0, rx, ry, rz, t0x, t0y, t0z, t1x, t1y, t1z);
                rx = _rgt[0]; ry = _rgt[1]; rz = _rgt[2];
                t0x = t1x; t0y = t1y; t0z = t1z;
            } else {
                rx = 1; ry = 0; rz = 0;
                t0x = 0; t0y = -1; t0z = 0;
            }

            // Flared head, waisted middle, broad foot.
            const shape =
                0.42 + 0.58 * bell(clamp01(h * 1.15))       // waist
                + 0.55 * smooth01((h - 0.72) / 0.28)        // flare
                + 0.75 * (1 - smooth01(h / 0.22));          // foot
            const rad = GIRTH * shape * env * (0.9 + 0.2 * Math.sin(u * 9 + t * 6));

            // The head is where it is coming apart; the foot is where it is
            // grinding against the crater rim.
            const foam = clamp01(0.30 + 0.55 * smooth01((h - 0.55) / 0.45)
                               + 0.4 * (1 - smooth01(h / 0.18)));

            water.column(
                s, c, x, y, z, rad,
                rx, ry, rz, t * 1.5 + u * 4,
                u * top, u, foam, 1
            );

            px = x; py = y; pz = z;
        }

        // Sand load climbs as the column collapses. Rising spice runs clear
        // and glowing, falling spice runs dusty and opaque, so the same tube
        // reads as eruption on the way up and settling weather on the way down.
        const milk = 0.38 + 0.38 * smooth01((t - 0.80) / 0.85);
        water.setParams(s, PROFILE_TUBE, milk, clamp01(env * 1.5), COLS);

        // Two lights: one down in the crater, one riding the head. The crater
        // one is what actually lights the rim and the fallout around the base,
        // and it is the reason the effect reads as a hole full of light rather
        // than a bright column standing on dark ground.
        // Burst flash: a hard spike on the frame the crater opens, gone in a
        // third of a second. Eruptions announce themselves with light first
        // and mass second, and the spike is what the bloom pass catches.
        const flashK = clamp01(1 - (t - 0.10) / 0.34);
        const flash = flashK * flashK;
        ctx.lights.add(
            this.x, this.y + 0.35, this.z,
            11.0 + 7.0 * flash, 1.0, 0.42 + 0.20 * flash, 0.10 + 0.10 * flash,
            26.0 * env + 58.0 * flash
        );
        ctx.lights.add(
            this.x + this._leanX * top * 0.5, this.y + top * 0.92, this.z + this._leanZ * top * 0.5,
            7.5, 1.0, 0.58, 0.18, 13.0 * env + 16.0 * flash
        );
    }

    /**
     * Ember light for the fallout window.
     *
     * The column lights die with the column, which used to leave four seconds
     * of fallout falling through unlit air. The crater keeps glowing while
     * spice settles, one light, decaying over the fallout clock with a slow
     * breathing wobble. Fallout grains lit from below are the whole back
     * half of this spell, and this is the light that does it.
     */
    _ember() {
        const t = this.t;
        if (t < 1.40) return;
        const k = 1 - smooth01((t - 1.40) / (LIFE + FALLOUT - 1.40));
        if (k <= 0.01) return;
        const breathe = 0.82 + 0.18 * Math.sin(t * 2.3);
        this.ctx.lights.add(
            this.x, this.y + 0.30, this.z,
            9.5, 1.0, 0.40, 0.09, 13.0 * k * breathe
        );
    }

    /** The crater: one brush, deep, with a heavy rim. */
    _crater() {
        const ctx = this.ctx;
        ctx.deform.brush(
            this.x, this.z,
            1.15,
            0.52,   // depression
            0.40,   // rim, the mass has to go somewhere and this is where
            0.72,   // packed hard by the blast
            0.30,   // and stained with spice crust
            Math.random() * Math.PI,
            1.15,   // very slightly oval, so it is not a stamped circle
            1.0
        );
        // A broken outer ring, thrown clear of the rim. Four smaller brushes
        // rather than one wide one: a crater with a perfectly even rim is the
        // tell that gives a single radial brush away.
        for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2 + Math.random() * 1.2;
            const d = 1.5 + Math.random() * 0.7;
            ctx.deform.brush(
                this.x + Math.cos(a) * d, this.z + Math.sin(a) * d,
                0.5 + Math.random() * 0.35,
                0, 0.20 + Math.random() * 0.14, 0.15, 0,
                a, 1.4, 1.0
            );
        }
        ctx.rig.addTrauma(0.28);
    }

    /** The instant of the burst: a hard ring of thrown sand and spice. */
    _throw() {
        const ctx = this.ctx;
        const sp = ctx.spray;
        if (!sp) return;
        const n = (430 * ctx.sprayScale) | 0;

        for (let k = 0; k < n; k++) {
            const a = Math.random() * Math.PI * 2;
            // Biased toward the rim, because that is where the mass leaves.
            const r = 0.35 + Math.sqrt(Math.random()) * 1.25;
            const up = 5.5 + Math.random() * 8.5;
            const out = 1.6 + Math.random() * 5.0;
            const clod = Math.random() < 0.26 ? 1 : 0;

            sp.emit(
                this.x + Math.cos(a) * r,
                this.y + 0.10 + Math.random() * 0.5,
                this.z + Math.sin(a) * r,
                Math.cos(a) * out,
                up * (clod ? 0.7 : 1.0),
                Math.sin(a) * out,
                clod ? 0.028 + Math.random() * 0.038 : 0.075 + Math.random() * 0.115,
                clod ? 1.1 + Math.random() * 0.8 : 1.4 + Math.random() * 1.5,
                clod,
                // Ballistic, or it never leaves the crater.
                clod ? 0.65 : 1.1 + Math.random() * 0.8
            );
        }

        // Spice embers: a sparse second population, small glinting grains on
        // high drag so they hang over the crater and drift down through the
        // ember light. The thrown ring reads as sand. These read as spice.
        const m = (120 * ctx.sprayScale) | 0;
        for (let k = 0; k < m; k++) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * 1.1;
            sp.emit(
                this.x + Math.cos(a) * r,
                this.y + 0.4 + Math.random() * 1.6,
                this.z + Math.sin(a) * r,
                Math.cos(a) * (0.5 + Math.random() * 1.8),
                3.2 + Math.random() * 4.5,
                Math.sin(a) * (0.5 + Math.random() * 1.8),
                0.016 + Math.random() * 0.030,
                2.2 + Math.random() * 1.8,
                1,
                2.8
            );
        }
    }

    /**
     * The fallout curtain.
     *
     * Fine, slow, high drag, and *emitted above the player's eye line* over a
     * wide disc, so it drifts down through the frame rather than sitting in a
     * cone over the crater. This is the part of the spell that lasts, and it is
     * also where the spice glinting has the best chance of being seen, since every
     * grain of it is lit by the crater light from below.
     */
    _curtain(dt) {
        const ctx = this.ctx;
        const sp = ctx.spray;
        if (!sp) return;

        const t = this.t;
        // Ramps in behind the burst and decays over the whole fallout window.
        const k = smooth01((t - 0.25) / 0.5) * (1 - smooth01((t - 0.9) / (FALLOUT * 0.9)));
        if (k <= 0.01) return;

        const rate = 360 * ctx.sprayScale * k;
        this._curtainOwed += dt * rate;
        let count = this._curtainOwed | 0;
        if (count <= 0) return;
        this._curtainOwed -= count;
        if (count > 60) count = 60;

        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * 3.6;
            sp.emit(
                this.x + Math.cos(a) * r,
                this.y + 2.2 + Math.random() * 4.2,
                this.z + Math.sin(a) * r,
                (Math.random() - 0.5) * 0.9,
                0.2 + Math.random() * 1.1,
                (Math.random() - 0.5) * 0.9,
                0.028 + Math.random() * 0.055,
                1.6 + Math.random() * 1.9,
                // One grain in five is a glinting spice crystal among the
                // dust, so the curtain sparkles as it settles.
                Math.random() < 0.2 ? 1 : 0,
                // High drag: this is meant to hang and settle, not to fly.
                4.6
            );
        }
    }

    _end() {
        this.active = false;
        if (this.strand >= 0) {
            this.ctx.water.release(this.strand);
            this.strand = -1;
        }
    }

    cancel() {
        this._end();
    }
}
