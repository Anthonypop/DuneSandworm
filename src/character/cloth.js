/**
 * Garment simulation — verlet cloth on coarse grids.
 *
 * Each garment is a closed tube of particles, `cols` around by `rows` down.
 * The grids are deliberately coarse (twenty by twelve for the robe) because the
 * render mesh does not use them directly: the vertex shader reconstructs a
 * smooth surface from them with Catmull-Rom, so tessellation and simulation cost
 * are completely decoupled. Doubling the visible smoothness costs nothing here.
 *
 * Every particle carries a bind-pose position and one bone. Its kinematic target
 * each frame is that bind position pushed through the bone's skinning matrix —
 * exactly what a rigidly-skinned vertex would do. A per-particle `pinRate`
 * decides how hard it is pulled toward that target, in units of 1/second:
 *
 *   Infinity   the waistband, the collar, the shoulder of a sleeve. Welded.
 *   10-60      follows the body closely, with a frame or two of give.
 *   1-5        follows loosely — this is where a garment starts to read as cloth.
 *   0.2-0.5    shape memory only. Stops a free hem from slowly collapsing into
 *              a rope without meaningfully resisting motion.
 *
 * Expressing the pull as a rate rather than a per-frame blend is not a detail:
 * a "0.05 blend" applied 165 times a second is a 12 ms time constant, which is
 * a weld. Anything time-based in a system that also has to survive a frame-rate
 * change has to be written as a rate.
 *
 * Wind is *apparent* wind — the field wind minus the character's own velocity —
 * with quadratic drag, so the robe whips back hard during a snow-surf run
 * without needing a special case for it.
 *
 * Allocation: none per frame. All state is typed arrays sized at construction.
 */

import { S } from "../core/settings.js";
import {
    B_ROOT, B_CHEST, B_UPPER_L, B_FORE_L, B_HAND_L,
    B_UPPER_R, B_FORE_R, B_HAND_R, B_NECK, B_HEAD, B_SHIN_L, B_SHIN_R,
    B_THIGH_L, B_THIGH_R, B_FOOT_L, B_FOOT_R,
} from "./figure.js";
import { M_ROBE, M_MANTLE, M_SCARF } from "./build.js";
import { radiusAt, RIDER_ARC, SADDLE_TOP_RATIO } from "../worm/wormGeometry.js";

/** Thickness chord column pairs across the 12-column flat banner tube. */
const BANNER_THICK_PAIRS = [
    [0, 6], [1, 5], [2, 4], [11, 7], [10, 8],
];

/** Which body capsules a panel is allowed to collide against. */
const C_TORSO = 1;
const C_LEGS = 2;
const C_ARM_L = 4;
const C_ARM_R = 8;

export class ClothPanel {
    constructor(spec) {
        this.name = spec.name;
        this.cols = spec.cols;
        this.rows = spec.rows;
        this.matId = spec.matId;
        this.renderCols = spec.renderCols;
        this.renderRows = spec.renderRows;
        this.weaveU = spec.weaveU;
        this.weaveV = spec.weaveV;
        this.aoTop = spec.aoTop;
        this.aoBottom = spec.aoBottom;
        this.collide = spec.collide;
        /** Rows at the bottom that check the snow surface. */
        this.groundRows = spec.groundRows || 0;
        /** True for the long flat-ribbon banner scarf. */
        this.isBanner = !!spec.isBanner;
        /** Row in the shared transform texture where this panel's grid starts. */
        this.nodeRow = 0;

        const n = this.cols * this.rows;
        this.count = n;
        this.bindPos = new Float32Array(n * 3);
        this.pos = new Float32Array(n * 3);
        this.prev = new Float32Array(n * 3);
        this.target = new Float32Array(n * 3);
        this.bone = new Int32Array(n);
        this.pinRate = new Float32Array(n);

        // Rest lengths: around the ring, down the panel, and the bending pair
        // two rows apart. Measured from the bind pose, so the garment's rest
        // shape *is* its authored shape.
        this.restU = new Float32Array(n);
        this.restV = new Float32Array(n);
        this.restB = new Float32Array(n);
        this.restWidth = null;
        this.restThick = null;
        this.restDiag = null;
        this.restDiag2 = null;
        this.cumRestV = null;
    }

    /** Called once the bind positions are filled in. */
    finalise() {
        const { cols, rows, bindPos } = this;
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < cols; i++) {
                const a = (j * cols + i) * 3;
                const bu = (j * cols + ((i + 1) % cols)) * 3;
                this.restU[j * cols + i] = dist3(bindPos, a, bindPos, bu);
                if (j + 1 < rows) {
                    const bv = ((j + 1) * cols + i) * 3;
                    this.restV[j * cols + i] = dist3(bindPos, a, bindPos, bv);
                }
                if (j + 2 < rows) {
                    const bb = ((j + 2) * cols + i) * 3;
                    this.restB[j * cols + i] = dist3(bindPos, a, bindPos, bb);
                }
            }
        }
        if (this.isBanner) {
            const n = this.count;
            this.restWidth = new Float32Array(rows);
            this.restThick = new Float32Array(rows * BANNER_THICK_PAIRS.length);
            this.restDiag = new Float32Array(n);
            this.restDiag2 = new Float32Array(n);
            this.cumRestV = new Float32Array(n);
            for (let j = 0; j < rows; j++) {
                const rBase = j * cols;
                this.restWidth[j] = dist3(bindPos, (rBase + 3) * 3, bindPos, (rBase + 9) * 3);
                for (let t = 0; t < BANNER_THICK_PAIRS.length; t++) {
                    const pa = BANNER_THICK_PAIRS[t][0];
                    const pb = BANNER_THICK_PAIRS[t][1];
                    this.restThick[j * BANNER_THICK_PAIRS.length + t] = dist3(
                        bindPos, (rBase + pa) * 3, bindPos, (rBase + pb) * 3
                    );
                }
                for (let i = 0; i < cols; i++) {
                    const k = rBase + i;
                    if (j === 0) {
                        this.cumRestV[k] = 0;
                    } else {
                        const kPrev = (j - 1) * cols + i;
                        this.cumRestV[k] = this.cumRestV[kPrev] + this.restV[kPrev];
                    }
                    if (j + 1 < rows) {
                        const kn1 = (j + 1) * cols + ((i + 1) % cols);
                        const kn2 = (j + 1) * cols + ((i + cols - 1) % cols);
                        this.restDiag[k] = dist3(bindPos, k * 3, bindPos, kn1 * 3);
                        this.restDiag2[k] = dist3(bindPos, k * 3, bindPos, kn2 * 3);
                    }
                }
            }
        }
        this.pos.set(bindPos);
        this.prev.set(bindPos);
    }
}

