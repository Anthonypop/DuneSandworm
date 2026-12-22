/**
 * Mission 1 — Brutalist Desert Architecture & World Composition (`DesertMonuments`).
 *
 * Places 19 world-baked static megastructures (1 draw call, 3 shadow cascades,
 * depth prepass for real volumetric god-rays through the Oculus Vault & Gate Pylons)
 * and 33 GPU-instanced destructible brutalist ruins + 31 pooled oversized brutalist
 * debris chunks (1 draw call, 64 x 3 RGBA32F propTex, 3 shadow cascades, depth prepass).
 *
 * Provides OBB walk collision, glancing worm deflection around solid megastructure
 * piers, camera push-out, exclusion zones for DesertProps, and zero-allocation
 * ballistic debris + crater + sand burst + trauma + monolith collapse audio + respawn.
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
    MONUMENT_CHUNK_NAMES,
    MONUMENT_META,
    decodeMonumentPrototype,
} from "./monumentMeshes.js";

export const MONUMENT_TEX_WIDTH = 64;
export const DESTRUCTIBLE_COUNT = 33;
export const DEBRIS_START = 33;
export const DEBRIS_POOL = 31; // 11 slab + 10 rib + 10 bronze plate = 31 slots (33..63)

export const STATE_INTACT = 0;
export const STATE_BROKEN = 1;
export const STATE_RESPAWNING = 2;

const DEBRIS_INACTIVE = 0;
const DEBRIS_FLYING = 1;
const DEBRIS_RESTING = 2;
const DEBRIS_SINKING = 3;

const WORM_CHECK_STATIONS = [0, 6, 12, 18, 24];
const CHAR_WALK_RADIUS = 0.45;
const WORM_COLLIDE_RADIUS = 3.2;
const GRAVITY = -18.5;
const RESPAWN_CLEAR_DIST = 45.0;
const RESPAWN_RISE_DUR = 3.2;
const DEBRIS_SINK_DUR = 2.4;

// Spawn forward / right basis matching CameraRig (SPAWN_YAW = 2.4 rad)
const SPAWN_YAW = 2.4;
const SPAWN_FX = Math.sin(SPAWN_YAW);
const SPAWN_FZ = Math.cos(SPAWN_YAW);
const SPAWN_RX = Math.cos(SPAWN_YAW);
const SPAWN_RZ = -Math.sin(SPAWN_YAW);

// Chunk pool layout across slots 33..63: [11, 10, 10]
const CHUNK_POOL_OFFSETS = [0, 11, 21];
const CHUNK_POOL_COUNTS = [11, 10, 10];

// Brutalist Arrakis monument material palette (linear RGB + base roughness)
const MONUMENT_ALBEDO = new Float32Array([
    0.105, 0.082, 0.068, 0.88, // 0 dark basalt bedrock / carved plinth
    0.295, 0.215, 0.140, 0.84, // 1 board-formed brutalist desert concrete-sandstone
    0.125, 0.108, 0.098, 0.46, // 2 dark structural basalt-iron
    0.345, 0.235, 0.112, 0.34, // 3 weathered imperial bronze
    0.405, 0.330, 0.238, 0.66, // 4 carved pale travertine paving / treads
    0.420, 0.180, 0.065, 0.80, // 5 ochre architectural plaster (reserved)
    0.680, 0.260, 0.045, 0.22, // 6 glowing amber spice sanctuary braziers / conduits
    0.435, 0.365, 0.275, 0.72, // 7 pale carved desert limestone
]);

export const MONUMENT_SPECS = {
    zigguratCitadel: {
        destructible: false, portal: false, footprintR: 27.5, exclusionR: 38.0,
        obbs: [{ lx: 0.0, lz: 0.2, hx: 27.2, hz: 25.6, maxY: 44.1 }],
    },
    gatePylonPair: {
        destructible: false, portal: true, footprintR: 18.5, exclusionR: 10.0,
        // Pier exclusion circles leave 11+ m along Z clear for foreground erodedArch
        pierExclusions: [
            { lx: -13.5, lz: 0.0, r: 8.5 },
            { lx: 13.5, lz: 0.0, r: 8.5 },
            { lx: 0.0, lz: 0.0, r: 10.0 },
        ],
        obbs: [
            { lx: -13.8, lz: 0.0, hx: 5.2, hz: 6.6, maxY: 28.4 },
            { lx: 13.8, lz: 0.0, hx: 5.2, hz: 6.6, maxY: 28.4 },
        ],
    },
    oculusVault: {
        destructible: false, portal: true, footprintR: 18.0, exclusionR: 22.5,
        obbs: [
            { lx: -12.7, lz: 0.0, hx: 4.3, hz: 14.4, maxY: 28.8 },
            { lx: 12.7, lz: 0.0, hx: 4.3, hz: 14.4, maxY: 28.8 },
        ],
    },
    ribbedTower: {
        destructible: false, portal: false, footprintR: 8.5, exclusionR: 12.0,
        obbs: [{ lx: 0.0, lz: 0.0, hx: 7.8, hz: 7.8, maxY: 44.0 }],
    },
    cliffDwelling: {
        destructible: false, portal: false, footprintR: 21.0, exclusionR: 24.5,
        obbs: [{ lx: -0.75, lz: -0.4, hx: 21.4, hz: 11.0, maxY: 32.0 }],
    },
    causewaySpan: {
        destructible: false, portal: true, footprintR: 25.0, exclusionR: 29.5,
        obbs: [
            { lx: -22.0, lz: 0.0, hx: 2.75, hz: 5.9, maxY: 22.35 },
            { lx: 0.0, lz: 0.0, hx: 2.75, hz: 5.9, maxY: 22.35 },
            { lx: 22.0, lz: 0.0, hx: 2.75, hz: 5.9, maxY: 22.35 },
        ],
    },
    sunkenCourtyard: {
        destructible: false, portal: true, footprintR: 20.0, exclusionR: 25.5,
        obbs: [
            { lx: -15.4, lz: 0.0, hx: 1.8, hz: 17.8, maxY: 5.5 },
            { lx: 15.4, lz: 0.0, hx: 1.8, hz: 17.8, maxY: 5.5 },
        ],
    },
    smallBastionRuin: {
        destructible: true, portal: false, footprintR: 5.5, exclusionR: 7.0,
        hitRadius: 5.4, debrisCount: 11, chunks: [0, 1, 2], massScale: 1.38, trauma: 0.78,
        obbs: [{ lx: 0.0, lz: 0.06, hx: 4.95, hz: 4.15, maxY: 8.55 }],
    },
    screenWall: {
        destructible: true, portal: false, footprintR: 8.5, exclusionR: 10.0,
        hitRadius: 7.4, debrisCount: 12, chunks: [0, 2, 1], massScale: 1.44, trauma: 0.82,
        obbs: [{ lx: 0.0, lz: 0.0, hx: 9.1, hz: 1.75, maxY: 10.5 }],
    },
    spiceSilo: {
        destructible: true, portal: false, footprintR: 5.8, exclusionR: 6.5,
        hitRadius: 5.9, debrisCount: 14, chunks: [1, 2, 0], massScale: 1.56, trauma: 0.88,
        obbs: [{ lx: 0.0, lz: 0.0, hx: 5.5, hz: 5.5, maxY: 16.0 }],
    },
};

const _splits = new Vector4();
const _vTmp = new Float32Array(3);
const _obbRes = { hit: false, nx: 0, nz: 0, pen: 0 };

function makeRng(initialSeed) {
    let s = initialSeed >>> 0 || 7331;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

function safeGround(terrain, x, z) {
    if (!terrain || !terrain.heightAt) return 0;
    const y = terrain.heightAt(x, z);
    return Number.isFinite(y) ? y : 0;
}

function sightlineXZ(along, right) {
    return [
        SPAWN_FX * along + SPAWN_RX * right,
        SPAWN_FZ * along + SPAWN_RZ * right,
    ];
}

/**
 * Resolve circle (px, pz, r) against 2D OBB { cx, cz, hx, hz, cos, sin }.
 * Writes { hit, nx, nz, pen } into `_obbRes` (zero allocations).
 */
