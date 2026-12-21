/**
 * Offline verification suite for System 2:
 *   - Watertight closed 2-manifold shell check (body + tailCap + lip + throat + gulletPlug)
 *   - 100% Babylon LH outward triangle winding on every sub-part (including 3D teeth & dorsal plates)
 *   - Zero NaN / degenerate triangles, coordinate convention & saddle deck preservation
 *   - 2-pass spine tangent/frame orthonormality, saddle up.y===1 lock, rolling coils
 *   - 3D capsule pushOutCamera & surfaceCeilingAt clearance guarantee across 360° orbits
 *   - WGSL reserved-word guard across all modified worm shaders
 *
 * Run: `node scripts/verify-worm.mjs`
 */

import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@babylonjs/") && !specifier.endsWith(".js")) {
      return nextResolve(specifier + ".js", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  buildWormMeshData, WORM_LENGTH, RIDER_ARC,
  SADDLE_TOP_RATIO, SADDLE_FLAT_HALF, RIDE_CREST_ABOVE, WORM_BURY_DEPTH, radiusAt,
} = await import("../src/worm/wormGeometry.js");
const { Sandworm } = await import("../src/worm/worm.js");

let failures = 0;
function check(label, ok, detail = "") {
  const tag = ok ? "PASS" : "FAIL";
  console.log(`[${tag}] ${label}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures++;
}

// =========================================================================
// 1. Mesh integrity, winding, manifold topology, saddle & throat clearance
// =========================================================================
console.log("\n=== 1. Sandworm Closed Manifold Geometry & Outward Winding ===");
const data = buildWormMeshData();
const { positions, normals, uvs, aux, wormData, indices, parts } = data;
const vertCount = positions.length / 3;
const triCount = indices.length / 3;

let nonFinite = 0;
for (const arr of [positions, normals, uvs, aux, wormData]) {
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) nonFinite++;
  }
}
check("Zero NaN/Inf in all vertex attributes", nonFinite === 0, `verts=${vertCount}, tris=${triCount}`);
check("Total triangle count in sane range (18k-24k)", triCount >= 18000 && triCount <= 24000, `tris=${triCount}`);

// Reconstruct true 3D straight-worm reference coordinate: (px, py, -arc + localZ)
function refPos(vi) {
  const px = positions[vi * 3];
  const py = positions[vi * 3 + 1];
  const lz = positions[vi * 3 + 2];
  const arc = wormData[vi * 4 + 1];
  return [px, py, -arc + lz];
}

// Per-part winding & degenerate triangle checks
for (const [name, range] of Object.entries(parts)) {
  let tris = 0;
  let degen = 0;
  let badWinding = 0;
  let badNormalLen = 0;
  for (let ii = range.start; ii < range.end; ii += 3) {
    tris++;
    const i0 = indices[ii], i1 = indices[ii + 1], i2 = indices[ii + 2];
    const p0 = refPos(i0), p1 = refPos(i1), p2 = refPos(i2);
    // Babylon LH front-face normal: (v3 - v1) x (v2 - v1) = (p2 - p0) x (p1 - p0)
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const fx = e2y * e1z - e2z * e1y;
    const fy = e2z * e1x - e2x * e1z;
    const fz = e2x * e1y - e2y * e1x;
    const area2 = Math.hypot(fx, fy, fz);
    if (area2 < 1e-8) {
      degen++;
      continue;
    }
    const anx = (normals[i0 * 3] + normals[i1 * 3] + normals[i2 * 3]) / 3;
    const any = (normals[i0 * 3 + 1] + normals[i1 * 3 + 1] + normals[i2 * 3 + 1]) / 3;
    const anz = (normals[i0 * 3 + 2] + normals[i1 * 3 + 2] + normals[i2 * 3 + 2]) / 3;
    const nLen = Math.hypot(anx, any, anz);
    if (nLen < 0.2) badNormalLen++;
    if (fx * anx + fy * any + fz * anz <= 0) badWinding++;
  }
  check(
    `Part "${name}": 100% outward LH winding & zero degenerate tris`,
    degen === 0 && badWinding === 0 && badNormalLen === 0 && tris > 0,
    `tris=${tris}, degen=${degen}, badWinding=${badWinding}`
  );
}

// Watertight closed 2-manifold edge check on continuous shell (body + tailCap + lip + throat + gulletPlug)
function checkClosedManifold(label, partNames) {
  const posKey = (vi) => {
    const [x, y, z] = refPos(vi);
    return `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
  };
  const keyToId = new Map();
  let nextId = 0;
  const canon = (vi) => {
    const k = posKey(vi);
    let id = keyToId.get(k);
    if (id === undefined) { id = nextId++; keyToId.set(k, id); }
    return id;
  };
  const directed = new Map();
  const undirected = new Map();
  for (const name of partNames) {
    const r = parts[name];
    for (let ii = r.start; ii < r.end; ii += 3) {
      const a = canon(indices[ii]);
      const b = canon(indices[ii + 1]);
      const c = canon(indices[ii + 2]);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const dk = `${u}->${v}`;
        directed.set(dk, (directed.get(dk) || 0) + 1);
        const uk = u < v ? `${u}-${v}` : `${v}-${u}`;
        undirected.set(uk, (undirected.get(uk) || 0) + 1);
      }
    }
  }
  let openEdges = 0, nonManifold = 0, flippedEdges = 0;
  for (const [uk, cnt] of undirected.entries()) {
    if (cnt === 1) openEdges++;
    else if (cnt !== 2) nonManifold++;
  }
  for (const [dk, cnt] of directed.entries()) {
    if (cnt > 1) flippedEdges++;
    const [u, v] = dk.split("->");
    if (!directed.has(`${v}->${u}`)) flippedEdges++;
  }
  check(
    label,
    openEdges === 0 && nonManifold === 0 && flippedEdges === 0,
    `edges=${undirected.size}, open=${openEdges}, nonManifold=${nonManifold}, orientationMismatch=${flippedEdges}`
  );
}

