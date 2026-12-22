/**
 * Procedural character geometry.
 *
 * Nothing here is authored in a DCC tool. Every surface is a lofted tube, a
 * swept ring or a Bezier-blended shell evaluated from the bind-pose skeleton, so
 * the whole figure is a few hundred lines of tables and a smooth-normal pass.
 *
 * Three meshes come out, because three different vertex programs drive them:
 *
 *   body   linearly blend-skinned to the bones — head, cowl, torso, arms,
 *          trousers, boots, belt.
 *   cloth  driven from the simulated garment grids, sampled with Catmull-Rom in
 *          the vertex shader so a 24x14 solve renders as a smooth surface.
 *   fur    shell fur: the same rim ring emitted N times, each pushed further
 *          along its normal, alpha-tested into strands.
 *
 * Normals are never derived analytically. Everything is built as positions plus
 * indices and then run through one area-weighted smooth-normal pass, which is
 * both less code and immune to the sign errors that analytic normals on a swept
 * surface invite. Closed rings share their seam vertex rather than duplicating
 * it, so the seam is smooth too.
 *
 * Build time only — none of this runs after load, and it allocates freely.
 */

import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import {
    B_ROOT, B_SPINE, B_CHEST, B_NECK, B_HEAD, B_HOOD,
    B_UPPER_L, B_FORE_L, B_HAND_L, B_UPPER_R, B_FORE_R, B_HAND_R,
    B_THIGH_L, B_SHIN_L, B_FOOT_L, B_THIGH_R, B_SHIN_R, B_FOOT_R,
} from "./figure.js";

// ------------------------------------------------------------- material slots
export const M_ROBE = 0;     // stillsuit body, dark charcoal segmented panels
export const M_MANTLE = 1;   // desert cloak and hood outer, umber
export const M_TUNIC = 2;    // sand face wrap and lining
export const M_LEATHER = 3;  // harness, belt, gloves, boots
export const M_SKIN = 4;     // face, deep in shade
export const M_TRIM = 5;     // spice-orange trim and pennant
export const M_SCARF = 6;    // weathered ash-grey woven banner scarf
export const M_FUR = 6;      // legacy alias for slot 6
export const M_HARDWARE = 7; // bronze hooks, tubes, buckles

/** Segments around a limb. 14 is smooth at the distances this is seen from. */
const SEG = 14;

// -----------------------------------------------------------------------------

class Builder {
    constructor() {
        this.pos = [];
        this.nrm = [];
        this.uv = [];
        /** (matId, ao) on the body; (shellT, ao) on the fur. */
        this.aux = [];
        this.bi = [];       // bone indices, 4 per vertex
        this.bw = [];       // bone weights, 4 per vertex
        this.idx = [];
        /** Fur supplies its own normals; everything else has them derived. */
        this.explicitNormals = false;
    }

    /** @returns {number} the new vertex's index */
    vert(x, y, z, u, v, matId, ao, b0, w0, b1, w1) {
        this.pos.push(x, y, z);
        this.nrm.push(0, 0, 0);
        this.uv.push(u, v);
        this.aux.push(matId, ao);
        this.bi.push(b0, b1 || 0, 0, 0);
        this.bw.push(w0, w1 || 0, 0, 0);
        return this.pos.length / 3 - 1;
    }

    normal(vi, x, y, z) {
        this.nrm[vi * 3] = x;
        this.nrm[vi * 3 + 1] = y;
        this.nrm[vi * 3 + 2] = z;
    }

    tri(a, b, c) {
        this.idx.push(a, b, c);
    }

    quad(a, b, c, d) {
        // Both diagonals of every quad get used across the mesh, alternating is
        // not worth the bookkeeping on shapes this smooth.
        this.idx.push(a, b, c, a, c, d);
    }
}

/**
 * Area-weighted smooth normals.
 *
 * Area weighting rather than plain averaging: a long thin triangle at a cap
 * would otherwise pull the pole normal off toward its own plane.
 */
function computeNormals(pos, idx) {
    const n = new Float32Array(pos.length);
    for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        // Un-normalised cross product: its length is twice the triangle area,
        // which is exactly the weight we want.
        const fx = uy * vz - uz * vy;
        const fy = uz * vx - ux * vz;
        const fz = ux * vy - uy * vx;
        n[a] += fx; n[a + 1] += fy; n[a + 2] += fz;
        n[b] += fx; n[b + 1] += fy; n[b + 2] += fz;
        n[c] += fx; n[c + 1] += fy; n[c + 2] += fz;
    }
    for (let i = 0; i < n.length; i += 3) {
        const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
        n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
    }
    return n;
}

/**
 * Loft a closed tube through a list of rings.
 *
 * Each ring is `[cx, cy, cz, rx, rz, ao, b0, w0, b1, w1]` and the cross-section
 * plane is derived from the direction to the neighbouring rings, so a limb that
 * bends in the bind pose still gets circular sections rather than sheared ones.
 *
 * @param {Builder} B
 * @param {number[][]} rings
 * @param {number} matId
 * @param {[number,number,number]} ref reference axis the section frame avoids
 */