function testCircleOBB(px, pz, r, obb) {
    const dx = px - obb.cx;
    const dz = pz - obb.cz;
    const lx = dx * obb.cos - dz * obb.sin;
    const lz = dx * obb.sin + dz * obb.cos;

    const clx = lx < -obb.hx ? -obb.hx : (lx > obb.hx ? obb.hx : lx);
    const clz = lz < -obb.hz ? -obb.hz : (lz > obb.hz ? obb.hz : lz);
    const dlx = lx - clx;
    const dlz = lz - clz;
    const d2 = dlx * dlx + dlz * dlz;

    if (d2 >= r * r) {
        _obbRes.hit = false;
        return false;
    }

    let nlx, nlz, pen;
    if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        nlx = dlx / d;
        nlz = dlz / d;
        pen = r - d;
    } else {
        const pxFace = obb.hx - Math.abs(lx);
        const pzFace = obb.hz - Math.abs(lz);
        if (pxFace < pzFace) {
            nlx = lx >= 0 ? 1 : -1;
            nlz = 0;
            pen = pxFace + r;
        } else {
            nlx = 0;
            nlz = lz >= 0 ? 1 : -1;
            pen = pzFace + r;
        }
    }

    _obbRes.hit = true;
    _obbRes.nx = nlx * obb.cos + nlz * obb.sin;
    _obbRes.nz = -nlx * obb.sin + nlz * obb.cos;
    _obbRes.pen = pen;
    return true;
}

/**
 * Pure deterministic layout builder for all 19 static megastructures and
 * 33 destructible brutalist ruins. Exported for offline verification.
 */