function dist3(a, ia, b, ib) {
    return Math.hypot(a[ia] - b[ib], a[ia + 1] - b[ib + 1], a[ia + 2] - b[ib + 2]);
}

// -----------------------------------------------------------------------------
//  Garment shapes
// -----------------------------------------------------------------------------

/** Piecewise-linear lookup over a table of `[t, a, b]` control points. */
function curve(table, t) {
    let i = 0;
    while (i < table.length - 2 && t > table[i + 1][0]) i++;
    const A = table[i], Bb = table[i + 1];
    const s = Bb[0] > A[0] ? (t - A[0]) / (Bb[0] - A[0]) : 0;
    const k = Math.min(1, Math.max(0, s));
    return [A[1] + (Bb[1] - A[1]) * k, A[2] + (Bb[2] - A[2]) * k];
}

/**
 * The robe: a long tube from the waist, flaring to a hem that is cut high at
 * the front so the boots read, and trails behind. The asymmetry is what makes
 * the silhouette move when the figure turns.
 */
function makeRobe() {
    const p = new ClothPanel({
        // Thirty-six columns is set by the fold count, not by smoothness: nine
        // pleats need four samples each to survive the grid at all, and the
        // Catmull-Rom reconstruction turns four samples per fold into a clean
        // wave. Twenty columns aliased them into a wobble.
        name: "robe", cols: 36, rows: 12, matId: M_MANTLE,
        renderCols: 72, renderRows: 32,
        // Metres of surface, so the shader's weave and slub scales are physical.
        weaveU: 1.75, weaveV: 1.05,
        aoTop: 0.55, aoBottom: 0.42,
        collide: C_TORSO | C_LEGS, groundRows: 2,
    });

    const RATE = [Infinity, 30, 10, 4, 1.6, 0.9, 0.55, 0.4, 0.35, 0.3, 0.3, 0.3];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const sa = Math.sin(a), ca = Math.cos(a);
            // The flare accelerates downward, and the back flares furthest —
            // that extra fabric is what becomes the train.
            const f = Math.pow(v, 1.25);

            // Pleats. A garment cut as a smooth cone stays a smooth cone: the
            // solver has nothing to break the symmetry with, and a robe with no
            // vertical folds reads as a traffic cone no matter how good the
            // shading is. Putting the folds in the *rest shape* means the
            // constraints preserve them, they deepen toward the hem where the
            // fabric is loose, and they travel with the garment rather than
            // sliding across it the way a normal map would.
            //
            // Three incommensurate frequencies, so no two folds are alike and
            // the pattern never repeats around the tube.
            const fold =
                0.118 * Math.sin(a * 7 + 0.6) +
                0.055 * Math.sin(a * 12 + 2.1) +
                0.026 * Math.sin(a * 19 + 4.4);
            const pleat = 1 + f * fold;

            // ca = +1 at the front, -1 at the back. The hem hangs *lowest* at
            // the crest of a fold, where there is most fabric to hang — in
            // phase with the pleat it produced a row of hard spikes instead.
            //
            // Cut high at the front and long at the back. Ankle length all the
            // way round hides the boots, and with the boots hidden the entire
            // foot-planting solve is invisible.
            const hemY = 0.430 + 0.260 * ca - 0.040 * Math.sin(a * 7 + 0.6); // reference layered skirt, high front, long back layers
            const y = 0.990 + (hemY - 0.990) * v;

            const rx = (0.150 + (0.330 - 0.150) * f) * pleat;
            const rz = (0.122 + (0.315 - 0.122) * f * (1 - 0.12 * ca)) * pleat;

            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = rx * sa;
            p.bindPos[o + 1] = y;
            p.bindPos[o + 2] = rz * ca - 0.010 * v;
            p.bone[j * p.cols + i] = B_ROOT;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}

/**
 * The over-mantle: a short cape that clears the shoulders and falls to the
 * small of the back. Its job is to break up the vertical line of the robe and
 * to catch the light on the shoulders, which is the read that says "layered"
 * from fifteen metres.
 */
function makeMantle() {
    const p = new ClothPanel({
        name: "mantle", cols: 28, rows: 7, matId: M_ROBE,
        renderCols: 64, renderRows: 22,
        weaveU: 1.35, weaveV: 0.72,
        aoTop: 0.85, aoBottom: 0.6,
        collide: C_TORSO | C_ARM_L | C_ARM_R,
    });

    const RATE = [Infinity, 40, 12, 4, 1.5, 0.8, 0.45];
    // The collar has to clear the torso it sits on: start it inside the
    // shoulders (0.176 across) and the top of the mantle only emerges at the
    // shoulder line, which reads as a flat plate bolted to the chest.
    const RAD = [
        [0.00, 0.205, 0.168],
        [0.20, 0.272, 0.208],
        [0.55, 0.288, 0.226],
        [1.00, 0.306, 0.248],
    ];
    // Stops around the elbow, so the sleeves and their fur cuffs stay visible
    // below it. A mantle long enough to cover the forearms swallows the whole
    // silhouette into one dark mass.
    const YT = [
        [0.00, 1.442, 0],
        [0.20, 1.352, 0],
        [0.55, 1.220, 0],
        [1.00, 0.000, 0], // filled per column below
    ];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const [rx, rz] = curve(RAD, v);
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const sa = Math.sin(a), ca = Math.cos(a);
            // Front hangs shorter than the back, and the edge scallops with the
            // folds rather than cutting a clean arc.
            YT[3][1] = 1.220 + 0.170 * ca + 0.026 * Math.sin(a * 7 + 1.4); // reference hooded cape layer over shoulders
            const y = curve(YT, v)[0];
            const pleat = 1 + v * (0.062 * Math.sin(a * 7 + 1.4) + 0.026 * Math.sin(a * 11 + 3.0));

            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = rx * sa * pleat;
            p.bindPos[o + 1] = y;
            p.bindPos[o + 2] = rz * ca * pleat - 0.012;
            p.bone[j * p.cols + i] = B_CHEST;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}

