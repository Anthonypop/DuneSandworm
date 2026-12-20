// Procedural sandworm geometry. Local space: mouth rim at z 0 facing +Z,
// body along -Z, length 63 m. Vertex shader places it on the spine.
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";

export const WORM_LENGTH = 63;
const RADIAL = 28;
const LENGTH_SEGS = 180;
// radius profile: [arc metres from mouth, radius metres]
const PROFILE = [
  [0, 2.55], [1.2, 2.75], [3, 2.65], [6, 2.45], [12, 2.30],
  [24, 2.05], [38, 1.65], [50, 1.15], [58, 0.62], [62, 0.22], [63, 0.02],
];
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
    for (let i = 0; i <= RADIAL; i++) {
      const a = (i / RADIAL) * Math.PI * 2;
      const cx = Math.sin(a), cy = Math.cos(a);
      const mat = arc < 1.4 ? 1 : 0;
      row.push(push(cx * r, cy * r, -arc, cx, cy, 0,
        (i / RADIAL) * 2 * Math.PI * r, arc, mat, 0.85 + 0.15 * cy, arc, a, r));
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
  const MOUTH = [[0, 2.55, 0.55], [-1.2, 2.15, 0.34], [-2.6, 1.55, 0.18], [-4.2, 0.85, 0.08], [-5.4, 0.05, 0.04]];
  for (const [z, r, ao] of MOUTH) {
    const row = [];
    for (let i = 0; i <= RADIAL; i++) {
      const a = (i / RADIAL) * Math.PI * 2;
      const cx = Math.sin(a), cy = Math.cos(a);
      row.push(push(cx * r, cy * r, z, -cx, -cy, 0.35,
        (i / RADIAL) * 2 * Math.PI * r, -z, 2, ao, Math.max(0, -z * 0.4), a, r));
    }
    mrows.push(row);
  }
  for (let j = 0; j < mrows.length - 1; j++) {
    for (let i = 0; i < RADIAL; i++) {
      const a = mrows[j][i], b = mrows[j][i + 1], c = mrows[j + 1][i], d = mrows[j + 1][i + 1];
      idx.push(a, b, c, b, d, c);
    }
  }
  // teeth: three staggered rows of cones angled toward throat
  const toothRows = [[-0.25, 2.38, 26, 0.85], [-1.15, 2.02, 22, 0.65], [-2.1, 1.58, 18, 0.48]];
  for (let tr = 0; tr < toothRows.length; tr++) {
    const [z, r, count, len] = toothRows[tr];
    for (let k = 0; k < count; k++) {
      const a = ((k + tr * 0.5) / count) * Math.PI * 2;
      const cx = Math.sin(a), cy = Math.cos(a);
      const tx = Math.cos(a), ty = -Math.sin(a);
      const bw = 0.13;
      const b0 = push(cx * r - tx * bw, cy * r - ty * bw, z, cx, cy, 0, 0, 0, 3, 0.8, 0.3, a, r);
      const b1 = push(cx * r + tx * bw, cy * r + ty * bw, z, cx, cy, 0, 0, 0, 3, 0.8, 0.3, a, r);
      const tip = push(cx * (r - len * 0.55), cy * (r - len * 0.55), z - len, -cx, -cy, -0.4, 0, len, 3, 0.95, 0.5, a, r);
      idx.push(b0, tip, b1);
    }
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