export function buildMonumentPlacements(terrain) {
    const rnd = makeRng(61907);

    const staticDefs = [];
    const destructibleDefs = [];

    const addHero = (list, name, along, right, yaw, scale = 1.0) => {
        const [x, z] = sightlineXZ(along, right);
        list.push({ name, x, z, yaw, scale, cluster: "hero" });
    };
    const addWorld = (list, name, x, z, yaw, scale = 1.0, cluster = "outer") => {
        list.push({ name, x, z, yaw, scale, cluster });
    };

    // =========================================================================
    // Hero Opening Panorama Complex (framed along SPAWN_YAW = 2.4 rad)
    // =========================================================================
    addHero(staticDefs, "gatePylonPair",   62,   0,  2.40, 1.0);
    addHero(staticDefs, "oculusVault",     91, -38,  2.06, 1.0);
    addHero(staticDefs, "sunkenCourtyard", 98,   0,  2.40, 1.0);
    addHero(staticDefs, "zigguratCitadel", 176, 24,  2.65, 1.0);
    addHero(staticDefs, "ribbedTower",     148, -14, 2.20, 1.0);
    addHero(staticDefs, "ribbedTower",     192,  74, 2.75, 1.0);
    addHero(staticDefs, "causewaySpan",    126,  52, 0.95, 1.0);

    addHero(destructibleDefs, "smallBastionRuin",  46, -15.5, 2.15, 1.0);
    addHero(destructibleDefs, "smallBastionRuin",  46,  16.5, 2.65, 1.0);
    addHero(destructibleDefs, "screenWall",        76,  26.5, 2.40 + 1.15, 1.0);
    addHero(destructibleDefs, "screenWall",       123, -21.5, 2.40 - 1.15, 1.0);
    addHero(destructibleDefs, "spiceSilo",        124, -34.0, 0.55, 1.0);
    addHero(destructibleDefs, "spiceSilo",        124,  24.0, 1.70, 1.0);

    // =========================================================================
    // Cluster 1: Eastern Sun Sanctuary (145..220 m)
    // =========================================================================
    addWorld(staticDefs, "oculusVault",      168,  92, 2.06, 1.0, "east");
    addWorld(staticDefs, "sunkenCourtyard",  136,  58, 2.06, 1.0, "east");
    addWorld(destructibleDefs, "spiceSilo",        198,  64, 0.40, 1.0, "east");
    addWorld(destructibleDefs, "spiceSilo",        132, 116, 1.85, 1.0, "east");
    addWorld(destructibleDefs, "screenWall",       164,  42, 0.52, 1.0, "east");
    addWorld(destructibleDefs, "screenWall",       188, 124, 2.30, 1.0, "east");
    addWorld(destructibleDefs, "smallBastionRuin", 112,  88, 1.10, 1.0, "east");
    addWorld(destructibleDefs, "smallBastionRuin", 206,  98, 2.80, 1.0, "east");

    // =========================================================================
    // Cluster 2: Southern Viaduct & Cliff Bastion (145..285 m)
    // =========================================================================
    addWorld(staticDefs, "cliffDwelling",  -58, -195, 0.25, 1.0, "south");
    addWorld(staticDefs, "causewaySpan",   -32, -145, 0.45, 1.0, "south");
    addWorld(staticDefs, "gatePylonPair",  -78, -255, 0.15, 1.0, "south");
    addWorld(destructibleDefs, "spiceSilo",         -98, -172, 0.90, 1.0, "south");
    addWorld(destructibleDefs, "spiceSilo",         -14, -214, 2.15, 1.0, "south");
    addWorld(destructibleDefs, "screenWall",        -66, -138, 1.40, 1.0, "south");
    addWorld(destructibleDefs, "screenWall",        -42, -238, 2.80, 1.0, "south");
    addWorld(destructibleDefs, "smallBastionRuin",   -8, -170, 0.65, 1.0, "south");
    addWorld(destructibleDefs, "smallBastionRuin", -108, -228, 1.95, 1.0, "south");
    addWorld(destructibleDefs, "smallBastionRuin",  -52, -280, 3.05, 1.0, "south");

    // =========================================================================
    // Cluster 3: Western Ruined Citadel (175..310 m)
    // =========================================================================
    addWorld(staticDefs, "zigguratCitadel", -235,  24, 1.45, 0.85, "west");
    addWorld(staticDefs, "ribbedTower",     -188, -26, 0.90, 1.0,  "west");
    addWorld(staticDefs, "cliffDwelling",   -295,  95, 2.40, 1.0,  "west");
    addWorld(staticDefs, "sunkenCourtyard", -178,  30, 1.45, 1.0,  "west");
    addWorld(destructibleDefs, "spiceSilo",        -218, -44, 1.25, 1.0, "west");
    addWorld(destructibleDefs, "spiceSilo",        -262,  74, 2.55, 1.0, "west");
    addWorld(destructibleDefs, "screenWall",       -164,  -2, 0.30, 1.0, "west");
    addWorld(destructibleDefs, "screenWall",       -222,  82, 2.10, 1.0, "west");
    addWorld(destructibleDefs, "smallBastionRuin", -152,  56, 1.60, 1.0, "west");
    addWorld(destructibleDefs, "smallBastionRuin", -268, -18, 0.75, 1.0, "west");
    addWorld(destructibleDefs, "smallBastionRuin", -258, 122, 2.90, 1.0, "west");

    // =========================================================================
    // Cluster 4: Northern Horizon Monoliths (165..295 m)
    // =========================================================================
    addWorld(staticDefs, "ribbedTower",   -28, 218, 3.10, 1.0, "north");
    addWorld(staticDefs, "gatePylonPair",  22, 165, 3.25, 1.0, "north");
    addWorld(staticDefs, "causewaySpan",  -85, 268, 2.85, 1.0, "north");
    addWorld(destructibleDefs, "spiceSilo",          54, 194, 0.60, 1.0, "north");
    addWorld(destructibleDefs, "spiceSilo",         -64, 188, 2.20, 1.0, "north");
    addWorld(destructibleDefs, "screenWall",        -16, 162, 1.90, 1.0, "north");
    addWorld(destructibleDefs, "screenWall",         14, 246, 0.60, 1.0, "north");
    addWorld(destructibleDefs, "smallBastionRuin",   58, 148, 1.35, 1.0, "north");
    addWorld(destructibleDefs, "smallBastionRuin", -118, 232, 2.50, 1.0, "north");
    addWorld(destructibleDefs, "smallBastionRuin",  -44, 292, 0.25, 1.0, "north");

    const seatEntry = (def, slot) => {
        const spec = MONUMENT_SPECS[def.name];
        const meta = MONUMENT_META[def.name];
        const x = def.x;
        const z = def.z;
        const yaw = def.yaw;
        const scale = def.scale;

        // Sample center + 8 perimeter points around footprint so foundations never float
        const yC = safeGround(terrain, x, z);
        const rSample = spec.footprintR * scale * 0.80;
        let yMin = yC;
        let yMax = yC;
        for (let k = 0; k < 8; k++) {
            const ang = k * (Math.PI * 0.25);
            const hy = safeGround(terrain, x + Math.cos(ang) * rSample, z + Math.sin(ang) * rSample);
            if (hy < yMin) yMin = hy;
            if (hy > yMax) yMax = hy;
        }

        const skirtMinY = meta.bounds[1] * scale; // negative depth below y = 0
        let y;
        if (spec.portal) {
            // Keep drive-through portals & courtyards cleanly flush with dune floor
            // while guaranteeing deep skirt extends strictly below lowest perimeter ground
            y = Math.min(yC - 0.35, yMin - skirtMinY - 0.55);
        } else if (spec.destructible) {
            y = Math.min(yC - 0.45, (yC + yMin) * 0.5 - 0.35, yMin - skirtMinY - 0.55);
        } else {
            y = Math.min(yC - 0.55, yMin - skirtMinY - 0.65);
        }

        const hy = yaw * 0.5;
        const qx = 0;
        const qy = Math.sin(hy);
        const qz = 0;
        const qw = Math.cos(hy);
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);

        const height = meta.height * scale;
        const topWorldY = y + meta.bounds[4] * scale;
        const bottomWorldY = y + skirtMinY;

        const entry = {
            slot,
            name: def.name,
            cluster: def.cluster,
            x,
            y,
            z,
            yaw,
            scale,
            cosY,
            sinY,
            qx, qy, qz, qw,
            height,
            topWorldY,
            bottomWorldY,
            yCenter: yC,
            yMin,
            yMax,
            bounds: meta.bounds,
            destructible: spec.destructible,
            portal: spec.portal,
            hitRadius: (spec.hitRadius || 0) * scale,
            debrisCount: spec.debrisCount || 0,
            chunks: spec.chunks || null,
            massScale: (spec.massScale || 1.0) * (0.88 + 0.12 * scale),
            trauma: spec.trauma || 0,
            exclusionR: spec.exclusionR * scale,
            seedVal: rnd(),
            tintVar: (rnd() - 0.5) * 0.14,
            state: STATE_INTACT,
            respawnTimer: 0,
            respawnProgress: 0,
            obbs: [],
        };

        // Build exact world-space 2D OBBs for solid piers / walls only
        for (let i = 0; i < spec.obbs.length; i++) {
            const b = spec.obbs[i];
            const lx = b.lx * scale;
            const lz = b.lz * scale;
            const cx = x + lx * cosY + lz * sinY;
            const cz = z - lx * sinY + lz * cosY;
            entry.obbs.push({
                cx,
                cz,
                hx: b.hx * scale,
                hz: b.hz * scale,
                cos: cosY,
                sin: sinY,
                minY: y + skirtMinY,
                maxY: y + b.maxY * scale,
                destructible: spec.destructible,
                owner: entry,
            });
        }

        return entry;
    };

    const statics = [];
    for (let i = 0; i < staticDefs.length; i++) {
        statics.push(seatEntry(staticDefs[i], -1));
    }

    const destructibles = [];
    for (let i = 0; i < destructibleDefs.length; i++) {
        destructibles.push(seatEntry(destructibleDefs[i], i));
    }

    const obbs = [];
    const staticObbs = [];
    const exclusionZones = [];
    let maxWorldY = 0;

    const registerAll = (list) => {
        for (let i = 0; i < list.length; i++) {
            const m = list[i];
            if (m.topWorldY > maxWorldY) maxWorldY = m.topWorldY;
            for (let j = 0; j < m.obbs.length; j++) {
                obbs.push(m.obbs[j]);
                if (!m.destructible) staticObbs.push(m.obbs[j]);
            }
            const spec = MONUMENT_SPECS[m.name];
            if (spec.pierExclusions) {
                for (let j = 0; j < spec.pierExclusions.length; j++) {
                    const pe = spec.pierExclusions[j];
                    const lx = pe.lx * m.scale;
                    const lz = pe.lz * m.scale;
                    exclusionZones.push({
                        x: m.x + lx * m.cosY + lz * m.sinY,
                        z: m.z - lx * m.sinY + lz * m.cosY,
                        r: pe.r * m.scale,
                    });
                }
            } else {
                exclusionZones.push({ x: m.x, z: m.z, r: m.exclusionR });
            }
        }
    };
    registerAll(statics);
    registerAll(destructibles);

    return { statics, destructibles, obbs, staticObbs, exclusionZones, maxWorldY };
}

