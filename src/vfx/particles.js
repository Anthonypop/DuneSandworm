/**
 * Sand spray: a pooled, CPU-simulated, GPU-billboarded particle system.
 *
 * One system serves every source of airborne sand in the game: the worm
 * plume, rider footfalls, and the sand and spice abilities. That is
 * deliberate. A separate emitter per effect means separate pipelines,
 * separate warm-up, separate sorting, and five slightly different ideas
 * about what lit sand dust looks like. There is one pipeline here and one
 * lighting model.
 *
 * Three populations share the pool. Kind 0 is fine dust: pale, soft edged,
 * slow to fall, carried by the wind, and long lived, so the plume hangs
 * behind the worm as a drifting curtain. Kind 1 is coarse grains: darker,
 * harder edged, ballistic, and quick to land. Callers pick the kind per
 * emission and pass their own drag when the throw matters. Kind 2 is the
 * airborne dust mote: a tiny ambient speck drifting near the camera,
 * managed inside update from a reserved slice of the pool, so the desert
 * air itself carries visible grain when the rider looks toward the sun.
 *
 * Simulation is on the CPU because the particle count is modest and the
 * alternative, a compute pass plus indirect draw, costs more in dispatch
 * overhead than the whole simulation costs to run. What is on the GPU is
 * the expansion: the mesh is a static grid of quads whose only vertex
 * attribute is a particle index and a corner, and the vertex shader
 * fetches the particle state out of a small data texture. So the CPU
 * writes eight floats per live particle per frame and nothing else
 * crosses the bus.
 *
 * Allocation: none per frame. Everything is a typed array sized at
 * construction, and dead particles are recycled through a free ring
 * rather than compacted.
 */

import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";

/**
 * Pool size. A hard cap, not a target. An emission is simply dropped when
 * the pool is exhausted.
 *
 * Sized for the worm plume, which is the heaviest consumer by an order of
 * magnitude and which needs sheer count more than it needs anything else.
 * Dust lives about half again as long as the old snow powder did, so the
 * hanging curtain holds more live grains at any moment, and the abilities
 * still have to fit alongside. 8192 gives that headroom.
 *
 * The cost of the headroom is one pass over the array per frame, 8192
 * iterations of a dozen flops, which does not register, plus 256 KB of
 * data texture.
 */
const CAPACITY = 8192;

/**
 * Reserved tail of the pool for ambient dust motes. Emission from callers
 * scans only the slots before this slice, so a heavy ability burst can
 * never starve the motes, and the motes can never eat plume headroom
 * beyond this fixed count. 384 slots is under five percent of the pool.
 * The live mote target scales with the quality preset in update.
 */
const MOTE_CAPACITY = 384;
const EMIT_CAPACITY = CAPACITY - MOTE_CAPACITY;
/** Motes respawn at most this many per frame, spreading terrain lookups. */
const MOTE_RESPAWN_BUDGET = 32;
/** Motes live inside this radius of the camera, in metres. */
const MOTE_RANGE = 34;

/**
 * Fall behaviour per population.
 *
 * Fine dust has so much drag for its mass that it settles slowly and
 * hangs in the air. A reduced effective gravity plus a low terminal
 * speed gives that float without a separate buoyancy term. Coarse grains
 * fall under full gravity toward a faster terminal speed, so a thrown
 * grain keeps its arc and lands like grit.
 */
const TERMINAL_DUST = 0.5;
const TERMINAL_GRAIN = 2.6;
const TERMINAL_MOTE = 0.04;
const GRAVITY_DUST = 2.6;
const GRAVITY_GRAIN = 9.81;
const GRAVITY_MOTE = 0.12;

/**
 * Emission scaling applied inside emit, so every caller gets the sand
 * feel without retuning its own numbers. Dust lives longer and starts
 * bigger, which is what makes the plume read as a dense hanging curtain.
 * Grains gain a little size and life so the ballistic spray stays legible
 * at worm speed.
 */
const LIFE_SCALE_DUST = 1.45;
const LIFE_SCALE_GRAIN = 1.1;
const SIZE_SCALE_DUST = 1.25;
const SIZE_SCALE_GRAIN = 1.15;

const _right = new Vector3();
const _up = new Vector3();
const _splits = new Vector4();

