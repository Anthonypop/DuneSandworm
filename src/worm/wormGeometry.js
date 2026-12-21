// Procedural sandworm geometry, round 11 rebuild. Local space: mouth rim
// at z 0 facing +Z, body along -Z, length 63 m. Vertex shader places it
// on the spine. Proportions informed by the Tripo reference generated
// Dec 21 (held local, design reference only): thick head, deep ring
// grooves, wide mouth, armored plates, long tapered tail. Zero Tripo
// geometry ships; licence tier is unclear and the GLB is meshopt
// compressed with no spine attributes for this shader pattern.
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";

export const WORM_LENGTH = 63;
const RADIAL = 36;
const LENGTH_SEGS = 240;
// radius profile: [arc metres from mouth, radius metres]
const PROFILE = [
  [0, 2.95], [1.4, 3.22], [3.5, 3.08], [7, 2.82], [13, 2.58],
  [20, 2.38], [30, 2.05], [42, 1.58], [52, 1.05], [59, 0.55],
  [62, 0.20], [63, 0.02],
];
// Rider saddle station: feet lock here, crest flattened, plates absent.
export const RIDER_ARC = 13;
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

export function buildWormMesh(scene) {
  const pos = [], nrm = [], uv = [], aux = [], wdat = [], idx = [];
  const push = (x, y, z, nx, ny, nz, u, v, mat, ao, arc, ang, rad) => {
    pos.push(x, y, z); nrm.push(nx, ny, nz); uv.push(u, v);
    aux.push(mat, ao); wdat.push(arc / WORM_LENGTH, arc, ang, rad);
    return pos.length / 3 - 1;
  };
  // body loft, seam vertex shared
  const rows = [];
  for (let j = 0; j <= LENGTH_SEGS; j++) {
    const arc = (j / LENGTH_SEGS) * WORM_LENGTH;
    const r = radiusAt(arc);
    const row = [];
    // Deep ring grooves every 1.35 m, armored plate swell between them.
    const groovePhase = (arc / 1.35) % 1;
    const groove = Math.exp(-Math.pow((groovePhase - 0.12) / 0.10, 2));
    const saddle = Math.exp(-Math.pow((arc - RIDER_ARC) / 3.2, 2));
    for (let i = 0; i <= RADIAL; i++) {
      const a = (i / RADIAL) * Math.PI * 2;
      const cx = Math.sin(a), cy = Math.cos(a);
      const mat = arc < 1.6 ? 1 : 0;
      const plate = 1 + 0.018 * Math.sin(a * 9 + arc * 0.7);
      let rr = r * (1 - 0.075 * groove * (1 - saddle) * Math.min(arc / 1.2, 1)) * (arc < 0.01 ? 1 : plate);
      let px = cx * rr, py = cy * rr;
      // Saddle: flatten the crest where boots plant, widen the back.
      if (cy > 0.55) {
        const flat = saddle * (cy - 0.55) / 0.45;
        py -= flat * 0.34 * r * 0.38;
        px *= 1 + flat * 0.16;
      }
      const ao = (0.72 + 0.28 * cy) * (1 - 0.38 * groove * (1 - saddle));
      row.push(push(px, py, -arc, cx, cy, 0,
        (i / RADIAL) * 2 * Math.PI * r, arc, mat, ao, arc, a, rr));
    }
    rows.push(row);
  }
  for (let j = 0; j < LENGTH_SEGS; j++) {
    for (let i = 0; i < RADIAL; i++) {
      const a = rows[j][i], b = rows[j][i + 1], c = rows[j + 1][i], d = rows[j + 1][i + 1];
      idx.push(a, c, b, b, c, d);
    }
  }
  // mouth interior: inward funnel from rim to throat
  const mrows = [];
  const MOUTH = [[0, 2.95, 0.55], [-1.4, 2.52, 0.36], [-3.0, 1.82, 0.20], [-4.8, 1.00, 0.09], [-6.0, 0.05, 0.04]];
  for (const [z, r, ao] of MOUTH) {
    const row = [];
    for (let i = 0; i <= RADIAL; i++) {
      const a = (i / RADIAL) * Math.PI * 2;
      const cx = Math.sin(a), cy = Math.cos(a);
      row.push(push(cx * r, cy * r, z, -cx, -cy, 0.35,
        (i / RADIAL) * 2 * Math.PI * r, -z, 2, ao, 0, a, r));
    }
    mrows.push(row);
  }
  for (let j = 0; j < mrows.length - 1; j++) {
    for (let i = 0; i < RADIAL; i++) {
      const a = mrows[j][i], b = mrows[j][i + 1], c = mrows[j + 1][i], d = mrows[j + 1][i + 1];
      idx.push(a, b, c, b, d, c);
    }
  }
  // throat cap: disc sealing the funnel end, dark flesh
  const throatC = push(0, 0, -6.05, 0, 0, 1, 0, 6, 2, 0.03, 0, 0, 0.05);
  const throatRow = mrows[mrows.length - 1];
  for (let i = 0; i < RADIAL; i++) idx.push(throatRow[i], throatRow[i + 1], throatC);
  // tail cap: fan sealing the last body ring
  const tailC = push(0, 0, -WORM_LENGTH - 0.05, 0, 0, -1, 0, WORM_LENGTH, 0, 0.6, WORM_LENGTH, 0, 0.02);
  const tailRow = rows[rows.length - 1];
  for (let i = 0; i < RADIAL; i++) idx.push(tailRow[i + 1], tailRow[i], tailC);
  // teeth: three staggered rows of cones angled toward throat
  const toothRows = [[-0.25, 2.76, 34, 1.05], [-1.3, 2.36, 28, 0.82], [-2.5, 1.86, 22, 0.60], [-3.7, 1.32, 16, 0.42]];
  for (let tr = 0; tr < toothRows.length; tr++) {
    const [z, r, count, len] = toothRows[tr];
    for (let k = 0; k < count; k++) {
      const a = ((k + tr * 0.5) / count) * Math.PI * 2;
      const cx = Math.sin(a), cy = Math.cos(a);
      const tx = Math.cos(a), ty = -Math.sin(a);
      const bw = 0.16;
      const b0 = push(cx * r - tx * bw, cy * r - ty * bw, z, cx, cy, 0, 0, 0, 3, 0.8, 0, a, r);
      const b1 = push(cx * r + tx * bw, cy * r + ty * bw, z, cx, cy, 0, 0, 0, 3, 0.8, 0, a, r);
      const b2 = push(cx * (r + bw), cy * (r + bw), z - bw * 1.6, cx, cy, 0, 0, 0, 3, 0.7, 0, a, r);
      const tip = push(cx * (r - len * 0.55), cy * (r - len * 0.55), z - len, -cx, -cy, -0.4, 0, len, 3, 0.95, 0, a, r);
      idx.push(b1, tip, b0, b2, tip, b1, b0, tip, b2, b2, b1, b0);
    }
  }
  // Dorsal armor plates along the crest, absent at the rider saddle so
  // boots plant on smooth hide. Each plate is a low swept fin.
  for (let arc = 2.2; arc < 56; arc += 1.35) {
    if (Math.abs(arc - RIDER_ARC) < 4.4) continue;
    const r = radiusAt(arc);
    const h = 0.34 * Math.min(1, r / 2.4) + 0.08;
    const w = 0.30 * Math.min(1, r / 2.4) + 0.06;
    const y0 = r * 0.96;
    const b0 = push(-w, y0, -arc - 0.42, 0, 1, 0, 0, arc, 1, 0.72, arc, 0, r);
    const b1 = push(w, y0, -arc - 0.42, 0, 1, 0, 0, arc, 1, 0.72, arc, 0, r);
    const b2 = push(w, y0, -arc + 0.42, 0, 1, 0, 0, arc, 1, 0.78, arc, 0, r);
    const b3 = push(-w, y0, -arc + 0.42, 0, 1, 0, 0, arc, 1, 0.78, arc, 0, r);
    const tip = push(0, y0 + h, -arc - 0.10, 0, 1, -0.3, 0, arc, 1, 0.95, arc, 0, r);
    idx.push(b0, b1, tip, b1, b2, tip, b2, b3, tip, b3, b0, tip);
  }
  const mesh = new Mesh("sandworm", scene);
  const vd = new VertexData();
  vd.positions = new Float32Array(pos);
  vd.normals = new Float32Array(nrm);
  vd.uvs = new Float32Array(uv);
  vd.indices = new Uint32Array(idx);
  vd.applyToMesh(mesh);
  mesh.setVerticesData("aux", new Float32Array(aux), false, 2);
  mesh.setVerticesData("wormData", new Float32Array(wdat), false, 4);
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
  mesh.doNotSyncBoundingInfo = true;
  mesh.metadata = { triangles: idx.length / 3, vertices: pos.length / 3 };
  return mesh;
}
