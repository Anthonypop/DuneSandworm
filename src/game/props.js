/**
 * World props: dark rocks, dead trees, marker stones, glowing spice patches.
 *
 * API for the CEO wiring in main.js:
 *   const props = new Props(scene, terrain);
 *   props.update(dt, controller);   // once per frame
 *   props.setVisible(true);         // optional
 *   props.dispose();                // optional teardown
 *
 * terrain needs heightAt(x, z). controller needs position {x, z} and
 * facing in radians, where forward is (sin(facing), cos(facing)).
 * That matches src/character/controller.js.
 *
 * Pool design:
 *   120 props total, fixed at construction: 48 rocks, 20 dead trees,
 *   28 marker stones, 24 spice patches. Ten source meshes carry the
 *   geometry and the other 110 props are Babylon instances of them,
 *   so the whole set draws as about ten instanced batches.
 *   Props farther than the recycle radius from the rider move to a
 *   fresh spot in a forward-biased sector, at most 8 per frame.
 *   Placement keeps a clear corridor along the rider path centre and
 *   sits every prop on terrain.heightAt.
 *
 * update() allocates nothing: plain number maths, preallocated pool
 * entries, and in-place position, rotation, and scaling writes.
 *
 * Materials are StandardMaterial colours with lighting disabled.
 * The scene carries no stock Babylon lights, since every other system
 * shades itself, so emissive colour is what shows on screen. Shading
 * depth comes from vertex colours baked into each source mesh at
 * construction: sky-facing facets brighten and warm, undersides cool
 * and darken, rock layers step through strata tints, marker stones
 * carry a pale cap and a spice-orange band, and spice patches fade
 * from a hot core through a soft halo rim. Vertex colour multiplies
 * emissive colour in the stock shader, so the baked shading rides
 * through instancing at zero per-frame cost. Baked terms key off the
 * local up axis and facet normals, so random instance yaw keeps the
 * shading believable from every approach angle. Diffuse colour holds
 * the same base value, ready for a future lit pass.
 */

import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
// Side-effect import: registers InstancedMesh for createInstance calls.
import "@babylonjs/core/Meshes/instancedMesh";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

// ---------------------------------------------------------------- constants

const KIND_ROCK = 0;
const KIND_TREE = 1;
const KIND_MARKER = 2;
const KIND_SPICE = 3;

const ROCK_COUNT = 48;
const TREE_COUNT = 20;
const MARKER_COUNT = 28;
const SPICE_COUNT = 24;
const TOTAL_COUNT = ROCK_COUNT + TREE_COUNT + MARKER_COUNT + SPICE_COUNT; // 120

const SCATTER_RADIUS = 220; // initial scatter reach around the rider
const RECYCLE_RADIUS = 238; // past this, a prop moves ahead of the rider
const SPAWN_MIN = 155; // recycled props land in this annulus...
const SPAWN_MAX = 222; // ...so they arrive far away and walk into view
const SPAWN_HALF_ANGLE = 2.0; // radians either side of facing, about 115 deg
const MAX_RECYCLE_PER_FRAME = 8;
const PLACE_TRIES = 4; // slope rejection attempts before accepting a spot

const CORRIDOR_HALF = 8; // clear half-width along the rider path centre
const CORRIDOR_BEHIND = -15; // corridor reach behind the rider, metres
const CORRIDOR_AHEAD = 125; // corridor reach ahead of the rider, metres

// ------------------------------------------------------------- construction
// Everything below this line up to the class runs once at load time,
// so allocation here is fine. update() stays allocation free.

function flatMaterial(scene, name, r, g, b) {
    const mat = new StandardMaterial(name, scene);
    mat.diffuseColor = new Color3(r, g, b);
    mat.emissiveColor = new Color3(r, g, b);
    mat.specularColor = new Color3(0, 0, 0);
    mat.disableLighting = true;
    return mat;
}

/**
 * Bake per-vertex colour multipliers into a mesh. tintFn receives the
 * local position and normal plus an out array it fills with r, g, b, a
 * multipliers. Values above 1 brighten past the material colour.
 */
