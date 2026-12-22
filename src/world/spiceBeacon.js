/**
 * 3D Volumetric Spice Blow Beacon (`SpiceBeacon`).
 *
 * Renders the active spice harvest target as a visible desert landmark:
 * - Opaque mesh (group 1): spinning faceted molten-cinnamon crystal core +
 *   two counter-rotating tilted solar-eclipse rings.
 * - Additive mesh (group 2): 34 m tall swirling spice-blow light plume +
 *   pulsing ground blow aura & expanding harvest shockwave ring.
 *
 * Also emits gentle rising spice ember particles into SprayField and triggers
 * a radial sand/spice burst + ground crater + camera trauma when collected.
 * Zero per-frame allocations; all ShaderMaterials warmed up via whenReady().
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { whenReady } from "../core/gpuUtil.js";

/**
 * Pure geometry builder (also importable by offline verification suites).
 * Returns `{ solid, plume }` raw typed-array buffers.
 */
export function buildSpiceBeaconBuffers() {
    // 1. Solid mesh: faceted bipyramid crystal (part 0) + 2 thin eclipse torus rings (part 1)
    const sPos = [];
    const sNrm = [];
    const sUv = [];
    const sUv2 = [];
    const sIdx = [];

    const addTri = (pos, nrm, uv, uv2, idx, a, b, c, uva, uvb, uvc, part, param) => {
        const base = pos.length / 3;
        // Outward Babylon LH face normal: cross(c - a, b - a)
        const ex1 = c[0] - a[0], ey1 = c[1] - a[1], ez1 = c[2] - a[2];
        const ex2 = b[0] - a[0], ey2 = b[1] - a[1], ez2 = b[2] - a[2];
        let nx = ey1 * ez2 - ez1 * ey2;
        let ny = ez1 * ex2 - ex1 * ez2;
        let nz = ex1 * ey2 - ey1 * ex2;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
        uv.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
        uv2.push(part, param, part, param, part, param);
        idx.push(base, base + 1, base + 2);
    };

    // Faceted 8-sided elongated bipyramid crystal (height 2.5 m, radius 0.72 m)
    const sides = 8;
    const rad = 0.72;
    const halfH = 1.28;
    const topV = [0, halfH, 0];
    const botV = [0, -halfH, 0];
    for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2;
        const a1 = ((i + 1) / sides) * Math.PI * 2;
        const p0 = [Math.cos(a0) * rad, 0, Math.sin(a0) * rad];
        const p1 = [Math.cos(a1) * rad, 0, Math.sin(a1) * rad];
        const u0 = i / sides;
        const u1 = (i + 1) / sides;
        // LH outward winding: looking from outside, CW -> top, p1, p0
        addTri(sPos, sNrm, sUv, sUv2, sIdx, topV, p1, p0, [u0, 1], [u1, 0.5], [u0, 0.5], 0, 0);
        addTri(sPos, sNrm, sUv, sUv2, sIdx, botV, p0, p1, [u0, 0], [u0, 0.5], [u1, 0.5], 0, 0);
    }

    // Two slender torus eclipse rings (inner gold r=1.55, outer teal-gold r=2.05)
    const addRing = (majorR, minorR, segsU, segsV, ringIdx) => {
        const base = sPos.length / 3;
        for (let iu = 0; iu <= segsU; iu++) {
            const u = iu / segsU;
            const phi = u * Math.PI * 2;
            const cp = Math.cos(phi), sp = Math.sin(phi);
            for (let iv = 0; iv <= segsV; iv++) {
                const v = iv / segsV;
                const th = v * Math.PI * 2;
                const ct = Math.cos(th), st = Math.sin(th);
                const r = majorR + minorR * ct;
                sPos.push(cp * r, st * minorR, sp * r);
                sNrm.push(cp * ct, st, sp * ct);
                sUv.push(u, v);
                sUv2.push(1, ringIdx);
            }
        }
        const row = segsV + 1;
        for (let iu = 0; iu < segsU; iu++) {
            for (let iv = 0; iv < segsV; iv++) {
                const a = base + iu * row + iv;
                const b = base + (iu + 1) * row + iv;
                const c = base + (iu + 1) * row + iv + 1;
                const d = base + iu * row + iv + 1;
                sIdx.push(a, c, b, a, d, c);
            }
        }
    };
    addRing(1.52, 0.048, 28, 6, 0);
    addRing(2.04, 0.036, 28, 6, 1);

    // 2. Additive plume + ground glow ring mesh
    const pPos = [];
    const pNrm = [];
    const pUv = [];
    const pUv2 = [];
    const pIdx = [];

    // Open tapered vertical plume cylinder (height 36 m, base r=2.2 m, top r=0.85 m)
    const pSegs = 20;
    const pRows = 8;
    const plumeH = 36.0;
    const cylBase = pPos.length / 3;
    for (let ir = 0; ir <= pRows; ir++) {
        const v = ir / pRows;
        const y = v * plumeH;
        const r = 2.25 * (1 - v * 0.58) + Math.sin(v * Math.PI) * 0.35;
        for (let is = 0; is <= pSegs; is++) {
            const u = is / pSegs;
            const ang = u * Math.PI * 2;
            const ca = Math.cos(ang), sa = Math.sin(ang);
            pPos.push(ca * r, y, sa * r);
            pNrm.push(ca, 0, sa);
            pUv.push(u, v);
            pUv2.push(2, 0);
        }
    }
    const pStride = pSegs + 1;
    for (let ir = 0; ir < pRows; ir++) {
        for (let is = 0; is < pSegs; is++) {
            const a = cylBase + ir * pStride + is;
            const b = cylBase + ir * pStride + is + 1;
            const c = cylBase + (ir + 1) * pStride + is + 1;
            const d = cylBase + (ir + 1) * pStride + is;
            pIdx.push(a, c, b, a, d, c);
        }
    }

    // Concentric ground spice-blow aura disc (r=0.2..6.8 m)
    const dSegs = 28;
    const dRings = 4;
    const discBase = pPos.length / 3;
    for (let ir = 0; ir <= dRings; ir++) {
        const v = ir / dRings;
        const r = 0.25 + v * 6.55;
        for (let is = 0; is <= dSegs; is++) {
            const u = is / dSegs;
            const ang = u * Math.PI * 2;
            pPos.push(Math.cos(ang) * r, 0, Math.sin(ang) * r);
            pNrm.push(0, 1, 0);
            pUv.push(u, v);
            pUv2.push(3, 0);
        }
    }
    const dStride = dSegs + 1;
    for (let ir = 0; ir < dRings; ir++) {
        for (let is = 0; is < dSegs; is++) {
            const a = discBase + ir * dStride + is;
            const b = discBase + ir * dStride + is + 1;
            const c = discBase + (ir + 1) * dStride + is + 1;
            const d = discBase + (ir + 1) * dStride + is;
            pIdx.push(a, b, c, a, c, d);
        }
    }

    return {
        solid: {
            positions: new Float32Array(sPos),
            normals: new Float32Array(sNrm),
            uvs: new Float32Array(sUv),
            uvs2: new Float32Array(sUv2),
            indices: new Uint32Array(sIdx),
            triangles: sIdx.length / 3,
        },
        plume: {
            positions: new Float32Array(pPos),
            normals: new Float32Array(pNrm),
            uvs: new Float32Array(pUv),
            uvs2: new Float32Array(pUv2),
            indices: new Uint32Array(pIdx),
            triangles: pIdx.length / 3,
        },
    };
}