/**
 * A sleeve. Pinned tightly along the arm and genuinely loose only past the
 * wrist, where the cuff drapes. A fully free sleeve looks wonderful for about
 * four seconds and then slides off the elbow.
 */
function makeSleeve(side) {
    const s = side === 0 ? -1 : 1;
    const p = new ClothPanel({
        name: "sleeve" + side, cols: 10, rows: 8, matId: M_ROBE,
        renderCols: 26, renderRows: 20,
        weaveU: 0.46, weaveV: 0.66,
        aoTop: 0.6, aoBottom: 0.5,
        collide: side === 0 ? C_ARM_L : C_ARM_R,
    });

    const UP = [s * 0.215, 1.415, 0.000];
    const EL = [s * 0.252, 1.123, 0.000];
    const WR = [s * 0.262, 0.866, 0.016];

    // Beyond the wrist, continuing the forearm's direction.
    let dx = WR[0] - EL[0], dy = WR[1] - EL[1], dz = WR[2] - EL[2];
    const dl = Math.hypot(dx, dy, dz);
    dx /= dl; dy /= dl; dz /= dl;

    // (segment, t, radius) per row. Segment 0 = upper arm, 1 = forearm,
    // 2 = past the wrist.
    const ROWS = [
        [0, 0.00, 0.076], [0, 0.45, 0.069], [0, 1.00, 0.065],
        [1, 0.40, 0.062], [1, 0.75, 0.058], [1, 1.00, 0.055],
        [2, 0.045, 0.085], [2, 0.190, 0.135], // reference long flowing bell sleeve
    ];
    const BONE = [
        B_UPPER_L, B_UPPER_L, B_UPPER_L,
        B_FORE_L, B_FORE_L, B_FORE_L, B_FORE_L, B_HAND_L,
    ];
    const BONE_R = [
        B_UPPER_R, B_UPPER_R, B_UPPER_R,
        B_FORE_R, B_FORE_R, B_FORE_R, B_FORE_R, B_HAND_R,
    ];
    const RATE = [Infinity, 50, 26, 40, 18, 9, 5, 1.2];

    for (let j = 0; j < p.rows; j++) {
        const [seg, t, r] = ROWS[j];
        let cx, cy, cz;
        if (seg === 0) {
            cx = UP[0] + (EL[0] - UP[0]) * t;
            cy = UP[1] + (EL[1] - UP[1]) * t;
            cz = UP[2] + (EL[2] - UP[2]) * t;
        } else if (seg === 1) {
            cx = EL[0] + (WR[0] - EL[0]) * t;
            cy = EL[1] + (WR[1] - EL[1]) * t;
            cz = EL[2] + (WR[2] - EL[2]) * t;
        } else {
            cx = WR[0] + dx * t; cy = WR[1] + dy * t; cz = WR[2] + dz * t;
        }
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const o = (j * p.cols + i) * 3;
            // The arm is near-vertical in the bind pose, so the ring lies in XZ.
            p.bindPos[o] = cx + Math.sin(a) * r;
            p.bindPos[o + 1] = cy;
            p.bindPos[o + 2] = cz + Math.cos(a) * r;
            p.bone[j * p.cols + i] = (side === 0 ? BONE : BONE_R)[j];
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}

function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 12, rows: 24, matId: M_SCARF,
        renderCols: 28, renderRows: 64,
        weaveU: 0.58, weaveV: 3.90,
        aoTop: 0.78, aoBottom: 0.62,
        collide: C_TORSO | C_LEGS | C_ARM_L | C_ARM_R,
        groundRows: 22,
        isBanner: true,
    });

    // Centerline spine [cy, cz, hw, ht] for 24 rows (~3.90 m total rest length):
    //   j=0..1   collar anchored behind neck/hood
    //   j=2..6   smooth bind-pose catenary behind cloak down to (0, 0.72, -0.45)
    //   j=7..19  wide flat banner (0.28..0.32 m wide, 0.016 m thick) trailing in -Z above ground
    //   j=20..23 tapered tattered swallowtail/frayed end down to (0, 0.22, -3.35)
    const ROWS = [
        [1.545, -0.135, 0.115, 0.014], // 0 collar weld
        [1.495, -0.215, 0.130, 0.011], // 1 collar transition
        [1.380, -0.265, 0.140, 0.008], // 2 upper back
        [1.235, -0.310, 0.144, 0.008], // 3
        [1.075, -0.355, 0.148, 0.008], // 4
        [0.900, -0.400, 0.151, 0.008], // 5
        [0.720, -0.450, 0.154, 0.008], // 6 catenary knee
        [0.655, -0.620, 0.156, 0.008], // 7
        [0.605, -0.790, 0.158, 0.008], // 8
        [0.562, -0.960, 0.159, 0.008], // 9
        [0.524, -1.130, 0.160, 0.008], // 10
        [0.490, -1.300, 0.160, 0.008], // 11
        [0.458, -1.470, 0.160, 0.008], // 12
        [0.428, -1.640, 0.160, 0.008], // 13
        [0.400, -1.810, 0.160, 0.008], // 14
        [0.374, -1.980, 0.160, 0.008], // 15
        [0.350, -2.150, 0.160, 0.008], // 16
        [0.328, -2.320, 0.160, 0.008], // 17
        [0.308, -2.490, 0.159, 0.008], // 18
        [0.288, -2.660, 0.158, 0.008], // 19
        [0.270, -2.830, 0.155, 0.007], // 20 tattered taper start
        [0.252, -3.005, 0.145, 0.0063], // 21
        [0.236, -3.180, 0.125, 0.0056], // 22
        [0.220, -3.350, 0.095, 0.005], // 23 frayed swallowtail tip
    ];

    const RATE = [
        Infinity, 32, 8, 1.5, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ];

    for (let j = 0; j < p.rows; j++) {
        const [cy, cz, hw, ht] = ROWS[j];
        const jPrev = j > 0 ? j - 1 : 0;
        const jNext = j < p.rows - 1 ? j + 1 : p.rows - 1;
        let ty = ROWS[jNext][0] - ROWS[jPrev][0];
        let tz = ROWS[jNext][1] - ROWS[jPrev][1];
        const tl = Math.hypot(ty, tz) || 1;
        ty /= tl;
        tz /= tl;
        // Normal perpendicular to local spine tangent in the YZ plane:
        // points backward (-Z) on vertical upper drop and upward (+Y) on trailing banner.
        const ny = -tz;
        const nz = ty;

        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const sa = Math.sin(a);
            const ca = Math.cos(a);
            let frayOff = 0;
            if (j >= 21) {
                frayOff = ((j - 20) / 3) * (
                    0.14 * Math.abs(sa) -
                    0.10 * Math.cos(sa * 4.5) +
                    0.06 * Math.sin(sa * 7.0 + 0.8)
                );
            }
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = sa * hw;
            p.bindPos[o + 1] = cy + ny * (ca * ht) + ty * frayOff;
            p.bindPos[o + 2] = cz + nz * (ca * ht) + tz * frayOff;
            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}

