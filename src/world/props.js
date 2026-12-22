/**
 * System 4 — Ultra-Realistic Destructible Desert Obstacles & Ballistic Debris.
 *
 * Uses Blender-baked hero obstacles & pre-fractured chunks (`obstacleMeshes.js`),
 * unified GPU-instanced `propTex` (256 x 3 RGBA32F), weathered strata/GGX BRDF,
 * sandworm smash detection, 96-slot pooled zero-alloc ballistic debris physics,
 * impact craters + sand bursts + camera trauma + procedural shatter audio,
 * smooth rise-from-sand respawn, and walking collision (including twin-pier
 * walk-through clearance on `erodedArch`).
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import {
    CHUNK_NAMES,
    OBSTACLE_META,
    decodePrototype,
} from "./obstacleMeshes.js";

export const PROP_TEX_WIDTH = 256;
export const OBSTACLE_COUNT = 128;
export const DEBRIS_START = 160;
export const DEBRIS_POOL = 96; // 6 chunk prototypes x 16 pooled slots each
export const CHUNK_SLOTS_EACH = 16;

export const STATE_INTACT = 0;
export const STATE_BROKEN = 1;
export const STATE_RESPAWNING = 2;

const DEBRIS_INACTIVE = 0;
const DEBRIS_FLYING = 1;
const DEBRIS_RESTING = 2;
const DEBRIS_SINKING = 3;

const WORM_CHECK_STATIONS = [0, 6, 12, 18, 24];
const SPAWN_BOWL_CLEAR = 22.0;
const CHAR_WALK_RADIUS = 0.45;
const GRAVITY = -18.5;
const RESPAWN_CLEAR_DIST = 35.0;
const RESPAWN_RISE_DUR = 2.5;
const DEBRIS_SINK_DUR = 2.0;

// Initial camera/spawn forward direction (yaw = 2.4 rad in CameraRig)
const SPAWN_YAW = 2.4;
const SPAWN_FX = Math.sin(SPAWN_YAW);
const SPAWN_FZ = Math.cos(SPAWN_YAW);
const SPAWN_RX = Math.cos(SPAWN_YAW);
const SPAWN_RZ = -Math.sin(SPAWN_YAW);

const ALBEDO = new Float32Array([
    0.215, 0.135, 0.082, 0.90, // 0 stratified desert rock
    0.310, 0.215, 0.130, 0.85, // 1 eroded carved sandstone
    0.115, 0.092, 0.080, 0.42, // 2 dark structural wreck metal
    0.225, 0.118, 0.068, 0.64, // 3 weathered rusted hull plating
    0.085, 0.105, 0.055, 0.85, // 4 desert scrub (unused)
    0.520, 0.155, 0.028, 0.78, // 5 woven spice banner cloth
    0.480, 0.200, 0.038, 0.16, // 6 glowing faceted spice crystal
    0.340, 0.280, 0.205, 0.74, // 7 bleached leviathan bone / timber
]);

export const OBSTACLE_SPECS = {
    rockMonolithA: {
        hitRadius: 4.2, walkRadius: 3.3, sepRadius: 6.0, baseRadius: 3.4,
        tiltAmt: 0.22, soundKind: "rock", chunks: [0, 1], debrisCount: 13,
        massScale: 1.35, trauma: 0.62, destructible: true,
    },
    rockOutcropB: {
        hitRadius: 5.2, walkRadius: 4.5, sepRadius: 7.2, baseRadius: 4.8,
        tiltAmt: 0.35, soundKind: "rock", chunks: [0, 1], debrisCount: 11,
        massScale: 1.15, trauma: 0.44, destructible: true,
    },
    erodedArch: {
        hitRadius: 7.8, walkRadius: 2.05, sepRadius: 11.0, baseRadius: 7.5,
        tiltAmt: 0.12, soundKind: "ruin", chunks: [2, 1], debrisCount: 14,
        massScale: 1.45, trauma: 0.62, destructible: true, isArch: true,
        pierOffset: 5.8,
    },
    ancientObelisk: {
        hitRadius: 3.6, walkRadius: 2.7, sepRadius: 5.8, baseRadius: 2.8,
        tiltAmt: 0.14, soundKind: "ruin", chunks: [2, 1], debrisCount: 12,
        massScale: 1.25, trauma: 0.62, destructible: true,
    },
    ruinedPillar: {
        hitRadius: 3.8, walkRadius: 2.4, sepRadius: 5.8, baseRadius: 3.0,
        tiltAmt: 0.18, soundKind: "ruin", chunks: [2, 0], debrisCount: 10,
        massScale: 1.05, trauma: 0.44, destructible: true,
    },
    wreckHull: {
        hitRadius: 6.0, walkRadius: 5.2, sepRadius: 8.5, baseRadius: 5.8,
        tiltAmt: 0.38, soundKind: "metal", chunks: [3, 1], debrisCount: 12,
        massScale: 1.25, trauma: 0.44, destructible: true,
    },
    spiceCluster: {
        hitRadius: 2.8, walkRadius: 2.1, sepRadius: 4.6, baseRadius: 2.4,
        tiltAmt: 0.28, soundKind: "crystal", chunks: [4, 0], debrisCount: 9,
        massScale: 0.85, trauma: 0.28, destructible: true,
    },
    wormRibs: {
        hitRadius: 5.6, walkRadius: 4.0, sepRadius: 8.8, baseRadius: 6.0,
        tiltAmt: 0.34, soundKind: "bone", chunks: [5, 1], debrisCount: 11,
        massScale: 1.15, trauma: 0.44, destructible: true,
    },
    bannerShrine: {
        hitRadius: 2.6, walkRadius: 1.65, sepRadius: 4.8, baseRadius: 1.6,
        tiltAmt: 0.10, soundKind: "ruin", chunks: [2, 3], debrisCount: 8,
        massScale: 0.80, trauma: 0.28, destructible: true,
    },
    harvesterLandmark: {
        hitRadius: 22.0, walkRadius: 18.5, sepRadius: 28.0, baseRadius: 17.0,
        tiltAmt: 0.08, soundKind: "metal", chunks: [3], debrisCount: 0,
        massScale: 1.60, trauma: 0.62, destructible: false,
    },
};

// 10 hero landmarks placed deterministically along the opening sightline (24..68 m)
// so the opening panorama looks monumental and riding straight ahead smashes through
// dramatic destructible landmarks within 2-3 seconds.
const HERO_SIGHTLINE = [
    { name: "spiceCluster",   along: 27.0, right:   0.5, yawOff: 0.4,  scale: 1.08 },
    { name: "rockMonolithA",  along: 35.0, right: -13.0, yawOff: 1.1,  scale: 1.02 },
    { name: "erodedArch",     along: 41.0, right:   0.0, yawOff: 0.0,  scale: 1.00 },
    { name: "ancientObelisk", along: 33.0, right:  12.5, yawOff: -0.5, scale: 1.04 },
    { name: "wreckHull",      along: 50.0, right: -29.0, yawOff: 0.8,  scale: 1.00 },
    { name: "ruinedPillar",   along: 48.0, right:  -4.5, yawOff: 2.1,  scale: 1.06 },
    { name: "bannerShrine",   along: 38.0, right:  24.5, yawOff: 0.2,  scale: 1.08 },
    { name: "rockOutcropB",   along: 56.0, right:  27.5, yawOff: -1.2, scale: 1.05 },
    { name: "wormRibs",       along: 62.0, right: -34.0, yawOff: 0.6,  scale: 1.00 },
    { name: "spiceCluster",   along: 31.0, right: -20.5, yawOff: 1.8,  scale: 0.96 },
];

// Remaining 117 destructible obstacles across 45..235 m (1 + 10 + 117 = 128 total)
const FIELD_QUOTAS = [
    ["rockMonolithA", 18],
    ["rockOutcropB", 18],
    ["erodedArch", 8],
    ["ancientObelisk", 12],
    ["ruinedPillar", 14],
    ["wreckHull", 11],
    ["spiceCluster", 16],
    ["wormRibs", 9],
    ["bannerShrine", 11],
];

const _splits = new Vector4();
const _qTmp = new Float32Array(4);
const _vTmp = new Float32Array(3);

function makeRng(initialSeed) {
    let s = initialSeed >>> 0 || 1337;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

/** Rotate vector (vx, vy, vz) by unit quaternion (qx, qy, qz, qw) -> out[0..2]. */
function qrotTo(qx, qy, qz, qw, vx, vy, vz, out) {
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    out[0] = vx + qw * tx + (qy * tz - qz * ty);
    out[1] = vy + qw * ty + (qz * tx - qx * tz);
    out[2] = vz + qw * tz + (qx * ty - qy * tx);
}