function makeMesh(name, buf, scene) {
    const mesh = new Mesh(name, scene);
    const vd = new VertexData();
    vd.positions = buf.positions;
    vd.normals = buf.normals;
    vd.uvs = buf.uvs;
    vd.uvs2 = buf.uvs2;
    vd.indices = buf.indices;
    vd.applyToMesh(mesh, false);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    return mesh;
}

export class SpiceBeacon {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../terrain/terrain.js").Terrain} terrain
     */
    constructor(scene, sky, terrain) {
        this.scene = scene;
        this.sky = sky;
        this.terrain = terrain;

        const bufs = buildSpiceBeaconBuffers();
        this.triangleCount = bufs.solid.triangles + bufs.plume.triangles;

        this.solidMesh = makeMesh("spiceBeaconSolid", bufs.solid, scene);
        this.plumeMesh = makeMesh("spiceBeaconPlume", bufs.plume, scene);

        this.solidMat = this._makeMaterial("spiceBeaconSolidMat", false);
        this.plumeMat = this._makeMaterial("spiceBeaconPlumeMat", true);

        this.solidMesh.material = this.solidMat;
        this.solidMesh.renderingGroupId = 1;

        this.plumeMesh.material = this.plumeMat;
        this.plumeMesh.renderingGroupId = 2;

        this.worldPos = new Vector3(0, 0, 50);
        this._beaconPos = new Vector4(0, 0, 50, 0);
        this._beaconState = new Vector4(0, 0, 1, 1);
        this._camPos = new Vector3();

        this._time = 0;
        this._burst = 0;
        this._rise = 1;
        this._emberAcc = 0;
        this._lastX = NaN;
        this._lastZ = NaN;
        this.visible = true;
    }