function loft(B, rings, matId, ref, capStart, capEnd) {
    const n = rings.length;
    const first = [];
    let prevRow = null;
    let vAcc = 0;

    for (let r = 0; r < n; r++) {
        const cur = rings[r];
        const prev = rings[Math.max(0, r - 1)];
        const next = rings[Math.min(n - 1, r + 1)];

        let ax = next[0] - prev[0], ay = next[1] - prev[1], az = next[2] - prev[2];
        let al = Math.hypot(ax, ay, az) || 1;
        ax /= al; ay /= al; az /= al;

        // U = axis x ref, W = axis x U — the two axes of the section plane.
        let ux = ay * ref[2] - az * ref[1];
        let uy = az * ref[0] - ax * ref[2];
        let uz = ax * ref[1] - ay * ref[0];
        let ul = Math.hypot(ux, uy, uz) || 1;
        ux /= ul; uy /= ul; uz /= ul;
        const wx = ay * uz - az * uy;
        const wy = az * ux - ax * uz;
        const wz = ax * uy - ay * ux;

        if (r > 0) {
            vAcc += Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
        }

        // Texture coordinates are metres of surface, not normalised. Every
        // scale in the fabric shader — the weave, the yarn slub — is a physical
        // size, and normalised UVs would make each of them a different size on
        // every part of the body.
        const circ = Math.PI * (cur[3] + cur[4]);

        const row = [];
        for (let s = 0; s < SEG; s++) {
            const a = (s / SEG) * Math.PI * 2;
            const ca = Math.cos(a), sa = Math.sin(a);
            const px = cur[0] + ux * cur[3] * sa + wx * cur[4] * ca;
            const py = cur[1] + uy * cur[3] * sa + wy * cur[4] * ca;
            const pz = cur[2] + uz * cur[3] * sa + wz * cur[4] * ca;
            row.push(B.vert(
                px, py, pz,
                (s / SEG) * circ, vAcc,
                matId, cur[5], cur[6], cur[7], cur[8], cur[9]
            ));
        }

        if (prevRow) {
            for (let s = 0; s < SEG; s++) {
                const s2 = (s + 1) % SEG;
                B.quad(prevRow[s], prevRow[s2], row[s2], row[s]);
            }
        }
        if (r === 0) first.push(...row);
        prevRow = row;
    }

    // Caps: a fan to a centre vertex placed on the ring's own axis.
    if (capStart) capRing(B, rings[0], rings[1], first, matId, true);
    if (capEnd) capRing(B, rings[n - 1], rings[n - 2], prevRow, matId, false);
}

function capRing(B, ring, neighbour, row, matId, isStart) {
    let ax = ring[0] - neighbour[0], ay = ring[1] - neighbour[1], az = ring[2] - neighbour[2];
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al; ay /= al; az /= al;
    const ext = Math.max(ring[3], ring[4]) * 0.7;
    const c = B.vert(
        ring[0] + ax * ext, ring[1] + ay * ext, ring[2] + az * ext,
        0.5, 0.5, matId, ring[5], ring[6], ring[7], ring[8], ring[9]
    );
    for (let s = 0; s < SEG; s++) {
        const s2 = (s + 1) % SEG;
        if (isStart) B.tri(c, row[s2], row[s]);
        else B.tri(c, row[s], row[s2]);
    }
}

/** Bone blend along the spine, by bind-pose height. */
function spineBones(y) {
    if (y < 1.06) {
        const t = Math.min(1, Math.max(0, (y - 0.88) / 0.18));
        return [B_ROOT, 1 - t * 0.5, B_SPINE, t * 0.5];
    }
    if (y < 1.26) {
        const t = (y - 1.06) / 0.20;
        return [B_SPINE, 1 - t, B_CHEST, t];
    }
    const t = Math.min(1, (y - 1.26) / 0.20);
    return [B_CHEST, 1 - t * 0.35, B_NECK, t * 0.35];
}

/** Ring helper: `[cx,cy,cz, rx,rz, ao, b0,w0,b1,w1]`. */
function ring(cx, cy, cz, rx, rz, ao, bones) {
    return [cx, cy, cz, rx, rz, ao, bones[0], bones[1], bones[2], bones[3]];
}

/** Rings along a straight bone segment, interpolating radius and bone weights. */
function limbRings(x0, y0, z0, x1, y1, z1, r0, r1, steps, boneA, boneB, ao, from, to) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        // Weight ramps from boneA to boneB across the segment's lower half, so
        // the joint bends smoothly instead of creasing at one ring.
        const w = Math.min(1, Math.max(0, (t - from) / (to - from)));
        const r = r0 + (r1 - r0) * t;
        out.push(ring(
            x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t,
            r, r, ao, [boneA, 1 - w, boneB, w]
        ));
    }
    return out;
}


/**
 * A thin tube along a point path: harness straps, water tube, maker hooks.
 * Points are [x, y, z, bone]. Radius tapers r0 to r1 along the path.
 */
function tube(B, points, r0, r1, matId) {
    const rings = [];
    for (let i = 0; i < points.length; i++) {
        const t = points.length > 1 ? i / (points.length - 1) : 0;
        const r = r0 + (r1 - r0) * t;
        rings.push(ring(points[i][0], points[i][1], points[i][2], r, r, 0.55,
            [points[i][3], 1, 0, 0]));
    }
    loft(B, rings, matId, [0, 0, 1], true, true);
}

// -----------------------------------------------------------------------------
//  Body
// -----------------------------------------------------------------------------

/**
 * The figure under the garments: head, cowl, torso, arms, trousers, boots.
 *
 * Most of this is only seen in slivers — the robe covers the torso, the mantle
 * covers the shoulders. What is genuinely on screen is the hood silhouette, the
 * boots, and the forearms, so that is where the ring counts go.
 */
/**
 * Assemble raw bind-pose body geometry (shared by `buildBody` and offline verification).
 */