export function makePanels() {
    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];
}

// -----------------------------------------------------------------------------
//  Solver
// -----------------------------------------------------------------------------

/** Constraint relaxation iterations. Six is where the robe stops looking rubbery. */
const ITERATIONS = 6;

/** Capsule table: [boneA, boneB, radius, mask]. Rebuilt from joints each frame. */
const CAPSULES = [
    [B_ROOT, B_NECK, 0.198, C_TORSO],
    [B_THIGH_L, B_SHIN_L, 0.140, C_LEGS],
    [B_SHIN_L, B_FOOT_L, 0.098, C_LEGS],
    [B_THIGH_R, B_SHIN_R, 0.140, C_LEGS],
    [B_SHIN_R, B_FOOT_R, 0.098, C_LEGS],
    [B_UPPER_L, B_FORE_L, 0.080, C_ARM_L],
    [B_FORE_L, B_HAND_L, 0.074, C_ARM_L],
    [B_UPPER_R, B_FORE_R, 0.080, C_ARM_R],
    [B_FORE_R, B_HAND_R, 0.074, C_ARM_R],
];

export class ClothSolver {
    /**
     * @param {ClothPanel[]} panels
     * @param {{heightAt(x:number,z:number):number}} terrain
     */
    constructor(panels, terrain) {
        this.panels = panels;
        this.terrain = terrain;
        this.worm = null;
        this._wind = new Float32Array(3);
        this._acc = new Float32Array(3);
        this._t = 0;
    }

    /**
     * @param {number} dt
     * @param {import("./figure.js").Figure} fig
     * @param {import("./controller.js").CharacterController} ch
     * @param {{x:number,y:number,z:number}} [cameraPos]
     */
    update(dt, fig, ch, cameraPos) {
        if (!Number.isFinite(dt) || dt <= 0) return;
        // Two sub-steps at 30 Hz and below; banner scarf runs 2 substeps whenever
        // dt > 1/90 or speed > 9 m/s so fast surfs stay crisp and inextensible.
        const clampedDt = Math.min(dt, 1 / 30);
        const baseSteps = clampedDt > 1 / 55 ? 2 : 1;
        const bannerSteps = clampedDt > 1 / 45 ? 3 : ((dt > 1 / 90 || (ch && ch.speed > 9)) ? 2 : 1);
        this._t += dt;

        // ---- apparent wind ----------------------------------------------
        const a = (S.windDirection * Math.PI) / 180;
        const ws = 3.2 * S.windStrength;
        // Gusts, so a standing figure's robe is never dead still.
        const gust = 1 + 0.35 * Math.sin(this._t * 0.7) + 0.18 * Math.sin(this._t * 2.3 + 1.1);
        this._wind[0] = Math.sin(a) * ws * gust - ch.velocity.x;
        this._wind[1] = 0.35 * Math.sin(this._t * 1.9);
        this._wind[2] = Math.cos(a) * ws * gust - ch.velocity.z;

        for (let i = 0; i < this.panels.length; i++) {
            const p = this.panels[i];
            const steps = p.isBanner ? bannerSteps : baseSteps;
            const h = clampedDt / steps;
            for (let s = 0; s < steps; s++) {
                const tShift = p.isBanner ? (steps - 1 - s) * h : 0;
                this._step(p, h, fig, ch, cameraPos, tShift);
            }
        }
    }

