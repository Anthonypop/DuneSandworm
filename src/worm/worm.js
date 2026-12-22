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
import {
  buildWormMesh, WORM_LENGTH, radiusAt, RIDER_ARC,
  SADDLE_TOP_RATIO, SADDLE_FLAT_HALF, RIDE_CREST_ABOVE, WORM_BURY_DEPTH,
} from "./wormGeometry.js";

const STATIONS = 96;
const WORM_CASCADES = 2;
const RIDE_ARCS = [3, 10, 18, 28];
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
    this._bootL = new Vector4(0, -1e6, 0, 0);
    this._bootR = new Vector4(0, -1e6, 0, 0);
    this._bootAxes = new Vector4(0, 1, 0, 1);
    this._cum = new Float32Array(256);
    this.material = this._makeMaterial();
    this.mesh.material = this.material;
    this.mesh.renderingGroupId = 1;
    this.mesh.isVisible = false;
    this._depthMats = [];
    this.prepassMat = null;
    this._time = 0; this._mouth = 0; this._seeded = false; this._warned = false;
    this._emerge = 0; // 0 underground hidden, 1 fully riding. Surf-gated.
    this._speed01 = 0; this._lean = 0; this.spray = null; this._sprayAcc = 0; this._kickAcc = 0;
    this._camPos = new Vector3();
    this.deform = terrain && terrain.deform ? terrain.deform : null;
    this._stations = new Float32Array(STATIONS * 3);
    this._stationDir = new Float32Array(STATIONS * 2);
    this._stationLock = new Float32Array(STATIONS);
    this._stationRad = new Float32Array(STATIONS);
    for (let i = 0; i < STATIONS; i++) {
      const t = i / (STATIONS - 1);
      const arc = t * WORM_LENGTH;
      const r = radiusAt(arc);
      const dorsalH = (arc >= 1.8 && arc <= 56.5 && Math.abs(arc - RIDER_ARC) >= 4.0)
        ? (0.38 * Math.min(1, r / 2.4) + 0.08)
        : 0;
      const uHead = Math.min(Math.max((0.13 - t) / 0.13, 0), 1);
      const headMask = uHead * uHead * (3 - 2 * uHead);
      this._stationRad[i] = Math.max(r * (1 + 0.22 * headMask), r + dorsalH * 0.5);
    }
    this.contactError = 0; // crest minus foot height at rider station, metres
    this._sandOwed = 0; this._prevEmerge = 0; this._brushesLast = 0;
    this._prevX = 0; this._prevZ = 0;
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
        "ambientIntensity", "sssStrength",
        "bootContactL", "bootContactR", "bootAxes",
        ...SPELL_LIGHT_UNIFORMS],
      samplers: ["wormTex", "skyLUT", "cascade0", "cascade1", "cascade2"],
      shaderLanguage: ShaderLanguage.WGSL,
    });
    mat.backFaceCulling = true;
    mat.setTexture("wormTex", this.dataTex);
    mat.setTexture("skyLUT", this.sky.lut);
    for (let i = 0; i < CASCADE_COUNT; i++) mat.setTexture("cascade" + i, this.shadows.maps[i]);
    mat.setArray4("wormAlbedo", ALBEDO);
    mat.setVector4("bootContactL", this._bootL);
    mat.setVector4("bootContactR", this._bootR);
    mat.setVector4("bootAxes", this._bootAxes);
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
    mat.backFaceCulling = true;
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
    mat.backFaceCulling = true;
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
      this._stations[i * 3] = x; this._stations[i * 3 + 1] = y; this._stations[i * 3 + 2] = z;
      this._stationDir[i * 2] = fx; this._stationDir[i * 2 + 1] = fz;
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
    const nHist = Math.min(hist.length, this._cum.length);
    const cum = this._cum;
    cum[0] = 0;
    for (let i = 1; i < nHist; i++) {
      const dx = hist[i][0] - hist[i - 1][0];
      const dy = hist[i][1] - hist[i - 1][1];
      const dz = hist[i][2] - hist[i - 1][2];
      cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    const total = cum[nHist - 1];
    const ch = this.controller;
    const fx = Math.sin(ch.facing);
    const fz = Math.cos(ch.facing);
    const sadRx = fz;
    const sadRz = -fx;
    const hasAnchor = Number.isFinite(ch.position.x) && Number.isFinite(ch.wormCrestY);
    const wSlope = Number.isFinite(ch.wormSlope) ? ch.wormSlope : 0;
    const airLift = (Number.isFinite(ch.airHeight) && ch.airHeight > 0 && Number.isFinite(ch.emerge) && ch.emerge > 0.45)
      ? ch.airHeight
      : 0;
    const st = this._stations;
    const stLock = this._stationLock;

    // Pass 1: compute all 96 station world positions (x, y, z) and lock weights.
    let seg = 1;
    for (let i = 0; i < STATIONS; i++) {
      const t = i / (STATIONS - 1);
      const arc = t * WORM_LENGTH;
      const d = Math.min(arc, total);
      while (seg < nHist - 1 && cum[seg] < d) seg++;
      const segLen = Math.max(cum[seg] - cum[seg - 1], 1e-6);
      const lt = Math.min(Math.max((d - cum[seg - 1]) / segLen, 0), 1);
      const a = hist[seg - 1], b = hist[seg];
      let x = a[0] + (b[0] - a[0]) * lt;
      let y = a[1] + (b[1] - a[1]) * lt;
      let z = a[2] + (b[2] - a[2]) * lt;
      // Extend straight past history end along last direction
      if (arc > total) {
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const l = Math.max(Math.sqrt(dx * dx + dz * dz), 1e-6);
        x = b[0] + (dx / l) * (arc - total);
        z = b[2] + (dz / l) * (arc - total);
        y = b[1];
      }
      // Flat-top lock window around RIDER_ARC: lock = 1.0 across the full
      // saddle platform (±SADDLE_FLAT_HALF) so boots stay locked within <= 2 mm.
      const dArc = Math.max(0, Math.abs(arc - RIDER_ARC) - SADDLE_FLAT_HALF);
      const lockW = Math.exp(-Math.pow(dArc / 5.0, 2));
      const lock = lockW;
      const free = 1 - lock;
      stLock[i] = lockW;

      const groundY = this.terrain.surfaceHeightAt
        ? this.terrain.surfaceHeightAt(x, z)
        : this.terrain.heightAt(x, z);
      const rad = radiusAt(arc);
      if (Number.isFinite(groundY)) {
        let topAbove;
        if (arc < RIDER_ARC) {
          const u = arc / RIDER_ARC;
          const s = u * u * (3 - 2 * u);
          const breachLift = Math.sin(this._emerge * Math.PI) * 0.65 * (1 - s);
          topAbove = 2.65 + breachLift + (RIDE_CREST_ABOVE - 2.65) * s;
        } else {
          const u = Math.min(1, (arc - RIDER_ARC) / (WORM_LENGTH - RIDER_ARC));
          const s = u * u * (3 - 2 * u);
          const tailFade = Math.min(1, Math.max(0, (WORM_LENGTH - arc) / 11.0));
          // Rolling serpentine coils heaving smoothly between 0.35 m and 1.15 m above sand
          const coilWave = 0.75 + 0.40 * Math.sin(arc * 0.21 - this._time * 1.9);
          const coilTarget = 0.15 + (coilWave - 0.15) * tailFade;
          topAbove = RIDE_CREST_ABOVE + (coilTarget - RIDE_CREST_ABOVE) * Math.min(1, s * 2.2) * free;
        }
        const eRaw = Math.min(Math.max(this._emerge * 1.15 - t * 0.15, 0), 1);
        const e = eRaw * eRaw * (3 - 2 * eRaw);
        let topY = groundY - WORM_BURY_DEPTH + (WORM_BURY_DEPTH + topAbove) * e;
        if (airLift > 0) {
          const trailDist = arc > RIDER_ARC ? (arc - RIDER_ARC) : 0;
          topY += airLift * Math.exp(-trailDist * 0.045);
        }
        y = topY - rad;
      }

      let dirx = a[0] - b[0], dirz = a[2] - b[2];
      const dl = Math.max(Math.sqrt(dirx * dirx + dirz * dirz), 1e-6);
      dirx /= dl; dirz /= dl;
      const swayRx = dirz, swayRz = -dirx;
      const sway = Math.sin(arc * 0.32 - this._time * 2.6) * 0.55 * (0.55 + this._speed01) * Math.min(arc / 14, 1) * free;
      x += swayRx * sway;
      z += swayRz * sway;

      if (lock > 0 && hasAnchor) {
        const along = RIDER_ARC - arc;
        const anchorX = ch.position.x + fx * along;
        const anchorZ = ch.position.z + fz * along;
        const crestBaseY = airLift > 0 ? (ch.wormCrestY + airLift) : ch.wormCrestY;
        const anchorY = crestBaseY + along * wSlope - rad * SADDLE_TOP_RATIO;
        x += (anchorX - x) * lock;
        z += (anchorZ - z) * lock;
        y += (anchorY - y) * lock;
        if (Math.abs(arc - RIDER_ARC) < 0.4) {
          this.contactError = (y + rad * SADDLE_TOP_RATIO) - (crestBaseY + along * wSlope);
        }
      }

      st[i * 3] = x;
      st[i * 3 + 1] = y;
      st[i * 3 + 2] = z;
    }

    // Pass 2: true 3D spine tangents, orthonormal banked frames, and saddle frame lock.
    for (let i = 0; i < STATIONS; i++) {
      const t = i / (STATIONS - 1);
      const arc = t * WORM_LENGTH;
      const iPrev = i === 0 ? 0 : i - 1;
      const iNext = i === STATIONS - 1 ? STATIONS - 1 : i + 1;
      let tx = st[iPrev * 3] - st[iNext * 3];
      let ty = st[iPrev * 3 + 1] - st[iNext * 3 + 1];
      let tz = st[iPrev * 3 + 2] - st[iNext * 3 + 2];
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-5) {
        tx /= tLen; ty /= tLen; tz /= tLen;
      } else {
        tx = fx; ty = 0; tz = fz;
      }

      const hLen = Math.hypot(tx, tz);
      this._stationDir[i * 2] = hLen > 1e-5 ? tx / hLen : fx;
      this._stationDir[i * 2 + 1] = hLen > 1e-5 ? tz / hLen : fz;

      // right0 = normalize(cross((0, 1, 0), T)) = normalize((tz, 0, -tx))
      let r0x = tz, r0y = 0, r0z = -tx;
      const r0Len = Math.hypot(r0x, r0z);
      if (r0Len > 1e-5) {
        r0x /= r0Len; r0z /= r0Len;
      } else {
        r0x = sadRx; r0z = sadRz;
      }
      // up0 = normalize(cross(T, right0))
      let u0x = ty * r0z - tz * r0y;
      let u0y = tz * r0x - tx * r0z;
      let u0z = tx * r0y - ty * r0x;
      const u0Len = Math.hypot(u0x, u0y, u0z) || 1;
      u0x /= u0Len; u0y /= u0Len; u0z /= u0Len;

      // Orthonormal bank rotation around T (fades to 0 inside the saddle)
      const lockW = stLock[i];
      const bankAngle = -this._lean * 0.45 * this._emerge * (1 - lockW);
      const cb = Math.cos(bankAngle), sb = Math.sin(bankAngle);
      let rX = cb * r0x + sb * u0x;
      let rY = cb * r0y + sb * u0y;
      let rZ = cb * r0z + sb * u0z;
      let uX = -sb * r0x + cb * u0x;
      let uY = -sb * r0y + cb * u0y;
      let uZ = -sb * r0z + cb * u0z;

      // Inside the saddle, smoothly blend to strictly level (sadR, (0, 1, 0)) so
      // up.y === 1.0 across the full rider deck even on steep 15° dunes.
      if (lockW > 0) {
        rX += (sadRx - rX) * lockW;
        rY += (0 - rY) * lockW;
        rZ += (sadRz - rZ) * lockW;
        const rLen = Math.hypot(rX, rY, rZ) || 1;
        rX /= rLen; rY /= rLen; rZ /= rLen;

        uX += (0 - uX) * lockW;
        uY += (1 - uY) * lockW;
        uZ += (0 - uZ) * lockW;
        const dotRU = rX * uX + rY * uY + rZ * uZ;
        uX -= rX * dotRU; uY -= rY * dotRU; uZ -= rZ * dotRU;
        const uLen = Math.hypot(uX, uY, uZ) || 1;
        uX /= uLen; uY /= uLen; uZ /= uLen;
      }

      const o = i * 4;
      this._texData[o] = st[i * 3];
      this._texData[o + 1] = st[i * 3 + 1];
      this._texData[o + 2] = st[i * 3 + 2];
      this._texData[o + 3] = arc;
      const o1 = (STATIONS + i) * 4;
      this._texData[o1] = rX; this._texData[o1 + 1] = rY; this._texData[o1 + 2] = rZ; this._texData[o1 + 3] = 1;
      const o2 = (STATIONS * 2 + i) * 4;
      this._texData[o2] = uX; this._texData[o2 + 1] = uY; this._texData[o2 + 2] = uZ; this._texData[o2 + 3] = this._mouth;
    }
    return true;
  }

  /**
   * Soft camera arm ceiling over the sandworm body (zero allocations).
   * Returns -Infinity when the worm is hidden or submerged.
   */
  surfaceCeilingAt(x, z) {
    if (!this.mesh.isVisible || this._emerge <= 0.02) return -Infinity;
    let best = -Infinity;
    const st = this._stations;
    const rads = this._stationRad;
    for (let i = 0; i < STATIONS; i++) {
      const o = i * 3;
      const dx = x - st[o];
      const dz = z - st[o + 2];
      const rSoft = rads[i] * 1.25 + 0.85;
      const d2 = dx * dx + dz * dz;
      if (d2 < rSoft * rSoft) {
        const ceil = st[o + 1] + Math.sqrt(rSoft * rSoft - d2);
        if (ceil > best) best = ceil;
      }
    }
    return best;
  }

  /**
   * Hard 3D point-to-segment capsule clearance check across all STATIONS - 1
   * spine segments (zero allocations). Mutates `pos` in place if inside.
   */
  pushOutCamera(pos, minClearance = 0.65) {
    if (!this.mesh.isVisible || this._emerge <= 0.02) return false;
    const st = this._stations;
    const rads = this._stationRad;
    let pushed = false;
    for (let iter = 0; iter < 2; iter++) {
      let hit = false;
      for (let i = 0; i < STATIONS - 1; i++) {
        const o0 = i * 3, o1 = o0 + 3;
        const ax = st[o0], ay = st[o0 + 1], az = st[o0 + 2];
        const bx = st[o1], by = st[o1 + 1], bz = st[o1 + 2];
        const abx = bx - ax, aby = by - ay, abz = bz - az;
        const abLen2 = abx * abx + aby * aby + abz * abz;
        let u = 0;
        if (abLen2 > 1e-8) {
          u = ((pos.x - ax) * abx + (pos.y - ay) * aby + (pos.z - az) * abz) / abLen2;
          if (u < 0) u = 0;
          else if (u > 1) u = 1;
        }
        const cx = ax + abx * u;
        const cy = ay + aby * u;
        const cz = az + abz * u;
        const segRad = rads[i] + (rads[i + 1] - rads[i]) * u;
        const rHard = segRad * 1.22 + minClearance;
        const dx = pos.x - cx, dy = pos.y - cy, dz = pos.z - cz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < rHard * rHard) {
          const d = Math.sqrt(d2);
          let nx, ny, nz;
          if (d > 1e-5) {
            nx = dx / d; ny = dy / d; nz = dz / d;
          } else {
            nx = 0; ny = 1; nz = 0;
          }
          // Redirect downward pushes upward so camera is never pushed underground.
          if (ny < 0.15) {
            ny = 0.35;
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
          }
          pos.x = cx + nx * rHard;
          pos.y = cy + ny * rHard;
          pos.z = cz + nz * rHard;
          pushed = true;
          hit = true;
        }
      }
      if (!hit) break;
    }
    return pushed;
  }

  /**
   * Zero-allocation 3D cloth clearance check against worm hide and dorsal plates
   * across stations 12..40 (arc ~8..26 m). Mutates `arr[offset..offset+2]` in place.
   */
  pushOutClothPoint(arr, offset, clearance = 0.08) {
    if (!this.mesh.isVisible || this._emerge <= 0.02) return false;
    const st = this._stations;
    let px = arr[offset];
    let py = arr[offset + 1];
    let pz = arr[offset + 2];
    let pushed = false;
    const invSpan = WORM_LENGTH / (STATIONS - 1);

    for (let i = 12; i <= 40; i++) {
      const o0 = i * 3;
      const o1 = o0 + 3;
      const ax = st[o0], ay = st[o0 + 1], az = st[o0 + 2];
      const bx = st[o1], by = st[o1 + 1], bz = st[o1 + 2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const abLen2 = abx * abx + aby * aby + abz * abz;
      let u = 0;
      if (abLen2 > 1e-8) {
        u = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLen2;
        if (u < 0) u = 0;
        else if (u > 1) u = 1;
      }
      const cx = ax + abx * u;
      const cy = ay + aby * u;
      const cz = az + abz * u;
      const dx = px - cx;
      const dy = py - cy;
      const dz = pz - cz;
      const arc = (i + u) * invSpan;
      const rad = radiusAt(arc);
      const distRider = Math.abs(arc - RIDER_ARC);
      let surfRad = rad;
      if (dy > 0.35 * rad) {
        if (distRider < 4.0) {
          const dS = Math.max(0, distRider - SADDLE_FLAT_HALF);
          const saddle = Math.exp(-(dS * dS) / (2.8 * 2.8));
          surfRad = rad * (1 + (SADDLE_TOP_RATIO - 1) * saddle);
        } else {
          surfRad = rad + (0.38 * Math.min(1, rad / 2.4) + 0.08);
        }
      }
      const rLimit = surfRad + clearance;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < rLimit * rLimit) {
        const d = Math.sqrt(d2);
        let nx, ny, nz;
        if (d > 1e-5) {
          nx = dx / d; ny = dy / d; nz = dz / d;
        } else {
          nx = 0; ny = 1; nz = 0;
        }
        if (ny < 0.35) {
          ny = 0.35;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
        }
        px = cx + nx * rLimit;
        py = cy + ny * rLimit;
        pz = cz + nz * rLimit;
        pushed = true;
      }
    }

    if (pushed) {
      arr[offset] = px;
      arr[offset + 1] = py;
      arr[offset + 2] = pz;
    }
    return pushed;
  }

  _brush(f, x, z, r, dep, berm, comp, yaw, elong, edge) {
    if (
      !Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(r) ||
      !Number.isFinite(dep) || !Number.isFinite(berm)
    ) return;
    f.brush(x, z, r, dep, berm, comp, 0, yaw, elong, edge);
    this._brushesLast++;
  }

  // SAND REACTS, round 11 physics department. Every worm state writes
  // brushes into the shared deformation buffer: buried bulge, breach/dive
  // sheets, riding trench with outer berms, and tail sweep.
  // Budget: distance gated, peak <= 22 brushes per frame against 96 cap.
  _sandReact(dt, moved) {
    const f = this.deform, ch = this.controller;
    this._brushesLast = 0;
    if (!f || !Number.isFinite(dt) || dt <= 0) return;
    const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
    const rx = fz, rz = -fx;
    const headYaw = Math.atan2(fz, fx);
    const emergeRate = (this._emerge - this._prevEmerge) / dt;
    this._prevEmerge = this._emerge;
    this._sandOwed += moved;
    const timed = this._emerge > 0.02 && this._emerge < 0.98;
    if (this._sandOwed < 0.85 && !timed) return;
    const k = Math.min(Math.max(this._sandOwed, timed ? dt * Math.max(ch.speed, 2) : 0), 1.4);
    this._sandOwed = 0;

    // 1. Buried bulge ahead of head (3 brushes)
    if (this._emerge < 0.85 && emergeRate >= -0.05) {
      const bx = ch.position.x + fx * 17, bz = ch.position.z + fz * 17;
      this._brush(f, bx, bz, 3.6, -0.38 * k, 0.30 * k, 0.2 * k, headYaw, 1.9, 0.9);
      this._brush(f, bx - rx * 3.8, bz - rz * 3.8, 1.8, 0, 0.32 * k, 0, headYaw, 2.2, 1.0);
      this._brush(f, bx + rx * 3.8, bz + rz * 3.8, 1.8, 0, 0.32 * k, 0, headYaw, 2.2, 1.0);
    }

    // 2. Breach / dive transition along rising/sinking body (4-5 brushes)
    if (Math.abs(emergeRate) > 0.05 && this._emerge > 0.03 && this._emerge < 0.99) {
      const rising = emergeRate > 0;
      const amp = Math.min(Math.abs(emergeRate), 1.6) * dt * 2.2;
      for (let arc = 2; arc <= 26; arc += 8) {
        const i = Math.min(STATIONS - 1, Math.round(arc / WORM_LENGTH * (STATIONS - 1)));
        const sx = this._stations[i * 3], sz = this._stations[i * 3 + 2];
        const sdx = this._stationDir[i * 2], sdz = this._stationDir[i * 2 + 1];
        const syaw = Math.atan2(sdz, sdx);
        if (rising) this._brush(f, sx, sz, radiusAt(arc) * 1.05, 0.55 * amp, 0.65 * amp, 0.5 * amp, syaw, 1.5, 1.0);
        else this._brush(f, sx, sz, radiusAt(arc) * 1.05, -0.30 * amp, 0, -0.3 * amp, syaw, 1.5, 1.0);
      }
      // On dive, avalanche loose sand back up to groundY under the dismounting
      // rider so the rider steps onto filled sand instead of hovering over a deep pit.
      if (!rising && this._emerge > 0.45) {
        this._brush(f, ch.position.x, ch.position.z, 2.6, -0.22 * amp, 0, -0.4 * amp, headYaw, 1.5, 0.85);
      }
    }

    // 3. Riding trench + outer berms (12 brushes) + visible tail sweep (3 brushes)
    // Pause digging once actively diving so dive-collapse refill restores ground level.
    if (this._emerge > 0.35 && ch.speed > 1.2 && (ch.surfActive || emergeRate >= -0.05)) {
      const lean = this._lean;
      const sideL = 0.5 + lean * 0.5, sideR = 0.5 - lean * 0.5;
      const depthK = 0.85 * k * this._emerge * Math.min(1, ch.speed / 7);
      for (let s = 0; s < RIDE_ARCS.length; s++) {
        const arc = RIDE_ARCS[s];
        const i = Math.min(STATIONS - 1, Math.round(arc / WORM_LENGTH * (STATIONS - 1)));
        const sx = this._stations[i * 3], sz = this._stations[i * 3 + 2];
        const sdx = this._stationDir[i * 2], sdz = this._stationDir[i * 2 + 1];
        const srx = sdz, srz = -sdx;
        const syaw = Math.atan2(sdz, sdx);
        const rad = radiusAt(arc);
        this._brush(f, sx, sz, rad * 0.88, depthK, depthK * 0.55, 2.2 * k, syaw, 1.7, 0.7);
        const off = rad + 0.95;
        this._brush(f, sx - srx * off, sz - srz * off, 1.15, 0, depthK * sideL * 1.85, 0, syaw, 1.9, 1.0);
        this._brush(f, sx + srx * off, sz + srz * off, 1.15, 0, depthK * sideR * 1.85, 0, syaw, 1.9, 1.0);
      }
      for (let arc = 34; arc <= 46; arc += 6) {
        const i = Math.min(STATIONS - 1, Math.round(arc / WORM_LENGTH * (STATIONS - 1)));
        const sx = this._stations[i * 3], sz = this._stations[i * 3 + 2];
        const sdx = this._stationDir[i * 2], sdz = this._stationDir[i * 2 + 1];
        const srx = sdz, srz = -sdx;
        const syaw = Math.atan2(sdz, sdx);
        const sweep = Math.sin(arc * 0.32 - this._time * 2.6);
        this._brush(
          f,
          sx + srx * sweep * 1.6, sz + srz * sweep * 1.6, 1.25,
          0.25 * k, 0.42 * k * Math.abs(sweep), 0.4 * k, syaw, 1.8, 1.0
        );
      }
    }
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
    if (surfWant === 1 && !this._wasSurf) this._history.length = 0; // fresh press, align body to facing
    this._wasSurf = surfWant === 1;
    // Single source of truth: read emergence directly from CharacterController
    // so worm deck and rider boots are locked to the exact same value every frame.
    this._emerge = Number.isFinite(ch.emerge) ? Math.min(Math.max(ch.emerge, 0), 1) : 0;
    if (this._emerge <= 0.015 && !ch.surfActive) {
      this._prevX = ch.position.x;
      this._prevZ = ch.position.z;
      this._prevEmerge = this._emerge;
      this._sandOwed = 0;
      this._sprayAcc = 0;
      this._kickAcc = 0;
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
    const mouthTarget = (this._emerge > 0.15 && this._emerge < 0.85)
      ? 0.95
      : (0.25 + speed01 * 0.70);
    this._mouth += (mouthTarget - this._mouth) * Math.min(simDt * 4.5, 1);
    if (this._writeSpine()) this._upload();

    // Breach flank spray: spawned outboard along actual curved spine stations 0..24 m.
    if (this.spray && this._emerge > 0.08 && this._emerge < 0.92) {
      this._sprayAcc += (this._emerge < 0.45 ? 180 : 300) * simDt;
      const n = Math.floor(this._sprayAcc);
      this._sprayAcc -= n;
      const vxIn = ch.velocity.x * 0.35;
      const vzIn = ch.velocity.z * 0.35;
      for (let k = 0; k < n; k++) {
        const arc = Math.random() * 24;
        const i = Math.min(STATIONS - 1, Math.round((arc / WORM_LENGTH) * (STATIONS - 1)));
        const sx = this._stations[i * 3], sz = this._stations[i * 3 + 2];
        const srx = this._stationDir[i * 2 + 1], srz = -this._stationDir[i * 2];
        const side = Math.random() < 0.5 ? -1 : 1;
        const rad = radiusAt(arc);
        const lat = rad * (0.85 + Math.random() * 0.40);
        const px2 = sx + srx * side * lat;
        const pz2 = sz + srz * side * lat;
        const gy = this.terrain.heightAt(px2, pz2);
        if (!Number.isFinite(gy)) continue;
        const outSpd = 2.5 + Math.random() * 3.5;
        const upSpd = 2.8 + Math.random() * 4.0;
        const isClod = Math.random() >= 0.72;
        this.spray.emit(
          px2, gy + 0.18 + Math.random() * 0.25, pz2,
          srx * side * outSpd + vxIn + (Math.random() - 0.5) * 0.8,
          upSpd,
          srz * side * outSpd + vzIn + (Math.random() - 0.5) * 0.8,
          isClod ? 0.028 + Math.random() * 0.030 : 0.09 + Math.random() * 0.13,
          isClod ? 0.8 + Math.random() * 0.5 : 0.7 + Math.random() * 0.7,
          isClod ? 1 : 0,
          isClod ? 0.65 : 1.3 + Math.random() * 0.7
        );
      }
    } else {
      this._sprayAcc = 0;
    }

    // Smooth continuous crest feet kick spray while riding.
    if (this.spray && this._emerge > 0.4 && ch.speed > 2.0) {
      this._kickAcc += 45 * (0.3 + speed01) * simDt;
      const nk = Math.floor(this._kickAcc);
      this._kickAcc -= nk;
      if (nk > 0) {
        const fxk = Math.sin(ch.facing), fzk = Math.cos(ch.facing);
        const rxk = fzk, rzk = -fxk;
        const vxIn = ch.velocity.x * 0.45;
        const vzIn = ch.velocity.z * 0.45;
        for (let j = 0; j < nk; j++) {
          const side = (j & 1) === 0 ? -0.17 : 0.17;
          const clod = Math.random() < 0.28;
          const back = 1.0 + Math.random() * 2.2;
          const out = (side > 0 ? 1 : -1) * (0.5 + Math.random() * 1.4);
          this.spray.emit(
            ch.position.x + rxk * side + (Math.random() - 0.5) * 0.12,
            ch.position.y + 0.06,
            ch.position.z + rzk * side + (Math.random() - 0.5) * 0.12,
            -fxk * back + rxk * out + vxIn,
            0.9 + Math.random() * 1.8,
            -fzk * back + rzk * out + vzIn,
            clod ? 0.016 + Math.random() * 0.014 : 0.024 + Math.random() * 0.020,
            0.45 + Math.random() * 0.40,
            clod ? 1 : 0,
            clod ? 0.9 : 1.6
          );
        }
      }
    } else {
      this._kickAcc = 0;
    }

    const movedSand = Math.hypot(ch.position.x - this._prevX, ch.position.z - this._prevZ);
    this._prevX = ch.position.x; this._prevZ = ch.position.z;
    this._sandReact(simDt, movedSand);
    this.sync();
  }
  setBootContacts(bootContactFloat8, bootAxesFloat4) {
    if (bootContactFloat8) {
      this._bootL.set(
        bootContactFloat8[0], bootContactFloat8[1],
        bootContactFloat8[2], bootContactFloat8[3]
      );
      this._bootR.set(
        bootContactFloat8[4], bootContactFloat8[5],
        bootContactFloat8[6], bootContactFloat8[7]
      );
    }
    if (bootAxesFloat4) {
      this._bootAxes.set(
        bootAxesFloat4[0], bootAxesFloat4[1],
        bootAxesFloat4[2], bootAxesFloat4[3]
      );
    }
    this.material.setVector4("bootContactL", this._bootL);
    this.material.setVector4("bootContactR", this._bootR);
    this.material.setVector4("bootAxes", this._bootAxes);
  }
  sync(cameraPos) {
    if (cameraPos) this._camPos.copyFrom(cameraPos);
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
    m.setFloat("shadowBias", 0.012);
    m.setFloat("fogDensity", S.fogDensity);
    m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
    m.setFloat("fogStart", S.fogStart);
    m.setFloat("aerialStrength", S.aerialStrength);
    m.setFloat("ambientIntensity", S.ambientIntensity);
    m.setFloat("sssStrength", S.sssStrength);
    m.setVector4("bootContactL", this._bootL);
    m.setVector4("bootContactR", this._bootR);
    m.setVector4("bootAxes", this._bootAxes);
    for (const d of this._depthMats) { d.setFloat("wormCount", STATIONS); d.setFloat("wormTime", this._time); }
    if (this.prepassMat) { this.prepassMat.setFloat("wormCount", STATIONS); this.prepassMat.setFloat("wormTime", this._time); }
  }
  reset() {
    this._history.length = 0;
    this._emerge = 0;
    this._prevEmerge = 0;
    this._sandOwed = 0;
    this._sprayAcc = 0;
    this._kickAcc = 0;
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