export function buildBodyData() {
    const B = new Builder();

    // ---- torso ------------------------------------------------------------
    const torso = [];
    // Round 11 entirely new rider: broad armored chest, pinched waist,
    // flared hips. Silhouette reads new from every angle while the
    // skeleton, IK and cloth physics stay as systems.
    const TORSO = [
        [0.86, 0.152, 0.118], [0.96, 0.124, 0.096], [1.05, 0.104, 0.084], // reference cinched waist
        [1.14, 0.124, 0.096], [1.23, 0.158, 0.108], [1.32, 0.188, 0.118],
        [1.40, 0.196, 0.120], [1.47, 0.164, 0.106],
    ];
    for (let i = 0; i < TORSO.length; i++) {
        const [y, rx, rz] = TORSO[i];
        torso.push(ring(0, y, 0, rx, rz, 0.72, spineBones(y)));
    }
    loft(B, torso, M_ROBE, [0, 0, 1], true, false);

    // Shoulder pauldrons: wide armored shells, the new silhouette anchor.
    for (const sgn of [-1, 1]) {
        const pauldron = [
            ring(sgn * 0.205, 1.335, 0, 0.118, 0.128, 0.62, [B_CHEST, 1, 0, 0]),
            ring(sgn * 0.225, 1.415, 0, 0.132, 0.140, 0.70, [B_CHEST, 1, 0, 0]),
            ring(sgn * 0.215, 1.485, 0, 0.104, 0.116, 0.76, [B_CHEST, 0.7, B_NECK, 0.3]),
            ring(sgn * 0.185, 1.525, 0, 0.058, 0.070, 0.80, [B_NECK, 1, 0, 0]),
        ];
        loft(B, pauldron, M_LEATHER, [0, 0, 1], true, true);
        const trim = [
            ring(sgn * 0.228, 1.405, 0, 0.134, 0.142, 0.72, [B_CHEST, 1, 0, 0]),
            ring(sgn * 0.230, 1.428, 0, 0.133, 0.141, 0.74, [B_CHEST, 1, 0, 0]),
        ];
        loft(B, trim, M_TRIM, [0, 0, 1], false, false);
    }
    // Angular chest plate over the suit, flat front, bronze rim.
    const plate = [
        ring(0, 1.205, 0.018, 0.168, 0.098, 0.66, spineBones(1.21)),
        ring(0, 1.315, 0.022, 0.196, 0.104, 0.72, spineBones(1.32)),
        ring(0, 1.420, 0.016, 0.182, 0.100, 0.70, spineBones(1.42)),
    ];
    loft(B, plate, M_HARDWARE, [0, 0, 1], false, false);
    // Long draped scarf down the chest, reference 2 face wrap language.
    const drape = [
        ring(-0.045, 1.520, 0.105, 0.085, 0.030, 0.42, spineBones(1.52)),
        ring(0.010, 1.330, 0.145, 0.105, 0.032, 0.44, spineBones(1.33)),
        ring(0.065, 1.120, 0.140, 0.095, 0.030, 0.42, spineBones(1.12)),
        ring(0.085, 0.960, 0.130, 0.070, 0.026, 0.40, spineBones(0.96)),
    ];
    loft(B, drape, M_TUNIC, [0, 0, 1], true, true);
    // Hanging waist ties with tassel ends, reference cinch detail.
    for (const tx of [-0.055, 0.0, 0.055]) {
        tube(B, [
            [tx, 1.000, 0.128, B_ROOT], [tx * 1.3, 0.860, 0.150, B_ROOT],
            [tx * 1.5, 0.720, 0.145, B_ROOT],
        ], 0.010, 0.007, M_TRIM);
        tube(B, [
            [tx * 1.5, 0.720, 0.145, B_ROOT], [tx * 1.7, 0.640, 0.150, B_ROOT],
        ], 0.020, 0.004, M_ROBE);
    }
    // Layered skirt overskirt band at the hips, reference garment layer.
    const overskirt = [
        ring(0, 0.920, 0, 0.168, 0.136, 0.60, spineBones(0.92)),
        ring(0, 0.845, 0, 0.196, 0.160, 0.56, spineBones(0.85)),
        ring(0, 0.790, 0, 0.210, 0.172, 0.52, spineBones(0.79)),
    ];
    loft(B, overskirt, M_MANTLE, [0, 0, 1], false, false);
    // Baggy cargo trousers detail, reference 2: cargo pockets, hanging
    // straps and chain loops at the hips.
    for (const sgn of [-1, 1]) {
        const pocket = [
            ring(sgn * 0.205, 0.700, 0.045, 0.062, 0.085, 0.55, [sgn < 0 ? B_THIGH_L : B_THIGH_R, 1, 0, 0]),
            ring(sgn * 0.215, 0.560, 0.045, 0.068, 0.090, 0.52, [sgn < 0 ? B_THIGH_L : B_THIGH_R, 1, 0, 0]),
            ring(sgn * 0.205, 0.470, 0.040, 0.058, 0.080, 0.50, [sgn < 0 ? B_SHIN_L : B_SHIN_R, 1, 0, 0]),
        ];
        loft(B, pocket, M_LEATHER, [0, 0, 1], true, true);
        tube(B, [
            [sgn * 0.150, 0.950, 0.090, B_ROOT], [sgn * 0.190, 0.760, 0.115, sgn < 0 ? B_THIGH_L : B_THIGH_R],
            [sgn * 0.175, 0.600, 0.100, sgn < 0 ? B_THIGH_L : B_THIGH_R],
        ], 0.012, 0.010, M_LEATHER);
        tube(B, [
            [sgn * 0.165, 0.930, -0.040, B_ROOT], [sgn * 0.215, 0.780, -0.020, sgn < 0 ? B_THIGH_L : B_THIGH_R],
            [sgn * 0.200, 0.660, 0.030, sgn < 0 ? B_THIGH_L : B_THIGH_R],
        ], 0.006, 0.006, M_HARDWARE);
        // Arm band and wrapped forearm bands.
        const band = [
            ring(sgn * 0.238, 1.270, 0, 0.082, 0.082, 0.60, [sgn < 0 ? B_UPPER_L : B_UPPER_R, 1, 0, 0]),
            ring(sgn * 0.244, 1.215, 0, 0.080, 0.080, 0.58, [sgn < 0 ? B_UPPER_L : B_UPPER_R, 1, 0, 0]),
        ];
        loft(B, band, M_TUNIC, [0, 0, 1], false, false);
        for (let wi = 0; wi < 3; wi++) {
            const wy = 1.020 - wi * 0.055;
            const wrap = [
                ring(sgn * (0.256 + wi * 0.002), wy, 0.008, 0.088, 0.088, 0.58, [sgn < 0 ? B_FORE_L : B_FORE_R, 1, 0, 0]),
                ring(sgn * (0.257 + wi * 0.002), wy - 0.030, 0.009, 0.087, 0.087, 0.56, [sgn < 0 ? B_FORE_L : B_FORE_R, 1, 0, 0]),
            ];
            loft(B, wrap, M_TUNIC, [0, 0, 1], false, false);
        }
    }
    // Back banner pole with spice pennant: tall silhouette marker that
    // streams the eye up while the scarf streams back.
    tube(B, [
        [0.07, 1.02, -0.13, B_SPINE], [0.085, 1.38, -0.16, B_CHEST],
        [0.09, 1.72, -0.19, B_CHEST], [0.09, 1.94, -0.21, B_CHEST],
    ], 0.009, 0.006, M_HARDWARE);
    const pennant = [
        ring(0.09, 1.94, -0.21, 0.006, 0.006, 0.8, [B_CHEST, 1, 0, 0]),
        ring(0.09, 1.86, -0.34, 0.030, 0.008, 0.78, [B_CHEST, 1, 0, 0]),
        ring(0.09, 1.78, -0.52, 0.012, 0.005, 0.74, [B_CHEST, 1, 0, 0]),
        ring(0.09, 1.74, -0.66, 0.002, 0.002, 0.70, [B_CHEST, 1, 0, 0]),
    ];
    loft(B, pennant, M_TRIM, [1, 0, 0], true, true);

    // ---- belt -------------------------------------------------------------
    const belt = [
        ring(0, 0.955, 0, 0.166, 0.132, 0.62, spineBones(0.955)),
        ring(0, 1.000, 0, 0.172, 0.138, 0.70, spineBones(0.995)),
        ring(0, 1.040, 0, 0.158, 0.126, 0.62, spineBones(1.035)),
    ];
    loft(B, belt, M_LEATHER, [0, 0, 1], false, false);

    // ---- chest harness ------------------------------------------------------
    // Two horizontal bands plus vertical and diagonal straps over the suit.
    // Straps are thin tubes hugging the torso surface, skinned to spine bones
    // by height so they bend with the chest exactly as the torso does.
    for (const [hy, brx, brz] of [[1.345, 0.205, 0.132], [1.185, 0.140, 0.108]]) {
        const band = [
            ring(0, hy - 0.022, 0, brx - 0.004, brz - 0.004, 0.60, spineBones(hy)),
            ring(0, hy, 0, brx, brz, 0.66, spineBones(hy)),
            ring(0, hy + 0.022, 0, brx - 0.004, brz - 0.004, 0.60, spineBones(hy)),
        ];
        loft(B, band, M_LEATHER, [0, 0, 1], false, false);
    }
    for (const sx of [-0.072, 0.072]) {
        tube(B, [
            [sx, 1.40, 0.107, B_CHEST], [sx, 1.26, 0.105, B_CHEST],
            [sx, 1.12, 0.089, B_SPINE], [sx, 1.00, 0.091, B_ROOT],
        ], 0.017, 0.017, M_LEATHER);
        tube(B, [
            [sx, 1.40, -0.107, B_CHEST], [sx, 1.26, -0.105, B_CHEST],
            [sx, 1.12, -0.089, B_SPINE], [sx, 1.00, -0.091, B_ROOT],
        ], 0.017, 0.017, M_LEATHER);
    }
    // Diagonal chest strap, front only, with a bronze buckle block.
    tube(B, [
        [-0.105, 1.385, 0.094, B_CHEST], [-0.04, 1.30, 0.122, B_CHEST],
        [0.04, 1.21, 0.118, B_SPINE], [0.105, 1.13, 0.064, B_SPINE],
    ], 0.020, 0.020, M_LEATHER);
    tube(B, [
        [-0.02, 1.285, 0.130, B_CHEST], [0.02, 1.245, 0.130, B_CHEST],
    ], 0.026, 0.026, M_HARDWARE);

    // ---- belt pouches -------------------------------------------------------
    for (const pa of [-0.85, 0.85, 3.14]) {
        const px = Math.sin(pa) * 0.150, pz = Math.cos(pa) * 0.122;
        const pouch = [
            ring(px, 0.905, pz, 0.030, 0.026, 0.50, spineBones(0.95)),
            ring(px, 0.950, pz, 0.038, 0.032, 0.56, spineBones(0.95)),
            ring(px, 0.995, pz, 0.036, 0.030, 0.58, spineBones(0.99)),
        ];
        loft(B, pouch, M_LEATHER, [0, 0, 1], true, false);
        const flap = [
            ring(px, 0.995, pz, 0.039, 0.033, 0.60, spineBones(0.99)),
            ring(px, 1.020, pz, 0.037, 0.031, 0.60, spineBones(1.02)),
        ];
        loft(B, flap, M_TRIM, [0, 0, 1], false, true);
    }

    // ---- water tube ---------------------------------------------------------
    // From the chest harness up the right side to the face wrap. Two tube
    // runs so the upper run rides the head bone and turns with the face.
    tube(B, [
        [0.095, 1.30, 0.105, B_CHEST], [0.125, 1.40, 0.085, B_CHEST],
        [0.118, 1.50, 0.070, B_NECK],
    ], 0.0085, 0.0085, M_HARDWARE);
    tube(B, [
        [0.118, 1.50, 0.070, B_HEAD], [0.095, 1.58, 0.082, B_HEAD],
        [0.055, 1.615, 0.095, B_HEAD],
    ], 0.0085, 0.0075, M_HARDWARE);

    // ---- neck + head ------------------------------------------------------
    const neck = [
        ring(0, 1.42, -0.005, 0.062, 0.058, 0.35, [B_NECK, 1, B_HEAD, 0]),
        ring(0, 1.50, 0.000, 0.058, 0.055, 0.30, [B_NECK, 0.5, B_HEAD, 0.5]),
        ring(0, 1.56, 0.002, 0.062, 0.060, 0.28, [B_HEAD, 1, 0, 0]),
    ];
    loft(B, neck, M_SKIN, [0, 0, 1], false, false);

    // The skull. Deliberately featureless: the face stays in shadow under the
    // cowl, and a half-finished face is far worse than a silhouette. It carries
    // a heavy baked occlusion so the cavity reads dark even when the sun swings
    // round to face it.
    const head = [];
    for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI;
        const y = HEAD_C[1] - Math.cos(a) * 0.105;
        const r = Math.sin(a);
        head.push(ring(
            0, y, HEAD_C[2] + r * 0.006,
            0.082 * r + 0.004, 0.092 * r + 0.004,
            0.22, [B_HEAD, 1, 0, 0]
        ));
    }
    loft(B, head, M_SKIN, [0, 0, 1], true, true);

    // A scarf across the lower face, as in the reference. It is what stops the
    // shadowed skull reading as an empty hood.
    const scarf = [
        ring(0, 1.545, 0.010, 0.090, 0.096, 0.30, [B_HEAD, 1, 0, 0]),
        ring(0, 1.595, 0.014, 0.098, 0.104, 0.34, [B_HEAD, 1, 0, 0]),
        ring(0, 1.645, 0.010, 0.094, 0.100, 0.30, [B_HEAD, 1, 0, 0]),
        ring(0, 1.685, 0.004, 0.084, 0.090, 0.28, [B_HEAD, 1, 0, 0]),
        ring(0, 1.712, 0.002, 0.078, 0.086, 0.26, [B_HEAD, 1, 0, 0]),
    ];
    loft(B, scarf, M_TUNIC, [0, 0, 1], false, false);
    const wrapStripe = [
        ring(0, 1.592, 0.012, 0.095, 0.101, 0.36, [B_HEAD, 1, 0, 0]),
        ring(0, 1.608, 0.012, 0.095, 0.101, 0.36, [B_HEAD, 1, 0, 0]),
    ];
    loft(B, wrapStripe, M_TRIM, [0, 0, 1], false, false);

    buildHood(B);

    // ---- arms -------------------------------------------------------------
    for (let a = 0; a < 2; a++) {
        const s = a === 0 ? -1 : 1;
        const up = a === 0 ? B_UPPER_L : B_UPPER_R;
        const fo = a === 0 ? B_FORE_L : B_FORE_R;
        const hd = a === 0 ? B_HAND_L : B_HAND_R;

        const upper = limbRings(
            s * 0.215, 1.415, 0, s * 0.252, 1.123, 0,
            0.072, 0.054, 4, up, fo, 0.55, 0.72, 1.0
        );
        loft(B, upper, M_ROBE, [0, 0, 1], true, false);

        const fore = limbRings(
            s * 0.252, 1.123, 0, s * 0.262, 0.866, 0.016,
            0.056, 0.052, 4, fo, hd, 0.62, 0.75, 1.0
        );
        loft(B, fore, M_ROBE, [0, 0, 1], false, false);

        // The hand is a mitt. Fingers at this distance are three pixels of
        // noise; a clean silhouette reads better and costs nothing.
        const hand = [
            ring(s * 0.262, 0.866, 0.016, 0.044, 0.038, 0.55, [hd, 1, 0, 0]),
            ring(s * 0.264, 0.815, 0.024, 0.050, 0.040, 0.55, [hd, 1, 0, 0]),
            ring(s * 0.266, 0.770, 0.032, 0.046, 0.036, 0.52, [hd, 1, 0, 0]),
            ring(s * 0.267, 0.740, 0.038, 0.030, 0.026, 0.50, [hd, 1, 0, 0]),
        ];
        // Forearm guard: a leather shell over the outer forearm.
        const guard = limbRings(
            s * 0.258, 1.060, 0.004, s * 0.266, 0.885, 0.014,
            0.082, 0.078, 3, fo, hd, 0.60, 0.8, 1.0
        );
        loft(B, guard, M_LEATHER, [0, 0, 1], true, true);

        loft(B, hand, M_LEATHER, [0, 0, 1], false, true);

        // Maker hook: bronze curve gripped in the hand, tip swept forward.
        // Skinned wholly to the hand bone so it follows every pose, cast and
        // surf alike, with zero extra physics.
        tube(B, [
            [s * 0.264, 0.845, 0.020, hd], [s * 0.278, 0.700, 0.018, hd],
            [s * 0.288, 0.565, 0.035, hd], [s * 0.288, 0.485, 0.105, hd],
            [s * 0.280, 0.490, 0.195, hd], [s * 0.270, 0.565, 0.245, hd],
        ], 0.0145, 0.0075, M_HARDWARE);
        tube(B, [
            [s * 0.264, 0.850, 0.020, hd], [s * 0.269, 0.770, 0.019, hd],
        ], 0.017, 0.017, M_LEATHER);
    }

    // ---- legs and boots ---------------------------------------------------
    for (let l = 0; l < 2; l++) {
        const s = l === 0 ? -1 : 1;
        const th = l === 0 ? B_THIGH_L : B_THIGH_R;
        const sh = l === 0 ? B_SHIN_L : B_SHIN_R;
        const ft = l === 0 ? B_FOOT_L : B_FOOT_R;

        const thigh = limbRings(
            s * 0.108, 0.905, 0, s * 0.108, 0.460, 0,
            0.142, 0.104, 5, th, sh, 0.5, 0.74, 1.0
        );
        loft(B, thigh, M_ROBE, [0, 0, 1], true, false);

        // Trousers narrow to the ankle then flare into the boot shaft.
        const shin = [
            ring(s * 0.108, 0.460, 0, 0.092, 0.092, 0.55, [sh, 1, 0, 0]),
            ring(s * 0.108, 0.360, 0.004, 0.072, 0.072, 0.55, [sh, 1, 0, 0]),
            ring(s * 0.108, 0.270, 0.006, 0.064, 0.064, 0.52, [sh, 1, 0, 0]),
            ring(s * 0.100, 0.200, 0.006, 0.075, 0.076, 0.48, [sh, 0.6, ft, 0.4]),
            ring(s * 0.100, 0.140, 0.004, 0.080, 0.082, 0.44, [sh, 0.25, ft, 0.75]),
            ring(s * 0.100, 0.100, 0.000, 0.074, 0.078, 0.42, [ft, 1, 0, 0]),
        ];
        loft(B, shin, M_ROBE, [0, 0, 1], false, false);

        // Knee pad shell and a spice cuff ring at the boot top.
        const knee = [
            ring(s * 0.100, 0.505, 0.004, 0.094, 0.094, 0.52, [th, 0.35, sh, 0.65]),
            ring(s * 0.100, 0.455, 0.006, 0.096, 0.096, 0.55, [sh, 1, 0, 0]),
            ring(s * 0.100, 0.405, 0.006, 0.088, 0.088, 0.52, [sh, 1, 0, 0]),
        ];
        loft(B, knee, M_LEATHER, [0, 0, 1], true, true);
        const cuff = [
            ring(s * 0.100, 0.175, 0.005, 0.083, 0.085, 0.50, [sh, 0.4, ft, 0.6]),
            ring(s * 0.100, 0.145, 0.004, 0.084, 0.086, 0.50, [sh, 0.25, ft, 0.75]),
        ];
        loft(B, cuff, M_TRIM, [0, 0, 1], false, false);

        // The boot runs along the foot's own axis, so it swings with the ankle
        // roll rather than being a block bolted to the shin.
        // Rings 0..4 have a flat sole at exact y = 0.000 m in bind pose; ring 5
        // toe tip carries a +0.004 m rocker while ankle sits at y = 0.090 m.
        const boot = [
            ring(s * 0.100, 0.052, -0.088, 0.046, 0.052, 0.35, [ft, 1, 0, 0]),
            ring(s * 0.100, 0.058, -0.050, 0.056, 0.058, 0.38, [ft, 1, 0, 0]),
            ring(s * 0.100, 0.056, 0.010, 0.058, 0.056, 0.42, [ft, 1, 0, 0]),
            ring(s * 0.100, 0.048, 0.078, 0.056, 0.048, 0.45, [ft, 1, 0, 0]),
            ring(s * 0.108, 0.042, 0.175, 0.052, 0.042, 0.48, [ft, 1, 0, 0]),
            ring(s * 0.108, 0.032, 0.235, 0.030, 0.028, 0.48, [ft, 1, 0, 0]),
        ];
        const bootStartVert = B.pos.length / 3;
        loft(B, boot, M_LEATHER, [0, 1, 0], true, true);
        // Flatten the bottom sole vertices (with ref = [0,1,0], W points downward so
        // s = 0, 1, SEG - 1 form the flat underside of each cross-section ring).
        for (let r = 0; r < boot.length; r++) {
            const soleY = r < 5 ? 0.0 : 0.004;
            for (let si = 0; si < SEG; si++) {
                const vi = bootStartVert + r * SEG + si;
                const a = (si / SEG) * Math.PI * 2;
                const ca = Math.cos(a);
                const yIdx = vi * 3 + 1;
                if (ca > 0.72) {
                    B.pos[yIdx] = soleY;
                } else if (B.pos[yIdx] < soleY) {
                    B.pos[yIdx] = soleY;
                }
            }
        }
    }

    return B;
}

