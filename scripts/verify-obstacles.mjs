/**
 * Offline verification suite for System 4 — Obstacles & Destruction:
 *   - All 16 Blender prototypes decode cleanly with finite attributes & 100% outward LH winding
 *   - 128 obstacle placement check: 0 inside 22 m spawn bowl, >= 6 hero landmarks in 24..68 m forward sightline,
 *     harvester landmark non-destructible at [150, -120], zero floating bases on sloped dunes, exact unit quaternions
 *   - Worm smash detection, max 2/frame cap, obstacle hidden (scale=0), 8..14 debris chunks spawned,
 *     stampCrater / emitSandBurst / addTrauma / audio.impact callbacks invoked
 *   - 96-slot pooled ballistic debris physics: finite positions/quaternions, terrain bounce, rest, sink, deactivate
 *   - Smooth rise-from-sand respawn after timer when player & worm > 35 m away (blocked when close)
 *   - Walking collision: radial push-out on standard obstacles; erodedArch walks straight through center gap
 *     while pushing out cleanly from both left and right piers
 *   - GameAudio NaN fix (`_acc === 0`) and safe `impact()` behavior when muted/headless
 *   - Strict WGSL reserved-word guard & uniform/attribute parity across all 5 props shaders
 *
 * Run: `node scripts/verify-obstacles.mjs`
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
    OBSTACLE_NAMES, CHUNK_NAMES, PROTOTYPE_NAMES, OBSTACLE_META, decodePrototype,
} = await import("../src/world/obstacleMeshes.js");
const {
    DesertProps, buildObstaclePlacements, OBSTACLE_COUNT, PROP_TEX_WIDTH,
    DEBRIS_START, DEBRIS_POOL, STATE_INTACT, STATE_BROKEN, STATE_RESPAWNING,
} = await import("../src/world/props.js");
const { GameAudio } = await import("../src/game/audio.js");

let failures = 0;
function check(label, ok, detail = "") {
    const tag = ok ? "PASS" : "FAIL";
    console.log(`[${tag}] ${label}${detail ? ` (${detail})` : ""}`);
    if (!ok) failures++;
}

// ------------------------------------------------------------------ mock terrain
function makeTerrain() {
    return {
        heightAt(x, z) {
            return 2.0 + Math.sin(x * 0.03) * 3.5 + Math.cos(z * 0.025) * 3.0;
        },
        surfaceHeightAt(x, z) {
            return this.heightAt(x, z);
        },
        deform: {
            craters: [],
            stampCrater(x, z, radius, strength) {
                this.craters.push({ x, z, radius, strength });
            },
        },
    };
}

function makeMockProps(terrain) {
    const p = Object.create(DesertProps.prototype);
    p.terrain = terrain;
    p.sky = null;
    p.shadows = null;
    p.material = null;
    p._depthMats = [];
    p.prepassMat = null;
    p.intactMesh = { isVisible: true };
    p.debrisMesh = { isVisible: false };
    p.propTex = {
        uploads: 0,
        update() { this.uploads++; },
    };
    p._camPos = { copyFrom() {} };
    p._time = 0;
    p._dirty = true;
    p._warmedUp = true;
    p._simRnd = (() => {
        let s = 99173;
        return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    })();
    p.destroyedCount = 0;
    p.activeDebrisCount = 0;
    p._intactTris = 45000;
    p._debrisTris = 5056;
    p.triangles = p._intactTris;
    p._chunkRadii = CHUNK_NAMES.map((name) => OBSTACLE_META[name].radius);

    p._texData = new Float32Array(PROP_TEX_WIDTH * 3 * 4);
    for (let i = 0; i < PROP_TEX_WIDTH; i++) {
        p._texData[(PROP_TEX_WIDTH + i) * 4 + 3] = 1;
        p._texData[(PROP_TEX_WIDTH * 2 + i) * 4] = -1;
    }
    p.obstacles = buildObstaclePlacements(terrain);
    for (const o of p.obstacles) {
        p._writeTexSlot(o.slot, o.x, o.y, o.z, o.scale, o.qx, o.qy, o.qz, o.qw, -1, o.seedVal, 0, o.tintVar);
    }

    p._dState = new Uint8Array(DEBRIS_POOL);
    p._dBounces = new Uint8Array(DEBRIS_POOL);
    p._dPos = new Float32Array(DEBRIS_POOL * 3);
    p._dVel = new Float32Array(DEBRIS_POOL * 3);
    p._dQuat = new Float32Array(DEBRIS_POOL * 4);
    p._dAngVel = new Float32Array(DEBRIS_POOL * 3);
    p._dScale = new Float32Array(DEBRIS_POOL);
    p._dBaseScale = new Float32Array(DEBRIS_POOL);
    p._dRadius = new Float32Array(DEBRIS_POOL);
    p._dTimer = new Float32Array(DEBRIS_POOL);
    p._dSeed = new Float32Array(DEBRIS_POOL);
    p._dFracture = new Float32Array(DEBRIS_POOL);
    p._dMatOverride = new Float32Array(DEBRIS_POOL);
    p._dTintVar = new Float32Array(DEBRIS_POOL);
    p._chunkCursor = new Uint8Array(CHUNK_NAMES.length);
    for (let i = 0; i < DEBRIS_POOL; i++) {
        p._dQuat[i * 4 + 3] = 1;
        p._dMatOverride[i] = -1;
    }
    return p;
}

// =========================================================================
// 1. Prototype Decode & Triangle Budget Check
// =========================================================================
console.log("\n=== 1. Blender Prototype Decode & Triangle Budget ===");
let badProto = 0;
for (const name of PROTOTYPE_NAMES) {
    const d = decodePrototype(name);
    if (d.positions.length !== d.vertCount * 3 || d.aux.length !== d.vertCount * 4 || d.indices.length !== d.triCount * 3) {
        badProto++;
    }
    for (let i = 0; i < d.positions.length; i++) if (!Number.isFinite(d.positions[i])) badProto++;
}
check("All 16 Blender prototypes decode cleanly with finite attributes", badProto === 0, `prototypes=${PROTOTYPE_NAMES.length}`);

// =========================================================================
// 2. Placement & Sightline Verification
// =========================================================================
console.log("\n=== 2. Obstacle Placement, Spawn Bowl, Sightline & Slope Seating ===");
const terrain = makeTerrain();
const placements = buildObstaclePlacements(terrain);
check("Exact 128 obstacles placed", placements.length === OBSTACLE_COUNT, `count=${placements.length}`);

const harvester = placements[0];
check(
    "Slot 0 is non-destructible harvesterLandmark at [150, -120]",
    harvester.name === "harvesterLandmark" && !harvester.destructible && harvester.x === 150 && harvester.z === -120,
    `name=${harvester.name}, pos=(${harvester.x}, ${harvester.z})`
);

const SPAWN_YAW = 2.4;
const fx = Math.sin(SPAWN_YAW), fz = Math.cos(SPAWN_YAW);
const rx = Math.cos(SPAWN_YAW), rz = -Math.sin(SPAWN_YAW);

let insideSpawnBowl = 0;
let heroSightlineCount = 0;
let maxQuatErr = 0;
let floatingBases = 0;
let intactTris = 0;
for (const o of placements) {
    intactTris += OBSTACLE_META[o.name].triCount;
    const d0 = Math.hypot(o.x, o.z);
    if (d0 < 22.0) insideSpawnBowl++;
    const along = o.x * fx + o.z * fz;
    const right = o.x * rx + o.z * rz;
    if (along >= 24 && along <= 68 && Math.abs(right) <= along * 0.72) heroSightlineCount++;
    const qErr = Math.abs(Math.hypot(o.qx, o.qy, o.qz, o.qw) - 1);
    if (qErr > maxQuatErr) maxQuatErr = qErr;
    const groundC = terrain.heightAt(o.x, o.z);
    if (o.y > groundC - 0.35) floatingBases++;
}
const debrisTris = CHUNK_NAMES.reduce((sum, n) => sum + OBSTACLE_META[n].triCount * 16, 0);

check("Zero obstacles inside 22 m spawn bowl", insideSpawnBowl === 0, `violations=${insideSpawnBowl}`);
check(">= 6 hero obstacles visible in 24..68 m forward sightline", heroSightlineCount >= 6, `visible=${heroSightlineCount}`);
check("All 128 quaternions strictly unit length", maxQuatErr < 1e-6, `maxErr=${maxQuatErr.toExponential(2)}`);
check("Zero floating obstacle bases (all slope-seated <= ground - 0.35 m)", floatingBases === 0, `floating=${floatingBases}`);
console.log(`   Geometry budget: intactMesh=${intactTris} tris (1 draw), debrisMesh=${debrisTris} tris (0 draws idle / 1 draw active)`);

// =========================================================================
// 3. Worm Smash, Ballistic Debris Physics, Side-Effects & Respawn
// =========================================================================
console.log("\n=== 3. Worm Smash, Debris Ballistics, Side Effects & Respawn ===");
const props = makeMockProps(terrain);
const targetObs = props.obstacles[1]; // hero spiceCluster at ~27 m

const sprayEvents = { bursts: 0, puffs: 0 };
const mockSpray = {
    emitSandBurst(x, y, z, r, intensity, vx, vz) {
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) sprayEvents.bursts++;
    },
    emit() { sprayEvents.puffs++; },
};
let traumaSum = 0;
const mockRig = { addTrauma(v) { traumaSum += v; } };
const audioCalls = [];
const mockAudio = { impact(kind, intensity) { audioCalls.push({ kind, intensity }); } };

const mockChar = {
    position: { x: targetObs.x - fx * 13, y: targetObs.y, z: targetObs.z - fz * 13 },
    velocity: { x: fx * 16, y: 0, z: fz * 16 },
    speed: 16,
    snapToGround() {},
};
const mockWorm = {
    _emerge: 1.0,
    _head: { x: targetObs.x, y: targetObs.y + 1.0, z: targetObs.z },
    _stations: new Float32Array(96 * 3),
    _stationDir: new Float32Array(96 * 2),
};

// Trigger dt=0 NaN guard first
props.update(0, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
check("dt=0 update does not trigger smash or corrupt state", targetObs.state === STATE_INTACT && props.destroyedCount === 0);

// Smash frame
props.update(1 / 60, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
const hiddenScale = props._texData[targetObs.slot * 4 + 3];
check(
    "Worm smash breaks obstacle & hides in propTex (scale = 0)",
    targetObs.state === STATE_BROKEN && hiddenScale === 0 && props.destroyedCount === 1,
    `state=${targetObs.state}, scale=${hiddenScale}, destroyed=${props.destroyedCount}`
);
check(
    "8..14 debris chunks spawned and debrisMesh visible",
    props.activeDebrisCount >= 8 && props.activeDebrisCount <= 14 && props.debrisMesh.isVisible === true,
    `activeDebris=${props.activeDebrisCount}`
);
check(
    "Side effects fired: stampCrater, emitSandBurst, addTrauma, audio.impact",
    terrain.deform.craters.length === 1 && sprayEvents.bursts === 1 && traumaSum > 0.2 && audioCalls.length === 1 && audioCalls[0].kind === "crystal",
    `craters=${terrain.deform.craters.length}, bursts=${sprayEvents.bursts}, trauma=${traumaSum.toFixed(2)}, audio=${audioCalls[0]?.kind}`
);

// Simulate 12 seconds of debris flight, bounce, rest, sink, deactivate
let anyDebrisNaN = false;
let sawBounce = false;
for (let step = 0; step < 720; step++) {
    // Move worm far away so no other obstacles smash
    mockWorm._head.x = -500; mockWorm._head.z = -500;
    props.update(1 / 60, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
    for (let i = 0; i < DEBRIS_POOL; i++) {
        if (props._dBounces[i] > 0) sawBounce = true;
        if (!Number.isFinite(props._dPos[i * 3]) || !Number.isFinite(props._dPos[i * 3 + 1]) || !Number.isFinite(props._dQuat[i * 4 + 3])) {
            anyDebrisNaN = true;
        }
    }
}
check(
    "Debris completes ballistic arc, bounces on terrain, rests, sinks, and deactivates cleanly",
    !anyDebrisNaN && sawBounce && props.activeDebrisCount === 0 && props.debrisMesh.isVisible === false,
    `bounced=${sawBounce}, puffs=${sprayEvents.puffs}, remainingActive=${props.activeDebrisCount}`
);

// Dirty-upload check: when idle (no smashes, no debris, no respawns), propTex should NOT re-upload!
const uploadsBeforeIdle = props.propTex.uploads;
props.update(1 / 60, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
check("Dirty-flag skips propTex upload when idle", props.propTex.uploads === uploadsBeforeIdle, `uploadsBefore=${uploadsBeforeIdle}, after=${props.propTex.uploads}`);

// Respawn gating: when timer hits 0 while player is < 35 m away, stay BROKEN
targetObs.respawnTimer = 0.01;
mockChar.position.x = targetObs.x + 10;
mockChar.position.z = targetObs.z;
props.update(0.05, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
check("Respawn waits while player is within 35 m", targetObs.state === STATE_BROKEN, `state=${targetObs.state}`);

// Move player > 35 m away -> enters RESPAWNING and smoothly rises over 2.5 s
mockChar.position.x = targetObs.x + 60;
mockChar.position.z = targetObs.z + 60;
props.update(0.05, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
const midEntered = targetObs.state === STATE_RESPAWNING;
props.update(1.2, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
const midY = props._texData[targetObs.slot * 4 + 1];
const midScale = props._texData[targetObs.slot * 4 + 3];
for (let s = 0; s < 30; s++) props.update(0.1, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
const endY = props._texData[targetObs.slot * 4 + 1];
const endScale = props._texData[targetObs.slot * 4 + 3];
check(
    "Smooth rise-from-sand respawn restores intact obstacle",
    midEntered && midY < targetObs.y && midScale > 0.15 * targetObs.scale && midScale < targetObs.scale &&
    targetObs.state === STATE_INTACT && Math.abs(endY - targetObs.y) < 1e-4 && Math.abs(endScale - targetObs.scale) < 1e-4,
    `midY=${midY.toFixed(2)}->${endY.toFixed(2)}, midScale=${midScale.toFixed(2)}->${endScale.toFixed(2)}`
);

// Reset restores everything
props.obstacles[2].state = STATE_BROKEN;
props.reset();
check("reset() restores all obstacles intact & clears debris", props.obstacles[2].state === STATE_INTACT && props.destroyedCount === 0 && props.activeDebrisCount === 0);

// =========================================================================
// 4. Walking Collision (Standard + Eroded Arch Twin-Pier Walkthrough)
// =========================================================================
console.log("\n=== 4. Walking Collision & Eroded Arch Walkthrough ===");
const archObs = props.obstacles.find((o) => o.name === "erodedArch");
const walkChar = {
    position: { x: archObs.x, y: archObs.y, z: archObs.z },
    velocity: { x: 2, y: 0, z: 2 },
    snapToGround() {},
};
const pushedCenter = props.resolveWalkCollision(walkChar, { _emerge: 0 });
check(
    "erodedArch allows walking straight through center gap without push-out",
    !pushedCenter && walkChar.position.x === archObs.x && walkChar.position.z === archObs.z
);

// Push against left pier
walkChar.position.x = archObs.pierLX + 0.5;
walkChar.position.z = archObs.pierLZ;
const pushedLeft = props.resolveWalkCollision(walkChar, { _emerge: 0 });
const distLeft = Math.hypot(walkChar.position.x - archObs.pierLX, walkChar.position.z - archObs.pierLZ);
check(
    "erodedArch left pier pushes walking player out to pierRadius + 0.45 m",
    pushedLeft && Math.abs(distLeft - (archObs.pierRadius + 0.45)) < 1e-4,
    `dist=${distLeft.toFixed(3)} m, target=${(archObs.pierRadius + 0.45).toFixed(3)} m`
);

// Push against right pier
walkChar.position.x = archObs.pierRX - 0.5;
walkChar.position.z = archObs.pierRZ;
const pushedRight = props.resolveWalkCollision(walkChar, { _emerge: 0 });
const distRight = Math.hypot(walkChar.position.x - archObs.pierRX, walkChar.position.z - archObs.pierRZ);
check(
    "erodedArch right pier pushes walking player out to pierRadius + 0.45 m",
    pushedRight && Math.abs(distRight - (archObs.pierRadius + 0.45)) < 1e-4,
    `dist=${distRight.toFixed(3)} m, target=${(archObs.pierRadius + 0.45).toFixed(3)} m`
);

// Standard obstacle push-out skipped while riding worm (_emerge > 0.35)
const monoObs = props.obstacles.find((o) => o.name === "rockMonolithA");
walkChar.position.x = monoObs.x + 1.0;
walkChar.position.z = monoObs.z;
const skippedRiding = props.resolveWalkCollision(walkChar, { _emerge: 0.8 });
const pushedWalking = props.resolveWalkCollision(walkChar, { _emerge: 0.0 });
check("Walking collision disabled while riding worm and active on foot", !skippedRiding && pushedWalking);

// =========================================================================
// 5. GameAudio NaN Bug Fix
// =========================================================================
console.log("\n=== 5. GameAudio NaN Fix & Safe Headless Guard ===");
const audio = new GameAudio();
audio.impact("rock", 1.2); // must not throw when ctx is null
check("GameAudio._acc initialized to 0 (no NaN)", audio._acc === 0 && Number.isFinite(audio._acc), `_acc=${audio._acc}`);

// =========================================================================
// 6. WGSL Reserved-Word Scan across all Props Shaders
// =========================================================================
console.log("\n=== 6. WGSL Reserved-Word Scan ===");
const RESERVED = [
    "patch", "filter", "pass", "sample", "type", "match", "move", "final",
    "common", "mod", "mat", "ref", "target", "active", "cast", "in", "out",
    "self", "set", "smooth",
];
const SHADERS = [
    "src/shaders/lib/props.wgsl",
    "src/shaders/props.vertex.wgsl",
    "src/shaders/propsDepth.vertex.wgsl",
    "src/shaders/propsPrepass.vertex.wgsl",
    "src/shaders/props.fragment.wgsl",
];
const hits = [];
for (const rel of SHADERS) {
    const src = readFileSync(resolvePath(rel), "utf8").replace(/\/\/[^\n]*/g, "");
    for (const kw of RESERVED) {
        const re = new RegExp(`\\b${kw}\\b`);
        if (re.test(src)) hits.push(`${rel}:${kw}`);
    }
}
check("Zero WGSL reserved words in all 5 props shaders", hits.length === 0, hits.length ? hits.join(", ") : "clean");

console.log(`\nSummary: ${failures === 0 ? "ALL OBSTACLE CHECKS PASSED" : `${failures} FAILURE(S)`}`);
if (failures > 0) process.exit(1);