    _makeMaterial(name, additive) {
        const mat = new ShaderMaterial(
            name,
            this.scene,
            { vertex: "spiceBeacon", fragment: "spiceBeacon" },
            {
                attributes: ["position", "normal", "uv", "uv2"],
                uniforms: [
                    "viewProjection", "cameraPos", "sunDir", "sunRadiance",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "beaconPos", "beaconState",
                ],
                samplers: ["skyLUT"],
                shaderLanguage: ShaderLanguage.WGSL,
                needAlphaBlending: additive,
            }
        );
        mat.setTexture("skyLUT", this.sky.lut);
        if (additive) {
            mat.backFaceCulling = false;
            mat.disableDepthWrite = true;
            mat.alphaMode = Constants.ALPHA_ADD;
            mat.needAlphaBlending = () => true;
        } else {
            mat.backFaceCulling = true;
        }
        return mat;
    }

    async warmUp() {
        this._pushUniforms(this.solidMat);
        this._pushUniforms(this.plumeMat);
        await whenReady(this.solidMat, "spiceBeacon solid", [this.solidMesh, false]);
        await whenReady(this.plumeMat, "spiceBeacon plume", [this.plumeMesh, false]);
    }

    /**
     * Trigger dramatic spice-blow harvest burst at the collected location.
     */
    triggerCollect(x, z, spray, rig) {
        const y = this.terrain.heightAt(x, z);
        this._burst = 1.0;
        this._rise = 0.12;
        if (this.terrain && this.terrain.deform && this.terrain.deform.stampCrater) {
            this.terrain.deform.stampCrater(x, z, 5.2, 0.72, 0.55);
        }
        if (spray && spray.emitSandBurst) {
            spray.emitSandBurst(x, y + 0.4, z, 4.4, 1.35, 0, 0);
        }
        if (rig && rig.addTrauma) {
            rig.addTrauma(0.38);
        }
    }

    reset() {
        this._burst = 0;
        this._rise = 1;
        this._lastX = NaN;
        this._lastZ = NaN;
    }

    setVisible(v) {
        this.visible = !!v;
        this.solidMesh.isVisible = this.visible;
        this.plumeMesh.isVisible = this.visible;
    }

    /**
     * @param {number} dt
     * @param {Vector3} cameraPos
     * @param {{ x: number, z: number }} target
     * @param {Vector3} playerPos
     * @param {boolean} active
     * @param {import("../vfx/particles.js").SprayField} [spray]
     */
    update(dt, cameraPos, target, playerPos, active, spray) {
        const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
        this._time += safeDt;
        this._camPos.copyFrom(cameraPos);

        const show = !!active;
        if (show !== this.visible) this.setVisible(show);
        if (!show || !target) return;

        const tx = Number.isFinite(target.x) ? target.x : 0;
        const tz = Number.isFinite(target.z) ? target.z : 50;
        if (tx !== this._lastX || tz !== this._lastZ) {
            this._lastX = tx;
            this._lastZ = tz;
            this._rise = 0.08;
        }
        const ty = this.terrain.heightAt(tx, tz);
        this.worldPos.set(tx, ty, tz);

        // Smooth rise-from-sand + burst decay
        if (safeDt > 0) {
            this._rise = Math.min(1, this._rise + safeDt * 2.4);
            this._burst = Math.max(0, this._burst - safeDt * 1.9);
        }

        const dx = tx - playerPos.x;
        const dz = tz - playerPos.z;
        const dist = Math.hypot(dx, dz);
        const prox = Math.max(0, Math.min(1, 1 - (dist - 8) / 36));

        this._beaconPos.set(tx, ty, tz, this._time);
        this._beaconState.set(prox, this._burst, this._rise, 1.0);

        // Continuous rising spice motes near the beacon when within 120 m
        if (spray && safeDt > 0 && dist < 120) {
            this._emberAcc += safeDt * (10 + prox * 16);
            while (this._emberAcc >= 1) {
                this._emberAcc -= 1;
                const ang = Math.random() * 6.2831853;
                const rad = 0.4 + Math.random() * 2.6;
                spray.emit(
                    tx + Math.cos(ang) * rad,
                    ty + 0.3 + Math.random() * 1.4,
                    tz + Math.sin(ang) * rad,
                    Math.cos(ang) * 0.4,
                    3.2 + Math.random() * 3.8,
                    Math.sin(ang) * 0.4,
                    0.07 + Math.random() * 0.08,
                    1.2 + Math.random() * 0.9,
                    0,
                    0.9
                );
            }
        }

        this._pushUniforms(this.solidMat);
        this._pushUniforms(this.plumeMat);
    }

    _pushUniforms(mat) {
        mat.setMatrix("viewProjection", this.scene.getTransformMatrix());
        mat.setVector3("cameraPos", this._camPos);
        mat.setVector3("sunDir", this.sky.sunDir);
        mat.setColor3("sunRadiance", this.sky.sunRadiance);
        mat.setFloat("fogDensity", S.fogDensity);
        mat.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        mat.setFloat("fogStart", S.fogStart);
        mat.setFloat("aerialStrength", S.aerialStrength);
        mat.setVector4("beaconPos", this._beaconPos);
        mat.setVector4("beaconState", this._beaconState);
    }
}