export function buildBody(scene) {
    return finishSkinned(scene, "charBody", buildBodyData());
}

/**
 * The cowl.
 *
 * Built as a swept Bezier: each strand runs from a point on the face-opening rim
 * to a point on the ring where the hood meets the shoulders, bowed outward by a
 * control point that is pushed furthest over the crown. That gives a genuinely
 * deep hood with a rolled opening, rather than a sphere with a hole in it.
 *
 * The rim curve this produces is reused verbatim by the fur trim, so the two can
 * never drift apart.
 */
const HOOD_COLS = 34;
const HOOD_ROWS = 9;
const HEAD_C = [0, 1.655, 0.005];
const FACE_DIR = (() => {
    const v = [0, -0.28, 0.96];
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
})();

/** Face-opening rim point at parameter `s` (0 = crown, 0.5 = under the chin). */
export function hoodRimPoint(s, out) {
    const a = s * Math.PI * 2;
    // U spans the rim horizontally, W vertically, both perpendicular to FACE_DIR.
    const ux = 1, uy = 0, uz = 0;
    const wx = FACE_DIR[1] * uz - FACE_DIR[2] * uy;
    const wy = FACE_DIR[2] * ux - FACE_DIR[0] * uz;
    const wz = FACE_DIR[0] * uy - FACE_DIR[1] * ux;
    const cx = HEAD_C[0] + FACE_DIR[0] * 0.105;
    const cy = HEAD_C[1] + FACE_DIR[1] * 0.105;
    const cz = HEAD_C[2] + FACE_DIR[2] * 0.105;
    out[0] = cx + ux * 0.134 * Math.sin(a) + wx * 0.196 * Math.cos(a);
    out[1] = cy + uy * 0.134 * Math.sin(a) + wy * 0.196 * Math.cos(a);
    out[2] = cz + uz * 0.134 * Math.sin(a) + wz * 0.196 * Math.cos(a);
    return out;
}