checkClosedManifold(
  "Main shell (body + tailCap + lip + throat + gulletPlug) is 100% watertight closed 2-manifold",
  ["body", "tailCap", "lip", "throat", "gulletPlug"]
);
checkClosedManifold("All 3D fangs are watertight closed solids", ["teeth"]);
checkClosedManifold("All 3D dorsal plates are watertight closed solids", ["plates"]);

// Check localZ convention and throat clearance inside outer hide
let badLocalZ = 0;
let badThroatClearance = 0;
let badPlateInSaddle = 0;
let maxSaddleErr = 0;

for (const name of ["body", "throat", "teeth", "plates"]) {
  const r = parts[name];
  for (let ii = r.start; ii < r.end; ii++) {
    const vi = indices[ii];
    const lz = positions[vi * 3 + 2];
    if (Math.abs(lz) > 1e-6) badLocalZ++;
    const px = positions[vi * 3], py = positions[vi * 3 + 1];
    const arc = wormData[vi * 4 + 1];
    const ang = wormData[vi * 4 + 2];
    if (name === "throat") {
      // Exclude lip[4] seam ring at arc === 0
      if (arc > 0.1) {
        const rad = Math.hypot(px, py);
        if (rad >= radiusAt(arc) - 0.38) badThroatClearance++;
      }
    }
    if (name === "plates") {
      if (Math.abs(arc - RIDER_ARC) < 3.8) badPlateInSaddle++;
    }
    if (name === "body" && Math.abs(arc - RIDER_ARC) <= SADDLE_FLAT_HALF) {
      const cy = Math.cos(ang);
      if (cy > 0.96) {
        const err = Math.abs(py - radiusAt(arc) * SADDLE_TOP_RATIO);
        if (err > maxSaddleErr) maxSaddleErr = err;
      }
    }
  }
}
check("localZ === 0.0 on body, throat, teeth, and dorsal plates", badLocalZ === 0, `violations=${badLocalZ}`);
check("Inner throat strictly inside outer hide (r < radiusAt - 0.38)", badThroatClearance === 0, `violations=${badThroatClearance}`);
check("No dorsal plates intrude into rider saddle", badPlateInSaddle === 0, `violations=${badPlateInSaddle}`);
check("Built mesh saddle deck flat within 0.001 mm", maxSaddleErr < 1e-6, `maxErr=${(maxSaddleErr * 1000).toFixed(6)} mm`);