function bakeTint(mesh, tintFn) {
    const pos = mesh.getVerticesData("position");
    const nor = mesh.getVerticesData("normal");
    const count = pos.length / 3;
    const colors = new Float32Array(count * 4);
    const out = [1, 1, 1, 1];
    for (let i = 0; i < count; i++) {
        out[0] = 1; out[1] = 1; out[2] = 1; out[3] = 1;
        tintFn(
            pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2],
            nor ? nor[i * 3] : 0, nor ? nor[i * 3 + 1] : 1, nor ? nor[i * 3 + 2] : 0,
            out
        );
        colors[i * 4] = out[0];
        colors[i * 4 + 1] = out[1];
        colors[i * 4 + 2] = out[2];
        colors[i * 4 + 3] = out[3];
    }
    mesh.setVerticesData("color", colors, false, 4);
    return mesh;
}

/** Deterministic facet jitter from the facet normal, in [-1, 1]. */
function facetJitter(nx, ny, nz) {
    const s = Math.sin(nx * 12.9898 + ny * 78.233 + nz * 37.719) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
}

/**
 * Shared baked shading: sky-facing surfaces lift toward 1.08, ground
 * facing surfaces sink toward the floor, and the tint warms as the
 * surface turns up toward the sunlit sky. Writes into out, scaled by
 * the caller supplied base tint.
 */
function skyShade(out, ny, floor, baseR, baseG, baseB) {
    const sky = 0.5 + 0.5 * ny;
    const light = floor + (1.08 - floor) * Math.pow(sky, 1.35);
    out[0] = baseR * light * (0.9 + 0.2 * sky);
    out[1] = baseG * light * (0.95 + 0.09 * sky);
    out[2] = baseB * light * (1.1 - 0.22 * sky);
}

/** Alternating strata bands along local y, with a dark seam line. */
function strataShade(y, bandHeight) {
    const t = y / bandHeight;
    const band = Math.floor(t);
    const frac = t - band;
    let m = band % 2 === 0 ? 1.05 : 0.89;
    if (frac < 0.14) m *= 0.78 + (frac / 0.14) * 0.22;
    return m;
}

/**
 * Mesa rock: three flattened polyhedron layers stacked with small
 * offsets, each layer carrying its own strata tint from a cool dark
 * base through a mid band to a warm sun-bleached cap. The ledges read
 * as sedimentary strata in silhouette and in colour.
 */
function makeRock(scene, name, mat, type, sizeX, sizeY, sizeZ, phase) {
    const layers = [
        { y: -0.44, s: 1.0, tint: [0.7, 0.66, 0.68] },
        { y: 0.0, s: 0.82, tint: [1.0, 0.95, 0.88] },
        { y: 0.42, s: 0.6, tint: [1.24, 1.12, 0.94] },
    ];
    const parts = [];
    for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        const part = MeshBuilder.CreatePolyhedron(name + "Layer" + i, {
            type: type,
            sizeX: sizeX * layer.s,
            sizeY: sizeY * 0.54,
            sizeZ: sizeZ * layer.s,
            flat: true,
        }, scene);
        part.position.set(
            Math.sin(phase + i * 2.1) * sizeX * 0.14,
            layer.y * sizeY,
            Math.cos(phase + i * 1.7) * sizeZ * 0.14
        );
        part.rotation.y = phase + i * 0.65;
        const tint = layer.tint;
        bakeTint(part, (x, y, z, nx, ny, nz, out) => {
            skyShade(out, ny, 0.42, tint[0], tint[1], tint[2]);
            const j = 1 + facetJitter(nx, ny, nz) * 0.09;
            out[0] *= j; out[1] *= j; out[2] *= j;
        });
        parts.push(part);
    }
    const mesh = Mesh.MergeMeshes(parts, true, false, undefined, false, false);
    mesh.name = name;
    mesh.material = mat;
    return mesh;
}