function hoodBasePoint(s, out) {
    const a = s * Math.PI * 2;
    out[0] = 0.268 * Math.sin(a);
    out[1] = 1.318;
    out[2] = -0.020 - 0.224 * Math.cos(a);
    return out;
}

function buildHood(B) {
    const rim = [0, 0, 0];
    const base = [0, 0, 0];
    let prevRow = null;

    for (let r = 0; r <= HOOD_ROWS; r++) {
        const t = r / HOOD_ROWS;
        const row = [];
        for (let c = 0; c < HOOD_COLS; c++) {
            const s = c / HOOD_COLS;
            hoodRimPoint(s, rim);
            hoodBasePoint(s, base);

            // Control point.
            //
            // Not the chord's midpoint pushed away from the skull: at the crown
            // the chord runs from a rim point above and in front of the head to
            // a base point below and behind it, straight through the skull, so
            // its midpoint is already inside the head and "away from the head
            // centre" points down into the shoulders.
            //
            // The control direction has to be stated, not derived. It sweeps
            // from up-and-back over the crown, through sideways at the temples,
            // to down-and-forward under the chin — which is the same sweep the
            // rim parameter already makes, so it comes straight off `s`.
            const a = s * Math.PI * 2;
            const sa = Math.sin(a), ca = Math.cos(a);
            let nx = sa * 1.0;
            let ny = ca * 0.84;
            let nz = ca * -0.54;
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
            // Radius out from the head: widest over the crown, tightest at the
            // throat, which is what gives the cowl its peak.
            const rad = 0.238 + 0.105 * ca;
            const mx = HEAD_C[0] + nx * rad;
            const my = HEAD_C[1] + ny * rad;
            const mz = HEAD_C[2] + nz * rad;

            const it = 1 - t;
            const px = it * it * rim[0] + 2 * it * t * mx + t * t * base[0];
            const py = it * it * rim[1] + 2 * it * t * my + t * t * base[1];
            const pz = it * it * rim[2] + 2 * it * t * mz + t * t * base[2];

            // Occlusion: the inside of a cowl sees almost no sky. It is the
            // single cheapest thing that makes a hood read as deep.
            const ao = 0.34 + 0.55 * Math.min(1, t * 2.2);
            // UVs in metres: the rim is about a metre round and the sweep from
            // rim to shoulder about 45 cm.
            row.push(B.vert(px, py, pz, s * 1.02, t * 0.45, M_MANTLE, ao, B_HOOD, 1, 0, 0));
        }
        if (prevRow) {
            for (let c = 0; c < HOOD_COLS; c++) {
                const c2 = (c + 1) % HOOD_COLS;
                B.quad(prevRow[c], prevRow[c2], row[c2], row[c]);
            }
        }
        prevRow = row;
    }
}

