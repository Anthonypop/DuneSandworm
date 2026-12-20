/**
 * Where the worm meets the sand.
 *
 * Translates locomotion state into brushes on the terrain state buffer. This is
 * the only thing standing between the physics in `controller.js` and the marks
 * left on the field, and it is deliberately separate from both: the controller
 * should not know a deformation buffer exists, and the buffer should not know
 * what a worm is.
 *
 * The rider now always rides a giant sandworm at surf speed, so the main
 * writer is the worm trench: a wide, deep cut with spoil berms thrown to
 * both sides, heavier on the outside of a carve, plus sand spray along the
 * berm lines. Footfall and walking scuff writers stay for the moments the
 * surf blend drops, and they keep their snow-era sizes on purpose, a boot
 * print beside a worm trench sells the scale.
 *
 * Class name and constructor keep their snow-era shape so `main.js` wiring
 * stays untouched.
 *
 * Zero allocation: brushes are pushed straight into the field's staging array.
 */

/**
 * Boot geometry, metres. `WIDTH` is the short-axis radius, so the print is
 * 20 cm across and 34 cm long, a boot plus the collapse of the sand around it.
 */
const BOOT_WIDTH = 0.10;
const BOOT_ELONG = 1.7;

/**
 * Worm trench geometry, metres. `WORM_WIDTH` is the short-axis radius, so the
 * cut is 2.7 m across before the speed widening, with berm crests near 1.5 m
 * each side of the centre line and an outer spoil ridge near 3.2 m. Against a
 * rider figure under 2 m tall standing on the worm back, that reads giant.
 * Elongation stretches each stamp along travel so consecutive stamps at surf
 * speed overlap into one continuous channel.
 */
const WORM_WIDTH = 1.35;
const WORM_ELONG = 2.2;

export class SnowContact {
    /**
     * @param {import("./controller.js").CharacterController} character
     * @param {import("../terrain/deformation.js").DeformationField} field
     * @param {import("./figure.js").Figure} [figure] posed skeleton, if built
     * @param {import("../vfx/particles.js").SprayField} [spray]
     */
    constructor(character, field, figure, spray) {
        this.character = character;
        this.field = field;
        this.spray = spray || null;
        /**
         * The posed figure, when there is one.
         *
         * The controller also produces footfall events, and they are close
         * enough to be tempting. But "close enough" is exactly what a footprint
         * cannot be: the print has to be under the boot, and only the figure
         * knows where the boot actually planted, because it is the thing that
         * decided. Taking the event from the same state machine that freezes the
         * stance foot makes the two agree by construction rather than by
         * matching two sets of constants.
         */
        this.figure = figure || null;

        /** Distance travelled since the last continuous splat, metres. */
        this._sinceSplat = 0;
        /** Spray grains owed by distance travelled, spent whole. */
        this._sprayDebt = 0;
        /** True while a breach arc has the worm off the sand. */
        this._wasAirborne = false;
        this._prevX = character.position.x;
        this._prevZ = character.position.z;
    }

    /** @param {number} dt seconds */
    update(dt) {
        const ch = this.character;
        const f = this.field;

        const dx = ch.position.x - this._prevX;
        const dz = ch.position.z - this._prevZ;
        const moved = Math.hypot(dx, dz);
        this._prevX = ch.position.x;
        this._prevZ = ch.position.z;

        if (ch.surf > 0.02) this._surf(dt, moved);
        if (ch.surf < 0.98) this._walk(dt, moved);

        // Footfalls fire regardless of mode; the gait suppresses them while
        // surfing because the feet are on the board.
        const fig = this.figure;
        for (let i = 0; i < 2; i++) {
            let px, pz;
            if (fig) {
                if (!fig.touchdown[i] || !ch.stepping) continue;
                px = fig.plant[i * 3];
                pz = fig.plant[i * 3 + 2];
            } else {
                if (!ch.footfall || i !== ch.footIndex) continue;
                px = ch.footPos.x;
                pz = ch.footPos.z;
            }

            // Recomputed here rather than read off the controller, so it cannot
            // be a frame stale relative to the plant it is describing.
            const impact = Math.min(1.3, 0.35 + ch.speed / 5.4);
            f.brush(
                px, pz,
                BOOT_WIDTH,
                // Depth: a boot sinks 13-27 cm into loose sand depending on
                // how hard it lands. Deeper than that and the character is
                // wading, which is a different animation problem.
                0.17 + 0.14 * impact,
                // The berm is the whole point. Mass pushed out of the hole has
                // to go somewhere, and seeing it pile at the rim is what makes
                // the print read as displaced sand rather than as a dark decal.
                0.10 + 0.08 * impact,
                0.9,                    // compression: trodden sand is packed
                0,                      // no crust
                ch.facing,
                BOOT_ELONG,
                1.0                     // full rim roughness, boots tear edges
            );

            const py = fig ? fig.plant[i * 3 + 1] : ch.position.y;
            this._kick(px, py, pz, impact);
        }
    }