export class SprayField {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     */
    constructor(scene, terrain, sky, shadows) {
        this.scene = scene;
        this.terrain = terrain;
        this.sky = sky;
        this.shadows = shadows;

        this.pos = new Float32Array(CAPACITY * 3);
        this.vel = new Float32Array(CAPACITY * 3);
        this.age = new Float32Array(CAPACITY);
        this.life = new Float32Array(CAPACITY);
        this.size = new Float32Array(CAPACITY);
        this.seed = new Float32Array(CAPACITY);
        /** 0 = fine dust, 1 = coarse grain, 2 = ambient mote. */
        this.kind = new Float32Array(CAPACITY);
        /**
         * Linear drag coefficient, 1/s. Separate from `kind` on purpose.
         *
         * A plume has to look like dust, soft edged and translucent, and
         * fly like thrown sand, because it is a mass of grains launched
         * off the worm at metres a second rather than dust drifting down.
         * With drag welded to appearance, asking for the look costs so
         * much drag that the grain stops dead inside the plume that threw
         * it.
         */
        this.drag = new Float32Array(CAPACITY);
        /** Index of the next slot to try. Wraps; a live slot is skipped. */
        this._next = 0;
        this.liveCount = 0;

        // Texture rows: 0 = (x, y, z, size), 1 = (age01, seed, kind, alpha).
        this._texData = new Float32Array(CAPACITY * 2 * 4);
        this.dataTex = RawTexture.CreateRGBATexture(
            this._texData, CAPACITY, 2, scene,
            false, false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE,
            Constants.TEXTURETYPE_FLOAT
        );
        this.dataTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.dataTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;

        this.mesh = buildQuadMesh(scene);
        this.material = this._makeMaterial();
        this.mesh.material = this.material;
        // After the opaque pass: these are alpha-blended and write no depth.
        this.mesh.renderingGroupId = 2;

        this._camPos = new Vector3();
        this._t = 0;
        this._motesSeeded = false;
    }

