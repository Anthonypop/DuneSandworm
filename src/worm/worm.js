// Sandworm: parked beauty tube in Step 7a, shadow 7b, prepass 7c.
// Spine history with mandatory NaN guard, wake pattern.
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";
import { S } from "../core/settings.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { buildWormMesh, WORM_LENGTH } from "./wormGeometry.js";

const STATIONS = 96;
const WORM_CASCADES = 2;
export const WORM_SHADOW = false; // Step 7b flips this
export const WORM_PREPASS = false; // Step 7c flips this
const _splits = new Vector4();
const ALBEDO = new Float32Array([
  0.055, 0.038, 0.026, 0.86,
  0.085, 0.052, 0.034, 0.72,
  0.030, 0.012, 0.010, 0.95,
  0.320, 0.290, 0.240, 0.55,
]);

export class Sandworm {
  constructor(scene, sky, shadows, controller, terrain) {
    this.scene = scene; this.sky = sky; this.shadows = shadows;
    this.controller = controller; this.terrain = terrain;
    this._texData = new Float32Array(STATIONS * 4 * 4);
    this.dataTex = RawTexture.CreateRGBATexture(this._texData, STATIONS, 4, scene,
      false, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE, Constants.TEXTURETYPE_FLOAT);
    this.dataTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    this.dataTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    this.mesh = buildWormMesh(scene);
    this.material = this._makeMaterial();
    this.mesh.material = this.material;
    this.mesh.renderingGroupId = 1;
    this.mesh.isVisible = false;
    this._depthMats = [];
    this.prepassMat = null;
    this._time = 0; this._mouth = 0; this._seeded = false; this._warned = false;
    this._camPos = new Vector3();
    this._head = new Vector3(0, 0, 0);
    if (WORM_SHADOW) {
      shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES);
    }
  }
  _makeMaterial() {
    const mat = new ShaderMaterial("worm", this.scene, { vertex: "worm", fragment: "worm" }, {
      attributes: ["position", "normal", "uv", "aux", "wormData"],
      uniforms: ["viewProjection", "cameraPos", "wormCount", "wormTime", "wormMouth",
        "sunDir", "sunRadiance", "shR", "cascadeMatrices", "cascadeSplits", "cascadeParams",
        "shadowTexel", "shadowSoftness", "shadowBias", "wormAlbedo",
        "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
        "ambientIntensity", "sssStrength", ...SPELL_LIGHT_UNIFORMS],
      samplers: ["wormTex", "skyLUT", "cascade0", "cascade1", "cascade2"],
      shaderLanguage: ShaderLanguage.WGSL,
    });
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.dataTex);
    mat.setTexture("skyLUT", this.sky.lut);
    for (let i = 0; i < CASCADE_COUNT; i++) mat.setTexture("cascade" + i, this.shadows.maps[i]);
    mat.setArray4("wormAlbedo", ALBEDO);
    return mat;
  }
  _makeDepthMaterial(cascade) {
    const mat = new ShaderMaterial("wormDepth" + cascade, this.scene,
      { vertex: "wormDepth", fragment: "terrainDepth" }, {
        attributes: ["position", "normal", "wormData"],
        uniforms: ["lightViewProjection", "wormCount", "wormTime"],
        samplers: ["wormTex"], shaderLanguage: ShaderLanguage.WGSL,
        defines: ["WORM_CASCADE " + cascade],
      });
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.dataTex);
    this._depthMats.push(mat);
    return mat;
  }
  registerPrepass(depth) {
    if (!WORM_PREPASS) return;
    const mat = new ShaderMaterial("wormPrepass", this.scene,
      { vertex: "wormPrepass", fragment: "prepass" }, {
        attributes: ["position", "normal", "wormData"],
        uniforms: ["viewProjection", "wormCount", "wormTime"],
        samplers: ["wormTex"], shaderLanguage: ShaderLanguage.WGSL,
      });
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.dataTex);
    this.prepassMat = mat;
    depth.registerCaster(this.mesh, mat);
  }
  seedSpine() {
    const ch = this.controller;
    let fx = 0, fz = 1;
    if (ch && Number.isFinite(ch.facing)) { fx = Math.sin(ch.facing); fz = Math.cos(ch.facing); }
    const rx = fz, rz = -fx;
    const px = ch && Number.isFinite(ch.position.x) ? ch.position.x : 0;
    const pz = ch && Number.isFinite(ch.position.z) ? ch.position.z : 0;
    // head ahead and to the side of spawn, body trailing behind facing
    const hx = px + fx * 20 + rx * 7;
    const hz = pz + fz * 20 + rz * 7;
    this._head.set(hx, 0, hz);
    for (let i = 0; i < STATIONS; i++) {
      const t = i / (STATIONS - 1);
      const arc = t * WORM_LENGTH;
      const x = hx - fx * arc + Math.sin(t * 5.2) * 2.2 * rx;
      const z = hz - fz * arc + Math.sin(t * 5.2) * 2.2 * rz;
      let y = this.terrain.heightAt(x, z);
      if (!Number.isFinite(y)) y = ch && Number.isFinite(ch.position.y) ? ch.position.y : 0;
      const radius = 2.6 * (1 - t * 0.75);
      y += radius * 0.42;
      const o = i * 4;
      // row 0
      this._texData[o] = x; this._texData[o + 1] = y; this._texData[o + 2] = z; this._texData[o + 3] = arc;
      // row 1 right
      const o1 = (STATIONS + i) * 4;
      this._texData[o1] = rx; this._texData[o1 + 1] = 0; this._texData[o1 + 2] = rz; this._texData[o1 + 3] = 1;
      // row 2 up
      const o2 = (STATIONS * 2 + i) * 4;
      this._texData[o2] = 0; this._texData[o2 + 1] = 1; this._texData[o2 + 2] = 0; this._texData[o2 + 3] = 0;
      // row 3 zeros
      const o3 = (STATIONS * 3 + i) * 4;
      this._texData[o3] = 0; this._texData[o3 + 1] = 0; this._texData[o3 + 2] = 0; this._texData[o3 + 3] = 0;
    }
    this._seeded = true;
  }
  _scanFinite() {
    for (let i = 0; i < this._texData.length; i++) {
      if (!Number.isFinite(this._texData[i])) return i;
    }
    return -1;
  }
  _upload() {
    let bad = this._scanFinite();
    if (bad >= 0) { this.seedSpine(); bad = this._scanFinite(); }
    if (bad >= 0) {
      this.mesh.isVisible = false;
      if (!this._warned) { console.warn("[worm] non-finite spine value at", bad); this._warned = true; }
      return false;
    }
    this.dataTex.update(this._texData);
    this.mesh.isVisible = true;
    return true;
  }
  update(dt, cameraPos) {
    if (cameraPos) this._camPos.copyFrom(cameraPos);
    // NaN guard rule 1 and 2: bad dt skips integration, still syncs
    if (!Number.isFinite(dt) || dt <= 0) { this.sync(); return; }
    const simDt = Math.min(Math.max(dt, 0.0001), 0.1);
    this._time += simDt;
    const ch = this.controller;
    // rule 3: validate controller reads before any history write
    const valid = ch && Number.isFinite(ch.position.x) && Number.isFinite(ch.position.y)
      && Number.isFinite(ch.position.z) && Number.isFinite(ch.facing) && Number.isFinite(ch.speed);
    if (!this._seeded) { this.seedSpine(); this._upload(); }
    else if (valid) {
      // rule 5: teleport guard
      const dx = ch.position.x - this._head.x, dz = ch.position.z - this._head.z;
      if (dx * dx + dz * dz > 400 * 400) { this.seedSpine(); this._upload(); }
    }
    this.sync();
  }
  sync() {
    const m = this.material, sky = this.sky, sh = this.shadows;
    m.setVector3("cameraPos", this._camPos);
    m.setFloat("wormCount", STATIONS);
    m.setFloat("wormTime", this._time);
    m.setFloat("wormMouth", this._mouth);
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
    for (const d of this._depthMats) { d.setFloat("wormCount", STATIONS); d.setFloat("wormTime", this._time); }
    if (this.prepassMat) { this.prepassMat.setFloat("wormCount", STATIONS); this.prepassMat.setFloat("wormTime", this._time); }
  }
  async warmUp() {
    this.seedSpine();
    this._upload();
    this.sync();
    await whenReady(this.material, "worm material", [this.mesh, false]);
    for (const d of this._depthMats) await whenReady(d, d.name, [this.mesh, false]);
    if (this.prepassMat) await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
  }
}