// -----------------------------------------------------------------------------
//  Fur
// -----------------------------------------------------------------------------

/** Shells per fur band. Below about 18 the layering is visible as banding. */
const HOOD_SHELLS = 22;
const CUFF_SHELLS = 18;

/**
 * Shell fur.
 *
 * A trim band is modelled as a partial torus around the edge it decorates: a
 * ring of cross-sections, each an arc of directions pointing away from the
 * garment. That surface is then emitted once per shell, each copy pushed
 * further along its own direction, and the fragment shader alpha-tests a hashed
 * strand field whose threshold rises with the shell parameter — so strands
 * taper, end at different lengths, and the band reads as fur rather than as a
 * smooth sausage.
 *
 * Bone-bound rather than cloth-bound, deliberately: the hood rim rides the hood
 * bone and the cuffs ride the forearms, both of which are rigid. Binding fur to
 * a simulated surface would need the shell direction to come out of the cloth
 * solve — a second vertex program, for very little visible gain.
 */
export function buildFur(scene) {
    const B = new Builder();
    B.explicitNormals = true;
    const p = [0, 0, 0];

    // ---- hood rim ---------------------------------------------------------
    // The band's outward direction is the rim's own bisector: away from the
    // skull, tilted along the face direction so the trim frames the opening.
    const cols = 26;
    const bases = new Float32Array(cols * 3);
    const outs = new Float32Array(cols * 3);
    for (let c = 0; c < cols; c++) {
        hoodRimPoint(c / cols, p);
        bases[c * 3] = p[0]; bases[c * 3 + 1] = p[1]; bases[c * 3 + 2] = p[2];
        let dx = p[0] - HEAD_C[0], dy = p[1] - HEAD_C[1], dz = p[2] - HEAD_C[2];
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx = dx / dl + FACE_DIR[0] * 0.45;
        dy = dy / dl + FACE_DIR[1] * 0.45;
        dz = dz / dl + FACE_DIR[2] * 0.45;
        const l2 = Math.hypot(dx, dy, dz) || 1;
        outs[c * 3] = dx / l2; outs[c * 3 + 1] = dy / l2; outs[c * 3 + 2] = dz / l2;
    }
    emitFurBand(B, cols, bases, outs, 0.022, 0.034, HOOD_SHELLS, B_HOOD, 0.62);

    // ---- cuffs ------------------------------------------------------------
    for (let a = 0; a < 2; a++) {
        const s = a === 0 ? -1 : 1;
        const bone = a === 0 ? B_FORE_L : B_FORE_R;
        const n = 12;
        const cb = new Float32Array(n * 3);
        const co = new Float32Array(n * 3);
        // The forearm runs almost straight down in the bind pose, so the band's
        // ring sits in the XZ plane around it and its outward is radial.
        for (let c = 0; c < n; c++) {
            const ang = (c / n) * Math.PI * 2;
            const rx = Math.sin(ang), rz = Math.cos(ang);
            // Sits on the sleeve at the wrist, just above the loose cuff rows,
            // where the garment is pinned hard enough that a bone-bound band
            // cannot visibly separate from it.
            cb[c * 3] = s * 0.240 + rx * 0.066;
            cb[c * 3 + 1] = 0.900;
            cb[c * 3 + 2] = 0.012 + rz * 0.064;
            co[c * 3] = rx; co[c * 3 + 1] = 0; co[c * 3 + 2] = rz;
        }
        emitFurBand(B, n, cb, co, 0.014, 0.024, CUFF_SHELLS, bone, 0.52);
    }

    return finishSkinned(scene, "charFur", B, true);
}

