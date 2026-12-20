/**
 * The sandworm. One procedural tube, animated on the CPU every frame.
 *
 * The rider stands on the back. The spine passes through the rider position
 * (controller.position, which the controller snaps to the sand), and the tube
 * radius at that station is RIDER_BACK_OFFSET, so the top of the back sits
 * exactly that far above the controller position. The CEO lifts the rider
 * figure by RIDER_BACK_OFFSET and the feet land on the hide.
 *
 * Spine layout, by signed distance d from the rider along the body:
 *
 *   d = +15   mouth lip, raised well clear of the sand, steering ahead
 *   d = 0     rider station, spine centre at sand level, back 1.2 m up
 *   d = -48   tail tip, trailing mostly buried with the dorsal ridge showing
 *
 * Ahead of the rider the spine is integrated forward from the facing, bent by
 * the carve so the head leads into a turn. Behind the rider the spine follows
 * a history ring of past rider positions, sampled every 0.6 m of travel, the
 * same trick the surf wake uses for its spine. A travelling sine wave adds
 * the swim undulation. Its amplitude envelope is zero at the rider station,
 * so the platform under the feet stays still while head and tail move.
 *
 * Breach: controller.breach01 is read with a zero guard, so this module runs
 * before Employee 11 lands the breach state. It is treated as jump progress
 * 0..1 and shaped with sin(pi * x). The spine also follows the airborne
 * height of the controller itself, with a falloff along the body, so the back
 * stays under the feet through the arc and the tail stays in the sand.
 *
 * Geometry is built here, in full, so this module stands alone while
 * Employee 6 builds wormGeometry.js and the worm WGSL in parallel. One mesh
 * holds the hide tube, the mouth throat and three rows of teeth. Vertex
 * positions and normals are rewritten per frame into preallocated buffers.
 * Static attributes follow the Employee 6 shader contract exactly: uv.x
 * counts ring plates from the mouth at 1.35 m pitch, uv.y runs around the
 * body from the top of the back. aux is (material id, baked occlusion) with
 * ids 0 hide, 1 lip, 2 throat, 3 teeth. wormData is (spineT, arc metres
 * from the lip, angle radians with 0 at the top, radius metres).
 *
 * Allocation per frame in update: none. Every buffer, scratch vector and
 * profile table is allocated in the constructor.
 */

import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";

/**
 * Metres from the spine centre to the top of the back at the rider station.
 * Also the height of the back above controller.position while grounded.
 * The CEO lifts the rider figure by this amount.
 */
export const RIDER_BACK_OFFSET = 1.2;

/** Metres of worm ahead of the rider, mouth lip included. */
export const WORM_HEAD_LEAD = 15;

/** Metres of worm behind the rider. */
export const WORM_TAIL_LENGTH = 48;

/** Vertices around the tube, seam vertex included. */
const RADIAL = 24;
const RADIAL_V = RADIAL + 1;

/** Mouth throat rings, lip duplicate first, throat floor last. */
const MOUTH_RINGS = 5;
const MOUTH_DEPTH = [0, 0.8, 1.7, 2.7, 3.8];
const MOUTH_SCALE = [1, 0.86, 0.64, 0.38, 0.1];

/** Teeth rows: depth into the mouth, count, length, base radius, radial seat. */
const TEETH_ROWS = [
    { depth: 0.15, count: 20, len: 0.85, baseR: 0.13, seat: 0.97 },
    { depth: 1.1, count: 16, len: 0.65, baseR: 0.11, seat: 0.82 },
    { depth: 2.0, count: 12, len: 0.45, baseR: 0.09, seat: 0.6 },
];
const TEETH_COUNT = 20 + 16 + 12;
/** Four-sided cone, flat faces, duplicated vertices: 4 triangles, 12 verts. */
const TOOTH_VERTS = 12;

/** Spine history: samples every 0.6 m, capacity covers 115 m of travel. */
const HIST_MAX = 192;
const HIST_STEP = 0.6;

/** A rider jump longer than this reseeds the history. Teleport guard. */
const TELEPORT_DIST = 10;

// Profile keys, [d, value] pairs with d descending from head to tail.
// Radius at d = 0 is RIDER_BACK_OFFSET by construction.
const RADIUS_KEYS = [
    [15, 1.85], [14, 1.8], [12.5, 1.62], [10.5, 1.46], [8.5, 1.35],
    [6, 1.28], [3.5, 1.23], [0, RIDER_BACK_OFFSET], [-4, 1.18],
    [-10, 1.1], [-18, 0.96], [-28, 0.74], [-38, 0.48], [-45, 0.26],
    [-48, 0.08],
];
/** Spine centre height above the sand, before speed raise and breach lift. */
const LIFT_KEYS = [
    [15, 2.9], [12.5, 2.25], [10, 1.65], [7.5, 1.1], [5, 0.68],
    [2.5, 0.3], [0, 0], [-5, -0.14], [-14, -0.34], [-26, -0.46],
    [-38, -0.36], [-45, -0.18], [-48, -0.04],
];
/** Lateral undulation amplitude. Zero at the rider station. */
const AMP_LAT_KEYS = [
    [15, 0.3], [11, 0.16], [6, 0.07], [2.5, 0.02], [0, 0],
    [-4, 0.1], [-12, 0.34], [-22, 0.62], [-34, 0.9], [-44, 1.05],
    [-48, 1.1],
];
/** Vertical undulation amplitude. Zero at the rider station. */
const AMP_Y_KEYS = [
    [15, 0.16], [10, 0.1], [5, 0.04], [0, 0], [-8, 0.05],
    [-20, 0.1], [-34, 0.16], [-45, 0.24], [-48, 0.3],
];

