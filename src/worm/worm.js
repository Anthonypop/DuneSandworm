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
import { buildWormMesh, WORM_LENGTH, radiusAt } from "./wormGeometry.js";

const STATIONS = 96;
const WORM_CASCADES = 2;
export const WORM_SHADOW = true; // Step 7b
export const WORM_PREPASS = true; // Step 7c
const _splits = new Vector4();
const ALBEDO = new Float32Array([
  0.170, 0.112, 0.070, 0.86,
  0.250, 0.158, 0.095, 0.72,
  0.105, 0.038, 0.028, 0.95,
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
    this._emerge = 0; // 0 underground hidden, 1 fully riding. Surf-gated.
    this._speed01 = 0; this._lean = 0; this.spray = null; this._sprayAcc = 0;
    this._camPos = new Vector3();
    this._head = new Vector3(0, 0, 0);
    this._history = []; // head path, newest first, [x,y,z]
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
      y += radius * 0.42 - (radius + 2.4); // seeded underground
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
    this.mesh.isVisible = this._emerge > 0.015;
    return true;
  }
  _headTarget() {
    const ch = this.controller;
    const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
    const x = ch.position.x + fx * 13;
    const z = ch.position.z + fz * 13;
    let y = this.terrain.heightAt(x, z);
    if (!Number.isFinite(y)) y = ch.position.y;
    return [x, y + 0.55, z, fx, fz];
  }
  _writeSpine() {
    const hist = this._history;
    if (hist.length < 2) return false;
    // cumulative lengths
    const cum = [0];
    for (let i = 1; i < hist.length; i++) {
      const dx = hist[i][0]-hist[i-1][0], dy = hist[i][1]-hist[i-1][1], dz = hist[i][2]-hist[i-1][2];
      cum.push(cum[i-1] + Math.sqrt(dx*dx+dy*dy+dz*dz));
    }
    const total = cum[cum.length-1];
    let seg = 1;
    for (let i = 0; i < STATIONS; i++) {
      const t = i / (STATIONS - 1);
      const arc = t * WORM_LENGTH;
      const d = Math.min(arc, total);
      while (seg < cum.length - 1 && cum[seg] < d) seg++;
      const segLen = Math.max(cum[seg] - cum[seg-1], 1e-6);
      const lt = Math.min(Math.max((d - cum[seg-1]) / segLen, 0), 1);
      const a = hist[seg-1], b = hist[seg];
      let x = a[0] + (b[0]-a[0]) * lt;
      let y = a[1] + (b[1]-a[1]) * lt;
      let z = a[2] + (b[2]-a[2]) * lt;
      // extend straight past history end along last direction
      if (arc > total) {
        const dx = b[0]-a[0], dz = b[2]-a[2];
        const l = Math.max(Math.sqrt(dx*dx+dz*dz), 1e-6);
        x = b[0] + dx/l * (arc-total); z = b[2] + dz/l * (arc-total); y = b[1];
      }
      // Centre height from terrain: head top well above sand, body top just
      // under rider feet, tail low. Emergence wave sinks each station under
      // the sand until its turn comes, head first.
      const groundY = this.terrain.heightAt(x, z);
      if (Number.isFinite(groundY)) {
        const rad = radiusAt(arc); // true loft radius, crest maths matches geometry
        const topAbove = arc < 13 ? 1.15 + (0.04 - 1.15) * (arc / 13)
          : 0.04 + (0.02 - 0.04) * Math.min((arc - 13) / 30, 1);
        y = groundY + topAbove - rad;
        const eRaw = Math.min(Math.max(this._emerge * 1.35 - t * 0.35, 0), 1);
        const e = eRaw * eRaw * (3 - 2 * eRaw);
        y -= (1 - e) * (rad + 2.4);
      }
      // undulation, lateral sine travelling down the body
      let dirx = a[0]-b[0], dirz = a[2]-b[2];
      const dl = Math.max(Math.sqrt(dirx*dirx+dirz*dirz), 1e-6);
      dirx/=dl; dirz/=dl;
      const rx = dirz, rz = -dirx;
      const sway = Math.sin(arc * 0.32 - this._time * 2.6) * 0.55 * (0.55 + this._speed01) * Math.min(arc/14, 1);
      x += rx * sway; z += rz * sway;
      y += Math.sin(arc * 0.22 - this._time * 2.1) * 0.16 * Math.min(arc/18, 1);
      const o = i*4;
      this._texData[o]=x; this._texData[o+1]=y; this._texData[o+2]=z; this._texData[o+3]=arc;
      const o1=(STATIONS+i)*4;
      this._texData[o1]=rx; this._texData[o1+1]=0; this._texData[o1+2]=rz; this._texData[o1+3]=1;
      const o2=(STATIONS*2+i)*4;
      const bank = -this._lean * 0.5 * this._emerge;
      this._texData[o2]=rx*bank; this._texData[o2+1]=1; this._texData[o2+2]=rz*bank; this._texData[o2+3]=this._mouth;
    }
    return true;
  }
  update(dt, cameraPos) {
    if (cameraPos) this._camPos.copyFrom(cameraPos);
    if (!Number.isFinite(dt) || dt <= 0) { this.sync(); return; }
    const simDt = Math.min(Math.max(dt, 0.0001), 0.1);
    this._time += simDt;
    const ch = this.controller;
    const valid = ch && Number.isFinite(ch.position.x) && Number.isFinite(ch.position.y)
      && Number.isFinite(ch.position.z) && Number.isFinite(ch.facing) && Number.isFinite(ch.speed);
    if (!valid) { this.sync(); return; }
    const surfWant = ch.surfActive ? 1 : 0;
    const eRate = surfWant > this._emerge ? 1.25 : 1.9; // slowly appears when sliding
    if (surfWant === 1 && !this._wasSurf) this._history.length = 0; // fresh press, align body to facing
    this._wasSurf = surfWant === 1;
    this._emerge += (surfWant - this._emerge) * (1 - Math.exp(-eRate * simDt));
    if (!Number.isFinite(this._emerge)) this._emerge = 0;
    this._emerge = Math.min(Math.max(this._emerge, 0), 1);
    if (this._emerge <= 0.015 && !ch.surfActive) {
      this.mesh.isVisible = false;
      this.sync();
      return;
    }
    if (!this._seeded) { this.seedSpine(); }
    const [hx, hy, hz] = this._headTarget();
    if (!Number.isFinite(hx) || !Number.isFinite(hy) || !Number.isFinite(hz)) { this.sync(); return; }
    const hist = this._history;
    if (hist.length === 0) {
      const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
      for (let i = 0; i < 40; i++) hist.push([hx - fx*i*1.8, hy, hz - fz*i*1.8]);
    } else {
      const dx = hx-hist[0][0], dz = hz-hist[0][2];
      const dist2 = dx*dx+dz*dz;
      if (dist2 > 400*400) { hist.length = 0; this.seedSpine(); this.sync(); return; }
      if (dist2 > 0.45*0.45) {
        hist.unshift([hx, hy, hz]);
        while (hist.length > 220) hist.pop();
      } else {
        hist[0][0]=hx; hist[0][1]=hy; hist[0][2]=hz;
      }
    }
    this._head.set(hx, hy, hz);
    const speed01 = Number.isFinite(ch.speed01) ? Math.min(Math.max(ch.speed01,0),1) : 0;
    this._speed01 = speed01;
    this._lean = Number.isFinite(ch.lean) ? Math.min(Math.max(ch.lean,-1),1) : 0;
    // Staged breach spray: bulge stage throws sand ahead of the head,
    // crown stage throws a curtain along the rising body.
    if (this.spray && this._emerge > 0.08 && this._emerge < 0.92) {
      const fx2 = Math.sin(ch.facing), fz2 = Math.cos(ch.facing);
      // Grains per second, accumulated, so density holds at any refresh rate.
      this._sprayAcc += (this._emerge < 0.45 ? 180 : 300) * simDt;
      const n = Math.floor(this._sprayAcc);
      this._sprayAcc -= n;
      for (let k = 0; k < n; k++) {
        const along = 13 - Math.random() * 16;
        const px2 = ch.position.x + fx2 * along + (Math.random()-0.5) * 3.4;
        const pz2 = ch.position.z + fz2 * along + (Math.random()-0.5) * 3.4;
        const gy = this.terrain.heightAt(px2, pz2);
        if (!Number.isFinite(gy)) continue;
        this.spray.emit(px2, gy + 0.25, pz2,
          (Math.random()-0.5) * 2.4, 2.2 + Math.random() * 3.2 * (0.5 + speed01),
          (Math.random()-0.5) * 2.4, 0.5 + Math.random() * 0.8, 0.9, 0, 0.6);
      }
    }
    this._mouth += ((0.25 + speed01*0.75) - this._mouth) * Math.min(simDt*3, 1);
    if (this._writeSpine()) this._upload();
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
  reset() {
    this._history.length = 0;
    this._emerge = 0;
    this._seeded = false;
    this.mesh.isVisible = false;
  }
  async warmUp() {
    this._emerge = 1; // visible for pipeline compile behind loading screen
    this.seedSpine();
    this._upload();
    this.sync();
    await whenReady(this.material, "worm material", [this.mesh, false]);
    for (const d of this._depthMats) await whenReady(d, d.name, [this.mesh, false]);
    if (this.prepassMat) await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
    this._emerge = 0;
    this.mesh.isVisible = false;
  }
}
