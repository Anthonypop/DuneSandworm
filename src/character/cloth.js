/**
 * Garment simulation: verlet cloth on coarse grids.
 *
 * The rider wears four simulated pieces: a long robe with a trailing train, a
 * cloak over the shoulders, two sleeves with loose cuffs, and a long scarf
 * anchored at the neck. Riding a sandworm means the cloth lives in a hard
 * apparent wind for most of the game, so the scarf and cloak are tuned to
 * stream out behind the rider and stay readable at worm speed.
 *
 * Each garment is a closed tube of particles, `cols` around by `rows` down.
 * The scarf uses the same tube with a flattened ring, wide across and thin
 * through, which renders as a ribbon. The grids stay coarse because the
 * render mesh does not use them directly: the vertex shader reconstructs a
 * smooth surface from them with Catmull-Rom, so tessellation and simulation
 * cost stay decoupled. Doubling the visible smoothness costs nothing here.
 *
 * Every particle carries a bind-pose position and one bone. Its kinematic
 * target each frame is that bind position pushed through the bone's skinning
 * matrix, exactly what a rigidly skinned vertex would do. A per-particle
 * `pinRate` decides how hard it is pulled toward that target, in 1/second:
 *
 *   Infinity   the waistband, the collar, the scarf wrap at the neck. Welded.
 *   10-60      follows the body closely, with a frame or two of give.
 *   1-5        follows loosely. This range reads as cloth.
 *   0.15-0.5   shape memory only. Stops a free hem or scarf tip collapsing
 *              into a rope, and holds the authored drape at rest.
 *
 * The pull is a rate for a concrete reason: a "0.05 blend" applied 165 times
 * a second is a 12 ms time constant, which is a weld. Anything time based in
 * a system that also has to survive a frame rate change gets written as a
 * rate.
 *
 * Wind is apparent wind: the field wind minus the rider's own velocity,
 * vertical velocity included, so a breach arc presses the cloth down on the
 * way up and lifts it on the way down. Drag is quadratic with a soft cap, so
 * streaming keeps growing with speed while the acceleration stays inside
 * what the constraint solver can hold. Each panel carries its own drag,
 * flutter, bending and damping values: the scarf answers the wind hardest,
 * the sleeves least.
 *
 * Stability at speed comes from five places: substeps that shrink as the
 * apparent wind rises, the soft drag cap, a per-particle velocity clamp,
 * diagonal shear constraints that stop a panel diamonding under load, and
 * constraint iterations that step up with wind speed so a streaming scarf
 * holds its length through a breach landing. Flutter amplitude saturates
 * softly for the same reason: past full stream, extra speed should read
 * as a tauter ribbon with faster ripples, and tip whip stays bounded.
 *
 * Allocation: none per frame. All state is typed arrays sized at construction.
 */