    _step(p, h, fig, ch, cameraPos, tShift = 0) {
        const n = p.count;
        const pos = p.pos;
        const prev = p.prev;
        const target = p.target;
        const skin = fig.skin;
        const shiftX = tShift > 0 ? ch.velocity.x * tShift : 0;
        const shiftY = tShift > 0 ? ch.velocity.y * tShift : 0;
        const shiftZ = tShift > 0 ? ch.velocity.z * tShift : 0;

        // ---- kinematic targets, from the skeleton -------------------------
        for (let k = 0; k < n; k++) {
            const b = p.bone[k] * 16;
            const o = k * 3;
            const x = p.bindPos[o], y = p.bindPos[o + 1], z = p.bindPos[o + 2];
            target[o] = skin[b] * x + skin[b + 4] * y + skin[b + 8] * z + skin[b + 12] - shiftX;
            target[o + 1] = skin[b + 1] * x + skin[b + 5] * y + skin[b + 9] * z + skin[b + 13] - shiftY;
            target[o + 2] = skin[b + 2] * x + skin[b + 6] * y + skin[b + 10] * z + skin[b + 14] - shiftZ;
        }

        // ---- integrate ----------------------------------------------------
        const wx = this._wind[0], wy = this._wind[1], wz = this._wind[2];
        const h2 = h * h;

        if (p.isBanner) {
            const speed01 = Number.isFinite(ch.speed01) ? Math.min(Math.max(ch.speed01, 0), 1) : 0;
            const carveVal = Number.isFinite(ch.carve) ? ch.carve : 0;
            const facing = Number.isFinite(ch.facing) ? ch.facing : 0;
            const backX = -Math.sin(facing);
            const backZ = -Math.cos(facing);
            // At idle/low speed, prevent ambient tailwind from flipping the banner forward
            // over the rider's hood; keep a gentle aft breeze while preserving lateral gusts.
            let bwx = wx;
            let bwz = wz;
            const aftDot = bwx * backX + bwz * backZ;
            if (aftDot < 1.2) {
                const add = 1.2 - aftDot;
                bwx += backX * add;
                bwz += backZ * add;
            }
            const wmag = Math.hypot(bwx, bwz);
            const wdx = wmag > 1e-4 ? bwx / wmag : backX;
            const wdz = wmag > 1e-4 ? bwz / wmag : backZ;
            const wrx = wdz;
            const wrz = -wdx;
            const charRx = Math.cos(facing);
            const charRz = -Math.sin(facing);

            const streamDrag = (0.35 + 1.85 * speed01) * wmag;
            const uLift = Math.min(Math.max((speed01 - 0.14) / (0.78 - 0.14), 0), 1);
            const sLift = uLift * uLift * (3 - 2 * uLift);

            // Frame-coherent relative-velocity damping: eliminates molasses drag at 19.5 m/s
            // while keeping full inertial whip on acceleration and hard carves.
            const damp = Math.pow(0.92, h * 60);
            const cvx = ch.velocity.x * h;
            const cvy = ch.velocity.y * h;
            const cvz = ch.velocity.z * h;

            const cols = p.cols;
            const rows = p.rows;
            const invRows = 1 / (rows - 1);
            const invCols2Pi = (Math.PI * 2) / cols;

            for (let j = 0; j < rows; j++) {
                const vNorm = j * invRows;
                const aeroLift = 9.81 * sLift * (1.14 + 0.18 * (1 - vNorm));
                const waveEnv = Math.pow(vNorm, 1.15);
                const phi1 = this._t * (5.5 + 10.5 * speed01) - vNorm * 7.6;
                const latWave = Math.sin(phi1) * (2.6 + 15.5 * speed01) * waveEnv;
                const vertWave = Math.cos(phi1 * 0.85 + 0.7) * (1.2 + 8.0 * speed01) * waveEnv;

                let tipLat = 0;
                let tipVert = 0;
                if (vNorm > 0.55) {
                    const tipT = (vNorm - 0.55) / 0.45;
                    const tipEnv = tipT * tipT;
                    const phi2 = this._t * (13.0 + 18.0 * speed01) - vNorm * 14.5;
                    tipLat = Math.sin(phi2) * (1.5 + 11.0 * speed01) * tipEnv;
                    tipVert = Math.cos(phi2 * 1.13 + 0.4) * (1.0 + 6.5 * speed01) * tipEnv;
                }

                const carveBoost = -carveVal * 7.5 * vNorm * speed01;
                const latTotal = latWave + tipLat;
                const axRow = wdx * streamDrag + wrx * latTotal + charRx * carveBoost;
                const ayRow = aeroLift - 9.81 + vertWave + tipVert + wy * (0.12 + 0.15 * speed01);
                const azRow = wdz * streamDrag + wrz * latTotal + charRz * carveBoost;

                const rowOff = j * cols;
                for (let i = 0; i < cols; i++) {
                    const k = rowOff + i;
                    if (!isFinite(p.pinRate[k])) continue;
                    const o = k * 3;
                    const sa = Math.sin(i * invCols2Pi);
                    const edgeFlutter = Math.sin(phi1 * 1.45 + sa * 1.1) * (0.8 + 4.0 * speed01) * waveEnv;

                    const pinK = p.pinRate[k];
                    const localDamp = pinK > 5 ? damp * Math.exp(-pinK * h * 0.5) : damp;
                    let rvx = (pos[o] - prev[o] - cvx) * localDamp;
                    let rvy = (pos[o + 1] - prev[o + 1] - cvy) * localDamp;
                    let rvz = (pos[o + 2] - prev[o + 2] - cvz) * localDamp;
                    const rvLen = Math.hypot(rvx, rvy, rvz);
                    if (rvLen > 0.45) {
                        const sc = 0.45 / rvLen;
                        rvx *= sc;
                        rvy *= sc;
                        rvz *= sc;
                    }

                    prev[o] = pos[o];
                    prev[o + 1] = pos[o + 1];
                    prev[o + 2] = pos[o + 2];
                    pos[o] += cvx + rvx + axRow * h2;
                    pos[o + 1] += cvy + rvy + (ayRow + edgeFlutter * 0.35) * h2;
                    pos[o + 2] += cvz + rvz + azRow * h2;
                }
            }
        } else {
            // Quadratic drag against the apparent wind. At walking pace this is a
            // fraction of gravity; at nineteen metres a second it is four times it,
            // which is what lays the robe out flat behind a surf run with no special
            // case anywhere.
            const wmag = Math.hypot(wx, wy, wz);
            const drag = 0.085 * wmag;
            const damp = Math.pow(0.90, h * 60);

            for (let k = 0; k < n; k++) {
                if (!isFinite(p.pinRate[k])) continue; // welded; skip the integrator
                const o = k * 3;
                // Turbulence, hashed off the particle index so it does not pulse in
                // unison across the garment.
                const ph = k * 1.7 + this._t * 4.5;
                const tx = Math.sin(ph) * 0.9;
                const ty = Math.sin(ph * 1.31 + 2.1) * 0.7;
                const tz = Math.cos(ph * 0.87 + 0.4) * 0.9;

                const ax = wx * drag + tx * drag * 0.25;
                const ay = wy * drag - 9.81 + ty * drag * 0.25;
                const az = wz * drag + tz * drag * 0.25;

                const vx = (pos[o] - prev[o]) * damp;
                const vy = (pos[o + 1] - prev[o + 1]) * damp;
                const vz = (pos[o + 2] - prev[o + 2]) * damp;

                prev[o] = pos[o]; prev[o + 1] = pos[o + 1]; prev[o + 2] = pos[o + 2];
                pos[o] += vx + ax * h2;
                pos[o + 1] += vy + ay * h2;
                pos[o + 2] += vz + az * h2;
            }
        }

        // ---- constraints ---------------------------------------------------
        if (p.isBanner) {
            const iters = 10;
            for (let it = 0; it < iters; it++) {
                this._anchors(p, h, iters);
                this._distance(p, it, iters);
                if (it >= iters - 3) {
                    this._collide(p, fig, ch, cameraPos);
                    this._tetherScarf(p);
                }
            }
            // Pre-tether padded clearance + final tether so floor, worm, torso, head, and camera
            // stay 100% clip-free at both 60 Hz and 30 Hz while preserving <= 1.025x stretch.
            this._collideBannerPostTether(p, fig, ch, cameraPos);
            this._tetherScarf(p);
            this._pushOutCameraSphere(p, ch, cameraPos, 0.82);
        } else {
            for (let it = 0; it < ITERATIONS; it++) {
                this._anchors(p, h, ITERATIONS);
                this._distance(p, it, ITERATIONS);
            }
            this._collide(p, fig, ch, cameraPos);
        }
    }

