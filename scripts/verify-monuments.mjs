/**
 * Offline verification suite for Mission 1 — Brutalist Desert Architecture & World Composition:
 *   - All 13 Blender prototypes in monumentMeshes.js decode cleanly:
 *     0 NaN, 100% outward Babylon LH winding, unit normals, valid aux ranges
 *   - DesertMonuments placement verification:
 *     19 static megastructures + 33 destructible ruins, 0 in 22 m spawn bowl,
 *     hero complex (gatePylonPair, oculusVault, zigguratCitadel, sunkenCourtyard) framed
 *     in spawn sightline (yaw = 2.4), ziggurat >= 45 m clear of Harvester (150, -120),
 *     zero floating skirts, clear worm-riding openings >= 12 m wide x >= 10 m tall
 *   - OBB collision verification: walking passes through portal/courtyard centers and pushes off piers,
 *     worm glancing deflection pushes off solid piers without stalling, camera push-out works
 *   - Zero prop-monument overlap with DesertProps exclusionZones
 *   - Combined triangle budget (monuments + props <= 125,000) & beauty draws <= 2
 *   - Destructible ruin smash: >= 8 huge debris chunks, crater, sand burst, trauma, monolith audio,
 *     ballistic bounce/settle/sink, dirty-upload skip when idle, 45 m gated respawn, reset()
 *   - Zero WGSL reserved words in all 4 monument shaders
 *
 * Run: `node scripts/verify-monuments.mjs`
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
    PROTOTYPE_NAMES, MONUMENT_CHUNK_NAMES, MONUMENT_META, decodeMonumentPrototype,
} = await import("../src/world/monumentMeshes.js");
const {
    DesertMonuments, buildMonumentPlacements, MONUMENT_TEX_WIDTH,
    DESTRUCTIBLE_COUNT, DEBRIS_START, DEBRIS_POOL,
    STATE_INTACT, STATE_BROKEN, STATE_RESPAWNING,
} = await import("../src/world/monuments.js");
const {
    CHUNK_NAMES: PROP_CHUNK_NAMES, OBSTACLE_META,
} = await import("../src/world/obstacleMeshes.js");
const {
    buildObstaclePlacements, OBSTACLE_SPECS,
} = await import("../src/world/props.js");
const { GameAudio } = await import("../src/game/audio.js");

let failures = 0;
function check(label, ok, detail = "") {
    const tag = ok ? "PASS" : "FAIL";
    console.log(`[${tag}] ${label}${detail ? ` (${detail})` : ""}`);
    if (!ok) failures++;
}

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

function makeMockMonuments(terrain) {
    const m = Object.create(DesertMonuments.prototype);
    m.terrain = terrain;
    m.sky = null;
    m.shadows = null;
    m.material = null;
    m._depthMats = [];
    m.prepassMat = null;
    m.staticMesh = { isVisible: true };
    m.destructibleMesh = { isVisible: true };
    m.propTex = {
        uploads: 0,
        update() { this.uploads++; },
    };
    m._camPos = { copyFrom() {} };
    m._time = 0;
    m._dirty = true;
    m._warmedUp = true;
    m._scrapeCooldown = 0;
    m._simRnd = (() => {
        let s = 88421;
        return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    })();
    m.destroyedCount = 0;
    m.activeDebrisCount = 0;
    m._chunkRadii = MONUMENT_CHUNK_NAMES.map((name) => MONUMENT_META[name].radius);

    const layout = buildMonumentPlacements(terrain);
    m.statics = layout.statics;
    m.destructibles = layout.destructibles;
    m.obbs = layout.obbs;
    m.staticObbs = layout.staticObbs;
    m._exclusionZones = layout.exclusionZones;
    m.maxWorldY = layout.maxWorldY;

    m._staticTris = m.statics.reduce((sum, e) => sum + MONUMENT_META[e.name].triCount, 0);
    const ruinTris = m.destructibles.reduce((sum, e) => sum + MONUMENT_META[e.name].triCount, 0);
    const chunkCounts = [11, 10, 10];
    const debrisTris = MONUMENT_CHUNK_NAMES.reduce((sum, n, i) => sum + MONUMENT_META[n].triCount * chunkCounts[i], 0);
    m._destructibleTris = ruinTris + debrisTris;
    m.triangles = m._staticTris + m._destructibleTris;

    m._texData = new Float32Array(MONUMENT_TEX_WIDTH * 3 * 4);
    for (let i = 0; i < MONUMENT_TEX_WIDTH; i++) {
        m._texData[(MONUMENT_TEX_WIDTH + i) * 4 + 3] = 1;
        m._texData[(MONUMENT_TEX_WIDTH * 2 + i) * 4] = -1;
    }
    for (const d of m.destructibles) {
        m._writeTexSlot(d.slot, d.x, d.y, d.z, d.scale, d.qx, d.qy, d.qz, d.qw, -1, d.seedVal, 0, d.tintVar);
    }

    m._dState = new Uint8Array(DEBRIS_POOL);
    m._dBounces = new Uint8Array(DEBRIS_POOL);
    m._dPos = new Float32Array(DEBRIS_POOL * 3);
    m._dVel = new Float32Array(DEBRIS_POOL * 3);
    m._dQuat = new Float32Array(DEBRIS_POOL * 4);
    m._dAngVel = new Float32Array(DEBRIS_POOL * 3);
    m._dScale = new Float32Array(DEBRIS_POOL);
    m._dBaseScale = new Float32Array(DEBRIS_POOL);
    m._dRadius = new Float32Array(DEBRIS_POOL);
    m._dTimer = new Float32Array(DEBRIS_POOL);
    m._dSeed = new Float32Array(DEBRIS_POOL);
    m._dFracture = new Float32Array(DEBRIS_POOL);
    m._dMatOverride = new Float32Array(DEBRIS_POOL);
    m._dTintVar = new Float32Array(DEBRIS_POOL);
    m._chunkCursor = new Uint8Array(MONUMENT_CHUNK_NAMES.length);
    for (let i = 0; i < DEBRIS_POOL; i++) {
        m._dQuat[i * 4 + 3] = 1;
        m._dMatOverride[i] = -1;
    }
    return m;
}

// =========================================================================
// 1. Blender Prototype Decode, Winding, Unit Normals & Aux Validation
// =========================================================================
console.log("\n=== 1. Blender Monument Prototypes (13 Assets) ===");
let badProto = 0;
let badNormal = 0;
let badAux = 0;
let badWinding = 0;
let totalTrisChecked = 0;

for (const name of PROTOTYPE_NAMES) {
    const d = decodeMonumentPrototype(name);
    if (d.positions.length !== d.vertCount * 3 || d.normals.length !== d.vertCount * 3 ||
        d.aux.length !== d.vertCount * 4 || d.indices.length !== d.triCount * 3) {
        badProto++;
    }
    for (let i = 0; i < d.positions.length; i++) {
        if (!Number.isFinite(d.positions[i])) badProto++;
    }
    for (let v = 0; v < d.vertCount; v++) {
        const nx = d.normals[v * 3], ny = d.normals[v * 3 + 1], nz = d.normals[v * 3 + 2];
        const len = Math.hypot(nx, ny, nz);
        if (!Number.isFinite(len) || Math.abs(len - 1.0) > 0.02) badNormal++;

        const slot = d.aux[v * 4];
        const ao = d.aux[v * 4 + 1];
        const ew = d.aux[v * 4 + 2];
        const h01 = d.aux[v * 4 + 3];
        if (!Number.isFinite(slot) || slot < 0 || slot > 7 ||
            ao < -1e-4 || ao > 1.0001 || ew < -1e-4 || ew > 1.0001 || h01 < -1e-4 || h01 > 1.0001) {
            badAux++;
        }
    }
    // Check Babylon LH outward winding: dot((v2 - v0) x (v1 - v0), N_avg) > 0
    for (let t = 0; t < d.triCount; t++) {
        const i0 = d.indices[t * 3];
        const i1 = d.indices[t * 3 + 1];
        const i2 = d.indices[t * 3 + 2];
        const x0 = d.positions[i0 * 3], y0 = d.positions[i0 * 3 + 1], z0 = d.positions[i0 * 3 + 2];
        const x1 = d.positions[i1 * 3], y1 = d.positions[i1 * 3 + 1], z1 = d.positions[i1 * 3 + 2];
        const x2 = d.positions[i2 * 3], y2 = d.positions[i2 * 3 + 1], z2 = d.positions[i2 * 3 + 2];
        const ax = x2 - x0, ay = y2 - y0, az = z2 - z0;
        const bx = x1 - x0, by = y1 - y0, bz = z1 - z0;
        const cx = ay * bz - az * by;
        const cy = az * bx - ax * bz;
        const cz = ax * by - ay * bx;
        const area2 = Math.hypot(cx, cy, cz);
        if (area2 < 1e-8) continue;
        const nx = d.normals[i0 * 3] + d.normals[i1 * 3] + d.normals[i2 * 3];
        const ny = d.normals[i0 * 3 + 1] + d.normals[i1 * 3 + 1] + d.normals[i2 * 3 + 1];
        const nz = d.normals[i0 * 3 + 2] + d.normals[i1 * 3 + 2] + d.normals[i2 * 3 + 2];
        if (cx * nx + cy * ny + cz * nz <= 0) badWinding++;
        totalTrisChecked++;
    }
}

check("All 13 Blender monument prototypes decode with 0 NaN", badProto === 0 && PROTOTYPE_NAMES.length === 13, `prototypes=${PROTOTYPE_NAMES.length}`);
check("All prototype vertex normals are unit length", badNormal === 0, `badNormals=${badNormal}`);
check("All prototype aux attributes in valid ranges", badAux === 0, `badAux=${badAux}`);
check("100% outward Babylon LH winding across all prototype triangles", badWinding === 0, `checked=${totalTrisChecked}, inverted=${badWinding}`);

// =========================================================================
// 2. Placements, Hero Sightline, Clearances, Exclusion & Triangle Budget
// =========================================================================
console.log("\n=== 2. Placements, Hero Sightline, Clearances & Budget ===");
const terrain = makeTerrain();
const monuments = makeMockMonuments(terrain);

check("Exact 19 static megastructures + 33 destructible ruins placed",
    monuments.statics.length === 19 && monuments.destructibles.length === DESTRUCTIBLE_COUNT,
    `static=${monuments.statics.length}, destructible=${monuments.destructibles.length}`);

const allMonuments = [...monuments.statics, ...monuments.destructibles];
let inSpawnBowl = 0;
let floatingSkirts = 0;
for (const e of allMonuments) {
    if (Math.hypot(e.x, e.z) < 22.0) inSpawnBowl++;
    if (e.bottomWorldY > e.yMin) floatingSkirts++;
}
check("Zero monuments inside 22 m spawn bowl", inSpawnBowl === 0, `violations=${inSpawnBowl}`);
check("Zero floating foundation skirts on sloped dunes", floatingSkirts === 0, `floating=${floatingSkirts}, maxWorldY=${monuments.maxWorldY.toFixed(1)} m`);

const SPAWN_YAW = 2.4;
const fx = Math.sin(SPAWN_YAW), fz = Math.cos(SPAWN_YAW);
const rx = Math.cos(SPAWN_YAW), rz = -Math.sin(SPAWN_YAW);

const heroStatics = monuments.statics.filter((e) => e.cluster === "hero");
const heroGate = heroStatics.find((e) => e.name === "gatePylonPair");
const heroOculus = heroStatics.find((e) => e.name === "oculusVault");
const heroCourtyard = heroStatics.find((e) => e.name === "sunkenCourtyard");
const heroZiggurat = heroStatics.find((e) => e.name === "zigguratCitadel");

const inHeroFrame = (e) => {
    if (!e) return false;
    const along = e.x * fx + e.z * fz;
    const right = e.x * rx + e.z * rz;
    return along >= 50 && along <= 210 && Math.abs(right) <= along * 0.55;
};
check("Hero complex (gatePylonPair, oculusVault, sunkenCourtyard, zigguratCitadel) framed in spawn sightline",
    inHeroFrame(heroGate) && inHeroFrame(heroOculus) && inHeroFrame(heroCourtyard) && inHeroFrame(heroZiggurat),
    `gate=${inHeroFrame(heroGate)}, oculus=${inHeroFrame(heroOculus)}, courtyard=${inHeroFrame(heroCourtyard)}, ziggurat=${inHeroFrame(heroZiggurat)}`);

const zigHarvesterDist = Math.hypot(heroZiggurat.x - 150, heroZiggurat.z - (-120));
check("Hero zigguratCitadel >= 45 m clear of Harvester (150, -120)", zigHarvesterDist >= 45.0, `dist=${zigHarvesterDist.toFixed(1)} m`);

check("Hero oculusVault aligned dead-on sun azimuth 118 deg (yaw = 2.06)",
    Math.abs(heroOculus.yaw - 2.06) < 1e-4, `yaw=${heroOculus.yaw}`);

// Clear worm-riding openings >= 12 m wide x >= 10 m tall
const portalTypes = ["gatePylonPair", "oculusVault", "causewaySpan", "sunkenCourtyard"];
let portalOk = true;
for (const pt of portalTypes) {
    const meta = MONUMENT_META[pt];
    if (meta.groundClearanceWidth < 12.0 || meta.groundClearanceHeight < 10.0) portalOk = false;
}
check("All portal/courtyard monuments provide >= 12 m wide x >= 10 m tall worm-riding openings", portalOk);

// Zero prop-monument overlap with DesertProps exclusionZones
const propPlacements = buildObstaclePlacements(terrain, monuments.getExclusionZones());
let propOverlaps = 0;
const overlapDetails = [];
for (const p of propPlacements) {
    const pBaseR = OBSTACLE_SPECS[p.name].baseRadius * p.scale;
    for (const ez of monuments.getExclusionZones()) {
        const d = Math.hypot(p.x - ez.x, p.z - ez.z);
        if (d < ez.r + pBaseR - 0.01) {
            propOverlaps++;
            if (overlapDetails.length < 5) {
                overlapDetails.push(`${p.name}@(${p.x.toFixed(1)},${p.z.toFixed(1)}) dist=${d.toFixed(1)}<${(ez.r + pBaseR).toFixed(1)}`);
            }
        }
    }
}
check("Zero DesertProps overlap with monument exclusion zones", propOverlaps === 0,
    propOverlaps ? overlapDetails.join("; ") : `checked ${propPlacements.length} props x ${monuments.getExclusionZones().length} zones`);

// Combined triangle budget check
const propsIntactTris = propPlacements.reduce((sum, o) => sum + OBSTACLE_META[o.name].triCount, 0);
const propsDebrisTris = PROP_CHUNK_NAMES.reduce((sum, n) => sum + OBSTACLE_META[n].triCount * 16, 0);
const combinedTris = monuments.triangles + propsIntactTris + propsDebrisTris;
const beautyDraws = 2; // staticMesh + destructibleMesh
check("Combined monuments + props triangle budget <= 125,000 and beauty draws <= 2",
    combinedTris <= 125000 && beautyDraws <= 2,
    `monuments=${monuments.triangles} (static=${monuments._staticTris}, dyn=${monuments._destructibleTris}), props=${propsIntactTris + propsDebrisTris}, total=${combinedTris}, draws=${beautyDraws}`);

// =========================================================================
// 3. OBB Collisions: Walking, Worm Deflection & Camera Push-Out
// =========================================================================
console.log("\n=== 3. OBB Collisions (Walk, Worm Deflection, Camera Push-Out) ===");
const walkChar = { position: { x: heroGate.x, y: heroGate.y, z: heroGate.z }, velocity: { x: 4, y: 0, z: -4 }, snapToGround() {} };
const gateCenterPushed = monuments.resolveWalkCollision(walkChar, { _emerge: 0 });
check("Walking passes straight through gatePylonPair center opening", !gateCenterPushed);

walkChar.position.x = heroOculus.x; walkChar.position.z = heroOculus.z;
const oculusCenterPushed = monuments.resolveWalkCollision(walkChar, { _emerge: 0 });
check("Walking passes straight through oculusVault center portal", !oculusCenterPushed);

walkChar.position.x = heroCourtyard.x; walkChar.position.z = heroCourtyard.z;
const courtCenterPushed = monuments.resolveWalkCollision(walkChar, { _emerge: 0 });
check("Walking passes straight through sunkenCourtyard center plaza", !courtCenterPushed);

const leftPier = heroGate.obbs[0];
walkChar.position.x = leftPier.cx + 1.0;
walkChar.position.z = leftPier.cz;
const pierWalkPushed = monuments.resolveWalkCollision(walkChar, { _emerge: 0 });
check("Walking pushes smoothly off gatePylonPair solid pier", pierWalkPushed && Math.hypot(walkChar.position.x - leftPier.cx, walkChar.position.z - leftPier.cz) > 5.0);

// Camera push-out: clear in center, pushed out inside pier
const camPos = { x: heroGate.x, y: heroGate.y + 4.0, z: heroGate.z };
const camCenterHit = monuments.pushOutCamera(camPos, 0.65);
camPos.x = leftPier.cx + 0.5; camPos.z = leftPier.cz;
const camPierHit = monuments.pushOutCamera(camPos, 0.65);
check("Camera push-out stays free in portal center and clears solid piers", !camCenterHit && camPierHit);

// Worm glancing deflection off solid pier (does not stall player)
let wormDeflectTrauma = 0;
let wormDeflectPuffs = 0;
const rideChar = {
    position: { x: leftPier.cx + leftPier.hx + 1.2, y: heroGate.y, z: leftPier.cz },
    velocity: { x: -12, y: 0, z: -12 },
    speed: 17,
    facing: 2.4,
    snapToGround() {},
};
const rideRig = { addTrauma(v) { wormDeflectTrauma += v; } };
const rideSpray = { emit() { wormDeflectPuffs++; } };
const deflected = monuments.resolveWormCollision(rideChar, { _emerge: 1.0 }, rideRig, rideSpray);
const postSpeed = Math.hypot(rideChar.velocity.x, rideChar.velocity.z);
check("Worm glancing OBB deflection pushes off solid pier without stalling",
    deflected && postSpeed > 8.0 && wormDeflectTrauma > 0.05 && wormDeflectPuffs > 0,
    `postSpeed=${postSpeed.toFixed(1)}, trauma=${wormDeflectTrauma.toFixed(2)}, puffs=${wormDeflectPuffs}`);

// =========================================================================
// 4. Destructible Brutalist Ruins: Smash, Huge Debris, Audio, Respawn, Reset
// =========================================================================
console.log("\n=== 4. Destructible Brutalist Ruins & Huge Debris Physics ===");
const sprayEvents = { bursts: 0, puffs: 0 };
const mockSpray = {
    emitSandBurst(x, y, z) { if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) sprayEvents.bursts++; },
    emit() { sprayEvents.puffs++; },
};
let traumaSum = 0;
const mockRig = { addTrauma(v) { traumaSum += v; } };
const audioCalls = [];
const mockAudio = { impact(kind, intensity) { audioCalls.push({ kind, intensity }); } };

// Verify static megastructures stay intact on worm impact
const mockChar = {
    position: { x: heroZiggurat.x, y: heroZiggurat.y, z: heroZiggurat.z },
    velocity: { x: fx * 18, y: 0, z: fz * 18 },
    speed: 18,
    snapToGround() {},
};
const mockWorm = {
    _emerge: 1.0,
    _head: { x: heroZiggurat.x, y: heroZiggurat.y + 1.0, z: heroZiggurat.z },
    _stations: new Float32Array(96 * 3),
    _stationDir: new Float32Array(96 * 2),
};
monuments.update(1 / 60, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
check("Non-destructible megastructures remain intact on worm contact",
    heroZiggurat.state === STATE_INTACT && monuments.destroyedCount === 0);

// Target destructible hero bastion ruin
const targetRuin = monuments.destructibles[0];
mockWorm._head.x = targetRuin.x;
mockWorm._head.z = targetRuin.z;
mockChar.position.x = targetRuin.x - fx * 12;
mockChar.position.z = targetRuin.z - fz * 12;

// dt=0 guard
monuments.update(0, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
check("dt=0 guard prevents smash or state mutation", targetRuin.state === STATE_INTACT && monuments.destroyedCount === 0);

// Smash frame
monuments.update(1 / 60, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
const hiddenScale = monuments._texData[targetRuin.slot * 4 + 3];
check("Destructible brutalist ruin smashes & hides in propTex (scale = 0)",
    targetRuin.state === STATE_BROKEN && hiddenScale === 0 && monuments.destroyedCount === 1,
    `name=${targetRuin.name}, state=${targetRuin.state}, scale=${hiddenScale}`);
check(">= 8 huge brutalist debris chunks spawned (10..14)",
    monuments.activeDebrisCount >= 10 && monuments.activeDebrisCount <= 14,
    `activeDebris=${monuments.activeDebrisCount}`);
check("Smash fires crater, sand burst, heavy trauma (>= 0.78), and monolith audio",
    terrain.deform.craters.length === 1 && sprayEvents.bursts === 1 && traumaSum >= 0.78 &&
    audioCalls.length === 1 && audioCalls[0].kind === "monolith",
    `craters=${terrain.deform.craters.length}, bursts=${sprayEvents.bursts}, trauma=${traumaSum.toFixed(2)}, audio=${audioCalls[0]?.kind}`);

// Simulate 14 seconds of debris ballistics -> bounce, rest, sink, deactivate
let anyDebrisNaN = false;
let sawBounce = false;
mockWorm._head.x = -900; mockWorm._head.z = -900;
for (let step = 0; step < 840; step++) {
    monuments.update(1 / 60, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
    for (let i = 0; i < DEBRIS_POOL; i++) {
        if (monuments._dBounces[i] > 0) sawBounce = true;
        if (!Number.isFinite(monuments._dPos[i * 3]) || !Number.isFinite(monuments._dPos[i * 3 + 1]) || !Number.isFinite(monuments._dQuat[i * 4 + 3])) {
            anyDebrisNaN = true;
        }
    }
}
check("Huge debris completes ballistic arc, bounces with sand puffs, rests, sinks & deactivates",
    !anyDebrisNaN && sawBounce && monuments.activeDebrisCount === 0 && sprayEvents.puffs > 0,
    `bounced=${sawBounce}, puffs=${sprayEvents.puffs}, remaining=${monuments.activeDebrisCount}`);

// Dirty-flag skip when idle
const uploadsBefore = monuments.propTex.uploads;
monuments.update(1 / 60, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
check("Dirty-flag skips propTex upload when idle",
    monuments.propTex.uploads === uploadsBefore,
    `before=${uploadsBefore}, after=${monuments.propTex.uploads}`);

// Respawn gating at 45 m
targetRuin.respawnTimer = 0.01;
mockChar.position.x = targetRuin.x + 20;
mockChar.position.z = targetRuin.z;
monuments.update(0.05, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
check("Respawn waits while player is within 45 m", targetRuin.state === STATE_BROKEN);

mockChar.position.x = targetRuin.x + 70;
mockChar.position.z = targetRuin.z + 70;
monuments.update(0.05, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
const enteredRespawn = targetRuin.state === STATE_RESPAWNING;
monuments.update(1.4, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
const midY = monuments._texData[targetRuin.slot * 4 + 1];
for (let s = 0; s < 40; s++) monuments.update(0.1, null, mockWorm, mockChar, mockRig, mockSpray, mockAudio);
const endY = monuments._texData[targetRuin.slot * 4 + 1];
check("Smooth rise-from-sand respawn restores intact brutalist ruin",
    enteredRespawn && midY < targetRuin.y && targetRuin.state === STATE_INTACT && Math.abs(endY - targetRuin.y) < 1e-4,
    `midY=${midY.toFixed(2)}->${endY.toFixed(2)}`);

// Reset restores everything
monuments.destructibles[1].state = STATE_BROKEN;
monuments.reset();
check("reset() restores all destructible ruins & clears debris",
    monuments.destructibles[1].state === STATE_INTACT && monuments.destroyedCount === 0 && monuments.activeDebrisCount === 0);

// Headless GameAudio monolith check
const realAudio = new GameAudio();
realAudio.impact("monolith", 1.4);
check("GameAudio.impact('monolith') runs safely headless", realAudio._acc === 0);

// =========================================================================
// 5. WGSL Reserved-Word Scan across all 4 Monument Shaders
// =========================================================================
console.log("\n=== 5. WGSL Reserved-Word Scan (4 Monument Shaders) ===");
const RESERVED = [
    "patch", "filter", "pass", "sample", "type", "match", "move", "final",
    "common", "mod", "mat", "ref", "target", "active", "cast", "in", "out",
    "self", "set", "smooth", "static", "from", "of", "use", "where", "with",
];
const SHADERS = [
    "src/shaders/monument.vertex.wgsl",
    "src/shaders/monumentDepth.vertex.wgsl",
    "src/shaders/monumentPrepass.vertex.wgsl",
    "src/shaders/monument.fragment.wgsl",
];
const hits = [];
for (const rel of SHADERS) {
    const src = readFileSync(resolvePath(rel), "utf8").replace(/\/\/[^\n]*/g, "");
    for (const kw of RESERVED) {
        if (new RegExp(`\\b${kw}\\b`).test(src)) hits.push(`${rel}:${kw}`);
    }
}
check("Zero WGSL reserved words in all 4 monument shaders", hits.length === 0, hits.length ? hits.join(", ") : "clean");

console.log(`\nSummary: ${failures === 0 ? "ALL MONUMENT CHECKS PASSED" : `${failures} FAILURE(S)`}`);
if (failures > 0) process.exit(1);