import { S } from "../core/settings.js";
import {
    B_ROOT, B_CHEST, B_UPPER_L, B_FORE_L, B_HAND_L,
    B_UPPER_R, B_FORE_R, B_HAND_R, B_NECK, B_SHIN_L, B_SHIN_R,
    B_THIGH_L, B_THIGH_R, B_FOOT_L, B_FOOT_R,
} from "./figure.js";
import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";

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
        /** Rows at the bottom that check the sand surface. */
        this.groundRows = spec.groundRows || 0;
        /** Wind response tuning. The scarf runs high, the sleeves low. */
        this.drag = spec.drag !== undefined ? spec.drag : 1;
        this.flutter = spec.flutter !== undefined ? spec.flutter : 0.6;
        this.bend = spec.bend !== undefined ? spec.bend : 0.22;
        this.damp = spec.damp !== undefined ? spec.damp : 0.90;
        this.lift = spec.lift || 0;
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

        // Rest lengths: around the ring, down the panel, the bending pair two
        // rows apart, and both diagonals. The diagonals carry shear, which is
        // what stops a streaming panel twisting into a diamond lattice.
        // Measured from the bind pose, so the garment's rest shape is its
        // authored shape.
        this.restU = new Float32Array(n);
        this.restV = new Float32Array(n);
        this.restB = new Float32Array(n);
        this.restD = new Float32Array(n);
        this.restE = new Float32Array(n);

        // Per-particle flutter phase and freedom. Phase advances down the
        // panel so gusts travel along the cloth as a wave. Freedom is 0 at
        // the anchored edge and 1 at the free edge, and scales flutter and
        // lift so tips move most.
        this.phase = new Float32Array(n);
        this.free01 = new Float32Array(n);
        for (let j = 0; j < this.rows; j++) {
            for (let i = 0; i < this.cols; i++) {
                const k = j * this.cols + i;
                this.phase[k] = j * 0.85 + i * 0.55;
                this.free01[k] = this.rows > 1 ? j / (this.rows - 1) : 0;
            }
        }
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
                    const bd = ((j + 1) * cols + ((i + 1) % cols)) * 3;
                    this.restD[j * cols + i] = dist3(bindPos, a, bindPos, bd);
                    const be = ((j + 1) * cols + ((i + cols - 1) % cols)) * 3;
                    this.restE[j * cols + i] = dist3(bindPos, a, bindPos, be);
                }
                if (j + 2 < rows) {
                    const bb = ((j + 2) * cols + i) * 3;
                    this.restB[j * cols + i] = dist3(bindPos, a, bindPos, bb);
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
 * The robe: a long tube from the waist, flaring to a hem cut high at the
 * front so the boots read, with a long train behind. At worm speed the train
 * lifts and streams, and it carries the rider silhouette from behind. The
 * front to back asymmetry is what makes the silhouette move in a carve.
 */
function makeRobe() {
    const p = new ClothPanel({
        // Thirty-six columns is set by the fold count. Nine pleats need four
        // samples each to survive the grid at all, and the Catmull-Rom
        // reconstruction turns four samples per fold into a clean wave.
        // Twenty columns aliased them into a wobble.
        name: "robe", cols: 36, rows: 13, matId: M_ROBE,
        renderCols: 72, renderRows: 36,
        // Metres of surface, so the shader's weave and slub scales are physical.
        weaveU: 1.85, weaveV: 1.18,
        aoTop: 0.55, aoBottom: 0.40,
        collide: C_TORSO | C_LEGS, groundRows: 2,
        drag: 1.05, flutter: 0.45, bend: 0.22, damp: 0.905,
    });

    const RATE = [Infinity, 30, 10, 4, 1.6, 0.9, 0.55, 0.4, 0.32, 0.27, 0.23, 0.2, 0.2];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const sa = Math.sin(a), ca = Math.cos(a);
            // The flare accelerates downward, and the back flares furthest.
            // That extra fabric becomes the train.
            const f = Math.pow(v, 1.2);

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

            // ca = +1 at the front, -1 at the back. The hem hangs lowest at
            // the crest of a fold, where there is most fabric to hang. In
            // phase with the pleat it produced a row of hard spikes instead.
            //
            // Cut high at the front and long at the back. Ankle length all
            // the way round hides the boots, and with the boots hidden the
            // foot planting solve is invisible. The back hem now reaches
            // near the feet, so the train reads long even before speed
            // lifts it.
            const hemY = 0.260 + 0.240 * ca - 0.048 * Math.sin(a * 7 + 0.6);
            const y = 0.990 + (hemY - 0.990) * v;

            const rx = (0.158 + (0.360 - 0.158) * f) * pleat;
            const rz = (0.128 + (0.340 - 0.128) * f * (1 - 0.16 * ca)) * pleat;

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
 * The cloak: clears the shoulders, falls past the waist at the back, and
 * stops higher at the front. At speed it lifts off the back and streams as
 * one wide sheet above the robe train. It also catches the light on the
 * shoulders, which is the read that says "layered" from fifteen metres.
 */
function makeMantle() {
    const p = new ClothPanel({
        name: "mantle", cols: 28, rows: 10, matId: M_MANTLE,
        renderCols: 64, renderRows: 30,
        weaveU: 1.45, weaveV: 0.88,
        aoTop: 0.85, aoBottom: 0.50,
        collide: C_TORSO | C_ARM_L | C_ARM_R,
        drag: 1.3, flutter: 0.8, bend: 0.18, damp: 0.915, lift: 0.55,
    });

    const RATE = [Infinity, 40, 14, 5, 2.2, 1.1, 0.65, 0.45, 0.34, 0.28];
    // The collar has to clear the torso it sits on: start it inside the
    // shoulders (0.176 across) and the top of the cloak only emerges at the
    // shoulder line, which reads as a flat plate bolted to the chest.
    const RAD = [
        [0.00, 0.176, 0.148],
        [0.18, 0.224, 0.178],
        [0.50, 0.252, 0.212],
        [1.00, 0.302, 0.272],
    ];
    // The front hem stays near the elbow so the forearms and cuffs read
    // below it. The back hem drops well past the waist, giving the cloak
    // enough length to stream clear of the robe train.
    const YT = [
        [0.00, 1.442, 0],
        [0.18, 1.358, 0],
        [0.50, 1.218, 0],
        [1.00, 0.000, 0], // filled per column below
    ];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const [rx, rz] = curve(RAD, v);
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const sa = Math.sin(a), ca = Math.cos(a);
            // Front hangs shorter than the back, and the edge scallops with
            // the folds rather than cutting a clean arc. Back hem near
            // y 0.68, front hem near y 1.16.
            YT[3][1] = 0.920 + 0.240 * ca + 0.040 * Math.sin(a * 7 + 1.4);
            const y = curve(YT, v)[0];
            const pleat = 1 + v * (0.075 * Math.sin(a * 7 + 1.4) + 0.032 * Math.sin(a * 11 + 3.0));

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
 * wrist, where a long flared cuff trails in the wind. A fully free sleeve
 * looks wonderful for about four seconds and then slides off the elbow.
 */
function makeSleeve(side) {
    const s = side === 0 ? -1 : 1;
    const p = new ClothPanel({
        name: "sleeve" + side, cols: 10, rows: 8, matId: M_ROBE,
        renderCols: 26, renderRows: 22,
        weaveU: 0.46, weaveV: 0.74,
        aoTop: 0.6, aoBottom: 0.48,
        collide: side === 0 ? C_ARM_L : C_ARM_R,
        drag: 0.95, flutter: 0.5, bend: 0.22, damp: 0.90,
    });

    const UP = [s * 0.185, 1.400, 0.000];
    const EL = [s * 0.230, 1.123, 0.000];
    const WR = [s * 0.243, 0.866, 0.016];

    // Beyond the wrist, continuing the forearm's direction.
    let dx = WR[0] - EL[0], dy = WR[1] - EL[1], dz = WR[2] - EL[2];
    const dl = Math.hypot(dx, dy, dz);
    dx /= dl; dy /= dl; dz /= dl;

    // (segment, t, radius) per row. Segment 0 = upper arm, 1 = forearm,
    // 2 = past the wrist.
    const ROWS = [
        [0, 0.00, 0.084], [0, 0.45, 0.076], [0, 1.00, 0.072],
        [1, 0.40, 0.068], [1, 0.75, 0.064], [1, 1.00, 0.061],
        [2, 0.070, 0.074], [2, 0.200, 0.105],
    ];
    const BONE = [
        B_UPPER_L, B_UPPER_L, B_UPPER_L,
        B_FORE_L, B_FORE_L, B_FORE_L, B_FORE_L, B_HAND_L,
    ];
    const BONE_R = [
        B_UPPER_R, B_UPPER_R, B_UPPER_R,
        B_FORE_R, B_FORE_R, B_FORE_R, B_FORE_R, B_HAND_R,
    ];
    const RATE = [Infinity, 50, 26, 40, 18, 9, 4, 0.9];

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

/**
 * The scarf: the signature piece. A long ribbon anchored at the back of the
 * neck, built as a flattened tube so it shares the garment solver and the
 * Catmull-Rom surface reconstruction. The ring runs 0.21 m across and about
 * 0.03 m through, tapering to a soft point at the tip.
 *
 * The bind pose drapes back and down in a shallow S, roughly 1.8 m of cloth
 * ending behind the knees. Shape memory holds that drape at rest. At riding
 * speed the drag term is several times gravity, so the whole length lifts
 * and streams behind the head, with flutter waves travelling to the tip.
 *
 * Material slot M_TRIM is the trim and scarf slot. Its colour lives in the
 * character palette, outside this file.
 */
function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 12, rows: 16, matId: M_TRIM,
        // Render rows 72: the vertex weave ribs need about four vertices
        // per rib along the length or they shimmer at speed.
        renderCols: 28, renderRows: 72,
        // Weave U matches the flattened ring perimeter, so thread scale
        // stays physical across the ribbon face.
        weaveU: 0.44, weaveV: 1.90,
        aoTop: 0.90, aoBottom: 0.60,
        collide: C_TORSO, groundRows: 0,
        drag: 1.55, flutter: 1.15, bend: 0.12, damp: 0.945, lift: 1.15,
    });

    const RATE = [
        Infinity, 26, 8, 3.5, 1.8, 1.1, 0.8, 0.62,
        0.5, 0.44, 0.4, 0.37, 0.35, 0.34, 0.33, 0.32,
    ];

    // Centreline as a quadratic Bezier in (y, z): neck, out behind the
    // shoulders, then down to the tip behind the knees.
    const P0 = [1.505, -0.115], P1 = [1.420, -0.850], P2 = [0.520, -1.420];

    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const w0 = (1 - v) * (1 - v), w1 = 2 * (1 - v) * v, w2 = v * v;
        const cy = w0 * P0[0] + w1 * P1[0] + w2 * P2[0];
        const cz = w0 * P0[1] + w1 * P1[1] + w2 * P2[1];
        // Gentle sideways S so the rest shape already breaks symmetry and
        // the streaming scarf waves instead of locking into a straight line.
        const cx = 0.055 * Math.sin(v * 2.2) * v;

        // Tangent of the Bezier, then the in-plane normal. The ring width
        // runs across X and the thin axis runs along the normal, so the
        // ribbon lies flat when it streams.
        let ty = 2 * (1 - v) * (P1[0] - P0[0]) + 2 * v * (P2[0] - P1[0]);
        let tz = 2 * (1 - v) * (P1[1] - P0[1]) + 2 * v * (P2[1] - P1[1]);
        const tl = Math.hypot(ty, tz) || 1;
        ty /= tl; tz /= tl;
        const ny = -tz, nz = ty;

        // Width tapers toward the tip, with a gentle sail flare through
        // the middle third. The extra area there is what the wind grabs,
        // so the ribbon streams as a sheet and the tip stays a point.
        // Thickness stays small everywhere.
        const rx = (0.105 - 0.020 * v - 0.040 * v * v)
                 * (1 + 0.10 * Math.sin(Math.PI * v));
        const rz = 0.016 - 0.006 * v;

        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const sa = Math.sin(a), ca = Math.cos(a);
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = cx + rx * sa;
            p.bindPos[o + 1] = cy + rz * ca * ny;
            p.bindPos[o + 2] = cz + rz * ca * nz;
            // The wrap follows the neck. The tail targets the chest frame,
            // which turns far less than the head, so looking around leaves
            // the streaming tail alone.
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

/**
 * Constraint relaxation iterations. Six stopped the robe looking rubbery at
 * surf speed. Seven holds the longer scarf and cloak at worm speed.
 */
const ITERATIONS = 7;

/** Capsule table: [boneA, boneB, radius, mask]. Rebuilt from joints each frame. */
const CAPSULES = [
    [B_ROOT, B_NECK, 0.175, C_TORSO],
    [B_THIGH_L, B_SHIN_L, 0.125, C_LEGS],
    [B_SHIN_L, B_FOOT_L, 0.098, C_LEGS],
    [B_THIGH_R, B_SHIN_R, 0.125, C_LEGS],
    [B_SHIN_R, B_FOOT_R, 0.098, C_LEGS],
    [B_UPPER_L, B_FORE_L, 0.078, C_ARM_L],
    [B_FORE_L, B_HAND_L, 0.068, C_ARM_L],
    [B_UPPER_R, B_FORE_R, 0.078, C_ARM_R],
    [B_FORE_R, B_HAND_R, 0.068, C_ARM_R],
];

export class ClothSolver {
    /**
     * @param {ClothPanel[]} panels
     * @param {{heightAt(x:number,z:number):number}} terrain
     */
    constructor(panels, terrain) {
        this.panels = panels;
        this.terrain = terrain;
        this._wind = new Float32Array(3);
        this._acc = new Float32Array(3);
        this._wmag = 0;
        this._iterations = ITERATIONS;
        this._t = 0;
    }

    /**
     * @param {number} dt
     * @param {import("./figure.js").Figure} fig
     * @param {import("./controller.js").CharacterController} ch
     */
    update(dt, fig, ch) {
        this._t += dt;

        // ---- apparent wind ----------------------------------------------
        const a = (S.windDirection * Math.PI) / 180;
        const ws = 3.2 * S.windStrength;
        // Gusts, so a standing rider's cloth is never dead still.
        const gust = 1 + 0.35 * Math.sin(this._t * 0.7) + 0.18 * Math.sin(this._t * 2.3 + 1.1);
        this._wind[0] = Math.sin(a) * ws * gust - ch.velocity.x;
        // Vertical velocity counts too. A breach arc throws air down past
        // the rider on the way up, then lifts the cloth on the way down.
        this._wind[1] = 0.35 * Math.sin(this._t * 1.9) - (ch.velocity.y || 0) * 0.85;
        this._wind[2] = Math.cos(a) * ws * gust - ch.velocity.z;
        const wmag = Math.hypot(this._wind[0], this._wind[1], this._wind[2]);
        this._wmag = wmag;

        // Substeps shrink as the apparent wind rises. Verlet with hard pins
        // is stable at one step, and a long step at worm speed lets a hem
        // overshoot through the legs before the collision pass sees it.
        // Capping the total step at 1/30 keeps a frame rate dip reading as
        // brief slow cloth, which beats an explosion every time.
        let h = Math.min(dt, 1 / 30);
        const targetH = wmag > 34 ? 1 / 150
                      : wmag > 24 ? 1 / 120
                      : wmag > 14 ? 1 / 90 : 1 / 60;
        let steps = Math.ceil(h / targetH);
        const maxSteps = wmag > 34 ? 5 : 4;
        if (steps < 1) steps = 1;
        if (steps > maxSteps) steps = maxSteps;
        h /= steps;

        // Iterations step up with wind. The panels are tiny, so two extra
        // relaxation passes at full stream cost almost nothing and buy
        // back the length the drag term tries to stretch out of the scarf.
        this._iterations = wmag > 26 ? ITERATIONS + 2
                         : wmag > 16 ? ITERATIONS + 1 : ITERATIONS;

        for (let s = 0; s < steps; s++) {
            for (let i = 0; i < this.panels.length; i++) {
                this._step(this.panels[i], h, fig);
            }
        }
    }

    _step(p, h, fig) {
        const n = p.count;
        const pos = p.pos;
        const prev = p.prev;
        const target = p.target;
        const skin = fig.skin;

        // ---- kinematic targets, from the skeleton -------------------------
        for (let k = 0; k < n; k++) {
            const b = p.bone[k] * 16;
            const o = k * 3;
            const x = p.bindPos[o], y = p.bindPos[o + 1], z = p.bindPos[o + 2];
            target[o] = skin[b] * x + skin[b + 4] * y + skin[b + 8] * z + skin[b + 12];
            target[o + 1] = skin[b + 1] * x + skin[b + 5] * y + skin[b + 9] * z + skin[b + 13];
            target[o + 2] = skin[b + 2] * x + skin[b + 6] * y + skin[b + 10] * z + skin[b + 14];
        }

        // ---- integrate ----------------------------------------------------
        // Quadratic drag against the apparent wind, with a soft cap. At
        // walking pace drag is a fraction of gravity. At twenty metres a
        // second the scarf feels about five times gravity and streams flat.
        // Past that the cap bends the curve over, so doubling speed adds
        // streaming and flutter while peak acceleration stays inside what
        // seven constraint iterations can hold.
        const wx = this._wind[0], wy = this._wind[1], wz = this._wind[2];
        const wmag = this._wmag;
        const wdir = wmag > 1e-5 ? 1 / wmag : 0;
        const dragAcc = 0.115 * wmag * wmag / (1 + Math.pow(wmag / 31, 1.5)) * p.drag;
        const dax = wx * wdir * dragAcc;
        const day = wy * wdir * dragAcc;
        const daz = wz * wdir * dragAcc;

        // Flutter grows with wind and toward the free edge. Phase advances
        // down the panel, so each gust travels along the cloth as a wave
        // with a frequency that rises with speed.
        // Soft saturation through tanh: near-linear at riding speed,
        // bounded through a breach gust, so the tip never whips.
        const flutterAmp = p.flutter * 34 * Math.tanh(wmag / 34) * 0.24;
        const flutterFreq = 5 + Math.min(wmag, 36) * 0.55;
        const liftAcc = p.lift * Math.min(wmag, 34) * Math.min(wmag, 34) * 0.0022;

        const damp = Math.pow(p.damp, h * 60);
        const h2 = h * h;
        // Velocity clamp, metres per second. Teleports, breach landings and
        // settle mismatches all arrive here as one huge implicit velocity.
        // The allowance rides on top of the apparent wind speed, because
        // world space cloth legitimately travels at rider speed. Clamping
        // the excess keeps the cloth attached through all of them.
        const maxDisp = (wmag + 18) * h;
        const maxDisp2 = maxDisp * maxDisp;

        for (let k = 0; k < n; k++) {
            if (!isFinite(p.pinRate[k])) continue; // welded; skip the integrator
            const o = k * 3;

            // NaN guard. A poisoned particle resets onto its target and the
            // panel heals in a frame, instead of vanishing for the session.
            if (!isFinite(pos[o] + pos[o + 1] + pos[o + 2])) {
                pos[o] = prev[o] = target[o];
                pos[o + 1] = prev[o + 1] = target[o + 1];
                pos[o + 2] = prev[o + 2] = target[o + 2];
                continue;
            }

            const free = p.free01[k];
            const env = 0.2 + 0.8 * free * free;
            const ph = p.phase[k] - this._t * flutterFreq;
            const tx = Math.sin(ph) * flutterAmp * env;
            const ty = Math.sin(ph * 1.31 + 2.1) * flutterAmp * env * 0.8;
            const tz = Math.cos(ph * 0.87 + 0.4) * flutterAmp * env;

            const ax = dax + tx;
            const ay = day - 9.81 + ty + liftAcc * free;
            const az = daz + tz;

            let vx = (pos[o] - prev[o]) * damp;
            let vy = (pos[o + 1] - prev[o + 1]) * damp;
            let vz = (pos[o + 2] - prev[o + 2]) * damp;
            const v2 = vx * vx + vy * vy + vz * vz;
            if (v2 > maxDisp2) {
                const s = maxDisp / Math.sqrt(v2);
                vx *= s; vy *= s; vz *= s;
            }

            prev[o] = pos[o]; prev[o + 1] = pos[o + 1]; prev[o + 2] = pos[o + 2];
            pos[o] += vx + ax * h2;
            pos[o + 1] += vy + ay * h2;
            pos[o + 2] += vz + az * h2;
        }

        // ---- constraints ---------------------------------------------------
        for (let it = 0; it < this._iterations; it++) {
            this._anchors(p, h);
            this._distance(p, it);
        }
        this._collide(p, fig);
    }

    /** Pull each particle toward its skinned target at its own rate. */
    _anchors(p, h) {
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
            // Divided by the iteration count, so the total pull over one
            // step equals the rate the table asks for.
            const w = (1 - Math.exp(-rate * h)) / this._iterations;
            pos[o] += (target[o] - pos[o]) * w;
            pos[o + 1] += (target[o + 1] - pos[o + 1]) * w;
            pos[o + 2] += (target[o + 2] - pos[o + 2]) * w;
        }
    }

    /**
     * Distance and bending constraints, Gauss-Seidel.
     *
     * Welded particles have infinite mass: they take none of the correction, so
     * a hem cannot drag the waistband off the hips.
     */
    _distance(p, iteration) {
        const { cols, rows, pos, restU, restV, restB, restD, restE, pinRate } = p;
        // Bending is solved softly and only on the later iterations. Solved
        // hard it fights the distance constraints and the garment goes stiff.
        // The scarf bends easiest, the robe holds its pleats hardest.
        const bendK = iteration >= this._iterations - 3 ? p.bend : 0;

        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < cols; i++) {
                const k = j * cols + i;

                // around the ring
                solveLink(pos, k, j * cols + ((i + 1) % cols), restU[k], pinRate, 1);
                if (j + 1 < rows) {
                    // down the panel
                    solveLink(pos, k, (j + 1) * cols + i, restV[k], pinRate, 1);
                    // both diagonals, soft. Shear resistance keeps a
                    // streaming panel rectangular under load and stops the
                    // scarf ribbon twisting into a rope.
                    solveLink(pos, k, (j + 1) * cols + ((i + 1) % cols), restD[k], pinRate, 0.25);
                    solveLink(pos, k, (j + 1) * cols + ((i + cols - 1) % cols), restE[k], pinRate, 0.25);
                }
                // bending, two rows apart
                if (bendK > 0 && j + 2 < rows) {
                    solveLink(pos, k, (j + 2) * cols + i, restB[k], pinRate, bendK);
                }
            }
        }
    }

    /** Push particles out of the body capsules and off the sand. */
    _collide(p, fig) {
        const n = p.count;
        const pos = p.pos;
        const joint = fig.joint;

        for (let c = 0; c < CAPSULES.length; c++) {
            const cap = CAPSULES[c];
            if ((p.collide & cap[3]) === 0) continue;
            const a = cap[0] * 3, b = cap[1] * 3;
            const ax = joint[a], ay = joint[a + 1], az = joint[a + 2];
            const bx = joint[b], by = joint[b + 1], bz = joint[b + 2];
            const ex = bx - ax, ey = by - ay, ez = bz - az;
            const elen2 = ex * ex + ey * ey + ez * ez || 1e-6;
            const r = cap[2];

            for (let k = 0; k < n; k++) {
                if (!isFinite(p.pinRate[k])) continue;
                const o = k * 3;
                let t = ((pos[o] - ax) * ex + (pos[o + 1] - ay) * ey + (pos[o + 2] - az) * ez) / elen2;
                t = t < 0 ? 0 : t > 1 ? 1 : t;
                const cx = ax + ex * t, cy = ay + ey * t, cz = az + ez * t;
                let dx = pos[o] - cx, dy = pos[o + 1] - cy, dz = pos[o + 2] - cz;
                const d = Math.hypot(dx, dy, dz);
                if (d >= r || d < 1e-6) continue;
                const push = (r - d) / d;
                pos[o] += dx * push;
                pos[o + 1] += dy * push;
                pos[o + 2] += dz * push;
            }
        }

        // The robe hem rides on the sand rather than through it. Only the
        // bottom rows check, because that is the only place it can happen
        // and `heightAt` is a filtered lookup, far from free. The scarf and
        // cloak skip the ground entirely: they stream above the worm.
        if (p.groundRows > 0) {
            const start = (p.rows - p.groundRows) * p.cols;
            for (let k = start; k < n; k++) {
                const o = k * 3;
                const g = this.terrain.heightAt(pos[o], pos[o + 2]) + 0.012;
                if (pos[o + 1] < g) pos[o + 1] = g;
            }
        }
    }
}

/**
 * One distance constraint. Mass weighting is binary: a welded particle does
 * not move at all. That is both correct and much cheaper than carrying
 * inverse masses through the inner loop.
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