/** One tapered cylinder from base point along a direction. */
function makeLimb(scene, name, baseX, baseY, baseZ, dirX, dirY, dirZ, length, diamBase, diamTip) {
    const mesh = MeshBuilder.CreateCylinder(name, {
        height: length,
        diameterTop: diamTip,
        diameterBottom: diamBase,
        tessellation: 5,
    }, scene);
    const dir = new Vector3(dirX, dirY, dirZ).normalize();
    mesh.rotationQuaternion = Quaternion.FromUnitVectorsToRef(
        new Vector3(0, 1, 0), dir, new Quaternion()
    );
    mesh.position.set(
        baseX + dir.x * length * 0.5,
        baseY + dir.y * length * 0.5,
        baseZ + dir.z * length * 0.5
    );
    return mesh;
}

/**
 * Dead tree from merged tapered cylinders: one leaning trunk plus bare
 * branches. Base sits at y = 0 in local space, top reaches about 4.6.
 * branches: rows of [baseHeight, azimuth, rise, length].
 */
function makeTree(scene, name, mat, leanX, leanZ, trunkHeight, branches) {
    const parts = [];
    parts.push(makeLimb(
        scene, name + "Trunk", 0, -0.3, 0,
        leanX, 1, leanZ, trunkHeight + 0.3, 0.58, 0.16
    ));
    for (let i = 0; i < branches.length; i++) {
        const b = branches[i];
        const baseH = b[0];
        const azimuth = b[1];
        const rise = b[2];
        const length = b[3];
        const baseX = leanX * baseH;
        const baseZ = leanZ * baseH;
        const dirX = Math.cos(azimuth);
        const dirZ = Math.sin(azimuth);
        parts.push(makeLimb(
            scene, name + "Branch" + i, baseX, baseH, baseZ,
            dirX, rise, dirZ, length, 0.17, 0.035
        ));
        // One smaller fork near the tip of every second branch.
        if (i % 2 === 0) {
            const forkAz = azimuth + 0.7;
            parts.push(makeLimb(
                scene, name + "Fork" + i,
                baseX + dirX * length * 0.55,
                baseH + rise * length * 0.55,
                baseZ + dirZ * length * 0.55,
                Math.cos(forkAz), rise + 0.55, Math.sin(forkAz),
                length * 0.45, 0.08, 0.02
            ));
        }
    }
    const mesh = Mesh.MergeMeshes(parts, true, false, undefined, false, false);
    mesh.name = name;
    mesh.material = mat;
    // Dry wood gradient: dark shaded base, pale sun-dried tips, with
    // branch undersides sinking cooler than the sky-facing tops.
    const span = trunkHeight + 0.9;
    bakeTint(mesh, (x, y, z, nx, ny, nz, out) => {
        let h = (y + 0.3) / span;
        if (h < 0) h = 0; else if (h > 1) h = 1;
        skyShade(
            out, ny, 0.62,
            0.6 + 0.58 * h,
            0.57 + 0.5 * h,
            0.6 + 0.34 * h
        );
    });
    return mesh;
}

/**
 * Marker stone tint roles, shared by both marker shapes. The pale cap
 * and the spice-orange band give the eye two bright landmarks at
 * distance, the dark plinth anchors the base against bright sand, and
 * strata bands texture the shaft between them.
 */
function markerPartTint(role) {
    return (x, y, z, nx, ny, nz, out) => {
        if (role === "cap") {
            skyShade(out, ny, 0.55, 1.28, 1.18, 0.98);
        } else if (role === "band") {
            // Multiplier tuned against the pale sandstone material so
            // the product lands on saturated spice orange.
            skyShade(out, ny, 0.72, 1.6, 0.74, 0.2);
        } else if (role === "base") {
            skyShade(out, ny, 0.45, 0.52, 0.48, 0.47);
        } else {
            skyShade(out, ny, 0.5, 1, 1, 1);
            const s = strataShade(y, 0.46);
            const j = 1 + facetJitter(nx, ny, nz) * 0.05;
            out[0] *= s * j; out[1] *= s * j; out[2] *= s * j;
        }
    };
}