/** Compose tilt-from-up quaternion with Y-axis yaw quaternion -> out[0..3]. */
function composeTiltYawQuat(nx, ny, nz, tiltAmt, yaw, out) {
    // Yaw quaternion around +Y: (0, sin(yaw/2), 0, cos(yaw/2))
    const hy = yaw * 0.5;
    const sy = Math.sin(hy);
    const cy = Math.cos(hy);

    // Blend normal toward world up (0, 1, 0) by tiltAmt
    let ux = nx * tiltAmt;
    let uy = 1 + (ny - 1) * tiltAmt;
    let uz = nz * tiltAmt;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;

    // Shortest-arc quaternion from (0, 1, 0) to (ux, uy, uz):
    // cross((0,1,0), u) = (uz, 0, -ux), dot = uy
    let tx = uz, ty = 0, tz = -ux, tw = 1 + uy;
    const tl = Math.hypot(tx, ty, tz, tw);
    if (tl > 1e-6) {
        tx /= tl; ty /= tl; tz /= tl; tw /= tl;
    } else {
        tx = 0; ty = 0; tz = 0; tw = 1;
    }

    // Multiply tilt * yaw: (tx, 0, tz, tw) * (0, sy, 0, cy)
    const qx = tx * cy - tz * sy;
    const qy = tw * sy;
    const qz = tx * sy + tz * cy;
    const qw = tw * cy;
    const ql = Math.hypot(qx, qy, qz, qw) || 1;
    out[0] = qx / ql;
    out[1] = qy / ql;
    out[2] = qz / ql;
    out[3] = qw / ql;
}

function safeGround(terrain, x, z) {
    if (!terrain || !terrain.heightAt) return 0;
    const y = terrain.heightAt(x, z);
    return Number.isFinite(y) ? y : 0;
}

function sampleSlopeNormal(terrain, x, z, out) {
    const e = 1.5;
    const hL = safeGround(terrain, x - e, z);
    const hR = safeGround(terrain, x + e, z);
    const hD = safeGround(terrain, x, z - e);
    const hU = safeGround(terrain, x, z + e);
    const dx = (hR - hL) / (2 * e);
    const dz = (hU - hD) / (2 * e);
    const inv = 1 / Math.hypot(dx, 1, dz);
    out[0] = -dx * inv;
    out[1] = inv;
    out[2] = -dz * inv;
    return Math.hypot(dx, dz);
}

/**
 * Pure deterministic obstacle placement builder (128 obstacles: 1 harvester +
 * 10 hero sightline landmarks + 117 field landmarks). Exported for offline tests.
 * Optional `exclusionZones` (`Array<{x, z, r}>`) keeps field props clear of monuments.
 */
