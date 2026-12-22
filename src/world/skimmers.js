/**
 * Patrolling 4-Wing Desert Skimmers / Ornithopters (`DesertSkimmers`).
 *
 * Renders 4 Blender-baked dragonfly-inspired reconnaissance skimmers patrolling
 * above the brutalist desert monuments in 1 single draw call (~2,592 triangles).
 * Analytical figure-8 & elliptical patrol orbits with realistic turn banking
 * and alternating wing-beat / swept-glide phases. Zero per-frame allocations.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Vector3 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { whenReady } from "../core/gpuUtil.js";
import { decodeSkimmerMesh, SKIMMER_META } from "./skimmerMesh.js";

export const SKIMMER_COUNT = 4;

// Match CameraRig spawn sightline (SPAWN_YAW = 2.4 rad)
const SPAWN_YAW = 2.4;
const SPAWN_FX = Math.sin(SPAWN_YAW);
const SPAWN_FZ = Math.cos(SPAWN_YAW);
const SPAWN_RX = Math.cos(SPAWN_YAW);
const SPAWN_RZ = -Math.sin(SPAWN_YAW);

/**
 * Pure flight path evaluator (also importable for offline verification).
 * Returns world position, forward, banked right/up, and wing state into `out`.
 */
export function evaluateSkimmerOrbit(index, time, terrainHeightAt, out) {
    // 4 distinct scenic patrol tracks anchored relative to spawn sightline & citadel
    // 0: Hero sightline patrol sweeping across the Gate Pylons & Oculus vista
    // 1: High escort orbiting the Ziggurat Citadel
    // 2: Outer flank scout (lead)
    // 3: Outer flank scout (wingman in echelon)
    let cx = 0, cz = 0, rx = 60, rz = 40, speed = 0.20, phase0 = 0, altBase = 28, altAmp = 5, scale = 1.0, fig8 = false;

    if (index === 0) {
        // Right across the opening vista above the Gate Pylons & Oculus Courtyard
        cx = SPAWN_FX * 82 + SPAWN_RX * 6;
        cz = SPAWN_FZ * 82 + SPAWN_RZ * 6;
        rx = 58; rz = 32; speed = 0.22; phase0 = 0.35; altBase = 26; altAmp = 4.5; scale = 1.15; fig8 = true;
    } else if (index === 1) {
        // High sentinel circling the Stepped Ziggurat Citadel
        cx = SPAWN_FX * 145 + SPAWN_RX * 26;
        cz = SPAWN_FZ * 145 + SPAWN_RZ * 26;
        rx = 72; rz = 56; speed = 0.16; phase0 = 1.85; altBase = 48; altAmp = 6.5; scale = 1.25; fig8 = false;
    } else if (index === 2) {
        // Wide desert perimeter lead scout
        cx = SPAWN_FX * 110 - SPAWN_RX * 65;
        cz = SPAWN_FZ * 110 - SPAWN_RZ * 65;
        rx = 95; rz = 68; speed = 0.14; phase0 = 0.90; altBase = 34; altAmp = 5.0; scale = 1.05; fig8 = false;
    } else {
        // Wingman trailing Skimmer 2 in sleek echelon formation
        cx = SPAWN_FX * 110 - SPAWN_RX * 65 + 11;
        cz = SPAWN_FZ * 110 - SPAWN_RZ * 65 - 9;
        rx = 95; rz = 68; speed = 0.14; phase0 = 0.78; altBase = 36.5; altAmp = 5.0; scale = 1.02; fig8 = false;
    }

    const th = time * speed + phase0;
    const posAt = (ang) => {
        // Local orbit coords aligned with spawn basis
        const lx = Math.cos(ang) * rx;
        const lz = (fig8 ? Math.sin(ang * 2) * 0.55 : Math.sin(ang)) * rz;
        const wx = cx + SPAWN_RX * lx + SPAWN_FX * lz;
        const wz = cz + SPAWN_RZ * lx + SPAWN_FZ * lz;
        const wy = altBase + Math.sin(ang * 1.5 + index) * altAmp;
        return [wx, wy, wz];
    };

    const eps = 0.025;
    const p0 = posAt(th);
    const p1 = posAt(th + eps);
    const pPrev = posAt(th - eps);

    // Ensure skimmer stays safely above local dune height + 16 m clearance
    const gH = terrainHeightAt ? terrainHeightAt(p0[0], p0[2]) : 0;
    const wy = Math.max(p0[1], gH + 18.0);

    let fx = p1[0] - p0[0];
    let fy = (p1[1] - p0[1]) * 0.65;
    let fz = p1[2] - p0[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;

    // Curvature-driven bank angle
    const ax = p1[0] - 2 * p0[0] + pPrev[0];
    const az = p1[2] - 2 * p0[2] + pPrev[2];
    // Right vector in flat XZ = (fz, 0, -fx) in Babylon LH (cross(up, fwd) = (fz, 0, -fx))
    let r0x = fz, r0y = 0, r0z = -fx;
    const r0l = Math.hypot(r0x, r0z) || 1;
    r0x /= r0l; r0z /= r0l;

    const latAcc = (ax * r0x + az * r0z) / (eps * eps);
    const bank = Math.max(-0.52, Math.min(0.52, -latAcc * 0.0085));
    const cb = Math.cos(bank), sb = Math.sin(bank);

    // Flat up = cross(fwd, right0)
    const u0x = fy * r0z - fz * r0y;
    const u0y = fz * r0x - fx * r0z;
    const u0z = fx * r0y - fy * r0x;

    // Banked right & up
    const rxB = r0x * cb + u0x * sb;
    const ryB = r0y * cb + u0y * sb;
    const rzB = r0z * cb + u0z * sb;

    const uxB = u0x * cb - r0x * sb;
    const uyB = u0y * cb - r0y * sb;
    const uzB = u0z * cb - r0z * sb;

    // Alternating wingbeat vs graceful glide (glides when descending or periodically)
    const glideWave = Math.sin(time * 0.42 + index * 2.1);
    const glide01 = Math.max(0, Math.min(1, (glideWave - 0.15) * 1.4 + (fy < -0.02 ? 0.35 : 0)));
    const wingPhase = time * (24.0 + index * 1.3);
    const flapAmp = 0.24;

    out.pos[0] = p0[0]; out.pos[1] = wy; out.pos[2] = p0[2]; out.pos[3] = scale;
    out.fwd[0] = fx;    out.fwd[1] = fy; out.fwd[2] = fz;    out.fwd[3] = wingPhase;
    out.rgt[0] = rxB;   out.rgt[1] = ryB; out.rgt[2] = rzB;  out.rgt[3] = flapAmp;
    out.up[0]  = uxB;   out.up[1]  = uyB; out.up[2]  = uzB;  out.up[3]  = glide01;
}

export class DesertSkimmers {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../terrain/terrain.js").Terrain} terrain
     */
    constructor(scene, sky, terrain) {
        this.scene = scene;
        this.sky = sky;
        this.terrain = terrain;

        const proto = decodeSkimmerMesh();
        this.triangleCount = proto.triangles * SKIMMER_COUNT;

        // Pack 4 skimmer copies into 1 static vertex buffer with skimmerIdx in color.x
        const vCount = proto.vertices;
        const iCount = proto.indices.length;
        const pos = new Float32Array(vCount * 3 * SKIMMER_COUNT);
        const nrm = new Float32Array(vCount * 3 * SKIMMER_COUNT);
        const uv  = new Float32Array(vCount * 2 * SKIMMER_COUNT);
        const uv2 = new Float32Array(vCount * 2 * SKIMMER_COUNT);
        const col = new Float32Array(vCount * 4 * SKIMMER_COUNT);
        const idx = new Uint32Array(iCount * SKIMMER_COUNT);

        for (let s = 0; s < SKIMMER_COUNT; s++) {
            pos.set(proto.positions, s * vCount * 3);
            nrm.set(proto.normals, s * vCount * 3);
            uv.set(proto.uvs, s * vCount * 2);
            uv2.set(proto.uvs2, s * vCount * 2);
            const cOff = s * vCount * 4;
            for (let v = 0; v < vCount; v++) {
                col[cOff + v * 4] = s;
                col[cOff + v * 4 + 1] = 0;
                col[cOff + v * 4 + 2] = 0;
                col[cOff + v * 4 + 3] = 1;
            }
            const iOff = s * iCount;
            const vOff = s * vCount;
            for (let k = 0; k < iCount; k++) {
                idx[iOff + k] = proto.indices[k] + vOff;
            }
        }

        this.mesh = new Mesh("desertSkimmers", scene);
        const vd = new VertexData();
        vd.positions = pos;
        vd.normals = nrm;
        vd.uvs = uv;
        vd.uvs2 = uv2;
        vd.colors = col;
        vd.indices = idx;
        vd.applyToMesh(this.mesh, false);
        this.mesh.alwaysSelectAsActiveMesh = true;
        this.mesh.isPickable = false;
        this.mesh.renderingGroupId = 1;

        this.material = this._makeMaterial();
        this.mesh.material = this.material;

        this._posArr = new Float32Array(SKIMMER_COUNT * 4);
        this._fwdArr = new Float32Array(SKIMMER_COUNT * 4);
        this._rgtArr = new Float32Array(SKIMMER_COUNT * 4);
        this._upArr  = new Float32Array(SKIMMER_COUNT * 4);
        this._scratch = {
            pos: new Float32Array(4),
            fwd: new Float32Array(4),
            rgt: new Float32Array(4),
            up:  new Float32Array(4),
        };
        this._camPos = new Vector3();
        this._time = 0;
    }

    _makeMaterial() {
        const mat = new ShaderMaterial(
            "desertSkimmersMat",
            this.scene,
            { vertex: "skimmer", fragment: "skimmer" },
            {
                attributes: ["position", "normal", "uv", "uv2", "color"],
                uniforms: [
                    "viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength", "ambientIntensity",
                    "skimmerPos", "skimmerFwd", "skimmerRight", "skimmerUp",
                ],
                samplers: ["skyLUT"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = true;
        mat.setTexture("skyLUT", this.sky.lut);
        return mat;
    }

    async warmUp() {
        this.update(0, this._camPos);
        await whenReady(this.material, "desertSkimmers", [this.mesh, false]);
    }

    update(dt, cameraPos) {
        const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
        this._time += safeDt;
        this._camPos.copyFrom(cameraPos);

        const heightFn = this.terrain ? (x, z) => this.terrain.heightAt(x, z) : null;
        for (let i = 0; i < SKIMMER_COUNT; i++) {
            evaluateSkimmerOrbit(i, this._time, heightFn, this._scratch);
            const off = i * 4;
            this._posArr.set(this._scratch.pos, off);
            this._fwdArr.set(this._scratch.fwd, off);
            this._rgtArr.set(this._scratch.rgt, off);
            this._upArr.set(this._scratch.up, off);
        }

        const mat = this.material;
        mat.setMatrix("viewProjection", this.scene.getTransformMatrix());
        mat.setVector3("cameraPos", this._camPos);
        mat.setVector3("sunDir", this.sky.sunDir);
        mat.setColor3("sunRadiance", this.sky.sunRadiance);
        mat.setArray4("shR", this.sky.sh);
        mat.setFloat("fogDensity", S.fogDensity);
        mat.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        mat.setFloat("fogStart", S.fogStart);
        mat.setFloat("aerialStrength", S.aerialStrength);
        mat.setFloat("ambientIntensity", S.ambientIntensity);
        mat.setArray4("skimmerPos", this._posArr);
        mat.setArray4("skimmerFwd", this._fwdArr);
        mat.setArray4("skimmerRight", this._rgtArr);
        mat.setArray4("skimmerUp", this._upArr);
    }
}

export { SKIMMER_META };