function makeMarkerPillar(scene, name, mat) {
    // Tapered five-sided pillar with cap stone, spice band, and dark
    // plinth, merged into one mesh. Centre near local origin.
    const shaft = MeshBuilder.CreateCylinder(name + "Shaft", {
        height: 2.3,
        diameterTop: 0.52,
        diameterBottom: 0.95,
        tessellation: 5,
    }, scene);
    bakeTint(shaft, markerPartTint("shaft"));
    const cap = MeshBuilder.CreateCylinder(name + "Cap", {
        height: 0.3,
        diameterTop: 0.8,
        diameterBottom: 0.6,
        tessellation: 5,
    }, scene);
    cap.position.y = 1.3;
    bakeTint(cap, markerPartTint("cap"));
    const band = MeshBuilder.CreateCylinder(name + "Band", {
        height: 0.24,
        diameterTop: 0.62,
        diameterBottom: 0.68,
        tessellation: 5,
    }, scene);
    band.position.y = 0.9;
    bakeTint(band, markerPartTint("band"));
    const plinth = MeshBuilder.CreateCylinder(name + "Plinth", {
        height: 0.36,
        diameterTop: 1.24,
        diameterBottom: 1.42,
        tessellation: 5,
    }, scene);
    plinth.position.y = -1.04;
    bakeTint(plinth, markerPartTint("base"));
    const mesh = Mesh.MergeMeshes(
        [shaft, cap, band, plinth], true, false, undefined, false, false
    );
    mesh.name = name;
    mesh.material = mat;
    return mesh;
}

function makeMarkerSlab(scene, name, mat) {
    // Standing slab with cap stone, spice band, and dark foot stone,
    // merged into one mesh.
    const slab = MeshBuilder.CreateBox(name + "Slab", {
        width: 0.95, height: 2.6, depth: 0.42,
    }, scene);
    slab.position.y = 0.25;
    bakeTint(slab, markerPartTint("shaft"));
    const cap = MeshBuilder.CreateBox(name + "Cap", {
        width: 1.22, height: 0.26, depth: 0.6,
    }, scene);
    cap.position.y = 1.66;
    bakeTint(cap, markerPartTint("cap"));
    const band = MeshBuilder.CreateBox(name + "Band", {
        width: 1.04, height: 0.26, depth: 0.52,
    }, scene);
    band.position.y = 1.06;
    bakeTint(band, markerPartTint("band"));
    const foot = MeshBuilder.CreateBox(name + "Foot", {
        width: 1.35, height: 0.5, depth: 0.85,
    }, scene);
    foot.position.y = -1.05;
    bakeTint(foot, markerPartTint("base"));
    const mesh = Mesh.MergeMeshes(
        [slab, cap, band, foot], true, false, undefined, false, false
    );
    mesh.name = name;
    mesh.material = mat;
    return mesh;
}

function makeSpiceDisc(scene, name, radius, tessellation, y, core, rim) {
    // Flat disc baked to lie in the XZ plane, vertex colour fading
    // from the core tint at the centre to the rim tint at the edge.
    // core and rim are [r, g, b, a] multipliers.
    const mesh = MeshBuilder.CreateDisc(name, {
        radius: radius,
        tessellation: tessellation,
        sideOrientation: Mesh.DOUBLESIDE,
    }, scene);
    mesh.rotation.x = -Math.PI / 2;
    mesh.bakeCurrentTransformIntoVertices();
    mesh.rotation.x = 0;
    mesh.position.y = y;
    bakeTint(mesh, (x, yy, z, nx, ny, nz, out) => {
        let t = Math.sqrt(x * x + z * z) / radius;
        if (t > 1) t = 1;
        out[0] = core[0] + (rim[0] - core[0]) * t;
        out[1] = core[1] + (rim[1] - core[1]) * t;
        out[2] = core[2] + (rim[2] - core[2]) * t;
        out[3] = core[3] + (rim[3] - core[3]) * t;
    });
    return mesh;
}