export class DesertMonuments {
    constructor(scene, sky, shadows, terrain) {
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;
        this.terrain = terrain;

        this._camPos = new Vector3();
        this._time = 0;
        this._dirty = true;
        this._warmedUp = false;
        this._scrapeCooldown = 0;
        this._simRnd = makeRng(88421);

        this.destroyedCount = 0;
        this.activeDebrisCount = 0;

        // Decode needed prototypes once
        const protoCache = new Map();
        const getProto = (name) => {
            let p = protoCache.get(name);
            if (!p) { p = decodeMonumentPrototype(name); protoCache.set(name, p); }
            return p;
        };
        const chunkProtos = MONUMENT_CHUNK_NAMES.map((name) => getProto(name));
        this._chunkRadii = MONUMENT_CHUNK_NAMES.map((name) => MONUMENT_META[name].radius);

        // Build deterministic placements, OBBs, and exclusion zones
        const layout = buildMonumentPlacements(terrain);
        this.statics = layout.statics;
        this.destructibles = layout.destructibles;
        this.obbs = layout.obbs;
        this.staticObbs = layout.staticObbs;
        this._exclusionZones = layout.exclusionZones;
        this.maxWorldY = layout.maxWorldY;

        // 64 x 3 RGBA32F propTex: slots 0..32 destructible ruins, slots 33..63 pooled debris
        this._texData = new Float32Array(MONUMENT_TEX_WIDTH * 3 * 4);
        for (let i = 0; i < MONUMENT_TEX_WIDTH; i++) {
            this._texData[(MONUMENT_TEX_WIDTH + i) * 4 + 3] = 1;
            this._texData[(MONUMENT_TEX_WIDTH * 2 + i) * 4] = -1;
        }
        for (let i = 0; i < this.destructibles.length; i++) {
            const m = this.destructibles[i];
            this._writeTexSlot(
                m.slot,
                m.x, m.y, m.z, m.scale,
                m.qx, m.qy, m.qz, m.qw,
                -1, m.seedVal, 0, m.tintVar
            );
        }

        // Pre-allocated flat typed arrays for 31 pooled oversized debris chunks (zero alloc)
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
        this._chunkCursor = new Uint8Array(MONUMENT_CHUNK_NAMES.length);
        for (let i = 0; i < DEBRIS_POOL; i++) {
            this._dQuat[i * 4 + 3] = 1;
            this._dMatOverride[i] = -1;
        }

        // Create 64 x 3 GPU RawTexture
        this.propTex = RawTexture.CreateRGBATexture(
            this._texData,
            MONUMENT_TEX_WIDTH,
            3,
            scene,
            false,
            false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE,
            Constants.TEXTURETYPE_FLOAT
        );
        this.propTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.propTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;

        // 1) World-baked static megastructures mesh (19 structures, 1 draw call, uv.x = -1)
        this.staticMesh = this._buildStaticMesh("desertMonumentsStatic", this.statics, getProto);

        // 2) GPU-instanced destructible ruins + 31 pooled debris chunks (1 draw call)
        const dynEntries = [];
        for (let i = 0; i < this.destructibles.length; i++) {
            const m = this.destructibles[i];
            dynEntries.push({ proto: getProto(m.name), slot: m.slot, flags: 0 });
        }
        for (let c = 0; c < MONUMENT_CHUNK_NAMES.length; c++) {
            const proto = chunkProtos[c];
            const base = CHUNK_POOL_OFFSETS[c];
            const count = CHUNK_POOL_COUNTS[c];
            for (let k = 0; k < count; k++) {
                dynEntries.push({ proto, slot: DEBRIS_START + base + k, flags: 1 });
            }
        }
        this.destructibleMesh = this._buildDynamicMesh("desertMonumentsDestructible", dynEntries);

        this._staticTris = this.staticMesh.metadata.triangles;
        this._destructibleTris = this.destructibleMesh.metadata.triangles;
        this.triangles = this._staticTris + this._destructibleTris;

        // Shared beauty, 3-cascade shadow depth, and depth prepass materials
        this.material = this._makeMaterial();
        this.staticMesh.material = this.material;
        this.destructibleMesh.material = this.material;
        this.staticMesh.renderingGroupId = 1;
        this.destructibleMesh.renderingGroupId = 1;
        // Keep both meshes visible through warmUp() and the 3 boot render frames
        this.staticMesh.isVisible = true;
        this.destructibleMesh.isVisible = true;

        // ALL 3 shadow cascades for monumental silhouettes + volumetric light shafts!
        this._depthMats = [
            this._makeDepthMaterial(0),
            this._makeDepthMaterial(1),
            this._makeDepthMaterial(2),
        ];
        this.prepassMat = null;
        shadows.registerCaster(this.staticMesh, (c) => this._depthMats[c], CASCADE_COUNT);
        shadows.registerCaster(this.destructibleMesh, (c) => this._depthMats[c], CASCADE_COUNT);
    }