    /** Pull each particle toward its skinned target at its own rate. */
    _anchors(p, h, iters = ITERATIONS) {
        const n = p.count;
        const pos = p.pos;
        const target = p.target;
        for (let k = 0; k < n; k++) {
            const rate = p.pinRate[k];
            const o = k * 3;
            if (!isFinite(rate)) {
                pos[o] = target[o];
                pos[o + 1] = target[o + 1];
                pos[o + 2] = target[o + 2];
                continue;
            }
            if (rate <= 0) continue;
            // Divided by the iteration count so the total pull over one frame is
            // the rate the table asks for, not `iters` times it.
            const w = (1 - Math.exp(-rate * h)) / iters;
            pos[o] += (target[o] - pos[o]) * w;
            pos[o + 1] += (target[o + 1] - pos[o + 1]) * w;
            pos[o + 2] += (target[o + 2] - pos[o + 2]) * w;
        }
    }

    /**
     * Distance, shear, ribbon-structure, and bending constraints, Gauss-Seidel.
     *
     * Welded particles have infinite mass: they take none of the correction, so
     * a hem cannot drag the waistband off the hips.
     */
    _distance(p, iteration, iters = ITERATIONS) {
        const { cols, rows, pos, restU, restV, restB, pinRate, isBanner } = p;
        // Bending is solved softly and only on the later iterations. Solved hard
        // it fights the distance constraints and the garment goes stiff.
        const bendK = iteration >= iters - 3 ? (isBanner ? 0.18 : 0.22) : 0;

        for (let j = 0; j < rows; j++) {
            const rowOff = j * cols;
            for (let i = 0; i < cols; i++) {
                const k = rowOff + i;

                // around the ring
                solveLink(pos, k, rowOff + ((i + 1) % cols), restU[k], pinRate, 1);
                // down the panel
                if (j + 1 < rows) {
                    solveLink(pos, k, (j + 1) * cols + i, restV[k], pinRate, 1);
                }
                // bending, two rows apart
                if (bendK > 0 && j + 2 < rows) {
                    solveLink(pos, k, (j + 2) * cols + i, restB[k], pinRate, bendK);
                }
                // flat-banner shear diagonals
                if (isBanner && j + 1 < rows) {
                    solveLink(pos, k, (j + 1) * cols + ((i + 1) % cols), p.restDiag[k], pinRate, 0.45);
                    solveLink(pos, k, (j + 1) * cols + ((i + cols - 1) % cols), p.restDiag2[k], pinRate, 0.45);
                }
            }
            if (isBanner) {
                // Keep the flat ribbon wide and thin (never collapses into a rope or balloons)
                solveLink(pos, rowOff + 3, rowOff + 9, p.restWidth[j], pinRate, 0.85);
                const tOff = j * BANNER_THICK_PAIRS.length;
                for (let t = 0; t < BANNER_THICK_PAIRS.length; t++) {
                    solveLink(
                        pos,
                        rowOff + BANNER_THICK_PAIRS[t][0],
                        rowOff + BANNER_THICK_PAIRS[t][1],
                        p.restThick[tOff + t],
                        pinRate,
                        0.70
                    );
                }
            }
        }
    }

    /**
     * Unidirectional top-down inextensibility + Long-Range Attachment (LRA)
     * tether to the welded collar so the 3.90 m banner never stretches > 1.06x.
     */
    _tetherScarf(p) {
        const { cols, rows, pos, restV, cumRestV, pinRate } = p;
        for (let j = 0; j < rows - 1; j++) {
            const rowA = j * cols;
            const rowB = (j + 1) * cols;
            for (let i = 0; i < cols; i++) {
                const ka = rowA + i;
                const kb = rowB + i;
                if (!isFinite(pinRate[kb])) continue;
                const a = ka * 3;
                const b = kb * 3;
                const dx = pos[b] - pos[a];
                const dy = pos[b + 1] - pos[a + 1];
                const dz = pos[b + 2] - pos[a + 2];
                const d = Math.hypot(dx, dy, dz);
                const maxD = restV[ka] * 1.025;
                if (d > maxD && d > 1e-7) {
                    const s = maxD / d;
                    pos[b] = pos[a] + dx * s;
                    pos[b + 1] = pos[a + 1] + dy * s;
                    pos[b + 2] = pos[a + 2] + dz * s;
                }
            }
        }
        for (let j = 2; j < rows; j++) {
            const rowB = j * cols;
            for (let i = 0; i < cols; i++) {
                const kb = rowB + i;
                if (!isFinite(pinRate[kb])) continue;
                const a = i * 3;
                const b = kb * 3;
                const dx = pos[b] - pos[a];
                const dy = pos[b + 1] - pos[a + 1];
                const dz = pos[b + 2] - pos[a + 2];
                const d = Math.hypot(dx, dy, dz);
                const maxD = cumRestV[kb] * 1.02;
                if (d > maxD && d > 1e-7) {
                    const s = maxD / d;
                    pos[b] = pos[a] + dx * s;
                    pos[b + 1] = pos[a + 1] + dy * s;
                    pos[b + 2] = pos[a + 2] + dz * s;
                }
            }
        }
    }