function makeSpicePatch(scene, name, mat) {
    // Radius 1 in local space: a wide halo disc fading to a clear rim,
    // a raised hot core disc, and six tiny spice grains catching the
    // light. Merged into one mesh, vertex alpha carries the falloff.
    const parts = [
        makeSpiceDisc(scene, name + "Halo", 1, 20, 0,
            [1.12, 1.02, 0.88, 0.92], [0.52, 0.4, 0.3, 0]),
        makeSpiceDisc(scene, name + "Core", 0.48, 14, 0.035,
            [1.5, 1.28, 0.96, 1], [1.02, 0.86, 0.62, 0.5]),
    ];
    const grains = [
        [0.2, 0.1, 0.09], [-0.34, 0.26, 0.07], [0.44, -0.3, 0.06],
        [-0.16, -0.48, 0.08], [0.62, 0.34, 0.055], [-0.66, -0.12, 0.06],
    ];
    for (let i = 0; i < grains.length; i++) {
        const g = grains[i];
        const grain = MeshBuilder.CreatePolyhedron(name + "Grain" + i, {
            type: 1,
            sizeX: g[2],
            sizeY: g[2] * 0.55,
            sizeZ: g[2],
            flat: true,
        }, scene);
        grain.position.set(g[0], 0.045, g[1]);
        grain.rotation.y = i * 1.13;
        bakeTint(grain, (x, y, z, nx, ny, nz, out) => {
            skyShade(out, ny, 0.8, 1.65, 1.34, 0.92);
        });
        parts.push(grain);
    }
    const mesh = Mesh.MergeMeshes(parts, true, false, undefined, false, false);
    mesh.name = name;
    mesh.material = mat;
    mesh.hasVertexAlpha = true;
    return mesh;
}

// -------------------------------------------------------------------- class