    getExclusionZones() {
        return this._exclusionZones;
    }

    _buildStaticMesh(meshName, entries, getProto) {
        let totalVerts = 0;
        let totalIndices = 0;
        for (let i = 0; i < entries.length; i++) {
            const proto = getProto(entries[i].name);
            totalVerts += proto.vertCount;
            totalIndices += proto.triCount * 3;
        }

        const pos = new Float32Array(totalVerts * 3);
        const nor = new Float32Array(totalVerts * 3);
        const uv = new Float32Array(totalVerts * 2);
        const aux = new Float32Array(totalVerts * 4);
        const idx = new Uint32Array(totalIndices);

        let vOff = 0;
        let iOff = 0;
        for (let e = 0; e < entries.length; e++) {
            const m = entries[e];
            const proto = getProto(m.name);
            const vc = proto.vertCount;
            const pSrc = proto.positions;
            const nSrc = proto.normals;
            const c = m.cosY;
            const s = m.sinY;
            const scl = m.scale;
            const mx = m.x, my = m.y, mz = m.z;
            const tintVar = m.tintVar;

            for (let v = 0; v < vc; v++) {
                const si = v * 3;
                const di = (vOff + v) * 3;
                const lx = pSrc[si] * scl;
                const ly = pSrc[si + 1] * scl;
                const lz = pSrc[si + 2] * scl;
                pos[di]     = mx + lx * c + lz * s;
                pos[di + 1] = my + ly;
                pos[di + 2] = mz - lx * s + lz * c;

                const nx = nSrc[si];
                const ny = nSrc[si + 1];
                const nz = nSrc[si + 2];
                nor[di]     = nx * c + nz * s;
                nor[di + 1] = ny;
                nor[di + 2] = -nx * s + nz * c;

                const uo = (vOff + v) * 2;
                uv[uo] = -1.0; // static world-baked fast path (zero texture fetch)
                uv[uo + 1] = tintVar;
            }
            aux.set(proto.aux, vOff * 4);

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

    _buildDynamicMesh(meshName, entries) {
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
        const mat = new ShaderMaterial("monument", this.scene, { vertex: "monument", fragment: "monument" }, {
            attributes: ["position", "normal", "uv", "aux"],
            uniforms: [
                "viewProjection", "cameraPos", "monumentTime",
                "sunDir", "sunRadiance", "shR",
                "cascadeMatrices", "cascadeSplits", "cascadeParams",
                "shadowTexel", "shadowSoftness", "shadowBias",
                "monumentAlbedo", "fogDensity", "fogHeightFalloff", "fogStart",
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
        mat.setArray4("monumentAlbedo", MONUMENT_ALBEDO);
        return mat;
    }

    _makeDepthMaterial(cascade) {
        const mat = new ShaderMaterial("monumentDepth" + cascade, this.scene,
            { vertex: "monumentDepth", fragment: "terrainDepth" }, {
                attributes: ["position", "uv", "aux"],
                uniforms: ["lightViewProjection"],
                samplers: ["propTex"],
                shaderLanguage: ShaderLanguage.WGSL,
                defines: ["MONUMENT_CASCADE " + cascade],
            });
        mat.backFaceCulling = true;
        mat.setTexture("propTex", this.propTex);
        return mat;
    }

    registerPrepass(depth) {
        const mat = new ShaderMaterial("monumentPrepass", this.scene,
            { vertex: "monumentPrepass", fragment: "prepass" }, {
                attributes: ["position", "uv", "aux"],
                uniforms: ["viewProjection"],
                samplers: ["propTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            });
        mat.backFaceCulling = true;
        mat.setTexture("propTex", this.propTex);
        this.prepassMat = mat;
        depth.registerCaster(this.staticMesh, mat);
        depth.registerCaster(this.destructibleMesh, mat);
    }

    _writeTexSlot(slot, x, y, z, scale, qx, qy, qz, qw, matOverride, seedVal, fractureTint, tintVar) {
        const d = this._texData;
        const o0 = slot * 4;
        d[o0] = x; d[o0 + 1] = y; d[o0 + 2] = z; d[o0 + 3] = scale;
        const o1 = (MONUMENT_TEX_WIDTH + slot) * 4;
        d[o1] = qx; d[o1 + 1] = qy; d[o1 + 2] = qz; d[o1 + 3] = qw;
        const o2 = (MONUMENT_TEX_WIDTH * 2 + slot) * 4;
        d[o2] = matOverride; d[o2 + 1] = seedVal; d[o2 + 2] = fractureTint; d[o2 + 3] = tintVar;
    }

    _writeTexPosScale(slot, x, y, z, scale) {
        const d = this._texData;
        const o0 = slot * 4;
        d[o0] = x; d[o0 + 1] = y; d[o0 + 2] = z; d[o0 + 3] = scale;
    }

    /**
     * Smooth OBB push-out + tangent slide while walking on foot.
     * Leaves gatePylonPair, oculusVault, causewaySpan, and sunkenCourtyard portals
     * completely open! Zero allocations.
     */
    resolveWalkCollision(character, worm) {
        if (!character || !character.position) return false;
        if (worm && worm._emerge > 0.35) return false;

        const pos = character.position;
        const vel = character.velocity;
        let pushed = false;

        for (let iter = 0; iter < 2; iter++) {
            let any = false;
            for (let i = 0; i < this.obbs.length; i++) {
                const obb = this.obbs[i];
                if (obb.destructible && obb.owner.state !== STATE_INTACT) continue;
                if (testCircleOBB(pos.x, pos.z, CHAR_WALK_RADIUS, obb)) {
                    pos.x += _obbRes.nx * _obbRes.pen;
                    pos.z += _obbRes.nz * _obbRes.pen;
                    if (vel) {
                        const vn = vel.x * _obbRes.nx + vel.z * _obbRes.nz;
                        if (vn < 0) {
                            vel.x -= _obbRes.nx * vn;
                            vel.z -= _obbRes.nz * vn;
                        }
                    }
                    pushed = true;
                    any = true;
                }
            }
            if (!any) break;
        }

        if (pushed && character.snapToGround) {
            character.snapToGround();
        }
        return pushed;
    }

    /**
     * Smooth glancing OBB deflection along solid megastructure piers while riding
     * the worm (never freezes or traps the player!). Zero allocations.
     */
    resolveWormCollision(character, worm, rig, spray) {
        if (!character || !character.position) return false;
        if (!worm || worm._emerge <= 0.35) return false;

        const pos = character.position;
        const vel = character.velocity;
        let deflected = false;
        let scrapeX = pos.x;
        let scrapeZ = pos.z;
        let scrapeNx = 0;
        let scrapeNz = 0;

        for (let iter = 0; iter < 2; iter++) {
            let any = false;
            for (let i = 0; i < this.staticObbs.length; i++) {
                const obb = this.staticObbs[i];
                if (testCircleOBB(pos.x, pos.z, WORM_COLLIDE_RADIUS, obb)) {
                    pos.x += _obbRes.nx * _obbRes.pen;
                    pos.z += _obbRes.nz * _obbRes.pen;
                    if (vel) {
                        const spdBefore = Math.hypot(vel.x, vel.z);
                        const vn = vel.x * _obbRes.nx + vel.z * _obbRes.nz;
                        if (vn < 0) {
                            vel.x -= _obbRes.nx * vn;
                            vel.z -= _obbRes.nz * vn;
                            // Keep minimum glancing slide momentum so player never stalls
                            const spdAfter = Math.hypot(vel.x, vel.z);
                            if (spdBefore > 2.0 && spdAfter > 0.25) {
                                const keep = Math.max(spdAfter, spdBefore * 0.86) / spdAfter;
                                vel.x *= keep;
                                vel.z *= keep;
                            }
                        }
                    }
                    scrapeX = pos.x - _obbRes.nx * (WORM_COLLIDE_RADIUS * 0.75);
                    scrapeZ = pos.z - _obbRes.nz * (WORM_COLLIDE_RADIUS * 0.75);
                    scrapeNx = _obbRes.nx;
                    scrapeNz = _obbRes.nz;
                    deflected = true;
                    any = true;
                }
            }
            if (!any) break;
        }

        if (deflected) {
            if (vel && Math.hypot(vel.x, vel.z) > 1.0 && typeof character.facing === "number") {
                character.facing = Math.atan2(vel.x, vel.z);
            }
            if (character.snapToGround) character.snapToGround();
            if (this._scrapeCooldown <= 0) {
                this._scrapeCooldown = 0.22;
                if (rig && rig.addTrauma) rig.addTrauma(0.12);
                if (spray && spray.emit) {
                    const gy = safeGround(this.terrain, scrapeX, scrapeZ);
                    const rnd = this._simRnd;
                    for (let p = 0; p < 4; p++) {
                        spray.emit(
                            scrapeX + (rnd() - 0.5) * 0.9,
                            gy + 0.6 + rnd() * 1.4,
                            scrapeZ + (rnd() - 0.5) * 0.9,
                            scrapeNx * (2.2 + rnd() * 2.5) + (rnd() - 0.5) * 2.0,
                            2.0 + rnd() * 2.4,
                            scrapeNz * (2.2 + rnd() * 2.5) + (rnd() - 0.5) * 2.0,
                            0.14 + rnd() * 0.12,
                            0.75 + rnd() * 0.55,
                            0,
                            2.6
                        );
                    }
                }
            }
        }
        return deflected;
    }

    /**
     * Keep camera cleanly outside solid megastructure piers & intact brutalist ruins.
     * Mutates `pos` in place; zero allocations.
     */
    pushOutCamera(pos, margin = 0.65) {
        if (!pos) return false;
        let pushed = false;
        for (let iter = 0; iter < 2; iter++) {
            let any = false;
            for (let i = 0; i < this.obbs.length; i++) {
                const obb = this.obbs[i];
                if (obb.destructible && obb.owner.state !== STATE_INTACT) continue;
                if (pos.y > obb.maxY + margin || pos.y < obb.minY - 2.0) continue;
                if (testCircleOBB(pos.x, pos.z, margin, obb)) {
                    pos.x += _obbRes.nx * _obbRes.pen;
                    pos.z += _obbRes.nz * _obbRes.pen;
                    pushed = true;
                    any = true;
                }
            }
            if (!any) break;
        }
        return pushed;
    }

    _spawnDebrisChunk(chunkTypeIdx, px, py, pz, vx, vy, vz, scale, matOverride, tintVar) {
        const base = CHUNK_POOL_OFFSETS[chunkTypeIdx];
        const count = CHUNK_POOL_COUNTS[chunkTypeIdx];
        const cursor = this._chunkCursor[chunkTypeIdx];
        const poolIdx = base + cursor;
        this._chunkCursor[chunkTypeIdx] = (cursor + 1) % count;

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

        // Heavy architectural slab tumble (1.4..4.6 rad/s)
        let ax = rnd() * 2 - 1;
        let ay = rnd() * 2 - 1;
        let az = rnd() * 2 - 1;
        const al = Math.hypot(ax, ay, az) || 1;
        const spin = 1.4 + rnd() * 3.2;
        this._dAngVel[o3] = (ax / al) * spin;
        this._dAngVel[o3 + 1] = (ay / al) * spin;
        this._dAngVel[o3 + 2] = (az / al) * spin;

        this._dScale[poolIdx] = scale;
        this._dBaseScale[poolIdx] = scale;
        this._dRadius[poolIdx] = this._chunkRadii[chunkTypeIdx] * scale;
        this._dTimer[poolIdx] = 0;
        const seedVal = rnd();
        const frac = 0.76 + rnd() * 0.24;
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

    _smashRuin(ruin, wvx, wvz, rig, spray, audio) {
        const rnd = this._simRnd;
        ruin.state = STATE_BROKEN;
        ruin.respawnTimer = 35.0 + rnd() * 15.0;
        ruin.respawnProgress = 0;
        this.destroyedCount++;
        this._writeTexPosScale(ruin.slot, ruin.x, ruin.y, ruin.z, 0);
        this._dirty = true;

        // Spawn 10..14 HUGE brutalist debris chunks across the ruin's volume
        const b = ruin.bounds;
        const count = ruin.debrisCount;
        const chunks = ruin.chunks;
        const c = ruin.cosY;
        const s = ruin.sinY;
        for (let k = 0; k < count; k++) {
            const chunkType = chunks[k % chunks.length];
            const lx = (b[0] + rnd() * (b[3] - b[0])) * 0.72 * ruin.scale;
            const ly = Math.max(0.75, (Math.max(0, b[1]) + rnd() * (b[4] - Math.max(0, b[1]))) * 0.85 * ruin.scale);
            const lz = (b[2] + rnd() * (b[5] - b[2])) * 0.72 * ruin.scale;
            _vTmp[0] = lx * c + lz * s;
            _vTmp[1] = ly;
            _vTmp[2] = -lx * s + lz * c;

            const px = ruin.x + _vTmp[0];
            const pz = ruin.z + _vTmp[2];
            const gy = safeGround(this.terrain, px, pz);
            const py = Math.max(gy + 0.85, ruin.y + _vTmp[1]);

            const rdx = px - ruin.x;
            const rdz = pz - ruin.z;
            const rl = Math.hypot(rdx, rdz);
            let dirX, dirZ;
            if (rl > 0.25) {
                dirX = rdx / rl;
                dirZ = rdz / rl;
            } else {
                const ang = rnd() * 6.28318530718;
                dirX = Math.cos(ang);
                dirZ = Math.sin(ang);
            }
            const carry = 0.42 + rnd() * 0.36;
            const radialSpd = 5.0 + rnd() * 8.5;
            const upSpd = 7.5 + rnd() * 10.5;
            const vx = wvx * carry + dirX * radialSpd;
            const vz = wvz * carry + dirZ * radialSpd;
            // Oversized monumental concrete & bronze debris (0.95..1.55x)
            const chunkScale = (0.95 + rnd() * 0.60) * Math.min(1.25, ruin.scale);

            this._spawnDebrisChunk(chunkType, px, py, pz, vx, upSpd, vz, chunkScale, -1, ruin.tintVar);
        }

        if (this.terrain && this.terrain.deform && this.terrain.deform.stampCrater) {
            this.terrain.deform.stampCrater(ruin.x, ruin.z, ruin.hitRadius * 1.25, ruin.massScale);
        }
        if (spray && spray.emitSandBurst) {
            spray.emitSandBurst(
                ruin.x, ruin.y + ruin.height * 0.35, ruin.z,
                ruin.hitRadius * 1.15, ruin.massScale * 1.25, wvx, wvz
            );
        }
        if (rig && rig.addTrauma) {
            rig.addTrauma(ruin.trauma);
        }
        if (audio && audio.impact) {
            audio.impact("monolith", ruin.massScale);
        }
        if (this.onBreak) {
            this.onBreak("monolith");
        }
    }

    /**
     * Shatter all intact destructible ruins within `radius` metres of (x, z)
     * with outward radial shockwave velocity. NaN-guarded and zero allocations.
     * @returns {number} number of ruins shattered
     */
    shatterWithinRadius(x, z, radius, rig, spray, audio) {
        if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || radius <= 0) {
            return 0;
        }
        let count = 0;
        for (let i = 0; i < this.destructibles.length; i++) {
            const m = this.destructibles[i];
            if (m.state !== STATE_INTACT) continue;
            const dx = m.x - x;
            const dz = m.z - z;
            const d = Math.hypot(dx, dz);
            const maxR = radius + (m.hitRadius || m.radius || 3.0);
            if (d <= maxR) {
                const inv = d > 1e-4 ? 1 / d : 0;
                const wvx = inv > 0 ? dx * inv * 18.0 : 18.0;
                const wvz = inv > 0 ? dz * inv * 18.0 : 0.0;
                this._smashRuin(m, wvx, wvz, rig, spray, audio);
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
        for (let i = 0; i < this.destructibles.length; i++) {
            const m = this.destructibles[i];
            if (m.state !== STATE_INTACT) continue;

            let hit = false;
            const hr = 3.6 + m.hitRadius;
            const hdx = head.x - m.x;
            const hdz = head.z - m.z;
            if (hdx * hdx + hdz * hdz <= hr * hr) {
                hit = true;
            } else if (stations) {
                const sr = 2.8 + m.hitRadius;
                const sr2 = sr * sr;
                for (let s = 0; s < WORM_CHECK_STATIONS.length; s++) {
                    const si = WORM_CHECK_STATIONS[s] * 3;
                    const dx = stations[si] - m.x;
                    const dz = stations[si + 2] - m.z;
                    if (dx * dx + dz * dz <= sr2) {
                        hit = true;
                        break;
                    }
                }
            }

            if (hit) {
                this._smashRuin(m, wvx, wvz, rig, spray, audio);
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

                const gy = safeGround(this.terrain, px, pz);
                const floorY = gy + this._dRadius[i] * 0.42;
                if (py <= floorY) {
                    py = floorY;
                    const vy = vel[o3 + 1];
                    if (vy < -2.4 && this._dBounces[i] === 0 && spray && spray.emit) {
                        const puffs = 3 + (i & 1);
                        for (let p = 0; p < puffs; p++) {
                            const ang = rnd() * 6.28318530718;
                            const spd = 1.6 + rnd() * 3.0;
                            spray.emit(
                                px + (rnd() - 0.5) * 0.65,
                                gy + 0.22,
                                pz + (rnd() - 0.5) * 0.65,
                                Math.cos(ang) * spd + vel[o3] * 0.25,
                                1.8 + rnd() * 2.8,
                                Math.sin(ang) * spd + vel[o3 + 2] * 0.25,
                                0.14 + rnd() * 0.12,
                                0.85 + rnd() * 0.65,
                                0,
                                2.8
                            );
                        }
                    }
                    this._dBounces[i] = Math.min(255, this._dBounces[i] + 1);
                    vel[o3 + 1] = -vy * 0.28;
                    vel[o3] *= 0.58;
                    vel[o3 + 2] *= 0.58;
                    av[o3] *= 0.50;
                    av[o3 + 1] *= 0.50;
                    av[o3 + 2] *= 0.50;

                    if (Math.abs(vel[o3 + 1]) < 0.85 && Math.hypot(vel[o3], vel[o3 + 2]) < 1.25) {
                        st[i] = DEBRIS_RESTING;
                        vel[o3] = 0; vel[o3 + 1] = 0; vel[o3 + 2] = 0;
                        av[o3] = 0; av[o3 + 1] = 0; av[o3 + 2] = 0;
                        this._dTimer[i] = 4.0 + rnd() * 2.2;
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

        for (let i = 0; i < this.destructibles.length; i++) {
            const m = this.destructibles[i];
            if (m.state === STATE_BROKEN) {
                m.respawnTimer -= simDt;
                if (m.respawnTimer <= 0) {
                    let farEnough = true;
                    if (chPos) {
                        const dx = chPos.x - m.x;
                        const dz = chPos.z - m.z;
                        if (dx * dx + dz * dz <= clearR2) farEnough = false;
                    }
                    if (farEnough && wHead) {
                        const dx = wHead.x - m.x;
                        const dz = wHead.z - m.z;
                        if (dx * dx + dz * dz <= clearR2) farEnough = false;
                    }
                    if (farEnough) {
                        m.state = STATE_RESPAWNING;
                        m.respawnProgress = 0;
                    }
                }
            } else if (m.state === STATE_RESPAWNING) {
                m.respawnProgress += simDt / RESPAWN_RISE_DUR;
                const t = Math.min(1, m.respawnProgress);
                const s = t * t * (3 - 2 * t);
                const riseDepth = m.height * 0.75;
                const curY = (m.y - riseDepth) + riseDepth * s;
                const curScale = m.scale * (0.18 + 0.82 * s);
                this._writeTexPosScale(m.slot, m.x, curY, m.z, curScale);
                this._dirty = true;
                if (t >= 1) {
                    m.state = STATE_INTACT;
                    this._writeTexPosScale(m.slot, m.x, m.y, m.z, m.scale);
                }
            }
        }
    }

    update(dt, cameraPos, worm, character, rig, spray, audio) {
        if (cameraPos) this._camPos.copyFrom(cameraPos);

        if (Number.isFinite(dt) && dt > 0) {
            const simDt = Math.min(dt, 0.1);
            this._time += simDt;
            if (this._scrapeCooldown > 0) this._scrapeCooldown = Math.max(0, this._scrapeCooldown - simDt);
            this._checkWormSmashes(worm, character, rig, spray, audio);
            this._stepDebris(simDt, spray);
            this._stepRespawns(simDt, character, worm);
        }

        if (this._dirty) {
            if (this.propTex) this.propTex.update(this._texData);
            this._dirty = false;
        }

        this.triangles = this._staticTris + this._destructibleTris;
        this.sync();
    }

    reset() {
        for (let i = 0; i < this.destructibles.length; i++) {
            const m = this.destructibles[i];
            m.state = STATE_INTACT;
            m.respawnTimer = 0;
            m.respawnProgress = 0;
            this._writeTexSlot(
                m.slot,
                m.x, m.y, m.z, m.scale,
                m.qx, m.qy, m.qz, m.qw,
                -1, m.seedVal, 0, m.tintVar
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
        this._scrapeCooldown = 0;
        this._dirty = true;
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
        m.setFloat("monumentTime", this._time);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);
        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        _splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector4("cascadeSplits", _splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.5);
        m.setFloat("shadowBias", 0.022);
        m.setFloat("fogDensity", S.fogDensity);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("ambientIntensity", S.ambientIntensity);
        m.setFloat("sssStrength", S.sssStrength);
    }

    async warmUp() {
        this.staticMesh.isVisible = true;
        this.destructibleMesh.isVisible = true;
        if (this._dirty) {
            this.propTex.update(this._texData);
            this._dirty = false;
        }
        this.sync(this._camPos);
        await whenReady(this.material, "monument material (static)", [this.staticMesh, false]);
        await whenReady(this.material, "monument material (destructible)", [this.destructibleMesh, false]);
        for (let i = 0; i < this._depthMats.length; i++) {
            const d = this._depthMats[i];
            await whenReady(d, d.name + " (static)", [this.staticMesh, false]);
            await whenReady(d, d.name + " (destructible)", [this.destructibleMesh, false]);
        }
        if (this.prepassMat) {
            await whenReady(this.prepassMat, "monument prepass (static)", [this.staticMesh, false]);
            await whenReady(this.prepassMat, "monument prepass (destructible)", [this.destructibleMesh, false]);
        }
    }

    finishWarmUp() {
        this._warmedUp = true;
        // destructibleMesh always holds the 33 destructible ruins, so it remains visible
        this.staticMesh.isVisible = true;
        this.destructibleMesh.isVisible = true;
    }
}
