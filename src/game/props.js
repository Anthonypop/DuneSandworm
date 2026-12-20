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
 * Materials are flat StandardMaterial colours with lighting disabled.
 * The scene carries no stock Babylon lights, since every other system
 * shades itself, so emissive colour is what shows on screen. Diffuse
 * colour holds the same value, ready for a future lit pass.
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

function makeRock(scene, name, mat, type, sizeX, sizeY, sizeZ) {
    const mesh = MeshBuilder.CreatePolyhedron(name, {
        type: type,
        sizeX: sizeX,
        sizeY: sizeY,
        sizeZ: sizeZ,
        flat: true,
    }, scene);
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
    return mesh;
}

function makeMarkerPillar(scene, name, mat) {
    // Tapered five-sided pillar, 2.3 tall, centre at local origin.
    const mesh = MeshBuilder.CreateCylinder(name, {
        height: 2.3,
        diameterTop: 0.52,
        diameterBottom: 0.95,
        tessellation: 5,
    }, scene);
    mesh.material = mat;
    return mesh;
}

function makeMarkerSlab(scene, name, mat) {
    // Standing slab on a low foot stone, merged into one mesh.
    const slab = MeshBuilder.CreateBox(name + "Slab", {
        width: 0.95, height: 2.6, depth: 0.42,
    }, scene);
    slab.position.y = 0.25;
    const foot = MeshBuilder.CreateBox(name + "Foot", {
        width: 1.35, height: 0.5, depth: 0.85,
    }, scene);
    foot.position.y = -1.05;
    const mesh = Mesh.MergeMeshes([slab, foot], true, false, undefined, false, false);
    mesh.name = name;
    mesh.material = mat;
    return mesh;
}

function makeSpicePatch(scene, name, mat) {
    // Flat disc of radius 1 in local space, baked to lie in the XZ plane.
    const mesh = MeshBuilder.CreateDisc(name, {
        radius: 1,
        tessellation: 18,
        sideOrientation: Mesh.DOUBLESIDE,
    }, scene);
    mesh.rotation.x = -Math.PI / 2;
    mesh.bakeCurrentTransformIntoVertices();
    mesh.rotation.x = 0;
    mesh.material = mat;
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

        // Palette: dark rock, dead wood, pale sandstone, spice orange.
        this._materials = [
            flatMaterial(scene, "propRockDark", 0.21, 0.16, 0.12),
            flatMaterial(scene, "propRockBrown", 0.32, 0.23, 0.16),
            flatMaterial(scene, "propRockGrey", 0.26, 0.23, 0.2),
            flatMaterial(scene, "propTreeWood", 0.3, 0.21, 0.14),
            flatMaterial(scene, "propTreePale", 0.38, 0.29, 0.19),
            flatMaterial(scene, "propMarkerStone", 0.58, 0.44, 0.29),
            flatMaterial(scene, "propMarkerPale", 0.66, 0.52, 0.35),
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
            { kind: KIND_ROCK, lift: 0.42, mesh: makeRock(scene, "propRockA", this._materials[0], 2, 1.05, 0.8, 0.9) },
            { kind: KIND_ROCK, lift: 0.4, mesh: makeRock(scene, "propRockB", this._materials[1], 3, 0.9, 0.72, 1.1) },
            { kind: KIND_ROCK, lift: 0.45, mesh: makeRock(scene, "propRockC", this._materials[2], 1, 1.15, 0.85, 0.8) },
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
            const s = 0.85 + this._rand() * 0.6;
            mesh.scaling.set(s, s, s);
            mesh.rotation.set(
                (this._rand() - 0.5) * 0.16, yaw, (this._rand() - 0.5) * 0.16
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

        // Spice glow pulse, three phases. Writes into existing colours.
        for (let i = 0; i < 3; i++) {
            const k = 0.82 + 0.38 * (0.5 + 0.5 * Math.sin(this._time * 2.1 + i * 2.09));
            this._spiceMaterials[i].emissiveColor.set(0.95 * k, 0.4 * k, 0.07 * k);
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