export class Sandworm {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     */
    constructor(scene, sky, shadows) {
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;

        // ---- station table -------------------------------------------------
        // Rings from mouth lip to tail tip. d is signed distance from the
        // rider, positive ahead. Spacing is tight at the head and rider,
        // loose at the tail where the tube is thin and half buried.
        const ds = [];
        for (let d = WORM_HEAD_LEAD; d >= 0; d -= 0.75) ds.push(d);
        for (let d = -0.9; d >= -18; d -= 0.9) ds.push(d);
        for (let d = -19.4; d >= -32; d -= 1.4) ds.push(d);
        for (let d = -34; d >= -WORM_TAIL_LENGTH; d -= 2) ds.push(d);
        if (ds[ds.length - 1] > -WORM_TAIL_LENGTH) ds.push(-WORM_TAIL_LENGTH);

        this._ringCount = ds.length;
        this._riderRing = 0;
        for (let i = 0; i < ds.length; i++) {
            if (Math.abs(ds[i]) < Math.abs(ds[this._riderRing])) {
                this._riderRing = i;
            }
        }

        const n = this._ringCount;
        this._d = new Float32Array(n);
        this._arc = new Float32Array(n);
        this._baseR = new Float32Array(n);
        this._lift = new Float32Array(n);
        this._drds = new Float32Array(n);
        this._ampLat = new Float32Array(n);
        this._ampY = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const d = ds[i];
            this._d[i] = d;
            this._arc[i] = WORM_HEAD_LEAD - d;
            this._baseR[i] = profileAt(RADIUS_KEYS, d);
            this._lift[i] = profileAt(LIFT_KEYS, d);
            this._ampLat[i] = profileAt(AMP_LAT_KEYS, d);
            this._ampY[i] = profileAt(AMP_Y_KEYS, d);
        }
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1);
            const b = Math.min(n - 1, i + 1);
            this._drds[i] =
                (this._baseR[b] - this._baseR[a]) /
                Math.max(0.001, this._arc[b] - this._arc[a]);
        }

        // ---- spine scratch, one slot per ring ------------------------------
        this._sx = new Float32Array(n);
        this._sy = new Float32Array(n);
        this._sz = new Float32Array(n);
        this._tx = new Float32Array(n);
        this._ty = new Float32Array(n);
        this._tz = new Float32Array(n);
        this._rx = new Float32Array(n);
        this._ry = new Float32Array(n);
        this._rz = new Float32Array(n);
        this._ux = new Float32Array(n);
        this._uy = new Float32Array(n);
        this._uz = new Float32Array(n);
        this._ringR = new Float32Array(n);

        // ---- rider path history --------------------------------------------
        this._hx = new Float32Array(HIST_MAX);
        this._hz = new Float32Array(HIST_MAX);
        this._hOdo = new Float32Array(HIST_MAX);
        this._hHead = 0;
        this._hCount = 0;
        this._odo = 0;
        this._seeded = false;
        this._lastX = 0;
        this._lastZ = 0;

        // ---- animation state ------------------------------------------------
        this._clock = 0;
        this._phase = 0;
        this._headBend = 0;
        this._roll = 0;
        this._raise = 0.8;
        this._mouth = 0.75;
        this._breachSmooth = 0;
        this._breachLift = 0;
        this._speed01 = 0;
        this._visible = true;

        /** Raw breach progress last frame, 0..1, zero guarded. */
        this.breach01 = 0;
        /** Mouth openness last frame, 0..1. */
        this.mouth01 = this._mouth;
        /** Spice glow driven into the throat shader uniform, 0..1. */
        this.mouthGlow = 0;
        this._tint = new Vector3(1, 1, 1);
        /** World position of the mouth lip centre. Updated per frame. */
        this.headPosition = new Vector3();
        /** Unit direction the head points. Updated per frame. */
        this.headDirection = new Vector3(0, 0, 1);
        /** World Y of the top of the back at the rider station. */
        this.riderBackY = RIDER_BACK_OFFSET;

        // ---- geometry buffers ----------------------------------------------
        const bodyVerts = n * RADIAL_V;
        const mouthVerts = MOUTH_RINGS * RADIAL_V;
        this._bodyVerts = bodyVerts;
        this._mouthVerts = mouthVerts;
        this._vertCount = bodyVerts + mouthVerts + 2 + TEETH_COUNT * TOOTH_VERTS;
        this._positions = new Float32Array(this._vertCount * 3);
        this._normals = new Float32Array(this._vertCount * 3);
        const uvs = new Float32Array(this._vertCount * 2);
        const aux = new Float32Array(this._vertCount * 2);
        const wormData = new Float32Array(this._vertCount * 4);
        this._fillStaticAttribs(uvs, aux, wormData);
        const indices = this._buildIndices();

        this.mesh = new Mesh("sandworm", scene);
        const vd = new VertexData();
        vd.positions = this._positions;
        vd.normals = this._normals;
        vd.uvs = uvs;
        vd.indices = indices;
        vd.applyToMesh(this.mesh, true);
        // Custom attributes, same upload path the character aux channel uses.
        this.mesh.setVerticesData("aux", aux, false, 2);
        this.mesh.setVerticesData("wormData", wormData, false, 4);
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.isPickable = false;
        this.mesh.freezeWorldMatrix();
        this.mesh.doNotSyncBoundingInfo = true;
        this.mesh.renderingGroupId = 1;
        this.mesh.metadata = {
            triangles: indices.length / 3,
            vertices: this._vertCount,
        };

        this.material = this._makeMaterial();
        this.mesh.material = this.material;

        /** @type {ShaderMaterial[]} */
        this._depthMats = [];
        this._prepassMat = null;

        this._camPos = new Vector3();
        this._splits = new Vector4();

        // Warm-up stand-ins, allocated once. warmUp builds a straight worm at
        // the origin so the pipeline rasterises real triangles.
        this._warmState = {
            position: new Vector3(0, 0, 0),
            velocity: new Vector3(0, 0, 0),
            facing: 0,
            speed: 0,
            speed01: 0,
            lean: 0,
            carve: 0,
            surf: 1,
            breach01: 0,
        };
        this._warmTerrain = { heightAt: () => 0 };
    }

    _makeMaterial() {
        const mat = new ShaderMaterial(
            "sandworm", this.scene, { vertex: "worm", fragment: "worm" },
            {
                attributes: ["position", "normal", "uv", "aux", "wormData"],
                uniforms: [
                    "viewProjection", "cameraPos",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "fogDensity", "fogHeightFalloff", "fogStart",
                    "aerialStrength", "ambientIntensity",
                    "wormMouthGlow", "wormTint", "wormTime",
                ],
                samplers: ["skyLUT", "cascade0", "cascade1", "cascade2"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        // The mouth throat and the teeth are seen from inside the tube.
        mat.backFaceCulling = false;
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) {
            mat.setTexture("cascade" + i, this.shadows.maps[i]);
        }
        return mat;
    }

    setVisible(v) {
        this._visible = !!v;
        this.mesh.isVisible = this._visible;
    }

    /**
     * Optional shadow casting. Call only after the CEO registers a
     * "wormDepth" vertex shader (trivial world-space projection, exact WGSL
     * in docs/company/07-worm-animation.md). Positions are already world
     * space, so the depth pass needs no skinning or displacement replay.
     * Until this is called the worm receives shadows and casts none.
     *
     * @param {number} [cascades] cascades to cast into, from the near end
     */
    registerShadowCaster(cascades) {
        this.shadows.registerCaster(
            this.mesh,
            (cascade) => {
                const mat = new ShaderMaterial(
                    "wormDepth" + cascade, this.scene,
                    { vertex: "wormDepth", fragment: "terrainDepth" },
                    {
                        attributes: ["position"],
                        uniforms: ["lightViewProjection"],
                        shaderLanguage: ShaderLanguage.WGSL,
                        defines: ["WORM_CASCADE " + cascade],
                    }
                );
                mat.backFaceCulling = false;
                this._depthMats.push(mat);
                return mat;
            },
            cascades === undefined ? 2 : cascades
        );
    }

    /**
     * Optional camera-space depth prepass entry, same registration caveat
     * as registerShadowCaster, with a "wormPrepass" vertex shader.
     *
     * @param {import("../render/depthPass.js").DepthPass} depth
     */
    registerPrepass(depth) {
        const mat = new ShaderMaterial(
            "wormPrepass", this.scene,
            { vertex: "wormPrepass", fragment: "prepass" },
            {
                attributes: ["position"],
                uniforms: ["viewProjection"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        this._prepassMat = mat;
        depth.registerCaster(this.mesh, mat);
    }

    /**
     * Advance the worm one frame and upload positions and normals.
     *
     * Call after the controller has integrated. Uniforms are pushed here too,
     * so call after the shadow refit, the same slot figure.sync occupies.
     *
     * @param {number} dt seconds
     * @param {object} controller rider state: position, velocity, facing,
     *   speed, speed01, lean, carve, surf, breach01 (optional)
     * @param {{heightAt(x:number,z:number):number}} terrain
     */
    update(dt, controller, terrain) {
        const h = dt > 0.1 ? 0.1 : dt > 0 ? dt : 0;
        this._clock += h;

        const px = controller.position.x;
        const py = controller.position.y;
        const pz = controller.position.z;
        const facing = controller.facing || 0;
        const speed = controller.speed ||
            (controller.velocity
                ? Math.hypot(controller.velocity.x, controller.velocity.z)
                : 0);
        const speed01 = clamp01(controller.speed01 || 0);
        const lean = clampRange(controller.lean || 0, -1, 1);
        const carve = clampRange(controller.carve || 0, -1, 1);
        const breachRaw = clamp01(controller.breach01 || 0);
        this.breach01 = breachRaw;
        this._speed01 = speed01;

        // ---- eased animation state -----------------------------------------
        const kBend = 1 - Math.exp(-2.2 * h);
        const bendWant = clampRange(carve * 0.5 + lean * 0.2, -0.65, 0.65);
        this._headBend += (bendWant - this._headBend) * kBend;
        this._roll += (lean * 0.22 - this._roll) * (1 - Math.exp(-4 * h));
        this._breachSmooth +=
            (breachRaw - this._breachSmooth) * (1 - Math.exp(-10 * h));
        const breachLift = Math.sin(Math.PI * clamp01(this._breachSmooth));
        this._breachLift = breachLift;
        const raiseWant = clampRange(
            0.65 + 0.35 * speed01 + 0.3 * breachLift, 0.5, 1.3
        );
        this._raise += (raiseWant - this._raise) * (1 - Math.exp(-2.5 * h));
        const mouthWant = clamp01(0.62 + 0.38 * speed01 + 0.5 * breachLift);
        this._mouth += (mouthWant - this._mouth) * (1 - Math.exp(-3 * h));
        this.mouth01 = this._mouth;

        // Swim phase travels with ground speed, with an idle breathing rate
        // so the body still moves at a standstill.
        this._phase += h * (0.9 + speed * 0.5);

        // ---- path history ----------------------------------------------------
        this._advanceHistory(px, pz, facing);

        // ---- spine -----------------------------------------------------------
        const groundRider = terrain ? terrain.heightAt(px, pz) : py;
        const airH = py - groundRider > 0 ? py - groundRider : 0;
        this._buildSpine(px, py, pz, facing, terrain, airH, breachLift);
        this._buildFrames();
        this._applyUndulation();
        this._buildFrames();

        // ---- vertices ---------------------------------------------------------
        this._writeBody();
        this._writeMouthAndTeeth();
        this.mesh.updateVerticesData("position", this._positions, false, false);
        this.mesh.updateVerticesData("normal", this._normals, false, false);

        this.headPosition.set(this._sx[0], this._sy[0], this._sz[0]);
        this.headDirection.set(this._tx[0], this._ty[0], this._tz[0]);
        const rr = this._riderRing;
        this.riderBackY = this._sy[rr] + this._ringR[rr] * this._uy[rr];

        this._pushUniforms();
    }

    _advanceHistory(px, pz, facing) {
        if (!this._seeded) {
            this._seedHistory(px, pz, facing);
            return;
        }
        const dx = px - this._lastX;
        const dz = pz - this._lastZ;
        const dist = Math.hypot(dx, dz);
        if (dist > TELEPORT_DIST) {
            this._seedHistory(px, pz, facing);
            return;
        }
        this._lastX = px;
        this._lastZ = pz;
        this._odo += dist;

        // The head sample is live, rewritten each frame. It commits once the
        // rider has travelled a full step from the previous committed sample.
        const head = this._hHead;
        this._hx[head] = px;
        this._hz[head] = pz;
        this._hOdo[head] = this._odo;
        if (this._hCount < 2) return;
        const prev = (head - 1 + HIST_MAX) % HIST_MAX;
        const pdx = px - this._hx[prev];
        const pdz = pz - this._hz[prev];
        if (pdx * pdx + pdz * pdz >= HIST_STEP * HIST_STEP) {
            this._hHead = (head + 1) % HIST_MAX;
            if (this._hCount < HIST_MAX) this._hCount++;
            const n = this._hHead;
            this._hx[n] = px;
            this._hz[n] = pz;
            this._hOdo[n] = this._odo;
        }
    }

    /** Straight history behind the rider. Spawn, teleport and warm-up path. */
    _seedHistory(px, pz, facing) {
        const fx = Math.sin(facing);
        const fz = Math.cos(facing);
        this._odo = 0;
        this._hHead = 0;
        const count = Math.min(
            HIST_MAX, Math.ceil((WORM_TAIL_LENGTH + 4) / HIST_STEP) + 1
        );
        this._hCount = count;
        for (let j = 0; j < count; j++) {
            const idx = (0 - j + HIST_MAX) % HIST_MAX;
            this._hx[idx] = px - fx * j * HIST_STEP;
            this._hz[idx] = pz - fz * j * HIST_STEP;
            this._hOdo[idx] = -j * HIST_STEP;
        }
        this._lastX = px;
        this._lastZ = pz;
        this._seeded = true;
    }

    /**
     * Base spine positions, before undulation. Ahead stations integrate
     * forward from the rider with a carve bend. Behind stations sample the
     * path history by odometer distance.
     */
    _buildSpine(px, py, pz, facing, terrain, airH, breachLift) {
        const rr = this._riderRing;
        this._sx[rr] = px;
        this._sy[rr] = py;
        this._sz[rr] = pz;

        // Ahead: walk from the rider ring toward the mouth.
        let x = px;
        let z = pz;
        for (let i = rr - 1; i >= 0; i--) {
            const step = this._d[i] - this._d[i + 1];
            const midD = (this._d[i] + this._d[i + 1]) * 0.5;
            const bendT = smoothstep01(midD / WORM_HEAD_LEAD);
            const heading = facing + this._headBend * bendT;
            x += Math.sin(heading) * step;
            z += Math.cos(heading) * step;
            this._sx[i] = x;
            this._sz[i] = z;
            this._sy[i] = this._spineY(i, x, z, terrain, airH, breachLift);
        }

        // Behind: history lookup by distance behind the rider.
        for (let i = rr + 1; i < this._ringCount; i++) {
            const s = -this._d[i];
            this._sampleHistory(s, facing);
            const hx = this._sampleX;
            const hz = this._sampleZ;
            this._sx[i] = hx;
            this._sz[i] = hz;
            this._sy[i] = this._spineY(i, hx, hz, terrain, airH, breachLift);
        }
        this._sy[rr] = py;
    }

    _spineY(i, x, z, terrain, airH, breachLift) {
        const d = this._d[i];
        const ground = terrain ? terrain.heightAt(x, z) : 0;
        const lift = this._lift[i] * this._raise;
        // Airborne follow: full at the rider, fading toward head and tail so
        // the breach reads as an arc with the tail still planted in the sand.
        const fall = d >= 0
            ? Math.exp(-(d / 18) * (d / 18))
            : Math.exp(-(d / 20) * (d / 20));
        // Extra front lift at breach peak, head leading the arc.
        const arcD = (d - 5) / 13;
        const arc = breachLift * 2.2 * Math.exp(-arcD * arcD);
        return ground + lift + airH * fall + arc;
    }

    /** History point s metres behind the rider, into _sampleX and _sampleZ. */
    _sampleHistory(s, facing) {
        const target = this._odo - s;
        let ax = this._hx[this._hHead];
        let az = this._hz[this._hHead];
        let aOdo = this._hOdo[this._hHead];
        for (let j = 1; j < this._hCount; j++) {
            const idx = (this._hHead - j + HIST_MAX) % HIST_MAX;
            const bx = this._hx[idx];
            const bz = this._hz[idx];
            const bOdo = this._hOdo[idx];
            if (bOdo <= target) {
                const span = aOdo - bOdo;
                const t = span > 0.0001 ? (aOdo - target) / span : 0;
                this._sampleX = ax + (bx - ax) * t;
                this._sampleZ = az + (bz - az) * t;
                return;
            }
            ax = bx;
            az = bz;
            aOdo = bOdo;
        }
        // Past the oldest sample: extend straight back along the facing.
        const beyond = aOdo - target;
        this._sampleX = ax - Math.sin(facing) * beyond;
        this._sampleZ = az - Math.cos(facing) * beyond;
    }

    /** Tangent (headward), right and up per ring, with carve roll applied. */
    _buildFrames() {
        const n = this._ringCount;
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1);
            const b = Math.min(n - 1, i + 1);
            let tx = this._sx[a] - this._sx[b];
            let ty = this._sy[a] - this._sy[b];
            let tz = this._sz[a] - this._sz[b];
            let len = Math.hypot(tx, ty, tz);
            if (len < 0.0001) {
                tx = 0; ty = 0; tz = 1; len = 1;
            }
            tx /= len; ty /= len; tz /= len;
            this._tx[i] = tx;
            this._ty[i] = ty;
            this._tz[i] = tz;

            // Right = up cross tangent. Degenerate only if the spine points
            // straight up, which the lift profile prevents.
            let rx = tz;
            let rz = -tx;
            len = Math.hypot(rx, rz);
            if (len < 0.0001) {
                rx = 1; rz = 0; len = 1;
            }
            rx /= len; rz /= len;
            // Up = tangent cross right.
            let ux = ty * rz - tz * 0;
            let uy = tz * rx - tx * rz;
            let uz = tx * 0 - ty * rx;
            len = Math.hypot(ux, uy, uz) || 1;
            ux /= len; uy /= len; uz /= len;

            // Roll into the carve, strongest at the head, zero at the tail.
            const rollW = clamp01(1 - Math.max(0, -this._d[i]) / 20);
            const roll = this._roll * rollW;
            const cr = Math.cos(roll);
            const sr = Math.sin(roll);
            this._rx[i] = rx * cr + ux * sr;
            this._ry[i] = 0 * cr + uy * sr;
            this._rz[i] = rz * cr + uz * sr;
            this._ux[i] = ux * cr - rx * sr;
            this._uy[i] = uy * cr;
            this._uz[i] = uz * cr - rz * sr;
        }
    }

    /** Travelling swim wave, lateral plus vertical, still at the rider. */
    _applyUndulation() {
        for (let i = 0; i < this._ringCount; i++) {
            const wave = this._arc[i] * 0.42 - this._phase;
            const lat = Math.sin(wave) * this._ampLat[i];
            const bob = Math.sin(wave + 1.3) * this._ampY[i];
            this._sx[i] += this._rx[i] * lat;
            this._sz[i] += this._rz[i] * lat;
            this._sy[i] += bob;
        }
    }

    _writeBody() {
        const pos = this._positions;
        const nor = this._normals;
        const mouthScale = 0.8 + 0.35 * this._mouth;
        for (let i = 0; i < this._ringCount; i++) {
            // Ring segment banding plus a peristaltic pulse. The pulse fades
            // at the rider station so the standing platform holds still.
            const env = clamp01(Math.abs(this._d[i]) / 3);
            const band = 1 +
                0.04 * Math.sin(this._arc[i] * 4.65) +
                0.03 * env * Math.sin(this._arc[i] * 4.2 - this._phase * 2.2);
            let r = this._baseR[i] * band;
            if (i === 0) r = this._baseR[i] * mouthScale;
            if (i === this._riderRing) r = RIDER_BACK_OFFSET;
            this._ringR[i] = r;

            const cx = this._sx[i];
            const cy = this._sy[i];
            const cz = this._sz[i];
            const rx = this._rx[i], ry = this._ry[i], rz = this._rz[i];
            const ux = this._ux[i], uy = this._uy[i], uz = this._uz[i];
            const tx = this._tx[i], ty = this._ty[i], tz = this._tz[i];
            const slope = this._drds[i];

            for (let j = 0; j < RADIAL_V; j++) {
                const a = (j / RADIAL) * Math.PI * 2;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                const dx = rx * ca + ux * sa;
                const dy = ry * ca + uy * sa;
                const dz = rz * ca + uz * sa;
                const o = (i * RADIAL_V + j) * 3;
                pos[o] = cx + dx * r;
                pos[o + 1] = cy + dy * r;
                pos[o + 2] = cz + dz * r;
                let nx = dx + tx * slope;
                let ny = dy + ty * slope;
                let nz = dz + tz * slope;
                const nl = Math.hypot(nx, ny, nz) || 1;
                nor[o] = nx / nl;
                nor[o + 1] = ny / nl;
                nor[o + 2] = nz / nl;
            }
        }
        // Tail cap centre.
        const last = this._ringCount - 1;
        const o = (this._bodyVerts + this._mouthVerts + 1) * 3;
        pos[o] = this._sx[last] - this._tx[last] * 0.25;
        pos[o + 1] = this._sy[last] - this._ty[last] * 0.25;
        pos[o + 2] = this._sz[last] - this._tz[last] * 0.25;
        nor[o] = -this._tx[last];
        nor[o + 1] = -this._ty[last];
        nor[o + 2] = -this._tz[last];
    }

    _writeMouthAndTeeth() {
        const pos = this._positions;
        const nor = this._normals;
        const cx = this._sx[0], cy = this._sy[0], cz = this._sz[0];
        const tx = this._tx[0], ty = this._ty[0], tz = this._tz[0];
        const rx = this._rx[0], ry = this._ry[0], rz = this._rz[0];
        const ux = this._ux[0], uy = this._uy[0], uz = this._uz[0];
        const lipR = this._ringR[0];
        const depthScale = 0.85 + 0.3 * this._mouth;

        // Throat rings fold back inside the head.
        for (let m = 0; m < MOUTH_RINGS; m++) {
            const depth = MOUTH_DEPTH[m] * depthScale;
            const r = lipR * MOUTH_SCALE[m];
            const mx = cx - tx * depth;
            const my = cy - ty * depth;
            const mz = cz - tz * depth;
            for (let j = 0; j < RADIAL_V; j++) {
                const a = (j / RADIAL) * Math.PI * 2;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                const dx = rx * ca + ux * sa;
                const dy = ry * ca + uy * sa;
                const dz = rz * ca + uz * sa;
                const o = (this._bodyVerts + m * RADIAL_V + j) * 3;
                pos[o] = mx + dx * r;
                pos[o + 1] = my + dy * r;
                pos[o + 2] = mz + dz * r;
                // Interior normal: toward the axis and toward the opening.
                let nx = -dx * 0.85 + tx * 0.5;
                let ny = -dy * 0.85 + ty * 0.5;
                let nz = -dz * 0.85 + tz * 0.5;
                const nl = Math.hypot(nx, ny, nz) || 1;
                nor[o] = nx / nl;
                nor[o + 1] = ny / nl;
                nor[o + 2] = nz / nl;
            }
        }
        // Throat floor centre.
        const floorDepth = (MOUTH_DEPTH[MOUTH_RINGS - 1] + 0.6) * depthScale;
        let o = (this._bodyVerts + this._mouthVerts) * 3;
        pos[o] = cx - tx * floorDepth;
        pos[o + 1] = cy - ty * floorDepth;
        pos[o + 2] = cz - tz * floorDepth;
        nor[o] = tx;
        nor[o + 1] = ty;
        nor[o + 2] = tz;

        // Teeth: cones seated on the throat wall, tips angled inward and
        // toward the throat, the classic one way arrangement.
        let vert = this._bodyVerts + this._mouthVerts + 2;
        const lenScale = 0.8 + 0.35 * this._mouth;
        for (let row = 0; row < TEETH_ROWS.length; row++) {
            const spec = TEETH_ROWS[row];
            const depth = spec.depth * depthScale;
            const seatR = lipR * spec.seat;
            const mx = cx - tx * depth;
            const my = cy - ty * depth;
            const mz = cz - tz * depth;
            for (let k = 0; k < spec.count; k++) {
                const a = ((k + row * 0.5) / spec.count) * Math.PI * 2;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                const dx = rx * ca + ux * sa;
                const dy = ry * ca + uy * sa;
                const dz = rz * ca + uz * sa;
                const bx = mx + dx * seatR;
                const by = my + dy * seatR;
                const bz = mz + dz * seatR;
                // Tooth axis: inward plus toward the throat.
                let ax = -dx * 0.78 - tx * 0.62;
                let ay = -dy * 0.78 - ty * 0.62;
                let az = -dz * 0.78 - tz * 0.62;
                const al = Math.hypot(ax, ay, az) || 1;
                ax /= al; ay /= al; az /= al;
                const len = spec.len * lenScale;
                const tipX = bx + ax * len;
                const tipY = by + ay * len;
                const tipZ = bz + az * len;
                // Base plane basis. e1 runs around the mouth, e2 completes it.
                let e1x = ty * dz - tz * dy;
                let e1y = tz * dx - tx * dz;
                let e1z = tx * dy - ty * dx;
                const e1l = Math.hypot(e1x, e1y, e1z) || 1;
                e1x /= e1l; e1y /= e1l; e1z /= e1l;
                const e2x = ay * e1z - az * e1y;
                const e2y = az * e1x - ax * e1z;
                const e2z = ax * e1y - ay * e1x;
                const br = spec.baseR;
                // Four base corners, diamond layout, into scratch slots.
                for (let c = 0; c < 4; c++) {
                    const s1 = c === 0 || c === 3 ? 1 : -1;
                    const s2 = c === 0 || c === 1 ? 1 : -1;
                    this._toothBase[c * 3] = bx + (e1x * s1 + e2x * s2) * br;
                    this._toothBase[c * 3 + 1] = by + (e1y * s1 + e2y * s2) * br;
                    this._toothBase[c * 3 + 2] = bz + (e1z * s1 + e2z * s2) * br;
                }
                const midX = bx + ax * len * 0.33;
                const midY = by + ay * len * 0.33;
                const midZ = bz + az * len * 0.33;
                for (let c = 0; c < 4; c++) {
                    const c2 = (c + 1) % 4;
                    const b0 = c * 3;
                    const b1 = c2 * 3;
                    const p0x = this._toothBase[b0];
                    const p0y = this._toothBase[b0 + 1];
                    const p0z = this._toothBase[b0 + 2];
                    const p1x = this._toothBase[b1];
                    const p1y = this._toothBase[b1 + 1];
                    const p1z = this._toothBase[b1 + 2];
                    // Face normal from tip, base0, base1, flipped outward.
                    const uxv = p0x - tipX, uyv = p0y - tipY, uzv = p0z - tipZ;
                    const vxv = p1x - tipX, vyv = p1y - tipY, vzv = p1z - tipZ;
                    let nx = uyv * vzv - uzv * vyv;
                    let ny = uzv * vxv - uxv * vzv;
                    let nz = uxv * vyv - uyv * vxv;
                    const fcx = (tipX + p0x + p1x) / 3 - midX;
                    const fcy = (tipY + p0y + p1y) / 3 - midY;
                    const fcz = (tipZ + p0z + p1z) / 3 - midZ;
                    if (nx * fcx + ny * fcy + nz * fcz < 0) {
                        nx = -nx; ny = -ny; nz = -nz;
                    }
                    const nl = Math.hypot(nx, ny, nz) || 1;
                    nx /= nl; ny /= nl; nz /= nl;
                    o = vert * 3;
                    pos[o] = tipX; pos[o + 1] = tipY; pos[o + 2] = tipZ;
                    pos[o + 3] = p0x; pos[o + 4] = p0y; pos[o + 5] = p0z;
                    pos[o + 6] = p1x; pos[o + 7] = p1y; pos[o + 8] = p1z;
                    for (let q = 0; q < 3; q++) {
                        nor[o + q * 3] = nx;
                        nor[o + q * 3 + 1] = ny;
                        nor[o + q * 3 + 2] = nz;
                    }
                    vert += 3;
                }
            }
        }
    }

    /**
     * Static attributes in the Employee 6 shader layout. Ring pitch 1.35 m
     * matches the fragment banding. Angle 0 is the top of the back, growing
     * toward the right flank. Our ring angle a starts at the right flank, so
     * the shader angle is PI/2 - a.
     */
    _fillStaticAttribs(uvs, aux, wormData) {
        const totalArc = WORM_HEAD_LEAD + WORM_TAIL_LENGTH;
        const pitch = 1.35;
        for (let i = 0; i < this._ringCount; i++) {
            const arc = this._arc[i];
            const phase = (arc / pitch) % 1;
            const grooveAo = 0.8 + 0.2 * Math.pow(phase, 0.6);
            const matId = i <= 1 ? 1 : 0;
            for (let j = 0; j < RADIAL_V; j++) {
                const v = i * RADIAL_V + j;
                const a = (j / RADIAL) * Math.PI * 2;
                const topness = Math.sin(a) * 0.5 + 0.5;
                uvs[v * 2] = arc / pitch;
                uvs[v * 2 + 1] = j / RADIAL - 0.25;
                aux[v * 2] = matId;
                aux[v * 2 + 1] = matId === 1
                    ? 0.95
                    : grooveAo * (0.74 + 0.26 * topness);
                wormData[v * 4] = arc / totalArc;
                wormData[v * 4 + 1] = arc;
                wormData[v * 4 + 2] = Math.PI / 2 - a;
                wormData[v * 4 + 3] = this._baseR[i];
            }
        }
        const throatAo = [0.72, 0.58, 0.46, 0.36, 0.19];
        for (let m = 0; m < MOUTH_RINGS; m++) {
            for (let j = 0; j < RADIAL_V; j++) {
                const v = this._bodyVerts + m * RADIAL_V + j;
                const a = (j / RADIAL) * Math.PI * 2;
                uvs[v * 2] = -MOUTH_DEPTH[m] / pitch;
                uvs[v * 2 + 1] = j / RADIAL - 0.25;
                aux[v * 2] = m === 0 ? 1 : 2;
                aux[v * 2 + 1] = throatAo[m];
                wormData[v * 4] = 0;
                wormData[v * 4 + 1] = -MOUTH_DEPTH[m];
                wormData[v * 4 + 2] = Math.PI / 2 - a;
                wormData[v * 4 + 3] = this._baseR[0] * MOUTH_SCALE[m];
            }
        }
        let v = this._bodyVerts + this._mouthVerts;
        // Throat floor centre.
        uvs[v * 2] = -(MOUTH_DEPTH[MOUTH_RINGS - 1] + 0.6) / pitch;
        uvs[v * 2 + 1] = 0.5;
        aux[v * 2] = 2;
        aux[v * 2 + 1] = 0.06;
        wormData[v * 4] = 0;
        wormData[v * 4 + 1] = -(MOUTH_DEPTH[MOUTH_RINGS - 1] + 0.6);
        wormData[v * 4 + 2] = 0;
        wormData[v * 4 + 3] = 0;
        v++;
        // Tail cap centre.
        uvs[v * 2] = totalArc / pitch;
        uvs[v * 2 + 1] = 0.5;
        aux[v * 2] = 0;
        aux[v * 2 + 1] = 0.7;
        wormData[v * 4] = 1;
        wormData[v * 4 + 1] = totalArc;
        wormData[v * 4 + 2] = 0;
        wormData[v * 4 + 3] = 0;
        v++;
        for (let row = 0; row < TEETH_ROWS.length; row++) {
            const spec = TEETH_ROWS[row];
            for (let k = 0; k < spec.count; k++) {
                const a = ((k + row * 0.5) / spec.count) * Math.PI * 2;
                for (let q = 0; q < TOOTH_VERTS; q++) {
                    uvs[v * 2] = -spec.depth / pitch;
                    uvs[v * 2 + 1] = a / (Math.PI * 2) - 0.25;
                    aux[v * 2] = 3;
                    // Tip vertices first in each face triple: pale tip,
                    // dark root, the occlusion ramp the shader expects.
                    aux[v * 2 + 1] = q % 3 === 0 ? 0.95 : 0.45;
                    wormData[v * 4] = 0;
                    wormData[v * 4 + 1] = -spec.depth;
                    wormData[v * 4 + 2] = Math.PI / 2 - a;
                    wormData[v * 4 + 3] = this._baseR[0] * spec.seat;
                    v++;
                }
            }
        }
        // Tooth base scratch, allocated with the other buffers.
        this._toothBase = new Float32Array(12);
        this._sampleX = 0;
        this._sampleZ = 0;
    }

    _buildIndices() {
        const bodyTris = (this._ringCount - 1) * RADIAL * 2;
        const mouthTris = (MOUTH_RINGS - 1) * RADIAL * 2;
        const fanTris = RADIAL * 2;
        const teethTris = TEETH_COUNT * 4;
        const idx = new Uint32Array(
            (bodyTris + mouthTris + fanTris + teethTris) * 3
        );
        let ii = 0;
        for (let i = 0; i < this._ringCount - 1; i++) {
            for (let j = 0; j < RADIAL; j++) {
                const a = i * RADIAL_V + j;
                const b = a + RADIAL_V;
                idx[ii++] = a; idx[ii++] = b; idx[ii++] = b + 1;
                idx[ii++] = a; idx[ii++] = b + 1; idx[ii++] = a + 1;
            }
        }
        const mouthBase = this._bodyVerts;
        for (let m = 0; m < MOUTH_RINGS - 1; m++) {
            for (let j = 0; j < RADIAL; j++) {
                const a = mouthBase + m * RADIAL_V + j;
                const b = a + RADIAL_V;
                idx[ii++] = a; idx[ii++] = b + 1; idx[ii++] = b;
                idx[ii++] = a; idx[ii++] = a + 1; idx[ii++] = b + 1;
            }
        }
        // Throat floor fan.
        const floorCentre = this._bodyVerts + this._mouthVerts;
        const floorRing = mouthBase + (MOUTH_RINGS - 1) * RADIAL_V;
        for (let j = 0; j < RADIAL; j++) {
            idx[ii++] = floorCentre;
            idx[ii++] = floorRing + j + 1;
            idx[ii++] = floorRing + j;
        }
        // Tail cap fan.
        const tailCentre = floorCentre + 1;
        const tailRing = (this._ringCount - 1) * RADIAL_V;
        for (let j = 0; j < RADIAL; j++) {
            idx[ii++] = tailCentre;
            idx[ii++] = tailRing + j;
            idx[ii++] = tailRing + j + 1;
        }
        // Teeth, sequential triples.
        let vert = tailCentre + 1;
        for (let t = 0; t < TEETH_COUNT * 4; t++) {
            idx[ii++] = vert;
            idx[ii++] = vert + 1;
            idx[ii++] = vert + 2;
            vert += 3;
        }
        return idx;
    }

    _pushUniforms() {
        const m = this.material;
        const sky = this.sky;
        const sh = this.shadows;
        const cam = this.scene.activeCamera;
        if (cam) this._camPos.copyFrom(cam.position);

        m.setVector3("cameraPos", this._camPos);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);

        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        this._splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector4("cascadeSplits", this._splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.5);
        m.setFloat("shadowBias", 0.02);

        m.setFloat("fogDensity", S.fogDensity);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("ambientIntensity", S.ambientIntensity);

        // Spice glow in the throat: a faint base shimmer, full at breach peak.
        this.mouthGlow = clamp01(0.12 + 0.88 * this._breachLift);
        m.setFloat("wormMouthGlow", this.mouthGlow);
        m.setVector3("wormTint", this._tint);
        m.setFloat("wormTime", this._clock);
    }

    /**
     * Compile the pipeline behind the loading screen. Builds a straight worm
     * at the origin first, so warm-up frames rasterise real triangles, then
     * clears the seed so the first real update reseeds history at spawn.
     *
     * @returns {Promise<void>}
     */
    async warmUp() {
        this.update(0, this._warmState, this._warmTerrain);
        this.mesh.isVisible = this._visible;
        await whenReady(this.material, "worm material", [this.mesh, false]);
        for (let i = 0; i < this._depthMats.length; i++) {
            await whenReady(this._depthMats[i], this._depthMats[i].name, [this.mesh, false]);
        }
        if (this._prepassMat) {
            await whenReady(this._prepassMat, "worm prepass", [this.mesh, false]);
        }
        this._seeded = false;
    }

    dispose() {
        this.mesh.dispose();
        this.material.dispose();
        for (let i = 0; i < this._depthMats.length; i++) {
            this._depthMats[i].dispose();
        }
        if (this._prepassMat) this._prepassMat.dispose();
    }
}

// ------------------------------------------------------------------ helpers

/** Smoothstep interpolation across descending [d, value] profile keys. */
function profileAt(keys, d) {
    if (d >= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
        if (d >= keys[i][0]) {
            const d0 = keys[i - 1][0];
            const d1 = keys[i][0];
            const t = smoothstep01((d0 - d) / (d0 - d1));
            return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * t;
        }
    }
    return keys[keys.length - 1][1];
}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampRange(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep01(t) {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
}
