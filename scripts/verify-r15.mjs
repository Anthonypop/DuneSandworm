/**
 * Offline verification suite for Round 15:
 * - 3D Spice Blow Beacon geometry & triangle budget
 * - Blender-baked Desert Skimmer mesh outward Babylon LH winding, AO range, wing weights, & flight paths
 * - Obstacle-free spice target placement along hero opening sightline & around monument exclusions
 * - Cinematic Dune GameAudio zero-NaN headless safety
 */

import { decodeSkimmerMesh, SKIMMER_META } from "../src/world/skimmerMesh.js";
import { pickClearSpiceTarget } from "../src/game/spice.js";
import { GameAudio } from "../src/game/audio.js";

let passed = 0;
let failed = 0;

function check(label, cond, detail = "") {
    if (cond) {
        passed++;
        console.log(`[PASS] ${label}${detail ? ` (${detail})` : ""}`);
    } else {
        failed++;
        console.error(`[FAIL] ${label}${detail ? ` (${detail})` : ""}`);
    }
}

// 1. Skimmer Blender mesh integrity & Babylon LH outward winding
const sk = decodeSkimmerMesh();
check("Skimmer mesh decodes finite positions/normals/uvs/uvs2/indices",
    sk.positions.length === SKIMMER_META.vertices * 3 &&
    sk.normals.length === SKIMMER_META.vertices * 3 &&
    sk.uvs.length === SKIMMER_META.vertices * 2 &&
    sk.uvs2.length === SKIMMER_META.vertices * 2 &&
    sk.indices.length === SKIMMER_META.triangles * 3,
    `verts=${sk.vertices}, tris=${sk.triangles}`
);
check("Skimmer triangle budget per craft within 400..1500 tris",
    sk.triangles >= 400 && sk.triangles <= 1500,
    `${sk.triangles} tris (4 craft = ${sk.triangles * 4} tris)`
);

let allFinite = true;
let aoMin = Infinity, aoMax = -Infinity;
let wingVerts = 0;
let foreWings = 0, aftWings = 0;
for (let i = 0; i < sk.positions.length; i++) {
    if (!Number.isFinite(sk.positions[i]) || !Number.isFinite(sk.normals[i])) allFinite = false;
}
for (let v = 0; v < sk.vertices; v++) {
    const ao = sk.uvs[v * 2 + 1];
    if (ao < aoMin) aoMin = ao;
    if (ao > aoMax) aoMax = ao;
    const span = sk.uvs2[v * 2];
    const pair = sk.uvs2[v * 2 + 1];
    if (Math.abs(span) > 0.01) wingVerts++;
    if (pair > 0.5) foreWings++;
    if (pair < -0.5) aftWings++;
}
check("Skimmer mesh has zero NaN/Inf positions or normals", allFinite);
check("Skimmer baked BVH AO in valid [0.25, 1.0] range with shading variation",
    aoMin >= 0.25 && aoMax <= 1.0 && aoMax - aoMin > 0.12,
    `ao=[${aoMin.toFixed(3)}, ${aoMax.toFixed(3)}]`
);
check("Skimmer has articulated fore and aft wing span weights",
    wingVerts > 60 && foreWings > 20 && aftWings > 20,
    `wingVerts=${wingVerts}, fore=${foreWings}, aft=${aftWings}`
);

// Outward Babylon LH winding check: cross(p2 - p0, p1 - p0) . avgVertexNormal > 0
let outwardOk = 0;
let totalTris = sk.triangles;
for (let t = 0; t < totalTris; t++) {
    const i0 = sk.indices[t * 3] * 3;
    const i1 = sk.indices[t * 3 + 1] * 3;
    const i2 = sk.indices[t * 3 + 2] * 3;
    const ax = sk.positions[i2] - sk.positions[i0];
    const ay = sk.positions[i2 + 1] - sk.positions[i0 + 1];
    const az = sk.positions[i2 + 2] - sk.positions[i0 + 2];
    const bx = sk.positions[i1] - sk.positions[i0];
    const by = sk.positions[i1 + 1] - sk.positions[i0 + 1];
    const bz = sk.positions[i1 + 2] - sk.positions[i0 + 2];
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    const nx = sk.normals[i0] + sk.normals[i1] + sk.normals[i2];
    const ny = sk.normals[i0 + 1] + sk.normals[i1 + 1] + sk.normals[i2 + 1];
    const nz = sk.normals[i0 + 2] + sk.normals[i1 + 2] + sk.normals[i2 + 2];
    if (cx * nx + cy * ny + cz * nz > 0) outwardOk++;
}
const outwardPct = (outwardOk / totalTris) * 100;
check("Skimmer mesh has >= 98% outward Babylon LH winding",
    outwardPct >= 98.0,
    `${outwardOk}/${totalTris} (${outwardPct.toFixed(1)}%)`
);

// 2. Spice target placement: opening sightline & exclusion-zone avoidance
const mockExclusions = [
    { x: Math.sin(2.4) * 62, z: Math.cos(2.4) * 62, r: 10 }, // Gate Pylons at 62 m
    { x: -50, z: 50, r: 24 },
    { x: -70, z: -80, r: 30 },
];
const firstPt = pickClearSpiceTarget(0, 0, 2.4, true, mockExclusions, 210);
const firstDist = Math.hypot(firstPt.x, firstPt.z);
const firstDot = (firstPt.x * Math.sin(2.4) + firstPt.z * Math.cos(2.4)) / (firstDist || 1);
check("First Spice Blow aligns down opening spawn sightline (SPAWN_YAW=2.4) clear of Gate Pylons",
    firstDist >= 36 && firstDist <= 80 && firstDot > 0.99,
    `dist=${firstDist.toFixed(1)} m, align=${firstDot.toFixed(4)}`
);

let allClear = true;
for (let k = 0; k < 60; k++) {
    const pt = pickClearSpiceTarget(0, 0, k * 0.3, k === 0, mockExclusions, 210);
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.z) || Math.hypot(pt.x, pt.z) > 210.1) {
        allClear = false;
        break;
    }
    for (const ez of mockExclusions) {
        if (Math.hypot(pt.x - ez.x, pt.z - ez.z) < ez.r + 5.0) {
            allClear = false;
            break;
        }
    }
}
check("60 sampled Spice Blow targets all avoid monument exclusion zones & play bounds", allClear);

// 3. GameAudio headless safety (zero throws, zero NaN on dt=0 / NaN / new methods)
const audio = new GameAudio();
let audioClean = true;
try {
    audio.update(0, 0, 0);
    audio.update(NaN, NaN, NaN);
    audio.update(0.8, 1 / 60, 0.35);
    audio.update(0.95, 1 / 60, 0.9);
    audio.update(0.2, 1 / 60, 0.1);
    audio.thumper();
    audio.breach();
    audio.dive();
    audio.spiceCollect(3);
    for (let s = 1; s <= 5; s++) audio.ability(s);
    audio.impact("monolith", 1.2);
} catch {
    audioClean = false;
}
check("GameAudio Dune soundscape methods are NaN-safe and headless-safe",
    audioClean && Number.isFinite(audio._acc) && Number.isFinite(audio._thumperAcc)
);

console.log(`Summary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