export function buildObstaclePlacements(terrain, exclusionZones = []) {
    const rnd = makeRng(42019);
    const obstacles = [];
    const nTmp = new Float32Array(3);

    const makeEntry = (slot, name, x, z, yaw, scale) => {
        const spec = OBSTACLE_SPECS[name];
        const meta = OBSTACLE_META[name];
        const yC = safeGround(terrain, x, z);
        const rSample = spec.baseRadius * scale * 0.72;
        const yN = safeGround(terrain, x, z + rSample);
        const yS = safeGround(terrain, x, z - rSample);
        const yE = safeGround(terrain, x + rSample, z);
        const yW = safeGround(terrain, x - rSample, z);
        const yMin = Math.min(yC, yN, yS, yE, yW);

        // Slope-seating base sink (-0.40 m to -1.20 m below center, always below lowest perimeter)
        const drop = yC - yMin;
        const sink = Math.min(1.20, Math.max(0.40, drop + 0.32));
        const y = Math.min(yC - sink, yMin - 0.22);

        sampleSlopeNormal(terrain, x, z, nTmp);
        composeTiltYawQuat(nTmp[0], nTmp[1], nTmp[2], spec.tiltAmt, yaw, _qTmp);
        const qx = _qTmp[0], qy = _qTmp[1], qz = _qTmp[2], qw = _qTmp[3];

        const hitRadius = spec.hitRadius * scale;
        const walkRadius = spec.walkRadius * scale;
        const height = meta.height * scale;
        const sepRadius = spec.sepRadius * scale;

        let pierLX = 0, pierLZ = 0, pierRX = 0, pierRZ = 0, pierRadius = 0;
        let broadR = walkRadius + CHAR_WALK_RADIUS + 0.5;
        if (spec.isArch) {
            const pOff = spec.pierOffset * scale;
            qrotTo(qx, qy, qz, qw, -pOff, 0, 0, _vTmp);
            pierLX = x + _vTmp[0];
            pierLZ = z + _vTmp[2];
            qrotTo(qx, qy, qz, qw, pOff, 0, 0, _vTmp);
            pierRX = x + _vTmp[0];
            pierRZ = z + _vTmp[2];
            pierRadius = walkRadius;
            broadR = pOff + pierRadius + CHAR_WALK_RADIUS + 0.8;
        }

        return {
            slot,
            name,
            x,
            y,
            z,
            yaw,
            scale,
            qx, qy, qz, qw,
            hitRadius,
            walkRadius,
            sepRadius,
            height,
            bounds: meta.bounds,
            soundKind: spec.soundKind,
            chunks: spec.chunks,
            debrisCount: spec.debrisCount,
            massScale: spec.massScale * (0.85 + 0.15 * scale),
            trauma: spec.trauma,
            destructible: spec.destructible,
            isArch: !!spec.isArch,
            pierLX, pierLZ, pierRX, pierRZ, pierRadius,
            broadR2: broadR * broadR,
            seedVal: rnd(),
            tintVar: (rnd() - 0.5) * 0.16,
            state: STATE_INTACT,
            respawnTimer: 0,
            respawnProgress: 0,
        };
    };

    // Slot 0: Monumental non-destructible harvester landmark at [150, -120]
    obstacles.push(makeEntry(0, "harvesterLandmark", 150, -120, 0.7, 1.0));

    // Slots 1..10: Hero sightline & opening riding corridor (24..68 m)
    for (let i = 0; i < HERO_SIGHTLINE.length; i++) {
        const h = HERO_SIGHTLINE[i];
        const x = SPAWN_FX * h.along + SPAWN_RX * h.right;
        const z = SPAWN_FZ * h.along + SPAWN_RZ * h.right;
        const yaw = SPAWN_YAW + h.yawOff;
        obstacles.push(makeEntry(obstacles.length, h.name, x, z, yaw, h.scale));
    }

    // Slots 11..127: 117 field obstacles across 45..235 m with separation, monument exclusion & slope checks
    const isOutsideExclusions = (x, z, baseR) => {
        for (let i = 0; i < exclusionZones.length; i++) {
            const ez = exclusionZones[i];
            const minD = ez.r + baseR;
            const dx = x - ez.x;
            const dz = z - ez.z;
            if (dx * dx + dz * dz < minD * minD) return false;
        }
        return true;
    };

    const isClear = (x, z, sepR, baseR, pad) => {
        const d0 = Math.hypot(x, z);
        if (d0 < SPAWN_BOWL_CLEAR + sepR * 0.5) return false;
        if (!isOutsideExclusions(x, z, baseR + 1.5)) return false;
        for (let i = 0; i < obstacles.length; i++) {
            const o = obstacles[i];
            const minD = (sepR + o.sepRadius) * 0.85 + pad;
            const dx = x - o.x;
            const dz = z - o.z;
            if (dx * dx + dz * dz < minD * minD) return false;
        }
        return true;
    };

    for (let q = 0; q < FIELD_QUOTAS.length; q++) {
        const [name, count] = FIELD_QUOTAS[q];
        const spec = OBSTACLE_SPECS[name];
        for (let k = 0; k < count; k++) {
            const scale = 0.85 + rnd() * 0.40;
            const sepR = spec.sepRadius * scale;
            const baseR = spec.baseRadius * scale;
            let px = 0, pz = 0, placed = false;

            for (let attempt = 0; attempt < 110; attempt++) {
                const a = rnd() * Math.PI * 2;
                const r = 45 + Math.sqrt(rnd()) * (235 - 45);
                const cx = Math.sin(a) * r;
                const cz = Math.cos(a) * r;
                const pad = attempt < 55 ? 4.0 : 1.5;
                if (!isClear(cx, cz, sepR, baseR, pad)) continue;
                const slope = sampleSlopeNormal(terrain, cx, cz, nTmp);
                const maxSlope = attempt < 65 ? 0.44 : 0.72;
                if (slope > maxSlope) continue;
                px = cx; pz = cz; placed = true;
                break;
            }
            if (!placed) {
                // Guaranteed safe fallback on outer ring avoiding all monument exclusion zones
                for (let fb = 0; fb < 64; fb++) {
                    const a = ((obstacles.length + fb * 1.618) / OBSTACLE_COUNT) * Math.PI * 2 + 0.37;
                    const r = 180 + ((obstacles.length + fb) % 13) * 4.5;
                    const cx = Math.sin(a) * r;
                    const cz = Math.cos(a) * r;
                    if (isOutsideExclusions(cx, cz, baseR + 1.5)) {
                        px = cx; pz = cz; placed = true;
                        break;
                    }
                }
                if (!placed) {
                    const a = (obstacles.length / OBSTACLE_COUNT) * Math.PI * 2 + 0.37;
                    const r = 215 + (obstacles.length % 7) * 3.5;
                    px = Math.sin(a) * r;
                    pz = Math.cos(a) * r;
                }
            }
            const yaw = rnd() * Math.PI * 2;
            obstacles.push(makeEntry(obstacles.length, name, px, pz, yaw, scale));
        }
    }

    return obstacles;
}