/** Cross-section steps across a fur band, and the arc they cover. */
const FUR_ARC_STEPS = 4;
const FUR_ARC = 2.1; // radians, centred on the outward direction

/**
 * One fur band.
 *
 * @param {Builder} B
 * @param {number} cols positions around the ring
 * @param {Float32Array} bases ring positions, 3 floats each
 * @param {Float32Array} outs unit outward direction per ring position
 * @param {number} r0 radius of the band's core, metres
 * @param {number} len strand length beyond the core, metres
 * @param {number} shells
 * @param {number} bone
 * @param {number} ao
 */
function emitFurBand(B, cols, bases, outs, r0, len, shells, bone, ao) {
    const dir = new Float32Array((cols * (FUR_ARC_STEPS + 1)) * 3);

    // Precompute the cross-section directions once: each is the outward vector
    // rotated about the ring's own tangent.
    for (let c = 0; c < cols; c++) {
        const cn = (c + 1) % cols;
        const cp = (c - 1 + cols) % cols;
        let tx = bases[cn * 3] - bases[cp * 3];
        let ty = bases[cn * 3 + 1] - bases[cp * 3 + 1];
        let tz = bases[cn * 3 + 2] - bases[cp * 3 + 2];
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;

        const ox = outs[c * 3], oy = outs[c * 3 + 1], oz = outs[c * 3 + 2];
        // Third axis of the cross-section plane.
        const ax = ty * oz - tz * oy;
        const ay = tz * ox - tx * oz;
        const az = tx * oy - ty * ox;

        for (let k = 0; k <= FUR_ARC_STEPS; k++) {
            const phi = (k / FUR_ARC_STEPS - 0.5) * FUR_ARC;
            const cs = Math.cos(phi), sn = Math.sin(phi);
            const o = (c * (FUR_ARC_STEPS + 1) + k) * 3;
            dir[o] = ox * cs + ax * sn;
            dir[o + 1] = oy * cs + ay * sn;
            dir[o + 2] = oz * cs + az * sn;
        }
    }

    // Arc length around the ring, so the strand field has a uniform pitch in
    // metres regardless of how big the band is. The shader multiplies this by a
    // density in cells per metre; anything else makes hood fur and cuff fur
    // come out at different scales.
    const arc = new Float32Array(cols + 1);
    for (let c = 1; c <= cols; c++) {
        const a = ((c - 1) % cols) * 3;
        const b = (c % cols) * 3;
        arc[c] = arc[c - 1] + Math.hypot(
            bases[b] - bases[a], bases[b + 1] - bases[a + 1], bases[b + 2] - bases[a + 2]
        );
    }

    const stride = FUR_ARC_STEPS + 1;
    for (let s = 0; s < shells; s++) {
        const t = s / (shells - 1);
        const rowBase = B.pos.length / 3;

        for (let c = 0; c <= cols; c++) {
            const ci = c % cols;
            for (let k = 0; k <= FUR_ARC_STEPS; k++) {
                const o = (ci * stride + k) * 3;
                const dx = dir[o], dy = dir[o + 1], dz = dir[o + 2];
                const rad = r0 + len * t;
                const across = (k / FUR_ARC_STEPS - 0.5) * FUR_ARC * r0;
                const vi = B.vert(
                    bases[ci * 3] + dx * rad,
                    bases[ci * 3 + 1] + dy * rad,
                    bases[ci * 3 + 2] + dz * rad,
                    arc[c], across,
                    t, ao, bone, 1, 0, 0
                );
                B.normal(vi, dx, dy, dz);
            }
        }

        // Shells are independent sheets: each is stitched only to itself, never
        // to its neighbours. That is the whole idea — the gaps between them are
        // where you see through to the shell behind.
        for (let c = 0; c < cols; c++) {
            for (let k = 0; k < FUR_ARC_STEPS; k++) {
                const a = rowBase + c * stride + k;
                B.quad(a, a + 1, a + stride + 1, a + stride);
            }
        }
    }
}

