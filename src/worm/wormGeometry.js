// Procedural sandworm geometry — watertight closed 2-manifold mesh.
// Local space: position = [px, py, localZ], where localZ is ONLY the small
// local offset along fwd relative to each vertex's spine station (0.0 for all
// body rings, inner throat rings, 3D teeth, and 3D dorsal plates; +0.0..+0.36
// for the rolled muscular mouth lip; -0.35 for gullet apex; -0.30 for tail tip).
// wormData = [spineT, arc, ang, rad] with spineT = clamp(arc / WORM_LENGTH, 0, 1).
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";

export const WORM_LENGTH = 63;
const RADIAL = 36;
const LENGTH_SEGS = 240;

// Radius profile: [arc metres from mouth, radius metres]
const PROFILE = [
  [0, 2.95], [1.4, 3.22], [3.5, 3.08], [7, 2.82], [13, 2.58],
  [20, 2.38], [30, 2.05], [42, 1.58], [52, 1.05], [59, 0.55],
  [62, 0.20], [63, 0.02],
];

// Rider saddle station: feet lock here, crest flattened, plates absent.
export const RIDER_ARC = 13;
export const SADDLE_TOP_RATIO = 1 - 0.34 * 0.38; // 0.8708
export const SADDLE_FLAT_HALF = 1.2;
export const RIDE_CREST_ABOVE = 1.55;
export const WORM_BURY_DEPTH = 2.60;

export function radiusAt(arc) {
  for (let i = 1; i < PROFILE.length; i++) {
    if (arc <= PROFILE[i][0]) {
      const [a0, r0] = PROFILE[i - 1], [a1, r1] = PROFILE[i];
      const t = (arc - a0) / Math.max(a1 - a0, 1e-6);
      return r0 + (r1 - r0) * t;
    }
  }
  return 0.02;
}

// Inner throat profile: [arc metres, base radius metres, ambient occlusion]
// Strictly inside outer hide (r < radiusAt(arc) - 0.38) with subtle fleshy ridges.
const THROAT_RINGS = [
  [0.40, 2.35, 0.42],
  [1.05, 2.18, 0.33],
  [1.80, 1.94, 0.25],
  [2.65, 1.69, 0.17],
  [3.60, 1.34, 0.11],
  [4.60, 0.99, 0.06],
  [5.60, 0.58, 0.025],
  [6.50, 0.22, 0.01],
];

function throatRadiusAt(arc) {
  if (arc <= THROAT_RINGS[0][0]) return THROAT_RINGS[0][1];
  for (let i = 1; i < THROAT_RINGS.length; i++) {
    if (arc <= THROAT_RINGS[i][0]) {
      const [a0, r0] = THROAT_RINGS[i - 1], [a1, r1] = THROAT_RINGS[i];
      const t = (arc - a0) / Math.max(a1 - a0, 1e-6);
      return r0 + (r1 - r0) * t;
    }
  }
  return THROAT_RINGS[THROAT_RINGS.length - 1][1];
}

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

/**
 * Pure JS geometry builder returning typed arrays and sub-part triangle ranges
 * so offline Node tests can verify outward winding and manifold integrity.
 */