export class Props {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {{ heightAt(x:number, z:number):number }} terrain
     */
    constructor(scene, terrain) {
        this.scene = scene;
        this.terrain = terrain;
        this.count = TOTAL_COUNT;
        this.radius = SCATTER_RADIUS;
        this.recycleRadius = RECYCLE_RADIUS;

        this._seed = 0x9e3779b9;
        this._time = 0;
        this._facing = 0;
        this._seededAroundRider = false;
        this._visible = true;

        // Palette with wider value spread: deep basalt, red-brown
        // strata rock, warm grey rock, dark and pale dead wood, and
        // two pale sandstones bright against the dune face. Baked
        // vertex shading widens the range further on every prop.
        this._materials = [
            flatMaterial(scene, "propRockDark", 0.17, 0.13, 0.11),
            flatMaterial(scene, "propRockBrown", 0.4, 0.25, 0.15),
            flatMaterial(scene, "propRockGrey", 0.31, 0.28, 0.25),
            flatMaterial(scene, "propTreeWood", 0.27, 0.19, 0.13),
            flatMaterial(scene, "propTreePale", 0.45, 0.34, 0.22),
            flatMaterial(scene, "propMarkerStone", 0.64, 0.49, 0.32),
            flatMaterial(scene, "propMarkerPale", 0.72, 0.57, 0.38),
        ];
        // Three spice materials so patches pulse in three phases.
        this._spiceMaterials = [];
        for (let i = 0; i < 3; i++) {
            const mat = flatMaterial(scene, "propSpice" + i, 0.9, 0.38, 0.07);
            mat.alpha = 0.85;
            mat.zOffset = -2; // lift the patch off the sand in depth terms
            this._spiceMaterials.push(mat);
            this._materials.push(mat);
        }

        // Source meshes. Each source also serves as one pooled prop.
        // lift: local y offset per unit of scaleY, so the prop sits
        // sunk into the dune by the right amount for its shape.
        const sources = [
            { kind: KIND_ROCK, lift: 0.52, mesh: makeRock(scene, "propRockA", this._materials[0], 2, 1.05, 0.8, 0.9, 0.4) },
            { kind: KIND_ROCK, lift: 0.5, mesh: makeRock(scene, "propRockB", this._materials[1], 3, 0.9, 0.72, 1.1, 2.2) },
            { kind: KIND_ROCK, lift: 0.55, mesh: makeRock(scene, "propRockC", this._materials[2], 1, 1.15, 0.85, 0.8, 4.1) },
            {
                kind: KIND_TREE, lift: -0.05,
                mesh: makeTree(scene, "propTreeA", this._materials[3], 0.07, 0.03, 4.4, [
                    [2.3, 0.4, 0.75, 2.1], [2.9, 2.4, 0.65, 1.9],
                    [3.4, 4.2, 0.85, 1.7], [3.8, 5.6, 0.95, 1.4],
                    [4.1, 1.5, 1.1, 1.15],
                ]),
            },
            {
                kind: KIND_TREE, lift: -0.05,
                mesh: makeTree(scene, "propTreeB", this._materials[4], -0.16, 0.1, 3.4, [
                    [1.8, 1.1, 0.55, 2.3], [2.4, 3.3, 0.7, 2.0],
                    [2.9, 5.2, 0.8, 1.6], [3.2, 0.2, 1.0, 1.25],
                ]),
            },
            { kind: KIND_MARKER, lift: 0.8, mesh: makeMarkerPillar(scene, "propMarkerA", this._materials[5]) },
            { kind: KIND_MARKER, lift: 0.95, mesh: makeMarkerSlab(scene, "propMarkerB", this._materials[6]) },
            { kind: KIND_SPICE, lift: 0, mesh: makeSpicePatch(scene, "propSpiceA", this._spiceMaterials[0]) },
            { kind: KIND_SPICE, lift: 0, mesh: makeSpicePatch(scene, "propSpiceB", this._spiceMaterials[1]) },
            { kind: KIND_SPICE, lift: 0, mesh: makeSpicePatch(scene, "propSpiceC", this._spiceMaterials[2]) },
        ];
        this._sources = sources;

        // Build the fixed pool. Entries are plain objects created here
        // once; update() only rewrites their number fields.
        this._pool = [];
        this._addPool(sources, KIND_ROCK, ROCK_COUNT);
        this._addPool(sources, KIND_TREE, TREE_COUNT);
        this._addPool(sources, KIND_MARKER, MARKER_COUNT);
        this._addPool(sources, KIND_SPICE, SPICE_COUNT);

        // First scatter around the origin, corridor along +Z. The first
        // update() re-scatters around the real rider position.
        for (let i = 0; i < this._pool.length; i++) {
            this._place(this._pool[i], 0, 0, 0, true);
        }
    }

    /** Fill the pool for one kind, round robin across its source variants. */
    _addPool(sources, kind, count) {
        // Collect this kind's variants (construction time only).
        const variants = [];
        for (let i = 0; i < sources.length; i++) {
            if (sources[i].kind === kind) variants.push(sources[i]);
        }
        for (let i = 0; i < count; i++) {
            const variant = variants[i % variants.length];
            const isSource = i < variants.length;
            const mesh = isSource
                ? variant.mesh
                : variant.mesh.createInstance(variant.mesh.name + "Inst" + i);
            mesh.isPickable = false;
            mesh.receiveShadows = false;
            if (kind === KIND_SPICE) mesh.hasVertexAlpha = true;
            // Terrain draws in group 1. Spice blends over it from group 2,
            // alongside the spray and water systems.
            mesh.renderingGroupId = kind === KIND_SPICE ? 2 : 1;
            this._pool.push({
                mesh: mesh,
                kind: kind,
                lift: variant.lift,
                isSource: isSource,
                x: 0,
                z: 0,
            });
        }
    }