    /**
     * Sand thrown by a boot landing.
     *
     * Fired from the same branch that stamps the print, so the grains leave the
     * ground on the exact frame the foot arrives, one event, rather than two
     * systems agreeing about when it happened.
     *
     * The kick goes up and *backward* relative to travel. A boot in loose sand
     * scoops: it enters forward, compresses, and throws the displaced sand out
     * behind the heel as the weight rolls over it.
     */
    _kick(x, y, z, impact) {
        const sp = this.spray;
        if (!sp) return;
        const ch = this.character;
        if (ch.speed < 0.4) return;

        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        // Many small grains rather than a few large ones. The size at which a
        // puff stops reading as powder and starts reading as a cotton ball is
        // somewhere around five centimetres, and it is a hard threshold.
        const n = 6 + ((impact * 14) | 0);

        for (let k = 0; k < n; k++) {
            const spread = 0.9;
            const rx = (Math.random() - 0.5) * spread;
            const rz = (Math.random() - 0.5) * spread;
            const up = 0.9 + Math.random() * 1.9;
            const back = 0.5 + Math.random() * 1.6 * impact;
            // A fifth of it is heavier stuff that flies further and falls faster.
            const clod = Math.random() < 0.22 ? 1 : 0;

            sp.emit(
                x + rx * 0.09, y + 0.03 + Math.random() * 0.05, z + rz * 0.09,
                -fx * back + rx * 1.3 + ch.velocity.x * 0.25,
                up * (clod ? 1.25 : 1.0),
                -fz * back + rz * 1.3 + ch.velocity.z * 0.25,
                clod ? 0.014 + Math.random() * 0.012 : 0.020 + Math.random() * 0.030,
                clod ? 0.55 + Math.random() * 0.35 : 0.55 + Math.random() * 0.60,
                clod
            );
        }
    }

    /**
     * Walking scuff. Very shallow, and only while actually moving, a standing
     * character should not slowly bore a hole.
     */
    _walk(dt, moved) {
        const ch = this.character;
        if (ch.speed < 0.25) return;

        const w = 1 - ch.surf;
        // Scaled by distance travelled, not by dt, so the groove has the same
        // depth per metre at any speed or frame rate. A given patch of ground
        // sits under the brush for (2 * radius / moved) frames, so the depth it
        // ends up at is roughly rate * 2 * radius * profile, independent of
        // both speed and frame rate, which is the point.
        const k = Math.min(moved, 0.35);
        // Compression stays deliberately below saturation here. If the scuff
        // packed the whole path to 1.0, the boot prints stamped on top would
        // have nothing left to darken and the trail would read as one flat
        // ribbon instead of as a line of prints in a churned path.
        // Shallower and narrower than the boot prints it links, on purpose. It
        // was originally deep enough to dominate them, which turned a line of
        // footprints into one continuous drag track, fine while the feet were
        // hidden under a floor-length robe, wrong now that they are not.
        this.field.brush(
            ch.position.x, ch.position.z,
            0.22,
            0.20 * k * w,
            0.22 * k * w,
            0.8 * k * w,
            0,
            ch.facing,
            1.5,
            0.85
        );
    }

    /**
     * The worm trench.
     *
     * Three brushes per stamp: the cut the body ploughs, and one thrown-mass
     * brush on each side weighted by the carve, so the outside of a turn
     * throws a much heavier spoil wall than the inside. That asymmetry is
     * what makes a carve read as a carve rather than a straight furrow. The
     * cut brush carries its own berm ring too, which lands just outside the
     * trench wall; the side brushes reinforce that crest and add a second,
     * outer spoil ridge where the thrown sand settles.
     *
     * Depth maths: amounts scale with distance travelled, so a patch of sand
     * collects roughly rate times stamp length. The cut stamp is about 6 m
     * long with a flat floor profile, giving an effective integral near 5 m
     * at full width; at 0.30 per metre the floor lands near 1.5 m deep at
     * surf speed, shallower while the worm gathers pace, with the 1.65 m
     * clamp left as headroom for carve overlap and the landing crater.
     * Numbers checked with a numeric stamp-accumulation simulation.
     */
    _surf(dt, moved) {
        const ch = this.character;
        const f = this.field;
        const s = ch.surf;

        // Breach arc: a worm in the air cuts no trench. The controller owns
        // the airborne flag; the guard reads it when present and stays inert
        // until that flag lands. Touchdown stamps one landing crater and
        // throws a spray burst, then the trench resumes.
        if (ch.airborne) {
            this._wasAirborne = true;
            this._sprayDebt = 0;
            return;
        }

        // Below a slow crawl there is no trench to speak of; splatting anyway
        // would dig a pit wherever the worm coasted to a stop.
        const speedK = Math.min(1, ch.speed / 7);
        if (speedK < 0.05) return;

        const k = Math.min(moved, 0.9) * s * speedK;
        if (k <= 0) return;

        // Past the point where the trench stops deepening, extra speed still
        // means extra sand moved. It goes into width, wall height, and spray,
        // which is what makes a fast run scar read bigger rather than longer.
        const fast = Math.min(1, Math.max(0, ch.speed - 7) / 15);

        const yaw = ch.facing;
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);
        const width = WORM_WIDTH * (1 + 0.22 * fast);