export function buildWormMeshData() {
  const pos = [];
  const nrm = [];
  const uv = [];
  const aux = [];
  const wdat = [];
  const idx = [];
  const parts = {};

  const push = (px, py, localZ, nx, ny, nz, u, v, mat, ao, arc, ang, rad) => {
    const clampedArc = Math.max(0, Math.min(WORM_LENGTH, arc));
    pos.push(px, py, localZ);
    nrm.push(nx, ny, nz);
    uv.push(u, v);
    aux.push(mat, ao);
    wdat.push(clamp01(clampedArc / WORM_LENGTH), clampedArc, ang, rad);
    return pos.length / 3 - 1;
  };

  // Helper: add a faceted triangle using true 3D reference coordinates (px, py, -arc + localZ).
  // Automatically verifies Babylon LH outward winding: dot((v3 - v1) x (v2 - v1), outHint) > 0.
  const pushFacetedTri = (v0, v1, v2, mat, outHint) => {
    const p0x = v0.px, p0y = v0.py, p0z = -v0.arc + v0.lz;
    const p1x = v1.px, p1y = v1.py, p1z = -v1.arc + v1.lz;
    const p2x = v2.px, p2y = v2.py, p2z = -v2.arc + v2.lz;
    // Babylon LH front-face normal: (v3 - v1) x (v2 - v1) = (p2 - p0) x (p1 - p0)
    const e2x = p2x - p0x, e2y = p2y - p0y, e2z = p2z - p0z;
    const e1x = p1x - p0x, e1y = p1y - p0y, e1z = p1z - p0z;
    let nx = e2y * e1z - e2z * e1y;
    let ny = e2z * e1x - e2x * e1z;
    let nz = e2x * e1y - e2y * e1x;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) return;
    nx /= len; ny /= len; nz /= len;

    let a = v0, b = v1, c = v2;
    const d = nx * outHint[0] + ny * outHint[1] + nz * outHint[2];
    if (d < 0) {
      b = v2;
      c = v1;
      nx = -nx; ny = -ny; nz = -nz;
    }
    const i0 = push(a.px, a.py, a.lz, nx, ny, nz, a.u, a.v, mat, a.ao, a.arc, a.ang, a.rad);
    const i1 = push(b.px, b.py, b.lz, nx, ny, nz, b.u, b.v, mat, b.ao, b.arc, b.ang, b.rad);
    const i2 = push(c.px, c.py, c.lz, nx, ny, nz, c.u, c.v, mat, c.ao, c.arc, c.ang, c.rad);
    idx.push(i0, i1, i2);
  };

  // =========================================================================
  // 1. OUTER BODY LOFT (arc = 0..63 m, LENGTH_SEGS = 240, RADIAL = 36)
  // =========================================================================
  const bodyRef = []; // [j][i] = { px, py, zRef, arc, a, rr, mat, ao, u, v }
  for (let j = 0; j <= LENGTH_SEGS; j++) {
    const arc = (j / LENGTH_SEGS) * WORM_LENGTH;
    const r = radiusAt(arc);
    const groovePhase = (arc / 1.35) % 1;
    const groove = Math.exp(-Math.pow((groovePhase - 0.12) / 0.10, 2));
    const dS = Math.max(0, Math.abs(arc - RIDER_ARC) - SADDLE_FLAT_HALF);
    const saddle = Math.exp(-Math.pow(dS / 2.8, 2));
    const rowRef = [];
    for (let i = 0; i <= RADIAL; i++) {
      const a = (i / RADIAL) * Math.PI * 2;
      const aEff = i === RADIAL ? 0 : a;
      const cx = Math.sin(aEff);
      const cy = Math.cos(aEff);
      const mat = arc < 1.6 ? 1 : 0;
      const plate = 1 + 0.018 * Math.sin(aEff * 9 + arc * 0.7) * (1 - saddle);
      const rr = r * (1 - 0.085 * groove * (1 - saddle)) * plate;
      let px = cx * rr;
      let py = cy * rr;
      // Preserve exact flat-top saddle deck (cy > 0.96 -> r * SADDLE_TOP_RATIO)
      // with smooth shoulder blend across 0.55 < cy <= 0.96.
      if (cy > 0.96) {
        py = py + (r * SADDLE_TOP_RATIO - py) * saddle;
        px *= 1 + saddle * 0.16;
      } else if (cy > 0.55) {
        const u = (cy - 0.55) / (0.96 - 0.55);
        const sBlend = u * u * (3 - 2 * u);
        const shoulderPy = cy * rr + (r * SADDLE_TOP_RATIO - 0.96 * rr) * sBlend;
        py = py + (shoulderPy - py) * saddle;
        px *= 1 + saddle * sBlend * 0.16;
      }
      const ao = (0.72 + 0.28 * cy) * (1 - 0.42 * groove * (1 - saddle));
      rowRef.push({
        px, py, zRef: -arc, arc, a, rr: Math.hypot(px, py),
        mat, ao, u: (i / RADIAL) * 2 * Math.PI * r, v: arc,
        saddle, cy,
      });
    }
    bodyRef.push(rowRef);
  }

  // Precompute rolled lip ring 1 reference positions so outer ring 0 gets C1-smooth normals.
  // 5 lip rings: ring 0 === outer body rows[0] (exact shared vertices, zero seam!).
  // Rings 1..4 roll forward (localZ up to +0.36 m) and inward down to r = 2.38 m.
  const LIP_SPEC = [
    // [rScaleOfOuter, rBias, localZ, mat, ao]
    [0.992, 0.06, 0.20, 1, 0.80],
    [0.935, 0.00, 0.36, 1, 0.72],
    [0.865, 0.00, 0.26, 2, 0.56],
    [0.000, 2.38, 0.00, 2, 0.44],
  ];

  const lipRef = []; // [0..4] where [0] = bodyRef[0]
  lipRef.push(bodyRef[0]);
  for (let k = 0; k < LIP_SPEC.length; k++) {
    const [rScale, rBias, lz, mat, ao] = LIP_SPEC[k];
    const rowRef = [];
    for (let i = 0; i <= RADIAL; i++) {
      const a = (i / RADIAL) * Math.PI * 2;
      const aEff = i === RADIAL ? 0 : a;
      const cx = Math.sin(aEff);
      const cy = Math.cos(aEff);
      const r0 = bodyRef[0][i].rr;
      const rr = rScale > 0 ? (r0 * rScale + rBias) : rBias;
      const px = cx * rr;
      const py = cy * rr;
      rowRef.push({
        px, py, zRef: lz, lz, arc: 0, a, rr, mat, ao,
        u: (i / RADIAL) * 2 * Math.PI * rr, v: -lz,
      });
    }
    lipRef.push(rowRef);
  }

  // Emit outer body vertices with true smooth loft normals in 3D (px, py, -arc) space.
  const rows = [];
  for (let j = 0; j <= LENGTH_SEGS; j++) {
    const row = [];
    for (let i = 0; i <= RADIAL; i++) {
      const cur = bodyRef[j][i];
      const iBase = i === RADIAL ? 0 : i;
      const iPrev = (iBase - 1 + RADIAL) % RADIAL;
      const iNext = (iBase + 1) % RADIAL;
      const pL = bodyRef[j][iPrev];
      const pR = bodyRef[j][iNext];
      const tix = pR.px - pL.px;
      const tiy = pR.py - pL.py;
      const tiz = pR.zRef - pL.zRef;

      // Along-spine tangent toward tail (-Z); at j=0 use lipRef[1] ahead so seam is smooth.
      const pPrev = j === 0 ? lipRef[1][iBase] : bodyRef[j - 1][iBase];
      const pNext = j === LENGTH_SEGS
        ? { px: 0, py: 0, zRef: -(WORM_LENGTH + 0.30) }
        : bodyRef[j + 1][iBase];
      const tjx = pNext.px - pPrev.px;
      const tjy = pNext.py - pPrev.py;
      const tjz = pNext.zRef - pPrev.zRef;

      // Outward normal = T_i x T_j
      let nx = tiy * tjz - tiz * tjy;
      let ny = tiz * tjx - tix * tjz;
      let nz = tix * tjy - tiy * tjx;
      const nl = Math.hypot(nx, ny, nz);
      if (nl > 1e-8) {
        nx /= nl; ny /= nl; nz /= nl;
      } else {
        nx = Math.sin(cur.a); ny = Math.cos(cur.a); nz = 0;
      }
      row.push(push(
        cur.px, cur.py, 0,
        nx, ny, nz,
        cur.u, cur.v,
        cur.mat, cur.ao,
        cur.arc, cur.a, cur.rr
      ));
    }
    rows.push(row);
  }

  parts.body = { start: idx.length };
  for (let j = 0; j < LENGTH_SEGS; j++) {
    for (let i = 0; i < RADIAL; i++) {
      const a = rows[j][i];
      const b = rows[j][i + 1];
      const c = rows[j + 1][i];
      const d = rows[j + 1][i + 1];
      idx.push(a, c, b, b, c, d);
    }
  }
  parts.body.end = idx.length;

  // =========================================================================
  // 2. CLOSED TAIL CAP (arc = 63 m -> apex at (0, 0, -0.30))
  // =========================================================================
  parts.tailCap = { start: idx.length };
  const tailTip = push(0, 0, -0.30, 0, 0, -1, 0, WORM_LENGTH + 0.30, 0, 0.70, WORM_LENGTH, 0, 0.02);
  const lastRow = rows[LENGTH_SEGS];
  for (let i = 0; i < RADIAL; i++) {
    idx.push(lastRow[i], tailTip, lastRow[i + 1]);
  }
  parts.tailCap.end = idx.length;

  // =========================================================================
  // 3. ROLLED MUSCULAR LIP (rings 1..4) + 4. RIDGED INNER THROAT (8 rings)
  //    Continuous strip from rows[0] -> lip[1..4] -> throat[0..7] -> gullet apex
  // =========================================================================
  const innerRef = [];
  for (let k = 0; k < lipRef.length; k++) innerRef.push(lipRef[k]);

  for (let tIdx = 0; tIdx < THROAT_RINGS.length; tIdx++) {
    const [arc, baseR, ao] = THROAT_RINGS[tIdx];
    const ridgeMod = (tIdx % 2 === 1 && tIdx < THROAT_RINGS.length - 1) ? 0.035 : -0.02;
    const maxSafeR = radiusAt(arc) - 0.42;
    const rowRef = [];
    for (let i = 0; i <= RADIAL; i++) {
      const a = (i / RADIAL) * Math.PI * 2;
      const aEff = i === RADIAL ? 0 : a;
      const cx = Math.sin(aEff);
      const cy = Math.cos(aEff);
      const organic = 1 + 0.025 * Math.cos(aEff * 3) * (1 - tIdx / THROAT_RINGS.length);
      const rr = Math.min(maxSafeR, Math.max(0.18, (baseR + ridgeMod) * organic));
      rowRef.push({
        px: cx * rr, py: cy * rr, zRef: -arc, lz: 0, arc, a, rr,
        mat: 2, ao, u: (i / RADIAL) * 2 * Math.PI * rr, v: arc,
      });
    }
    innerRef.push(rowRef);
  }

  // Emit vertex rows for lip[1..4] and throat[0..7]; innerRows[0] reuses outer rows[0].
  const innerRows = [rows[0]];
  const gulletArc = THROAT_RINGS[THROAT_RINGS.length - 1][0];
  const gulletRef = { px: 0, py: 0, zRef: -(gulletArc + 0.35) };

  for (let k = 1; k < innerRef.length; k++) {
    const row = [];
    for (let i = 0; i <= RADIAL; i++) {
      const cur = innerRef[k][i];
      const iBase = i === RADIAL ? 0 : i;
      const iPrev = (iBase - 1 + RADIAL) % RADIAL;
      const iNext = (iBase + 1) % RADIAL;
      const pL = innerRef[k][iPrev];
      const pR = innerRef[k][iNext];
      const tix = pR.px - pL.px;
      const tiy = pR.py - pL.py;
      const tiz = pR.zRef - pL.zRef;

      const pPrev = innerRef[k - 1][iBase];
      const pNext = k === innerRef.length - 1 ? gulletRef : innerRef[k + 1][iBase];
      const tkx = pNext.px - pPrev.px;
      const tky = pNext.py - pPrev.py;
      const tkz = pNext.zRef - pPrev.zRef;

      // Outward/visible normal = T_k x T_i (smoothly turns from +Y -> +Z -> -Y inward)
      let nx = tky * tiz - tkz * tiy;
      let ny = tkz * tix - tkx * tiz;
      let nz = tkx * tiy - tky * tix;
      const nl = Math.hypot(nx, ny, nz);
      if (nl > 1e-8) {
        nx /= nl; ny /= nl; nz /= nl;
      } else {
        nx = -Math.sin(cur.a); ny = -Math.cos(cur.a); nz = 0.2;
      }
      row.push(push(
        cur.px, cur.py, cur.lz,
        nx, ny, nz,
        cur.u, cur.v,
        cur.mat, cur.ao,
        cur.arc, cur.a, cur.rr
      ));
    }
    innerRows.push(row);
  }

  parts.lip = { start: idx.length };
  for (let k = 0; k < LIP_SPEC.length; k++) {
    for (let i = 0; i < RADIAL; i++) {
      const a = innerRows[k][i];
      const b = innerRows[k][i + 1];
      const c = innerRows[k + 1][i];
      const d = innerRows[k + 1][i + 1];
      idx.push(a, b, c, b, d, c);
    }
  }
  parts.lip.end = idx.length;

  parts.throat = { start: idx.length };
  for (let k = LIP_SPEC.length; k < innerRows.length - 1; k++) {
    for (let i = 0; i < RADIAL; i++) {
      const a = innerRows[k][i];
      const b = innerRows[k][i + 1];
      const c = innerRows[k + 1][i];
      const d = innerRows[k + 1][i + 1];
      idx.push(a, b, c, b, d, c);
    }
  }
  parts.throat.end = idx.length;

  // Solid opaque concave gullet plug apex facing out of mouth (+Z)
  parts.gulletPlug = { start: idx.length };
  const gulletApex = push(0, 0, -0.35, 0, 0, 1, 0, gulletArc + 0.35, 2, 0.01, gulletArc, 0, 0.02);
  const lastThroat = innerRows[innerRows.length - 1];
  for (let i = 0; i < RADIAL; i++) {
    idx.push(lastThroat[i], lastThroat[i + 1], gulletApex);
  }
  parts.gulletPlug.end = idx.length;

  // =========================================================================
  // 5. 3D CLOSED CURVED CRYSTALLINE FANGS (4 staggered rings, 100 teeth)
  // =========================================================================
  parts.teeth = { start: idx.length };
  const TOOTH_RINGS = [
    // [arc, count, length, halfWidth, halfThickness]
    [0.55, 34, 1.05, 0.135, 0.125],
    [1.55, 28, 0.84, 0.115, 0.105],
    [2.65, 22, 0.64, 0.095, 0.088],
    [3.85, 16, 0.44, 0.078, 0.072],
  ];

  const makeVert = (px, py, arc, u, v, ao) => ({
    px, py, lz: 0, arc, u, v, ao,
    ang: Math.atan2(px, py),
    rad: Math.hypot(px, py),
  });

  for (let tr = 0; tr < TOOTH_RINGS.length; tr++) {
    const [ringArc, count, baseLen, bw, bh] = TOOTH_RINGS[tr];
    const throatR = throatRadiusAt(ringArc);
    for (let k = 0; k < count; k++) {
      const a = ((k + tr * 0.5) / count) * Math.PI * 2;
      const cx = Math.sin(a), cy = Math.cos(a);
      const tx = Math.cos(a), ty = -Math.sin(a);
      // Deterministic organic length variation
      const jitter = 0.90 + 0.22 * (0.5 + 0.5 * Math.sin(k * 12.9898 + tr * 78.233));
      const len = baseLen * jitter;

      // Embed base 0.14 m into the throat wall (zero floating gap, stays inside outer hide).
      const r0 = throatR + 0.14;
      const r1 = Math.max(0.24, throatR - len * 0.34);
      const r2 = Math.max(0.16, throatR - len * 0.72);
      const arc0 = ringArc;
      const arc1 = ringArc + len * 0.30;
      const arc2 = ringArc + len * 0.78;

      // 4-sided diamond cross-section at base (b0..b3) and mid (m0..m3), plus tip
      const b0 = makeVert(cx * r0 - tx * bw, cy * r0 - ty * bw, arc0, 0, 0, 0.34);
      const b1 = makeVert(cx * r0, cy * r0, arc0 + bh, 0.25, 0, 0.30);
      const b2 = makeVert(cx * r0 + tx * bw, cy * r0 + ty * bw, arc0, 0.5, 0, 0.34);
      const b3 = makeVert(cx * r0, cy * r0, Math.max(0.05, arc0 - bh), 0.75, 0, 0.42);

      const bw1 = bw * 0.56;
      const bh1 = bh * 0.56;
      const m0 = makeVert(cx * r1 - tx * bw1, cy * r1 - ty * bw1, arc1, 0, len * 0.5, 0.72);
      const m1 = makeVert(cx * r1, cy * r1, arc1 + bh1, 0.25, len * 0.5, 0.66);
      const m2 = makeVert(cx * r1 + tx * bw1, cy * r1 + ty * bw1, arc1, 0.5, len * 0.5, 0.72);
      const m3 = makeVert(cx * r1, cy * r1, arc1 - bh1, 0.75, len * 0.5, 0.80);

      const tip = makeVert(cx * r2, cy * r2, arc2, 0.5, len, 0.98);

      // Base cap (outward along +R, into the wall)
      const baseOut = [cx, cy, 0];
      pushFacetedTri(b0, b1, b2, 3, baseOut);
      pushFacetedTri(b0, b2, b3, 3, baseOut);

      // Lower segment (base -> mid): 4 quads = 8 tris
      const bRing = [b0, b1, b2, b3];
      const mRing = [m0, m1, m2, m3];
      const cLow = [cx * (r0 + r1) * 0.5, cy * (r0 + r1) * 0.5, -(arc0 + arc1) * 0.5];
      for (let s = 0; s < 4; s++) {
        const s2 = (s + 1) & 3;
        const pA = bRing[s], pB = bRing[s2], pC = mRing[s2], pD = mRing[s];
        const fx = (pA.px + pB.px + pC.px + pD.px) * 0.25 - cLow[0];
        const fy = (pA.py + pB.py + pC.py + pD.py) * 0.25 - cLow[1];
        const fz = -(pA.arc + pB.arc + pC.arc + pD.arc) * 0.25 - cLow[2];
        pushFacetedTri(pA, pB, pC, 3, [fx, fy, fz]);
        pushFacetedTri(pA, pC, pD, 3, [fx, fy, fz]);
      }

      // Upper segment (mid -> tip): 4 tris
      const cHi = [cx * (r1 * 2 + r2) / 3, cy * (r1 * 2 + r2) / 3, -(arc1 * 2 + arc2) / 3];
      for (let s = 0; s < 4; s++) {
        const s2 = (s + 1) & 3;
        const pA = mRing[s], pB = mRing[s2];
        const fx = (pA.px + pB.px + tip.px) / 3 - cHi[0];
        const fy = (pA.py + pB.py + tip.py) / 3 - cHi[1];
        const fz = -(pA.arc + pB.arc + tip.arc) / 3 - cHi[2];
        pushFacetedTri(pA, pB, tip, 3, [fx, fy, fz]);
      }
    }
  }
  parts.teeth.end = idx.length;

  // =========================================================================
  // 6. 3D CLOSED ARMORED DORSAL PLATES (arc = 2.2..56 m, absent at saddle)
  // =========================================================================
  parts.plates = { start: idx.length };
  for (let arc = 2.2; arc < 56; arc += 1.35) {
    if (Math.abs(arc - RIDER_ARC) < 4.4) continue;
    const r = radiusAt(arc);
    const scale = Math.min(1, r / 2.4);
    const h = 0.38 * scale + 0.08;
    const w = 0.34 * scale + 0.06;
    const wTop = w * 0.28;
    const y0 = r * 0.85; // Base skirt sunk cleanly inside outer hide

    const arcF = arc - 0.42;
    const arcB = arc + 0.48;
    const arcTF = arc - 0.14;
    const arcTB = arc + 0.38;

    const bFL = makeVert(-w * 0.85, y0, arcF, 0, arcF, 0.56);
    const bFR = makeVert(w * 0.85, y0, arcF, 1, arcF, 0.56);
    const bBR = makeVert(w, y0, arcB, 1, arcB, 0.52);
    const bBL = makeVert(-w, y0, arcB, 0, arcB, 0.52);

    const tFL = makeVert(-wTop, y0 + h * 0.68, arcTF, 0.2, arcTF, 0.88);
    const tFR = makeVert(wTop, y0 + h * 0.68, arcTF, 0.8, arcTF, 0.88);
    const tBR = makeVert(wTop * 0.7, y0 + h, arcTB, 0.8, arcTB, 0.96);
    const tBL = makeVert(-wTop * 0.7, y0 + h, arcTB, 0.2, arcTB, 0.96);

    // Interior centroid in true 3D (x, y, -arc) space for guaranteed outward orientation
    const cX = 0;
    const cY = y0 + h * 0.40;
    const cZ = -(arc + 0.05);

    const pushPlateQuad = (q0, q1, q2, q3) => {
      const fx = (q0.px + q1.px + q2.px + q3.px) * 0.25 - cX;
      const fy = (q0.py + q1.py + q2.py + q3.py) * 0.25 - cY;
      const fz = -(q0.arc + q1.arc + q2.arc + q3.arc) * 0.25 - cZ;
      pushFacetedTri(q0, q1, q2, 1, [fx, fy, fz]);
      pushFacetedTri(q0, q2, q3, 1, [fx, fy, fz]);
    };

    // Closed bottom cap + top beveled crest + 4 swept armored flanks
    pushPlateQuad(bFL, bBL, bBR, bFR);
    pushPlateQuad(tFL, tFR, tBR, tBL);
    pushPlateQuad(bFL, bFR, tFR, tFL);
    pushPlateQuad(bBR, bBL, tBL, tBR);
    pushPlateQuad(bBL, bFL, tFL, tBL);
    pushPlateQuad(bFR, bBR, tBR, tFR);
  }
  parts.plates.end = idx.length;

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    uvs: new Float32Array(uv),
    aux: new Float32Array(aux),
    wormData: new Float32Array(wdat),
    indices: new Uint32Array(idx),
    parts,
  };
}

export function buildWormMesh(scene) {
  const data = buildWormMeshData();
  const mesh = new Mesh("sandworm", scene);
  const vd = new VertexData();
  vd.positions = data.positions;
  vd.normals = data.normals;
  vd.uvs = data.uvs;
  vd.indices = data.indices;
  vd.applyToMesh(mesh);
  mesh.setVerticesData("aux", data.aux, false, 2);
  mesh.setVerticesData("wormData", data.wormData, false, 4);
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
  mesh.doNotSyncBoundingInfo = true;
  mesh.metadata = {
    triangles: data.indices.length / 3,
    vertices: data.positions.length / 3,
  };
  return mesh;
}