    _makeMaterial() {
        const mat = new ShaderMaterial(
            "spray", this.scene, { vertex: "spray", fragment: "spray" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection", "cameraPos", "camRight", "camUp",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity", "glintIntensity",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["sprayTex", "skyLUT", "cascade0", "cascade1", "cascade2"],
                shaderLanguage: ShaderLanguage.WGSL,
                needAlphaBlending: true,
            }
        );
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        mat.alphaMode = Constants.ALPHA_COMBINE;
        // ShaderMaterial decides blending from `alpha` and its option flag; this
        // makes it unambiguous whichever version is underneath.
        mat.needAlphaBlending = () => true;
        mat.setTexture("sprayTex", this.dataTex);
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) {
            mat.setTexture("cascade" + i, this.shadows.maps[i]);
        }
        return mat;
    }

    /**
     * Emit one grain. Everything is world space.
     *
     * @param {number} x @param {number} y @param {number} z
     * @param {number} vx @param {number} vy @param {number} vz
     * @param {number} size metres, radius
     * @param {number} life seconds
     * @param {number} kind 0 dust, 1 grain, appearance and fall behaviour
     * @param {number} [drag] 1/s. Defaults to the settle-in-place value
     *   for the kind; pass something near 1 for anything thrown.
     */
    emit(x, y, z, vx, vy, vz, size, life, kind, drag) {
        // Find a free slot. Bounded scan over the emission slice of the
        // pool: the tail stays reserved for ambient motes. When every
        // emission slot is live the grain is simply dropped, which at
        // these counts never happens and is the right failure anyway.
        // A hitch is worse than a missing grain.
        let i = this._next;
        for (let n = 0; n < EMIT_CAPACITY; n++) {
            if (this.age[i] >= this.life[i]) break;
            i = (i + 1) % EMIT_CAPACITY;
            if (n === EMIT_CAPACITY - 1) return;
        }
        this._next = (i + 1) % EMIT_CAPACITY;

        const grain = kind > 0.5 && kind < 1.5;
        const mote = kind > 1.5;
        const o = i * 3;
        this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
        this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
        this.age[i] = 0;
        this.life[i] = life * (mote ? 1 : grain ? LIFE_SCALE_GRAIN : LIFE_SCALE_DUST);
        this.size[i] = size * (mote ? 1 : grain ? SIZE_SCALE_GRAIN : SIZE_SCALE_DUST);
        this.kind[i] = kind;
        this.drag[i] = drag === undefined ? (mote ? 1.6 : grain ? 0.85 : 3.6) : drag;
        this.seed[i] = (i * 0.618033 + x * 0.137 + z * 0.311) % 1;
    }

    /**
     * The breach plume: one dense burst where the worm leaves or re-enters
     * the sand. Additive API, the emit signature above stays as it was.
     *
     * Three layers leave the ring around the body. A curtain of big dust
     * puffs gives the plume its mass and catches the sun. Ballistic grains
     * give it reach and silhouette. Fine hanging dust stays behind as the
     * curtain the worm punched through. Count scales with the wake spray
     * quality setting and clamps hard, so the burst stays bounded on
     * every preset: about 176 grains on Medium at launch, 240 on landing,
     * on top of the trench spray the contact system already throws.
     *
     * @param {number} x @param {number} y @param {number} z
     *   Centre of the burst, world space, at sand level.
     * @param {number} vx @param {number} vz Worm horizontal velocity.
     * @param {number} [strength] 0..1.5, from breach speed or fall height.
     * @param {boolean} [launch] True leaving the sand: narrower ring,
     *   taller sheet. False landing: wider ring, lower radial throw.
     */
    breachBurst(x, y, z, vx, vz, strength = 1, launch = false) {
        const s = Math.min(1.5, Math.max(0, strength));
        if (s <= 0) return;
        const quality = Math.min(1.3, Math.max(0.3, S.wakeSpray));
        const base = launch ? 220 : 300;
        const count = Math.min(420, Math.round(base * quality * s));
        const speed = Math.hypot(vx, vz);
        const fx = speed > 0.5 ? vx / speed : 0;
        const fz = speed > 0.5 ? vz / speed : 1;
        const ringMin = launch ? 0.8 : 1.2;
        const ringSpan = launch ? 2.4 : 3.6;

        for (let k = 0; k < count; k++) {
            const ang = Math.random() * Math.PI * 2;
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const ring = ringMin + Math.random() * ringSpan;
            const px = x + ca * ring;
            const pz = z + sa * ring;
            const py = y + 0.1 + Math.random() * (launch ? 1.5 : 0.7);
            const layer = k / count;
            // A share of the throw fans backward, against travel, the way
            // displaced sand sheets off a body moving through it.
            const back = Math.random() * (launch ? 1.2 : 2.2);

            if (layer < 0.5) {
                // Curtain dust: the mass of the plume.
                const out = 1.0 + Math.random() * 2.5;
                this.emit(
                    px, py, pz,
                    ca * out - fx * back + vx * 0.35,
                    (launch ? 3.5 : 2.0) + Math.random() * 3.5,
                    sa * out - fz * back + vz * 0.35,
                    0.14 + Math.random() * 0.20,
                    0.8 + Math.random() * 0.9,
                    0, 2.2
                );
            } else if (layer < 0.82) {
                // Ballistic grains: reach and silhouette.
                const out = 3.0 + Math.random() * 5.0;
                this.emit(
                    px, py, pz,
                    ca * out - fx * back * 1.4 + vx * 0.25,
                    3.0 + Math.random() * 5.0,
                    sa * out - fz * back * 1.4 + vz * 0.25,
                    0.030 + Math.random() * 0.045,
                    0.9 + Math.random() * 0.9,
                    1, 0.8
                );
            } else {
                // Hanging fine dust: the curtain left behind.
                const out = 0.5 + Math.random() * 1.3;
                this.emit(
                    px, py + Math.random() * 0.8, pz,
                    ca * out + vx * 0.18,
                    0.8 + Math.random() * 1.4,
                    sa * out + vz * 0.18,
                    0.06 + Math.random() * 0.08,
                    2.2 + Math.random() * 2.0,
                    0, 3.8
                );
            }
        }
    }

    /**
     * Keep the ambient mote slice populated around the camera.
     *
     * Motes spawn in a disc around the camera, low over the sand, drift
     * with the wind, and recycle when they die or fall behind the moving
     * rider. The target count follows the quality preset. Respawn work
     * per frame clamps to a small budget, so the first fill spreads over
     * a few frames and terrain lookups stay bounded while riding.
     */
    _updateMotes(dt, cameraPos) {
        if (dt <= 0 && this._motesSeeded) return;
        this._motesSeeded = true;
        const target =
            S.preset === "low" ? 96 :
            S.preset === "high" ? MOTE_CAPACITY : 224;
        let budget = MOTE_RESPAWN_BUDGET;
        const range2 = MOTE_RANGE * MOTE_RANGE;

        for (let m = 0; m < MOTE_CAPACITY; m++) {
            const i = EMIT_CAPACITY + m;
            const o = i * 3;
            if (m >= target) {
                this.age[i] = this.life[i];
                continue;
            }
            const dx = this.pos[o] - cameraPos.x;
            const dz = this.pos[o + 2] - cameraPos.z;
            const alive = this.age[i] < this.life[i];
            if (alive && dx * dx + dz * dz <= range2) continue;
            if (budget <= 0) {
                // Out of budget: park the slot dead until a later frame.
                this.age[i] = this.life[i];
                continue;
            }
            budget--;
            const ang = Math.random() * Math.PI * 2;
            const rad = 3 + Math.sqrt(Math.random()) * (MOTE_RANGE - 6);
            const px = cameraPos.x + Math.cos(ang) * rad;
            const pz = cameraPos.z + Math.sin(ang) * rad;
            const ground = this.terrain.heightAt(px, pz);
            // Weighted low: most motes skim the sand, a few ride higher.
            const lift = 0.4 + Math.random() * Math.random() * 5.0;
            this.pos[o] = px;
            this.pos[o + 1] = Math.max(ground + lift, cameraPos.y - 6 + lift * 0.4);
            this.pos[o + 2] = pz;
            this.vel[o] = (Math.random() - 0.5) * 0.5;
            this.vel[o + 1] = (Math.random() - 0.5) * 0.12;
            this.vel[o + 2] = (Math.random() - 0.5) * 0.5;
            this.age[i] = 0;
            this.life[i] = 6 + Math.random() * 5;
            this.size[i] = 0.016 + Math.random() * 0.028;
            this.kind[i] = 2;
            this.drag[i] = 1.6;
            this.seed[i] = Math.random();
        }
    }

    /**
     * Advance and upload.
     * @param {number} dt
     * @param {Vector3} cameraPos
     */
    update(dt, cameraPos) {
        this._t += dt;
        this._camPos.copyFrom(cameraPos);
        this._updateMotes(dt, cameraPos);

        const h = Math.min(dt, 1 / 30);
        const wa = (S.windDirection * Math.PI) / 180;
        const wx = Math.sin(wa) * 2.4 * S.windStrength;
        const wz = Math.cos(wa) * 2.4 * S.windStrength;

        const d = this._texData;
        let live = 0;

        for (let i = 0; i < CAPACITY; i++) {
            const o = i * 3;
            const to = i * 4;
            const t1 = (CAPACITY + i) * 4;

            if (this.age[i] >= this.life[i]) {
                // A dead slot still has to be written, or the last frame
                // corpse keeps rendering. Zero size collapses the quad.
                d[to + 3] = 0;
                d[t1 + 3] = 0;
                continue;
            }

            this.age[i] += h;
            const a01 = this.age[i] / this.life[i];
            const grain = this.kind[i] > 0.5 && this.kind[i] < 1.5;
            const mote = this.kind[i] > 1.5;

            // Drag toward the wind horizontally. Dust takes the wind
            // almost fully, so the trail streams downwind and hangs.
            // Grains mostly keep the velocity they were thrown with.
            // Motes ride the wind at half strength and wander on top.
            const k = this.drag[i];
            const windTake = grain ? 0.35 : mote ? 0.55 : 1.6;
            const pull = Math.min(1, k * h);
            this.vel[o] += (wx * windTake - this.vel[o]) * pull;
            this.vel[o + 2] += (wz * windTake - this.vel[o + 2]) * pull;

            // Vertical: gravity scaled by population, drag toward the
            // population terminal speed. Dust floats down slowly, grains
            // arc and land.
            const grav = grain ? GRAVITY_GRAIN : mote ? GRAVITY_MOTE : GRAVITY_DUST;
            const term = grain ? TERMINAL_GRAIN : mote ? TERMINAL_MOTE : TERMINAL_DUST;
            const vy = this.vel[o + 1];
            this.vel[o + 1] = vy + (-grav - k * (vy + term)) * h;

            this.pos[o] += this.vel[o] * h;
            this.pos[o + 1] += this.vel[o + 1] * h;
            this.pos[o + 2] += this.vel[o + 2] * h;

            if (mote) {
                // Thermal wander, hashed off the seed. Two sines keep a
                // mote from sliding on rails through still air.
                const ph = this.seed[i] * 43.0;
                this.pos[o] += Math.sin(this._t * 0.55 + ph) * 0.22 * h;
                this.pos[o + 1] += Math.sin(this._t * 0.8 + ph * 1.7) * 0.10 * h;
                this.pos[o + 2] += Math.cos(this._t * 0.47 + ph) * 0.22 * h;
            }

            // Settle on the sand instead of falling through it. A grain
            // landing on sand stops where it lands and fades. Dust that
            // has reached the ground has finished hanging, so it clears
            // faster than dust still in the air. A mote lifts back off
            // the surface and keeps drifting until its life runs out.
            const g = this.terrain.heightAt(this.pos[o], this.pos[o + 2]);
            if (this.pos[o + 1] < g) {
                if (mote) {
                    this.pos[o + 1] = g + 0.25;
                    this.vel[o + 1] = Math.abs(this.vel[o + 1]) + 0.05;
                } else {
                    this.pos[o + 1] = g;
                    this.vel[o] *= 0.15; this.vel[o + 1] = 0; this.vel[o + 2] *= 0.15;
                    this.age[i] += h * 3.5;
                }
            }

            // Dust puffs expand as they disperse and hang. Grains keep
            // their size, with a slight spread so the spray softens as it
            // falls. Motes hold one size for their whole life.
            const grow = mote ? 1.0 : grain ? 1.0 + a01 * 0.25 : 1.0 + a01 * 2.0;
            // Fade in fast, out slowly. The dust exponent is gentler, so
            // the curtain stays visible for most of its long life and
            // thins only near the end. Motes breathe in and out over
            // seconds, so recycling never pops.
            const fadePow = grain ? 1.8 : mote ? 0.7 : 1.35;
            const fadeIn = mote ? Math.min(1, a01 * 5) : Math.min(1, a01 * 10);
            const alpha = fadeIn * Math.pow(1 - a01, fadePow);

            d[to] = this.pos[o];
            d[to + 1] = this.pos[o + 1];
            d[to + 2] = this.pos[o + 2];
            d[to + 3] = this.size[i] * grow;
            d[t1] = a01;
            d[t1 + 1] = this.seed[i];
            d[t1 + 2] = this.kind[i];
            d[t1 + 3] = alpha;
            live++;
        }

        this.liveCount = live;
        this.dataTex.update(d);
        this._pushUniforms();
    }

    _pushUniforms() {
        const m = this.material;
        const sky = this.sky;
        const sh = this.shadows;
        const cam = this.scene.activeCamera;

        // Billboard basis, straight off the view matrix.
        const v = cam.getViewMatrix();
        _right.set(v.m[0], v.m[4], v.m[8]);
        _up.set(v.m[1], v.m[5], v.m[9]);

        m.setVector3("cameraPos", this._camPos);
        m.setVector3("camRight", _right);
        m.setVector3("camUp", _up);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);

        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        _splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector4("cascadeSplits", _splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.6);
        m.setFloat("shadowBias", 0.05);

        m.setFloat("fogDensity", S.fogDensity);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("ambientIntensity", S.ambientIntensity);
        m.setFloat("glintIntensity", S.glintIntensity);
    }

    async warmUp() {
        await whenReady(this.material, "spray material", [this.mesh, false]);
    }

    dispose() {
        this.mesh.dispose();
        this.material.dispose();
        this.dataTex.dispose();
    }
}

/**
 * A static grid of quads. `position` is `(particleIndex, cornerX, cornerY)`
 * and carries no geometry at all. The vertex shader places every corner.
 */
function buildQuadMesh(scene) {
    const pos = new Float32Array(CAPACITY * 4 * 3);
    const idx = new Uint32Array(CAPACITY * 6);
    const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];

    for (let i = 0; i < CAPACITY; i++) {
        for (let c = 0; c < 4; c++) {
            const o = (i * 4 + c) * 3;
            pos[o] = i;
            pos[o + 1] = CORNERS[c * 2];
            pos[o + 2] = CORNERS[c * 2 + 1];
        }
        const b = i * 4;
        const q = i * 6;
        idx[q] = b; idx[q + 1] = b + 1; idx[q + 2] = b + 2;
        idx[q + 3] = b; idx[q + 4] = b + 2; idx[q + 5] = b + 3;
    }

    const mesh = new Mesh("spray", scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.applyToMesh(mesh, false);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.metadata = { triangles: CAPACITY * 2, vertices: CAPACITY * 4 };
    return mesh;
}

export { CAPACITY as SPRAY_CAPACITY };