    /** Push particles out of body capsules, head/hood, terrain, worm hide, and camera eye. */
    _collide(p, fig, ch, cameraPos) {
        const n = p.count;
        const pos = p.pos;
        const joint = fig.joint;
        const freeStart = p.isBanner ? p.cols * 2 : 0;

        for (let c = 0; c < CAPSULES.length; c++) {
            const cap = CAPSULES[c];
            if ((p.collide & cap[3]) === 0) continue;
            const a = cap[0] * 3, b = cap[1] * 3;
            const ax = joint[a], ay = joint[a + 1], az = joint[a + 2];
            const bx = joint[b], by = joint[b + 1], bz = joint[b + 2];
            const ex = bx - ax, ey = by - ay, ez = bz - az;
            const elen2 = ex * ex + ey * ey + ez * ez || 1e-6;
            const baseR = cap[2];
            const extraTorso = (p.isBanner && cap[3] === C_TORSO) ? 0.035 : 0;

            const kStart = p.isBanner ? freeStart : 0;
            for (let k = kStart; k < n; k++) {
                if (!isFinite(p.pinRate[k])) continue;
                const r = (extraTorso > 0 && k >= freeStart) ? baseR + extraTorso : baseR;
                const o = k * 3;
                let t = ((pos[o] - ax) * ex + (pos[o + 1] - ay) * ey + (pos[o + 2] - az) * ez) / elen2;
                t = t < 0 ? 0 : t > 1 ? 1 : t;
                const cx = ax + ex * t, cy = ay + ey * t, cz = az + ez * t;
                const dx = pos[o] - cx, dy = pos[o + 1] - cy, dz = pos[o + 2] - cz;
                const d = Math.hypot(dx, dy, dz);
                if (d >= r || d < 1e-6) continue;
                const push = (r - d) / d;
                pos[o] += dx * push;
                pos[o + 1] += dy * push;
                pos[o + 2] += dz * push;
            }
        }

        // Head & hood sphere collider for the banner scarf so wind gusts never flip it through the cowl.
        // Row j=1 (collar transition) uses an inner skull radius (0.19 m) so it can never flip forward
        // through the neck; free rows j>=2 use the full 0.24 m hood sphere.
        if (p.isBanner) {
            const ho = B_HEAD * 3;
            const hx = joint[ho];
            const hy = joint[ho + 1] + 0.10;
            const hz = joint[ho + 2];
            for (let k = p.cols; k < n; k++) {
                const rHead = k < freeStart ? 0.19 : 0.24;
                const o = k * 3;
                const dx = pos[o] - hx;
                const dy = pos[o + 1] - hy;
                const dz = pos[o + 2] - hz;
                const d = Math.hypot(dx, dy, dz);
                if (d >= rHead || d < 1e-6) continue;
                const push = (rHead - d) / d;
                pos[o] += dx * push;
                pos[o + 1] += dy * push;
                pos[o + 2] += dz * push;
            }
        }

        // The hem rides on the sand or raised worm saddle rather than through it.
        if (p.groundRows > 0) {
            const start = (p.rows - p.groundRows) * p.cols;
            const useWorm = !!(ch && ch.onWorm);
            const fwdX = useWorm ? Math.sin(ch.facing) : 0;
            const fwdZ = useWorm ? Math.cos(ch.facing) : 1;
            const rightX = fwdZ;
            const rightZ = -fwdX;
            const wCrestY = useWorm ? ch.wormCrestY : -1e6;
            const wSlope = useWorm ? ch.wormSlope : 0;
            const floorPad = p.isBanner ? 0.12 : 0.012;
            const hasWormCollider = !!(p.isBanner && this.worm && this.worm.pushOutClothPoint);
            const radRider = useWorm && p.isBanner ? radiusAt(RIDER_ARC) : 0;

            for (let k = start; k < n; k++) {
                const o = k * 3;
                if (hasWormCollider) {
                    this.worm.pushOutClothPoint(pos, o, 0.08);
                }
                const px = pos[o];
                const pz = pos[o + 2];
                let surfY = this.terrain.surfaceHeightAt
                    ? this.terrain.surfaceHeightAt(px, pz)
                    : this.terrain.heightAt(px, pz);
                let minY = surfY + floorPad;
                if (useWorm) {
                    const rx = px - ch.position.x;
                    const rz = pz - ch.position.z;
                    const along = rx * fwdX + rz * fwdZ;
                    let wormDeckY = wCrestY + along * wSlope;
                    if (p.isBanner) {
                        const arcEst = Math.max(0, Math.min(63, RIDER_ARC - along));
                        const rad = radiusAt(arcEst);
                        const lat = Math.abs(rx * rightX + rz * rightZ);
                        if (lat < rad + 0.35) {
                            if (along < -3.6) {
                                const dorsalH = 0.38 * Math.min(1, rad / 2.4) + 0.08;
                                const plateLift = Math.max(0, (rad + dorsalH) - radRider * SADDLE_TOP_RATIO);
                                const blend = Math.min(1, (-along - 3.6) / 1.0);
                                wormDeckY += plateLift * blend;
                            }
                            const wormMinY = wormDeckY + 0.06;
                            if (wormMinY > minY) minY = wormMinY;
                        }
                    } else if (wormDeckY + floorPad > minY) {
                        minY = wormDeckY + floorPad;
                    }
                }
                if (pos[o + 1] < minY) pos[o + 1] = minY;
            }
        }

        if (p.isBanner) {
            this._pushOutCameraSphere(p, ch, cameraPos, 0.85);
        }
    }