export class DesertProps {
    constructor(scene, sky, shadows, terrain, exclusionZones = []) {
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;
        this.terrain = terrain;

        this._camPos = new Vector3();
        this._time = 0;
        this._dirty = true;
        this._warmedUp = false;
        this._simRnd = makeRng(99173);

        this.destroyedCount = 0;
        this.activeDebrisCount = 0;

        // Decode all 10 hero obstacle prototypes and 6 debris chunk prototypes once
        const protoCache = new Map();
        const getProto = (name) => {
            let p = protoCache.get(name);
            if (!p) { p = decodePrototype(name); protoCache.set(name, p); }
            return p;
        };
        const chunkProtos = CHUNK_NAMES.map((name) => getProto(name));
        this._chunkRadii = CHUNK_NAMES.map((name) => OBSTACLE_META[name].radius);

        // Unified propTex: 256 x 3 RGBA32F
        // row 0: (x, y, z, scale)
        // row 1: (qx, qy, qz, qw)
        // row 2: (matOverride, seedVal, fractureTint, tintVar)
        this._texData = new Float32Array(PROP_TEX_WIDTH * 3 * 4);
        // Initialize identity quaternions & zero scale across all 256 slots
        for (let i = 0; i < PROP_TEX_WIDTH; i++) {
            this._texData[(PROP_TEX_WIDTH + i) * 4 + 3] = 1;
            this._texData[(PROP_TEX_WIDTH * 2 + i) * 4] = -1;
        }

        // Place 128 hero obstacles avoiding monument exclusion zones
        this.obstacles = buildObstaclePlacements(terrain, exclusionZones);

        // Write initial intact obstacle transforms into propTex slots 0..127
        for (let i = 0; i < this.obstacles.length; i++) {
            const o = this.obstacles[i];
            this._writeTexSlot(
                o.slot,
                o.x, o.y, o.z, o.scale,
                o.qx, o.qy, o.qz, o.qw,
                -1, o.seedVal, 0, o.tintVar
            );
        }

        // Pre-allocated flat typed arrays for 96 pooled debris chunks (zero per-frame alloc)
        this._dState = new Uint8Array(DEBRIS_POOL);
        this._dBounces = new Uint8Array(DEBRIS_POOL);
        this._dPos = new Float32Array(DEBRIS_POOL * 3);
        this._dVel = new Float32Array(DEBRIS_POOL * 3);
        this._dQuat = new Float32Array(DEBRIS_POOL * 4);
        this._dAngVel = new Float32Array(DEBRIS_POOL * 3);
        this._dScale = new Float32Array(DEBRIS_POOL);
        this._dBaseScale = new Float32Array(DEBRIS_POOL);
        this._dRadius = new Float32Array(DEBRIS_POOL);
        this._dTimer = new Float32Array(DEBRIS_POOL);
        this._dSeed = new Float32Array(DEBRIS_POOL);
        this._dFracture = new Float32Array(DEBRIS_POOL);
        this._dMatOverride = new Float32Array(DEBRIS_POOL);
        this._dTintVar = new Float32Array(DEBRIS_POOL);
        this._chunkCursor = new Uint8Array(CHUNK_NAMES.length);
        for (let i = 0; i < DEBRIS_POOL; i++) {
            this._dQuat[i * 4 + 3] = 1;
            this._dMatOverride[i] = -1;
        }

        // Create GPU RawTexture
        this.propTex = RawTexture.CreateRGBATexture(
            this._texData,
            PROP_TEX_WIDTH,
            3,
            scene,
            false,
            false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE,
            Constants.TEXTURETYPE_FLOAT
        );
        this.propTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.propTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;

        // Build intactMesh (128 obstacles) and debrisMesh (96 pooled chunks)
        this.intactMesh = this._buildPackedMesh(
            "desertPropsIntact",
            this.obstacles.map((o) => ({ proto: getProto(o.name), slot: o.slot, flags: 0 }))
        );
        const debrisEntries = [];
        for (let c = 0; c < CHUNK_NAMES.length; c++) {
            const proto = chunkProtos[c];
            for (let k = 0; k < CHUNK_SLOTS_EACH; k++) {
                const poolIdx = c * CHUNK_SLOTS_EACH + k;
                debrisEntries.push({ proto, slot: DEBRIS_START + poolIdx, flags: 1 });
            }
        }
        this.debrisMesh = this._buildPackedMesh("desertPropsDebris", debrisEntries);

        this._intactTris = this.intactMesh.metadata.triangles;
        this._debrisTris = this.debrisMesh.metadata.triangles;
        this.triangles = this._intactTris;
        // Backwards-compatible alias
        this.mesh = this.intactMesh;

        // Shared beauty, shadow depth (2 cascades), and depth prepass materials
        this.material = this._makeMaterial();
        this.intactMesh.material = this.material;
        this.debrisMesh.material = this.material;
        this.intactMesh.renderingGroupId = 1;
        this.debrisMesh.renderingGroupId = 1;
        // Keep debrisMesh visible (with scale=0) through warmUp & boot's 3 frames
        // so all pipelines compile behind the loading screen with zero first-smash hitch!
        this.intactMesh.isVisible = true;
        this.debrisMesh.isVisible = true;

        this._depthMats = [this._makeDepthMaterial(0), this._makeDepthMaterial(1)];
        this.prepassMat = null;
        shadows.registerCaster(this.intactMesh, (c) => this._depthMats[c], 2);
        shadows.registerCaster(this.debrisMesh, (c) => this._depthMats[c], 2);
    }

    _buildPackedMesh(meshName, entries) {
        let totalVerts = 0;
        let totalIndices = 0;
        for (let i = 0; i < entries.length; i++) {
            totalVerts += entries[i].proto.vertCount;
            totalIndices += entries[i].proto.triCount * 3;
        }

        const pos = new Float32Array(totalVerts * 3);
        const nor = new Float32Array(totalVerts * 3);
        const uv = new Float32Array(totalVerts * 2);
        const aux = new Float32Array(totalVerts * 4);
        const idx = new Uint32Array(totalIndices);

        let vOff = 0;
        let iOff = 0;
        for (let e = 0; e < entries.length; e++) {
            const { proto, slot, flags } = entries[e];
            const vc = proto.vertCount;
            pos.set(proto.positions, vOff * 3);
            nor.set(proto.normals, vOff * 3);
            aux.set(proto.aux, vOff * 4);
            for (let v = 0; v < vc; v++) {
                const uo = (vOff + v) * 2;
                uv[uo] = slot;
                uv[uo + 1] = flags;
            }
            const pIdx = proto.indices;
            for (let k = 0; k < pIdx.length; k++) {
                idx[iOff + k] = pIdx[k] + vOff;
            }
            vOff += vc;
            iOff += pIdx.length;
        }

        const mesh = new Mesh(meshName, this.scene);
        const vd = new VertexData();
        vd.positions = pos;
        vd.normals = nor;
        vd.uvs = uv;
        vd.indices = idx;
        vd.applyToMesh(mesh, false);
        mesh.setVerticesData("aux", aux, false, 4);
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.isPickable = false;
        mesh.doNotSyncBoundingInfo = true;
        mesh.freezeWorldMatrix();
        mesh.metadata = { triangles: totalIndices / 3, vertices: totalVerts };
        return mesh;
    }