        if (this._wasAirborne) {
            this._wasAirborne = false;
            f.brush(
                ch.position.x, ch.position.z,
                width * 1.45,
                0.85,   // one stamp, adds onto whatever the trench held
                0.55,
                0.9,
                0,
                yaw,
                1.5,
                1.0     // torn rim, a body slamming back into the dune
            );
            this._sprayDebt += 48;
        }

        // --- the cut ---------------------------------------------------------
        // The body rides the inside of a turn, so the trench offsets slightly
        // toward the lean.
        const lean = ch.carve;
        const gx = ch.position.x + rx * lean * 0.35;
        const gz = ch.position.z + rz * lean * 0.35;

        f.brush(
            gx, gz,
            width,
            0.30 * k,   // deep: floor near 1.5 m at surf speed, see maths above
            0.09 * k,   // berm ring just outside the wall
            0.30 * k,   // the body packs the trench floor hard
            0,
            yaw,
            WORM_ELONG,
            0.8         // crumbling sand wall, cleaner than a boot print
        );

        // --- thrown mass -----------------------------------------------------
        // The outside of the turn takes most of it, and the outside of a right
        // turn is the left-hand side: the body resists the turn and throws
        // sand away from its centre. `carve` is positive turning right, so
        // the weights run against it.
        //
        // The wake mesh in `src/vfx/surfWake.js` resolves its sides from the
        // same sign, so the airborne wave and the mark it leaves agree.
        const outside = Math.min(1, Math.abs(lean));
        const sideL = 0.5 + lean * 0.35; // weight on the left berm
        const sideR = 0.5 - lean * 0.35;

        const off = width + 0.95;
        const throwK = 0.07 * k * (0.75 + 0.4 * outside) * (1 + 0.5 * fast);
        const sideRadius = 0.85 * (1 + 0.2 * fast);

        f.brush(
            ch.position.x - rx * off, ch.position.z - rz * off,
            sideRadius,
            0, throwK * sideL * 2.0, 0, 0,
            yaw, 1.9, 1.0
        );
        f.brush(
            ch.position.x + rx * off, ch.position.z + rz * off,
            sideRadius,
            0, throwK * sideR * 2.0, 0, 0,
            yaw, 1.9, 1.0
        );

        this._trenchSpray(moved, speedK, fast, rx, rz, sideL, sideR, width);
    }

    /**
     * Sand spray along both berm lines.
     *
     * Grains are owed per metre travelled, so the curtain density holds at
     * any frame rate and grows with speed. The outside of a carve throws
     * more grains, faster. Emission points spread along the contact patch
     * behind the centre line, since the body shoves sand aside along its
     * whole buried length. Velocities point outward, up, and backward, with
     * a share of the worm velocity carried along.
     */
    _trenchSpray(moved, speedK, fast, rx, rz, sideL, sideR, width) {
        const sp = this.spray;
        if (!sp) return;
        const ch = this.character;

        this._sprayDebt += moved * (7 + 13 * fast) * speedK * ch.surf;
        let n = Math.floor(this._sprayDebt);
        if (n <= 0) return;
        this._sprayDebt -= n;
        // A hitch frame owes a burst the pool should never have to swallow.
        if (n > 42) {
            n = 42;
            this._sprayDebt = 0;
        }

        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        const leftShare = sideL / (sideL + sideR);

        for (let i = 0; i < n; i++) {
            const left = Math.random() < leftShare;
            // Left berm sits at position minus right-vector times offset,
            // matching the thrown-mass brushes above.
            const side = left ? -1 : 1;
            const sideWeight = left ? sideL : sideR;
            const lat = width * 1.08 + Math.random() * 0.7;
            const along = 0.4 - Math.random() * 2.8;
            const clod = Math.random() < 0.28 ? 1 : 0;

            const out = (1.6 + Math.random() * 3.2) *
                (0.55 + 0.75 * fast) * (0.7 + 0.6 * sideWeight);
            const up = (2.2 + Math.random() * 3.8 * (0.6 + 0.7 * fast)) *
                (clod ? 0.8 : 1.0);
            const back = 0.8 + Math.random() * 2.6;

            sp.emit(
                ch.position.x + rx * side * lat + fx * along,
                ch.position.y + 0.15 + Math.random() * 0.3,
                ch.position.z + rz * side * lat + fz * along,
                rx * side * out - fx * back + ch.velocity.x * 0.30,
                up,
                rz * side * out - fz * back + ch.velocity.z * 0.30,
                clod ? 0.030 + Math.random() * 0.035
                     : 0.022 + Math.random() * 0.040,
                0.7 + Math.random() * 0.7,
                clod,
                // Thrown sand carries its arc; the pool default drag settles
                // powder in place, which suits a boot kick better.
                clod ? 1.0 : 2.6
            );
        }
    }
}