// -----------------------------------------------------------------------------

function finishSkinned(scene, name, B, isFur) {
    const pos = new Float32Array(B.pos);
    const idx = new Uint32Array(B.idx);
    const nrm = B.explicitNormals ? new Float32Array(B.nrm) : computeNormals(pos, idx);

    const mesh = new Mesh(name, scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.normals = nrm;
    vd.uvs = new Float32Array(B.uv);
    vd.applyToMesh(mesh, false);

    mesh.setVerticesData("aux", new Float32Array(B.aux), false, 2);
    mesh.setVerticesData("boneIdx", new Float32Array(B.bi), false, 4);
    mesh.setVerticesData("boneWt", new Float32Array(B.bw), false, 4);

    // The mesh is placed entirely by the vertex shader from bone matrices, so
    // its world matrix is the identity for ever and its bounding box is a lie.
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.metadata = { triangles: idx.length / 3, vertices: pos.length / 3, fur: !!isFur };
    return mesh;
}

// -----------------------------------------------------------------------------
//  Cloth render mesh
// -----------------------------------------------------------------------------

/**
 * The render mesh for the simulated garments.
 *
 * It carries no positions of its own — `position` is `(u, v, panelIndex)` and
 * the vertex shader reconstructs the surface by Catmull-Rom interpolation of the
 * panel's simulated node grid. That decoupling is what lets a 24x14 verlet solve
 * render as a smooth 48x28 surface, and it means the sim cost is independent of
 * how finely the garment is tessellated.
 *
 * @param {import("./cloth.js").ClothPanel[]} panels
 */
export function buildClothMesh(scene, panels) {
    const pos = [];
    const uv = [];
    const aux = [];
    const idx = [];

    for (let pi = 0; pi < panels.length; pi++) {
        const p = panels[pi];
        const cu = p.renderCols;
        const cv = p.renderRows;
        const base = pos.length / 3;

        for (let j = 0; j <= cv; j++) {
            const v = j / cv;
            for (let i = 0; i <= cu; i++) {
                const u = i / cu;
                pos.push(u, v, pi);
                uv.push(u * p.weaveU, v * p.weaveV);
                // (matId, ao). Garments darken toward the hem, where they sit in
                // their own folds and close to the ground.
                aux.push(p.matId, p.aoTop + (p.aoBottom - p.aoTop) * v);
            }
        }

        const stride = cu + 1;
        for (let j = 0; j < cv; j++) {
            for (let i = 0; i < cu; i++) {
                const a = base + j * stride + i;
                const b = a + 1;
                const c = a + stride;
                const d = c + 1;
                idx.push(a, b, d, a, d, c);
            }
        }
    }

    const mesh = new Mesh("charCloth", scene);
    const vd = new VertexData();
    vd.positions = new Float32Array(pos);
    vd.indices = new Uint32Array(idx);
    vd.uvs = new Float32Array(uv);
    vd.applyToMesh(mesh, false);
    mesh.setVerticesData("aux", new Float32Array(aux), false, 2);

    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.metadata = { triangles: idx.length / 3, vertices: pos.length / 3 };
    return mesh;
}