    _makeMaterial() {
        const mat = new ShaderMaterial("props", this.scene, { vertex: "props", fragment: "props" }, {
            attributes: ["position", "normal", "uv", "aux"],
            uniforms: [
                "viewProjection", "cameraPos", "propsTime",
                "sunDir", "sunRadiance", "shR",
                "cascadeMatrices", "cascadeSplits", "cascadeParams",
                "shadowTexel", "shadowSoftness", "shadowBias",
                "propsAlbedo", "fogDensity", "fogHeightFalloff", "fogStart",
                "aerialStrength", "ambientIntensity", "sssStrength",
                ...SPELL_LIGHT_UNIFORMS,
            ],
            samplers: ["propTex", "skyLUT", "cascade0", "cascade1", "cascade2"],
            shaderLanguage: ShaderLanguage.WGSL,
        });
        mat.backFaceCulling = true;
        mat.setTexture("propTex", this.propTex);
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) {
            mat.setTexture("cascade" + i, this.shadows.maps[i]);
        }
        mat.setArray4("propsAlbedo", ALBEDO);
        return mat;
    }

    _makeDepthMaterial(cascade) {
        const mat = new ShaderMaterial("propsDepth" + cascade, this.scene,
            { vertex: "propsDepth", fragment: "terrainDepth" }, {
                attributes: ["position", "uv", "aux"],
                uniforms: ["lightViewProjection", "propsTime"],
                samplers: ["propTex"],
                shaderLanguage: ShaderLanguage.WGSL,
                defines: ["PROPS_CASCADE " + cascade],
            });
        mat.backFaceCulling = true;
        mat.setTexture("propTex", this.propTex);
        return mat;
    }

    registerPrepass(depth) {
        const mat = new ShaderMaterial("propsPrepass", this.scene,
            { vertex: "propsPrepass", fragment: "prepass" }, {
                attributes: ["position", "uv", "aux"],
                uniforms: ["viewProjection", "propsTime"],
                samplers: ["propTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            });
        mat.backFaceCulling = true;
        mat.setTexture("propTex", this.propTex);
        this.prepassMat = mat;
        depth.registerCaster(this.intactMesh, mat);
        depth.registerCaster(this.debrisMesh, mat);
    }

    _writeTexSlot(slot, x, y, z, scale, qx, qy, qz, qw, matOverride, seedVal, fractureTint, tintVar) {
        const d = this._texData;
        const o0 = slot * 4;
        d[o0] = x; d[o0 + 1] = y; d[o0 + 2] = z; d[o0 + 3] = scale;
        const o1 = (PROP_TEX_WIDTH + slot) * 4;
        d[o1] = qx; d[o1 + 1] = qy; d[o1 + 2] = qz; d[o1 + 3] = qw;
        const o2 = (PROP_TEX_WIDTH * 2 + slot) * 4;
        d[o2] = matOverride; d[o2 + 1] = seedVal; d[o2 + 2] = fractureTint; d[o2 + 3] = tintVar;
    }

    _writeTexPosScale(slot, x, y, z, scale) {
        const d = this._texData;
        const o0 = slot * 4;
        d[o0] = x; d[o0 + 1] = y; d[o0 + 2] = z; d[o0 + 3] = scale;
    }

    /**
     * Gentle radial push-out + tangent slide while walking (not riding the worm).
     * Handles `erodedArch` as two separate pillar colliders so the player can walk
     * cleanly underneath the arch span! Zero allocations.
     */
    resolveWalkCollision(character, worm) {
        if (!character || !character.position) return false;
        if (worm && worm._emerge > 0.35) return false;

        const pos = character.position;
        const vel = character.velocity;
        let pushed = false;

        for (let i = 0; i < this.obstacles.length; i++) {
            const o = this.obstacles[i];
            if (o.state !== STATE_INTACT) continue;

            const bdx = pos.x - o.x;
            const bdz = pos.z - o.z;
            if (bdx * bdx + bdz * bdz > o.broadR2) continue;

            if (o.isArch) {
                const minR = o.pierRadius + CHAR_WALK_RADIUS;
                const minR2 = minR * minR;
                // Left pier
                let dx = pos.x - o.pierLX;
                let dz = pos.z - o.pierLZ;
                let d2 = dx * dx + dz * dz;
                if (d2 < minR2) {
                    const d = Math.sqrt(d2);
                    const nx = d > 1e-5 ? dx / d : 1;
                    const nz = d > 1e-5 ? dz / d : 0;
                    pos.x = o.pierLX + nx * minR;
                    pos.z = o.pierLZ + nz * minR;
                    if (vel) {
                        const vn = vel.x * nx + vel.z * nz;
                        if (vn < 0) { vel.x -= nx * vn; vel.z -= nz * vn; }
                    }
                    pushed = true;
                }
                // Right pier
                dx = pos.x - o.pierRX;
                dz = pos.z - o.pierRZ;
                d2 = dx * dx + dz * dz;
                if (d2 < minR2) {
                    const d = Math.sqrt(d2);
                    const nx = d > 1e-5 ? dx / d : 1;
                    const nz = d > 1e-5 ? dz / d : 0;
                    pos.x = o.pierRX + nx * minR;
                    pos.z = o.pierRZ + nz * minR;
                    if (vel) {
                        const vn = vel.x * nx + vel.z * nz;
                        if (vn < 0) { vel.x -= nx * vn; vel.z -= nz * vn; }
                    }
                    pushed = true;
                }
            } else {
                const minR = o.walkRadius + CHAR_WALK_RADIUS;
                const minR2 = minR * minR;
                const d2 = bdx * bdx + bdz * bdz;
                if (d2 < minR2) {
                    const d = Math.sqrt(d2);
                    const nx = d > 1e-5 ? bdx / d : 1;
                    const nz = d > 1e-5 ? bdz / d : 0;
                    pos.x = o.x + nx * minR;
                    pos.z = o.z + nz * minR;
                    if (vel) {
                        const vn = vel.x * nx + vel.z * nz;
                        if (vn < 0) { vel.x -= nx * vn; vel.z -= nz * vn; }
                    }
                    pushed = true;
                }
            }
        }

        if (pushed && character.snapToGround) {
            character.snapToGround();
        }
        return pushed;
    }

    _spawnDebrisChunk(chunkTypeIdx, px, py, pz, vx, vy, vz, scale, matOverride, tintVar) {
        const cursor = this._chunkCursor[chunkTypeIdx];
        const poolIdx = chunkTypeIdx * CHUNK_SLOTS_EACH + cursor;
        this._chunkCursor[chunkTypeIdx] = (cursor + 1) % CHUNK_SLOTS_EACH;

        const rnd = this._simRnd;
        const o3 = poolIdx * 3;
        const o4 = poolIdx * 4;

        this._dState[poolIdx] = DEBRIS_FLYING;
        this._dBounces[poolIdx] = 0;
        this._dPos[o3] = px;
        this._dPos[o3 + 1] = py;
        this._dPos[o3 + 2] = pz;
        this._dVel[o3] = vx;
        this._dVel[o3 + 1] = vy;
        this._dVel[o3 + 2] = vz;

        // Random initial unit quaternion
        let qx = rnd() * 2 - 1;
        let qy = rnd() * 2 - 1;
        let qz = rnd() * 2 - 1;
        let qw = rnd() * 2 - 1;
        const ql = Math.hypot(qx, qy, qz, qw) || 1;
        qx /= ql; qy /= ql; qz /= ql; qw /= ql;
        this._dQuat[o4] = qx;
        this._dQuat[o4 + 1] = qy;
        this._dQuat[o4 + 2] = qz;
        this._dQuat[o4 + 3] = qw;

        // Random angular spin 2..7 rad/s
        let ax = rnd() * 2 - 1;
        let ay = rnd() * 2 - 1;
        let az = rnd() * 2 - 1;
        const al = Math.hypot(ax, ay, az) || 1;
        const spin = 2.0 + rnd() * 5.0;
        this._dAngVel[o3] = (ax / al) * spin;
        this._dAngVel[o3 + 1] = (ay / al) * spin;
        this._dAngVel[o3 + 2] = (az / al) * spin;

        this._dScale[poolIdx] = scale;
        this._dBaseScale[poolIdx] = scale;
        this._dRadius[poolIdx] = this._chunkRadii[chunkTypeIdx] * scale;
        this._dTimer[poolIdx] = 0;
        const seedVal = rnd();
        const frac = 0.72 + rnd() * 0.28;
        this._dSeed[poolIdx] = seedVal;
        this._dFracture[poolIdx] = frac;
        this._dMatOverride[poolIdx] = matOverride;
        this._dTintVar[poolIdx] = tintVar;

        this._writeTexSlot(
            DEBRIS_START + poolIdx,
            px, py, pz, scale,
            qx, qy, qz, qw,
            matOverride, seedVal, frac, tintVar
        );
    }

    _smashObstacle(obs, wvx, wvz, rig, spray, audio) {
        const rnd = this._simRnd;
        obs.state = STATE_BROKEN;
        obs.respawnTimer = 30.0 + rnd() * 15.0;
        obs.respawnProgress = 0;
        this.destroyedCount++;
        this._writeTexPosScale(obs.slot, obs.x, obs.y, obs.z, 0);
        this._dirty = true;

        // Spawn 8..14 pre-fractured debris chunks distributed across obstacle bounds
        const b = obs.bounds;
        const count = obs.debrisCount;
        const chunks = obs.chunks;
        for (let k = 0; k < count; k++) {
            const chunkType = chunks[k % chunks.length];
            const lx = (b[0] + rnd() * (b[3] - b[0])) * 0.72 * obs.scale;
            const ly = Math.max(0.35, (b[1] + rnd() * (b[4] - b[1])) * 0.85 * obs.scale);
            const lz = (b[2] + rnd() * (b[5] - b[2])) * 0.72 * obs.scale;
            qrotTo(obs.qx, obs.qy, obs.qz, obs.qw, lx, ly, lz, _vTmp);

            const px = obs.x + _vTmp[0];
            const pz = obs.z + _vTmp[2];
            const gy = safeGround(this.terrain, px, pz);
            const py = Math.max(gy + 0.45, obs.y + _vTmp[1]);

            // Radial outward blast + worm momentum carry + upward loft
            const rdx = px - obs.x;
            const rdz = pz - obs.z;
            const rl = Math.hypot(rdx, rdz);
            let dirX, dirZ;
            if (rl > 0.15) {
                dirX = rdx / rl;
                dirZ = rdz / rl;
            } else {
                const ang = rnd() * 6.28318530718;
                dirX = Math.cos(ang);
                dirZ = Math.sin(ang);
            }
            const carry = 0.45 + rnd() * 0.40;
            const radialSpd = 4.0 + rnd() * 7.0;
            const upSpd = 6.0 + rnd() * 9.0;
            const vx = wvx * carry + dirX * radialSpd;
            const vz = wvz * carry + dirZ * radialSpd;
            const chunkScale = (0.72 + rnd() * 0.65) * Math.min(1.25, obs.scale);

            this._spawnDebrisChunk(chunkType, px, py, pz, vx, upSpd, vz, chunkScale, -1, obs.tintVar);
        }

        // Impact crater into terrain deformation field (5 brushes)
        if (this.terrain && this.terrain.deform && this.terrain.deform.stampCrater) {
            this.terrain.deform.stampCrater(obs.x, obs.z, obs.hitRadius * 1.15, obs.massScale);
        }

        // Sand burst particle plume
        if (spray && spray.emitSandBurst) {
            spray.emitSandBurst(
                obs.x, obs.y + obs.height * 0.3, obs.z,
                obs.hitRadius, obs.massScale, wvx, wvz
            );
        }

        // Camera trauma screen shake
        if (rig && rig.addTrauma) {
            rig.addTrauma(obs.trauma);
        }

        // Material-matched procedural shatter sound
        if (audio && audio.impact) {
            audio.impact(obs.soundKind, obs.massScale);
        }
        if (this.onBreak) {
            this.onBreak(obs.soundKind);
        }
    }

    /**
     * Shatter all intact destructible desert obstacles within `radius` metres of (x, z)
     * with outward radial shockwave velocity. NaN-guarded and zero allocations.
     * @returns {number} number of obstacles shattered
     */
    shatterWithinRadius(x, z, radius, rig, spray, audio) {
        if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || radius <= 0) {
            return 0;
        }
        let count = 0;
        for (let i = 0; i < this.obstacles.length; i++) {
            const o = this.obstacles[i];
            if (!o.destructible || o.state !== STATE_INTACT) continue;
            const dx = o.x - x;
            const dz = o.z - z;
            const d = Math.hypot(dx, dz);
            const maxR = radius + (o.hitRadius || o.radius || 3.0);
            if (d <= maxR) {
                const inv = d > 1e-4 ? 1 / d : 0;
                const wvx = inv > 0 ? dx * inv * 18.0 : 18.0;
                const wvz = inv > 0 ? dz * inv * 18.0 : 0.0;
                this._smashObstacle(o, wvx, wvz, rig, spray, audio);
                count++;
            }
        }
        return count;
    }

    _checkWormSmashes(worm, character, rig, spray, audio) {
        if (!worm || worm._emerge <= 0.35 || !character || !(character.speed > 2.0)) return;
        const head = worm._head;
        const stations = worm._stations;
        if (!head || !Number.isFinite(head.x) || !Number.isFinite(head.z)) return;

        let wvx = character.velocity && Number.isFinite(character.velocity.x) ? character.velocity.x : 0;
        let wvz = character.velocity && Number.isFinite(character.velocity.z) ? character.velocity.z : 0;
        if (Math.hypot(wvx, wvz) < 0.5 && worm._stationDir) {
            wvx = worm._stationDir[0] * character.speed;
            wvz = worm._stationDir[1] * character.speed;
        }

        let smashes = 0;
        for (let i = 0; i < this.obstacles.length; i++) {
            const o = this.obstacles[i];
            if (!o.destructible || o.state !== STATE_INTACT) continue;

            // 1. Worm head sphere check (radius 3.4 + obs.hitRadius)
            let hit = false;
            const hr = 3.4 + o.hitRadius;
            const hdx = head.x - o.x;
            const hdz = head.z - o.z;
            if (hdx * hdx + hdz * hdz <= hr * hr) {
                hit = true;
            } else if (stations) {
                // 2. Front-body stations [0, 6, 12, 18, 24] (radius 2.6 + obs.hitRadius)
                const sr = 2.6 + o.hitRadius;
                const sr2 = sr * sr;
                for (let s = 0; s < WORM_CHECK_STATIONS.length; s++) {
                    const si = WORM_CHECK_STATIONS[s] * 3;
                    const sx = stations[si];
                    const sz = stations[si + 2];
                    const dx = sx - o.x;
                    const dz = sz - o.z;
                    if (dx * dx + dz * dz <= sr2) {
                        hit = true;
                        break;
                    }
                }
            }

            if (hit) {
                this._smashObstacle(o, wvx, wvz, rig, spray, audio);
                smashes++;
                if (smashes >= 2) break; // Cap to max 2 smashes/frame
            }
        }
    }

    _stepDebris(simDt, spray) {
        const st = this._dState;
        const pos = this._dPos;
        const vel = this._dVel;
        const q = this._dQuat;
        const av = this._dAngVel;
        const rnd = this._simRnd;
        let active = 0;

        for (let i = 0; i < DEBRIS_POOL; i++) {
            const state = st[i];
            if (state === DEBRIS_INACTIVE) continue;

            const o3 = i * 3;
            const o4 = i * 4;
            const slot = DEBRIS_START + i;

            if (state === DEBRIS_FLYING) {
                vel[o3 + 1] += GRAVITY * simDt;
                let px = pos[o3] + vel[o3] * simDt;
                let py = pos[o3 + 1] + vel[o3 + 1] * simDt;
                let pz = pos[o3 + 2] + vel[o3 + 2] * simDt;

                // Quaternion angular integration (normalized every step)
                const wx = av[o3], wy = av[o3 + 1], wz = av[o3 + 2];
                const qx = q[o4], qy = q[o4 + 1], qz = q[o4 + 2], qw = q[o4 + 3];
                const h = 0.5 * simDt;
                let nqx = qx + h * ( wx * qw + wy * qz - wz * qy);
                let nqy = qy + h * ( wy * qw + wz * qx - wx * qz);
                let nqz = qz + h * ( wz * qw + wx * qy - wy * qx);
                let nqw = qw + h * (-wx * qx - wy * qy - wz * qz);
                const invL = 1 / Math.max(Math.hypot(nqx, nqy, nqz, nqw), 1e-8);
                q[o4] = nqx * invL;
                q[o4 + 1] = nqy * invL;
                q[o4 + 2] = nqz * invL;
                q[o4 + 3] = nqw * invL;

                // Terrain bounce
                const gy = safeGround(this.terrain, px, pz);
                const floorY = gy + this._dRadius[i] * 0.40;
                if (py <= floorY) {
                    py = floorY;
                    const vy = vel[o3 + 1];
                    if (vy < -2.2 && this._dBounces[i] === 0 && spray && spray.emit) {
                        const puffs = 2 + (i & 1);
                        for (let p = 0; p < puffs; p++) {
                            const ang = rnd() * 6.28318530718;
                            const spd = 1.2 + rnd() * 2.4;
                            spray.emit(
                                px + (rnd() - 0.5) * 0.35,
                                gy + 0.14,
                                pz + (rnd() - 0.5) * 0.35,
                                Math.cos(ang) * spd + vel[o3] * 0.25,
                                1.4 + rnd() * 2.2,
                                Math.sin(ang) * spd + vel[o3 + 2] * 0.25,
                                0.08 + rnd() * 0.08,
                                0.65 + rnd() * 0.55,
                                0,
                                2.4
                            );
                        }
                    }
                    this._dBounces[i] = Math.min(255, this._dBounces[i] + 1);
                    vel[o3 + 1] = -vy * 0.32;
                    vel[o3] *= 0.62;
                    vel[o3 + 2] *= 0.62;
                    av[o3] *= 0.55;
                    av[o3 + 1] *= 0.55;
                    av[o3 + 2] *= 0.55;

                    if (Math.abs(vel[o3 + 1]) < 0.80 && Math.hypot(vel[o3], vel[o3 + 2]) < 1.15) {
                        st[i] = DEBRIS_RESTING;
                        vel[o3] = 0; vel[o3 + 1] = 0; vel[o3 + 2] = 0;
                        av[o3] = 0; av[o3 + 1] = 0; av[o3 + 2] = 0;
                        this._dTimer[i] = 3.5 + rnd() * 2.0;
                    }
                }

                pos[o3] = px; pos[o3 + 1] = py; pos[o3 + 2] = pz;
                this._writeTexSlot(
                    slot,
                    px, py, pz, this._dScale[i],
                    q[o4], q[o4 + 1], q[o4 + 2], q[o4 + 3],
                    this._dMatOverride[i], this._dSeed[i], this._dFracture[i], this._dTintVar[i]
                );
                this._dirty = true;
                active++;
            } else if (state === DEBRIS_RESTING) {
                this._dTimer[i] -= simDt;
                if (this._dTimer[i] <= 0) {
                    st[i] = DEBRIS_SINKING;
                    this._dTimer[i] = DEBRIS_SINK_DUR;
                }
                active++;
            } else if (state === DEBRIS_SINKING) {
                this._dTimer[i] -= simDt;
                const u = Math.max(0, this._dTimer[i] / DEBRIS_SINK_DUR);
                pos[o3 + 1] -= this._dRadius[i] * 0.72 * simDt;
                this._dScale[i] = this._dBaseScale[i] * (0.20 + 0.80 * u);

                if (this._dTimer[i] <= 0) {
                    st[i] = DEBRIS_INACTIVE;
                    this._dScale[i] = 0;
                    this._writeTexPosScale(slot, pos[o3], pos[o3 + 1], pos[o3 + 2], 0);
                } else {
                    this._writeTexPosScale(slot, pos[o3], pos[o3 + 1], pos[o3 + 2], this._dScale[i]);
                    active++;
                }
                this._dirty = true;
            }
        }

        this.activeDebrisCount = active;
    }

    _stepRespawns(simDt, character, worm) {
        const chPos = character && character.position ? character.position : null;
        const wHead = worm && worm._emerge > 0.05 && worm._head ? worm._head : null;
        const clearR2 = RESPAWN_CLEAR_DIST * RESPAWN_CLEAR_DIST;

        for (let i = 0; i < this.obstacles.length; i++) {
            const o = this.obstacles[i];
            if (o.state === STATE_BROKEN) {
                o.respawnTimer -= simDt;
                if (o.respawnTimer <= 0) {
                    let farEnough = true;
                    if (chPos) {
                        const dx = chPos.x - o.x;
                        const dz = chPos.z - o.z;
                        if (dx * dx + dz * dz <= clearR2) farEnough = false;
                    }
                    if (farEnough && wHead) {
                        const dx = wHead.x - o.x;
                        const dz = wHead.z - o.z;
                        if (dx * dx + dz * dz <= clearR2) farEnough = false;
                    }
                    if (farEnough) {
                        o.state = STATE_RESPAWNING;
                        o.respawnProgress = 0;
                    }
                }
            } else if (o.state === STATE_RESPAWNING) {
                o.respawnProgress += simDt / RESPAWN_RISE_DUR;
                const t = Math.min(1, o.respawnProgress);
                const s = t * t * (3 - 2 * t);
                const riseDepth = o.height * 0.7;
                const curY = (o.y - riseDepth) + riseDepth * s;
                const curScale = o.scale * (0.15 + 0.85 * s);
                this._writeTexPosScale(o.slot, o.x, curY, o.z, curScale);
                this._dirty = true;
                if (t >= 1) {
                    o.state = STATE_INTACT;
                    this._writeTexPosScale(o.slot, o.x, o.y, o.z, o.scale);
                }
            }
        }
    }

    update(dt, cameraPos, worm, character, rig, spray, audio) {
        if (cameraPos) this._camPos.copyFrom(cameraPos);

        if (Number.isFinite(dt) && dt > 0) {
            const simDt = Math.min(dt, 0.1);
            this._time += simDt;
            this._checkWormSmashes(worm, character, rig, spray, audio);
            this._stepDebris(simDt, spray);
            this._stepRespawns(simDt, character, worm);
        }

        if (this._dirty) {
            if (this.propTex) this.propTex.update(this._texData);
            this._dirty = false;
        }

        if (this._warmedUp && this.debrisMesh) {
            this.debrisMesh.isVisible = this.activeDebrisCount > 0;
        }
        this.triangles = this._intactTris + (this.activeDebrisCount > 0 ? this._debrisTris : 0);

        this.sync();
    }

    reset() {
        for (let i = 0; i < this.obstacles.length; i++) {
            const o = this.obstacles[i];
            o.state = STATE_INTACT;
            o.respawnTimer = 0;
            o.respawnProgress = 0;
            this._writeTexSlot(
                o.slot,
                o.x, o.y, o.z, o.scale,
                o.qx, o.qy, o.qz, o.qw,
                -1, o.seedVal, 0, o.tintVar
            );
        }
        for (let i = 0; i < DEBRIS_POOL; i++) {
            this._dState[i] = DEBRIS_INACTIVE;
            this._dScale[i] = 0;
            this._writeTexPosScale(DEBRIS_START + i, 0, -1000, 0, 0);
        }
        this._chunkCursor.fill(0);
        this.activeDebrisCount = 0;
        this.destroyedCount = 0;
        this._dirty = true;
        if (this._warmedUp && this.debrisMesh) {
            this.debrisMesh.isVisible = false;
        }
        this.triangles = this._intactTris;
        if (this.propTex) {
            this.propTex.update(this._texData);
            this._dirty = false;
        }
    }

    sync(cameraPos) {
        if (cameraPos) this._camPos.copyFrom(cameraPos);
        const m = this.material;
        const sky = this.sky;
        const sh = this.shadows;
        if (!m || !sky || !sh) return;

        m.setVector3("cameraPos", this._camPos);
        m.setFloat("propsTime", this._time);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);
        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        _splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector4("cascadeSplits", _splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.5);
        m.setFloat("shadowBias", 0.018);
        m.setFloat("fogDensity", S.fogDensity);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("ambientIntensity", S.ambientIntensity);
        m.setFloat("sssStrength", S.sssStrength);

        for (let i = 0; i < this._depthMats.length; i++) {
            this._depthMats[i].setFloat("propsTime", this._time);
        }
        if (this.prepassMat) {
            this.prepassMat.setFloat("propsTime", this._time);
        }
    }

    async warmUp() {
        this.debrisMesh.isVisible = true;
        if (this._dirty) {
            this.propTex.update(this._texData);
            this._dirty = false;
        }
        this.sync(this._camPos);
        await whenReady(this.material, "props material (intact)", [this.intactMesh, false]);
        await whenReady(this.material, "props material (debris)", [this.debrisMesh, false]);
        for (let i = 0; i < this._depthMats.length; i++) {
            const d = this._depthMats[i];
            await whenReady(d, d.name + " (intact)", [this.intactMesh, false]);
            await whenReady(d, d.name + " (debris)", [this.debrisMesh, false]);
        }
        if (this.prepassMat) {
            await whenReady(this.prepassMat, "props prepass (intact)", [this.intactMesh, false]);
            await whenReady(this.prepassMat, "props prepass (debris)", [this.debrisMesh, false]);
        }
    }

    finishWarmUp() {
        this._warmedUp = true;
        this.debrisMesh.isVisible = this.activeDebrisCount > 0;
    }
}