// =========================================================================
// 2. 2-Pass Spine, Orthonormal Frames, Saddle Lock & 3D Camera Clearance
// =========================================================================
console.log("\n=== 2. Two-Pass Spine, Rolling Coils & 3D Camera Clearance ===");
{
  const STATIONS = 96;
  const slopeZ = Math.tan(15 * Math.PI / 180);
  const mockWorm = Object.create(Sandworm.prototype);
  mockWorm.mesh = { isVisible: true };
  mockWorm._texData = new Float32Array(STATIONS * 4 * 4);
  mockWorm._cum = new Float32Array(256);
  mockWorm._stations = new Float32Array(STATIONS * 3);
  mockWorm._stationDir = new Float32Array(STATIONS * 2);
  mockWorm._stationLock = new Float32Array(STATIONS);
  mockWorm._stationRad = new Float32Array(STATIONS);
  for (let i = 0; i < STATIONS; i++) {
    const t = i / (STATIONS - 1);
    const arc = t * WORM_LENGTH;
    const r = radiusAt(arc);
    const dorsalH = (arc >= 1.8 && arc <= 56.5 && Math.abs(arc - RIDER_ARC) >= 4.0)
      ? (0.38 * Math.min(1, r / 2.4) + 0.08)
      : 0;
    const uHead = Math.min(Math.max((0.13 - t) / 0.13, 0), 1);
    const headMask = uHead * uHead * (3 - 2 * uHead);
    mockWorm._stationRad[i] = Math.max(r * (1 + 0.22 * headMask), r + dorsalH * 0.5);
  }
  mockWorm._time = 3.2;
  mockWorm._emerge = 1.0;
  mockWorm._speed01 = 1.0;
  mockWorm._lean = 0.8;
  mockWorm._mouth = 0.9;
  mockWorm.contactError = 0;
  mockWorm.terrain = {
    heightAt: (x, z) => 2.0 + slopeZ * z,
    surfaceHeightAt: (x, z) => 2.0 + slopeZ * z,
  };
  mockWorm.controller = {
    position: { x: 0, y: 2.0 + RIDE_CREST_ABOVE, z: 0 },
    facing: 0,
    wormCrestY: 2.0 + RIDE_CREST_ABOVE,
    wormSlope: slopeZ,
  };
  mockWorm._history = [];
  for (let i = 0; i < 45; i++) {
    const z = 13 - i * 1.8;
    mockWorm._history.push([0, 2.0 + slopeZ * z, z]);
  }

  const okWrite = mockWorm._writeSpine();
  check("_writeSpine succeeds with zero NaN", okWrite && mockWorm._scanFinite() === -1, `contactError=${(mockWorm.contactError * 1000).toFixed(4)} mm`);
  check("Saddle contactError <= 1 mm on 15° slope + lean=0.8", Math.abs(mockWorm.contactError) <= 0.001, `${(mockWorm.contactError * 1000).toFixed(4)} mm`);

  // Check orthonormality of (right, up) at all 96 stations and up.y === 1 inside saddle
  let maxOrthoErr = 0;
  let maxSaddleUpErr = 0;
  let minTrailAbove = Infinity, maxTrailAbove = -Infinity;
  for (let i = 0; i < STATIONS; i++) {
    const arc = (i / (STATIONS - 1)) * WORM_LENGTH;
    const o1 = (STATIONS + i) * 4;
    const o2 = (STATIONS * 2 + i) * 4;
    const rx = mockWorm._texData[o1], ry = mockWorm._texData[o1 + 1], rz = mockWorm._texData[o1 + 2];
    const ux = mockWorm._texData[o2], uy = mockWorm._texData[o2 + 1], uz = mockWorm._texData[o2 + 2];
    const errR = Math.abs(Math.hypot(rx, ry, rz) - 1);
    const errU = Math.abs(Math.hypot(ux, uy, uz) - 1);
    const errDot = Math.abs(rx * ux + ry * uy + rz * uz);
    maxOrthoErr = Math.max(maxOrthoErr, errR, errU, errDot);
    if (Math.abs(arc - RIDER_ARC) <= SADDLE_FLAT_HALF) {
      maxSaddleUpErr = Math.max(maxSaddleUpErr, Math.abs(uy - 1));
    }
    if (arc >= 20 && arc <= 50) {
      const sx = mockWorm._stations[i * 3];
      const sy = mockWorm._stations[i * 3 + 1];
      const sz = mockWorm._stations[i * 3 + 2];
      const above = (sy + radiusAt(arc)) - mockWorm.terrain.surfaceHeightAt(sx, sz);
      if (above < minTrailAbove) minTrailAbove = above;
      if (above > maxTrailAbove) maxTrailAbove = above;
    }
  }
  check("All 96 spine frames strictly orthonormal", maxOrthoErr < 1e-5, `maxErr=${maxOrthoErr.toExponential(2)}`);
  check("Saddle deck up.y === 1.0 on 15° slope", maxSaddleUpErr < 1e-5, `maxUpErr=${maxSaddleUpErr.toExponential(2)}`);
  check("Trailing body exhibits rolling serpentine coils", (maxTrailAbove - minTrailAbove) > 0.55, `range=${minTrailAbove.toFixed(2)}..${maxTrailAbove.toFixed(2)} m`);

  // Check pushOutCamera keeps EVERY probe strictly outside EVERY capsule segment
  let clipViolations = 0;
  const testPts = [];
  for (let s = 0; s < STATIONS; s += 3) {
    const sx = mockWorm._stations[s * 3], sy = mockWorm._stations[s * 3 + 1], sz = mockWorm._stations[s * 3 + 2];
    // Probes directly on spine, slightly offset in 8 directions around 360°, and below spine
    testPts.push({ x: sx, y: sy, z: sz });
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      testPts.push({ x: sx + Math.cos(ang) * 1.2, y: sy + Math.sin(ang) * 1.2, z: sz });
    }
  }
  const minClear = 0.65;
  for (const pt of testPts) {
    mockWorm.pushOutCamera(pt, minClear);
    for (let i = 0; i < STATIONS - 1; i++) {
      const o0 = i * 3, o1 = o0 + 3;
      const ax = mockWorm._stations[o0], ay = mockWorm._stations[o0 + 1], az = mockWorm._stations[o0 + 2];
      const bx = mockWorm._stations[o1], by = mockWorm._stations[o1 + 1], bz = mockWorm._stations[o1 + 2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const abLen2 = abx * abx + aby * aby + abz * abz;
      let u = abLen2 > 1e-8 ? ((pt.x - ax) * abx + (pt.y - ay) * aby + (pt.z - az) * abz) / abLen2 : 0;
      u = Math.max(0, Math.min(1, u));
      const cx = ax + abx * u, cy = ay + aby * u, cz = az + abz * u;
      const segRad = mockWorm._stationRad[i] + (mockWorm._stationRad[i + 1] - mockWorm._stationRad[i]) * u;
      const rHard = segRad * 1.22 + minClear;
      const dist = Math.hypot(pt.x - cx, pt.y - cy, pt.z - cz);
      if (dist < rHard - 1e-3) {
        clipViolations++;
        break;
      }
    }
  }
  check("pushOutCamera keeps 100% of probes outside all worm capsule segments", clipViolations === 0, `probes=${testPts.length}, violations=${clipViolations}`);

  const ceilHead = mockWorm.surfaceCeilingAt(mockWorm._stations[0], mockWorm._stations[2]);
  check("surfaceCeilingAt returns elevated ceiling over head", Number.isFinite(ceilHead) && ceilHead > mockWorm._stations[1] + 4.0, `ceilHead=${ceilHead.toFixed(2)} m`);
}

// =========================================================================
// 3. WGSL Reserved-Word Guard
// =========================================================================
console.log("\n=== 3. WGSL Reserved-Word Scan ===");
const RESERVED = ["patch", "filter", "pass", "sample", "type", "match", "move", "final", "common", "mod", "mat", "ref", "target"];
const SHADERS = [
  "src/shaders/lib/worm.wgsl",
  "src/shaders/worm.vertex.wgsl",
  "src/shaders/wormDepth.vertex.wgsl",
  "src/shaders/wormPrepass.vertex.wgsl",
  "src/shaders/worm.fragment.wgsl",
];
const hits = [];
for (const rel of SHADERS) {
  const src = readFileSync(resolvePath(rel), "utf8").replace(/\/\/[^\n]*/g, "");
  for (const kw of RESERVED) {
    const re = new RegExp(`\\b${kw}\\b`);
    if (re.test(src)) hits.push(`${rel}:${kw}`);
  }
}
check("Zero WGSL reserved words in worm shaders", hits.length === 0, hits.length ? hits.join(", ") : "clean");

console.log(`\nSummary: ${failures === 0 ? "ALL WORM CHECKS PASSED" : `${failures} FAILURE(S)`}`);
if (failures > 0) process.exit(1);