    /** Deterministic random in [0, 1). Keeps scatter stable per session. */
    _rand() {
        let t = (this._seed += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /**
     * Put one prop at a fresh spot around (cx, cz).
     * initial=true scatters through the full disc; initial=false lands
     * in the far forward sector used for recycling.
     */
    _place(entry, cx, cz, facing, initial) {
        const kind = entry.kind;
        const minDist = kind === KIND_SPICE ? 11 : 15;
        const corridorHalf = kind === KIND_SPICE ? 6 : CORRIDOR_HALF;
        const maxSlope = kind === KIND_SPICE ? 1.0 : 0.85;
        const fx = Math.sin(facing);
        const fz = Math.cos(facing);
        const rx = Math.cos(facing);
        const rz = -Math.sin(facing);

        let x = cx;
        let z = cz;
        for (let attempt = 0; attempt < PLACE_TRIES; attempt++) {
            let dist;
            let angle;
            if (initial) {
                // Power curve pulls density toward the rider.
                dist = minDist + (SCATTER_RADIUS - minDist) * Math.pow(this._rand(), 1.3);
                angle = this._rand() * Math.PI * 2;
            } else {
                dist = SPAWN_MIN + this._rand() * (SPAWN_MAX - SPAWN_MIN);
                angle = facing + (this._rand() * 2 - 1) * SPAWN_HALF_ANGLE;
            }
            x = cx + Math.sin(angle) * dist;
            z = cz + Math.cos(angle) * dist;

            // Keep the rider path centre clear. A candidate inside the
            // corridor slides sideways to the corridor edge, keeping
            // its side, so density stays even along the route.
            const dx = x - cx;
            const dz = z - cz;
            const along = dx * fx + dz * fz;
            const lateral = dx * rx + dz * rz;
            if (along > CORRIDOR_BEHIND && along < CORRIDOR_AHEAD) {
                const absLat = lateral < 0 ? -lateral : lateral;
                if (absLat < corridorHalf) {
                    const side = lateral < 0 ? -1 : 1;
                    const push = side * (corridorHalf + this._rand() * 3) - lateral;
                    x += rx * push;
                    z += rz * push;
                }
            }

            // Reject steep slip faces. The last attempt always accepts,
            // so placement cost stays bounded.
            if (attempt === PLACE_TRIES - 1) break;
            const h = this.terrain.heightAt(x, z);
            const gx = (this.terrain.heightAt(x + 3, z) - h) / 3;
            const gz = (this.terrain.heightAt(x, z + 3) - h) / 3;
            if (gx * gx + gz * gz <= maxSlope * maxSlope) break;
        }

        entry.x = x;
        entry.z = z;
        const groundY = this.terrain.heightAt(x, z);
        const mesh = entry.mesh;
        const yaw = this._rand() * Math.PI * 2;

        if (kind === KIND_ROCK) {
            const sx = 1.1 + this._rand() * 2.3;
            const sy = 0.7 + this._rand() * 1.15;
            const sz = 1.1 + this._rand() * 2.1;
            mesh.scaling.set(sx, sy, sz);
            mesh.rotation.set(
                (this._rand() - 0.5) * 0.5, yaw, (this._rand() - 0.5) * 0.5
            );
            mesh.position.set(x, groundY + entry.lift * sy, z);
        } else if (kind === KIND_TREE) {
            const s = 0.85 + this._rand() * 0.7;
            mesh.scaling.set(s, s * (0.9 + this._rand() * 0.35), s);
            mesh.rotation.set(
                (this._rand() - 0.5) * 0.14, yaw, (this._rand() - 0.5) * 0.14
            );
            mesh.position.set(x, groundY + entry.lift * s, z);
        } else if (kind === KIND_MARKER) {
            // Taller and nearer upright than round 1, so cap and spice
            // band read as landmarks from a long way off.
            const s = 0.95 + this._rand() * 0.65;
            mesh.scaling.set(s, s, s);
            mesh.rotation.set(
                (this._rand() - 0.5) * 0.1, yaw, (this._rand() - 0.5) * 0.1
            );
            mesh.position.set(x, groundY + entry.lift * s, z);
        } else {
            // Spice patch: ellipse disc tilted to the local sand slope,
            // lifted a touch so the rim clears ripple detail.
            const sx = 1.7 + this._rand() * 1.6;
            const sz = 1.4 + this._rand() * 1.4;
            const e = 2.5;
            let slopeX = (this.terrain.heightAt(x + e, z) - this.terrain.heightAt(x - e, z)) / (2 * e);
            let slopeZ = (this.terrain.heightAt(x, z + e) - this.terrain.heightAt(x, z - e)) / (2 * e);
            if (slopeX > 0.6) slopeX = 0.6; else if (slopeX < -0.6) slopeX = -0.6;
            if (slopeZ > 0.6) slopeZ = 0.6; else if (slopeZ < -0.6) slopeZ = -0.6;
            mesh.scaling.set(sx, 1, sz);
            mesh.rotation.set(-Math.atan(slopeZ), yaw, Math.atan(slopeX));
            mesh.position.set(x, groundY + 0.16, z);
        }
    }

    /**
     * Advance the prop field. Call once per frame.
     * @param {number} dt seconds since the last frame
     * @param {{ position:{x:number,z:number}, facing?:number,
     *           velocity?:{x:number,z:number} }} controller
     */
    update(dt, controller) {
        const step = dt > 0 ? (dt < 0.1 ? dt : 0.1) : 0;
        this._time += step;

        // Spice glow pulse, three phases. Peak emissive pushes past
        // 1.3 in red so the hot core crosses the bloom threshold,
        // alpha breathes with the same phase, and the colour warms
        // toward amber at the crest. Writes into existing colours.
        for (let i = 0; i < 3; i++) {
            const pulse = 0.5 + 0.5 * Math.sin(this._time * 2.1 + i * 2.09);
            const k = 0.86 + 0.44 * pulse;
            this._spiceMaterials[i].emissiveColor.set(
                1.02 * k, (0.4 + 0.05 * pulse) * k, 0.075 * k
            );
            this._spiceMaterials[i].alpha = 0.8 + 0.14 * pulse;
        }

        if (!controller || !controller.position) return;
        const cx = controller.position.x;
        const cz = controller.position.z;
        if (typeof controller.facing === "number" && isFinite(controller.facing)) {
            this._facing = controller.facing;
        } else if (controller.velocity) {
            const vx = controller.velocity.x;
            const vz = controller.velocity.z;
            if (vx * vx + vz * vz > 1) this._facing = Math.atan2(vx, vz);
        }

        if (!this._seededAroundRider) {
            this._seededAroundRider = true;
            for (let i = 0; i < this._pool.length; i++) {
                this._place(this._pool[i], cx, cz, this._facing, true);
            }
            return;
        }

        // Recycle props left behind. The per-frame cap spreads the cost
        // of a teleport or a fast breach landing across a few frames.
        const limitSq = RECYCLE_RADIUS * RECYCLE_RADIUS;
        let moved = 0;
        for (let i = 0; i < this._pool.length && moved < MAX_RECYCLE_PER_FRAME; i++) {
            const entry = this._pool[i];
            const dx = entry.x - cx;
            const dz = entry.z - cz;
            if (dx * dx + dz * dz > limitSq) {
                this._place(entry, cx, cz, this._facing, false);
                moved++;
            }
        }
    }

    setVisible(visible) {
        this._visible = !!visible;
        for (let i = 0; i < this._pool.length; i++) {
            this._pool[i].mesh.isVisible = this._visible;
        }
    }

    dispose() {
        // Instances first, then their sources, then materials.
        for (let i = 0; i < this._pool.length; i++) {
            if (!this._pool[i].isSource) this._pool[i].mesh.dispose();
        }
        for (let i = 0; i < this._sources.length; i++) {
            this._sources[i].mesh.dispose();
        }
        for (let i = 0; i < this._materials.length; i++) {
            this._materials[i].dispose();
        }
        this._pool.length = 0;
        this._sources.length = 0;
        this._materials.length = 0;
        this._spiceMaterials.length = 0;
    }
}