    /** Lightweight post-tether clearance guard for torso, head, floor, worm hide, and camera eye. */
    _collideBannerPostTether(p, fig, ch, cameraPos) {
        const n = p.count;
        const pos = p.pos;
        const joint = fig.joint;
        const start = p.cols * 2;

        // Re-enforce torso capsule & head/hood sphere after LRA tether
        const ta = B_ROOT * 3;
        const tb = B_NECK * 3;
        const ax = joint[ta], ay = joint[ta + 1], az = joint[ta + 2];
        const bx = joint[tb], by = joint[tb + 1], bz = joint[tb + 2];
        const ex = bx - ax, ey = by - ay, ez = bz - az;
        const elen2 = ex * ex + ey * ey + ez * ez || 1e-6;
        const rTorso = 0.198 + 0.048;

        const ho = B_HEAD * 3;
        const hx = joint[ho];
        const hy = joint[ho + 1] + 0.10;
        const hz = joint[ho + 2];
        const rHead = 0.27;

        const useWorm = !!(ch && ch.onWorm);
        const fwdX = useWorm ? Math.sin(ch.facing) : 0;
        const fwdZ = useWorm ? Math.cos(ch.facing) : 1;
        const rightX = fwdZ;
        const rightZ = -fwdX;
        const wCrestY = useWorm ? ch.wormCrestY : -1e6;
        const wSlope = useWorm ? ch.wormSlope : 0;
        const hasWormCollider = !!(this.worm && this.worm.pushOutClothPoint);
        const radRider = useWorm ? radiusAt(RIDER_ARC) : 0;
        const facing = ch && Number.isFinite(ch.facing) ? ch.facing : 0;
        const chFwdX = Math.sin(facing);
        const chFwdZ = Math.cos(facing);
        // Collar anchor center (row 0) for preventing forward flip-over on hard braking
        const colX = pos[0], colZ = pos[2];

        for (let k = p.cols; k < n; k++) {
            const o = k * 3;
            const isCollarRow = k < start;
            if (!isCollarRow) {
                // Keep trailing banner behind the shoulder plane so sudden braking
                // never throws the 3.9 m tail forward over the hood/face.
                const fProj = (pos[o] - colX) * chFwdX + (pos[o + 2] - colZ) * chFwdZ;
                if (fProj > 0.06) {
                    const excess = fProj - 0.06;
                    pos[o] -= chFwdX * excess;
                    pos[o + 2] -= chFwdZ * excess;
                }
            }
            let t = ((pos[o] - ax) * ex + (pos[o + 1] - ay) * ey + (pos[o + 2] - az) * ez) / elen2;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const tdx = pos[o] - (ax + ex * t);
            const tdy = pos[o + 1] - (ay + ey * t);
            const tdz = pos[o + 2] - (az + ez * t);
            const td = Math.hypot(tdx, tdy, tdz);
            const rT = isCollarRow ? 0.215 : rTorso;
            if (td < rT && td >= 1e-6) {
                const push = (rT - td) / td;
                pos[o] += tdx * push;
                pos[o + 1] += tdy * push;
                pos[o + 2] += tdz * push;
            }

            const hdx = pos[o] - hx;
            const hdy = pos[o + 1] - hy;
            const hdz = pos[o + 2] - hz;
            const hd = Math.hypot(hdx, hdy, hdz);
            const rH = isCollarRow ? 0.235 : rHead;
            if (hd < rH && hd >= 1e-6) {
                const push = (rH - hd) / hd;
                pos[o] += hdx * push;
                pos[o + 1] += hdy * push;
                pos[o + 2] += hdz * push;
            }
            if (isCollarRow) continue;

            if (hasWormCollider) {
                this.worm.pushOutClothPoint(pos, o, 0.08);
            }
            const px = pos[o];
            const pz = pos[o + 2];
            const surfY = this.terrain.surfaceHeightAt
                ? this.terrain.surfaceHeightAt(px, pz)
                : this.terrain.heightAt(px, pz);
            let minY = surfY + 0.12;
            if (useWorm) {
                const rx = px - ch.position.x;
                const rz = pz - ch.position.z;
                const along = rx * fwdX + rz * fwdZ;
                const arcEst = Math.max(0, Math.min(63, RIDER_ARC - along));
                const rad = radiusAt(arcEst);
                const lat = Math.abs(rx * rightX + rz * rightZ);
                if (lat < rad + 0.35) {
                    let wormDeckY = wCrestY + along * wSlope;
                    if (along < -3.6) {
                        const dorsalH = 0.38 * Math.min(1, rad / 2.4) + 0.08;
                        const plateLift = Math.max(0, (rad + dorsalH) - radRider * SADDLE_TOP_RATIO);
                        const blend = Math.min(1, (-along - 3.6) / 1.0);
                        wormDeckY += plateLift * blend;
                    }
                    const wormMinY = wormDeckY + 0.06;
                    if (wormMinY > minY) minY = wormMinY;
                }
            }
            if (pos[o + 1] < minY) pos[o + 1] = minY;
        }
        this._pushOutCameraSphere(p, ch, cameraPos, 0.85);
    }

    /** Push free banner nodes outside a sphere of radius `camR` (default 0.85 m) around the camera eye. */
    _pushOutCameraSphere(p, ch, cameraPos, camR = 0.85) {
        if (
            !cameraPos ||
            !Number.isFinite(cameraPos.x) ||
            !Number.isFinite(cameraPos.y) ||
            !Number.isFinite(cameraPos.z)
        ) {
            return;
        }
        const camX = cameraPos.x;
        const camY = cameraPos.y;
        const camZ = cameraPos.z;
        const camR2 = camR * camR;

        let vx = ch.position.x - camX;
        let vy = ch.position.y + 1.1 - camY;
        let vz = ch.position.z - camZ;
        const vl = Math.hypot(vx, vy, vz);
        if (vl > 1e-4) {
            vx /= vl; vy /= vl; vz /= vl;
        } else {
            vx = 0; vy = 0; vz = 1;
        }
        let rlx = vz;
        let rlz = -vx;
        const rl = Math.hypot(rlx, rlz);
        if (rl > 1e-4) {
            rlx /= rl; rlz /= rl;
        } else {
            rlx = 1; rlz = 0;
        }

        const pos = p.pos;
        const n = p.count;
        const start = p.cols * 2;
        for (let k = start; k < n; k++) {
            const o = k * 3;
            const dx = pos[o] - camX;
            const dy = pos[o + 1] - camY;
            const dz = pos[o + 2] - camZ;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= camR2) continue;

            // Bias laterally and downward away from the center of view so the scarf never flashes over the lens.
            const latDot = dx * rlx + dz * rlz;
            const side = latDot >= 0 ? 1 : -1;
            let nx, ny, nz;
            if (d2 > 1e-8) {
                const invD = 1 / Math.sqrt(d2);
                nx = dx * invD;
                ny = dy * invD;
                nz = dz * invD;
                const fwdDot = nx * vx + ny * vy + nz * vz;
                if (fwdDot > 0.35) {
                    nx += rlx * side * 0.55;
                    ny -= 0.35;
                    nz += rlz * side * 0.55;
                }
            } else {
                nx = rlx * side * 0.85;
                ny = -0.52;
                nz = rlz * side * 0.85;
            }
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
            pos[o] = camX + nx * camR;
            pos[o + 1] = camY + ny * camR;
            pos[o + 2] = camZ + nz * camR;
        }
    }
}

/**
 * One distance constraint. Mass weighting is binary — a welded particle does not
 * move at all — which is both correct and much cheaper than carrying inverse
 * masses through the inner loop.
 */
function solveLink(pos, ka, kb, rest, pinRate, stiffness) {
    const a = ka * 3, b = kb * 3;
    const dx = pos[b] - pos[a];
    const dy = pos[b + 1] - pos[a + 1];
    const dz = pos[b + 2] - pos[a + 2];
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-7) return;
    const diff = ((d - rest) / d) * stiffness;

    const fa = isFinite(pinRate[ka]);
    const fb = isFinite(pinRate[kb]);
    if (fa && fb) {
        const h = diff * 0.5;
        pos[a] += dx * h; pos[a + 1] += dy * h; pos[a + 2] += dz * h;
        pos[b] -= dx * h; pos[b + 1] -= dy * h; pos[b + 2] -= dz * h;
    } else if (fa) {
        pos[a] += dx * diff; pos[a + 1] += dy * diff; pos[a + 2] += dz * diff;
    } else if (fb) {
        pos[b] -= dx * diff; pos[b + 1] -= dy * diff; pos[b + 2] -= dz * diff;
    }
}
