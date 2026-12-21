// Round 11 desert world identity. Original procedural landmarks merged
// into one mesh, one draw call: rock spires, ruined arches, wreckage,
// harvester silhouette, spice crystals, banner poles, desert plants.
// Placement keeps the spawn bowl clear and never blocks riding lines
// near the start. Same lighting pattern as the worm, warmed up.
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";
import { S } from "../core/settings.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";

const ALBEDO = new Float32Array([
  0.190, 0.120, 0.072, 0.92, // 0 rock
  0.300, 0.205, 0.125, 0.88, // 1 sandstone ruin
  0.110, 0.085, 0.070, 0.55, // 2 dark wreck metal
  0.230, 0.150, 0.085, 0.62, // 3 rusted hull
  0.085, 0.105, 0.055, 0.85, // 4 desert plant
  0.500, 0.160, 0.030, 0.75, // 5 banner spice cloth
  0.420, 0.190, 0.045, 0.30, // 6 glowing spice crystal
  0.260, 0.180, 0.110, 0.80, // 7 pale bone and timber
]);
const _splits = new Vector4();
let seed = 1337;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

class Builder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.aux = []; this.idx = [];
    this.obstacles = []; this._mark = null; }
  begin(x, z, radius, height, slot, kind) {
    this._mark = { x, z, radius, height, slot, kind, start: this.pos.length / 3 };
  }
  end() {
    if (!this._mark) return;
    this._mark.count = this.pos.length / 3 - this._mark.start;
    this._mark.alive = true; this._mark.respawnAt = 0;
    this.obstacles.push(this._mark); this._mark = null;
  }
  vert(x, y, z, nx, ny, nz, slot, ao) {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz);
    this.uv.push(x * 0.08, z * 0.08); this.aux.push(slot, ao);
    return i;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // Tapered prism between two centres, radial segments, yaw twist.
  prism(x0, y0, z0, r0, x1, y1, z1, r1, slot, seg = 7, twist = 0) {
    // Multi-ring displaced loft: silhouette detail and strata AO, the
    // code-side stand-in for a Blender displacement bake.
    const RINGS = 5, rows = [];
    for (let j = 0; j <= RINGS; j++) {
      const t = j / RINGS;
      const cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t, cz = z0 + (z1 - z0) * t;
      const r = (r0 + (r1 - r0) * t) * (1 + 0.10 * Math.sin(t * 9 + cx));
      const ao = 0.5 + 0.45 * t + 0.12 * Math.sin(t * 22);
      const row = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2 + twist + t * 0.35;
        const wob = 1 + 0.20 * Math.sin(a * 3 + cx * 0.7 + t * 4)
          + 0.11 * Math.sin(a * 7 - cz * 0.5 + t * 9)
          + 0.06 * Math.sin(a * 13 + t * 17);
        row.push(this.vert(cx + Math.sin(a) * r * wob, cy, cz + Math.cos(a) * r * wob,
          Math.sin(a), 0.25, Math.cos(a), slot, Math.min(ao, 1)));
      }
      rows.push(row);
    }
    for (let j = 0; j < RINGS; j++)
      for (let i = 0; i < seg; i++) this.quad(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]);
    const tip = this.vert(x1, y1 + r1 * 0.7, z1, 0, 1, 0, slot, 1);
    for (let i = 0; i < seg; i++) this.tri(rows[RINGS][i], rows[RINGS][i + 1], tip);
  }
  box(cx, cy, cz, sx, sy, sz, yaw, slot, tilt = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const corners = [];
    for (const [lx, ly, lz] of [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]) {
      const x = lx * sx / 2, y = ly * sy / 2, z = lz * sz / 2;
      const ty = y * Math.cos(tilt) - z * Math.sin(tilt);
      const tz = y * Math.sin(tilt) + z * Math.cos(tilt);
      corners.push([cx + x * c + tz * s, cy + ty, cz - x * s + tz * c]);
    }
    const faces = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
    for (const f of faces) {
      const [a, b, cc] = [corners[f[0]], corners[f[1]], corners[f[2]]];
      const ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
      const vx = cc[0]-a[0], vy = cc[1]-a[1], vz = cc[2]-a[2];
      let nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
      const l = Math.max(Math.hypot(nx, ny, nz), 1e-6); nx/=l; ny/=l; nz/=l;
      const ids = f.map((i) => this.vert(corners[i][0], corners[i][1], corners[i][2], nx, ny, nz, slot, 0.8));
      this.quad(ids[0], ids[1], ids[2], ids[3]);
    }
  }
}

export class DesertProps {
  constructor(scene, sky, shadows, terrain) {
    this.scene = scene; this.sky = sky; this.shadows = shadows; this.terrain = terrain;
    this._camPos = new Vector3();
    const B = new Builder();
    const ground = (x, z) => { const y = terrain.heightAt(x, z); return Number.isFinite(y) ? y : 0; };
    const place = (minR, maxR) => {
      const a = rnd() * Math.PI * 2, r = minR + rnd() * (maxR - minR);
      return [Math.sin(a) * r, Math.cos(a) * r];
    };
    // Rock spire clusters, landmark scale.
    for (let i = 0; i < 26; i++) {
      const [x, z] = place(70, 300); const y = ground(x, z);
      const h = 14 + rnd() * 30;
      B.begin(x, z, 6.5, h, 0, "spire");
      B.prism(x, y - 3, z, 3.2 + rnd() * 3.4, x + (rnd()-0.5)*6, y + h, z + (rnd()-0.5)*6, 0.5 + rnd(), 0, 8, rnd() * 3);
      B.prism(x + 4 + rnd()*5, y - 2, z + (rnd()-0.5)*7, 1.8 + rnd()*2, x + 5, y + h*0.55, z, 0.4, 0, 7, rnd()*3);
      B.end();
    }
    // Ruined arches and broken towers.
    for (let i = 0; i < 10; i++) {
      const [x, z] = place(85, 260); const y = ground(x, z); const yaw = rnd() * Math.PI;
      B.begin(x, z, 9, 13, 1, "arch");
      const dx = Math.cos(yaw), dz = -Math.sin(yaw);
      B.box(x - dx*7, y + 5, z - dz*7, 3.2, 13, 3.2, yaw, 1);
      B.box(x + dx*7, y + 4, z + dz*7, 3.2, 11, 3.2, yaw, 1);
      B.box(x, y + 11.8, z, 17.5, 2.4, 3.4, yaw, 1);
      B.box(x + dx*13, y + 2.2, z + dz*13, 4.5, 5.5, 4.5, yaw + 0.4, 1, 0.18);
      B.end();
    }
    // Wreckage: tilted hull slabs, ribs, engine ring.
    for (let i = 0; i < 8; i++) {
      const [x, z] = place(75, 240); const y = ground(x, z); const yaw = rnd() * Math.PI * 2;
      B.begin(x, z, 9, 7, 3, "wreck");
      B.box(x, y + 2.4, z, 16 + rnd()*10, 3.4, 6, yaw, 3, 0.22);
      B.box(x, y + 5.2, z, 9, 2.2, 4.4, yaw + 0.15, 2, -0.12);
      for (let rI = -2; rI <= 2; rI++) {
        B.prism(x + Math.sin(yaw)*rI*3.4, y - 1, z + Math.cos(yaw)*rI*3.4, 0.35,
          x + Math.sin(yaw)*rI*3.4, y + 6.5, z + Math.cos(yaw)*rI*3.4, 0.18, 2, 5);
      }
      B.end();
    }
    // Harvester silhouette: long body on legs, intake scoop, mast.
    {
      const [x, z] = [150, -120]; const y = ground(x, z); const yaw = 0.7;
      B.begin(x, z, 17, 22, 3, "harvester");
      B.box(x, y + 13, z, 46, 9, 15, yaw, 3);
      B.box(x, y + 20, z, 26, 5, 11, yaw, 2);
      B.box(x + Math.sin(yaw)*30, y + 5, z + Math.cos(yaw)*30, 14, 8, 17, yaw, 2, 0.3);
      for (const [lx, lz] of [[-16,-6],[16,-6],[-16,6],[16,6],[0,-7],[0,7]]) {
        const wx = x + lx*Math.cos(yaw) + lz*Math.sin(yaw);
        const wz = z - lx*Math.sin(yaw) + lz*Math.cos(yaw);
        B.prism(wx, ground(wx, wz) - 1, wz, 1.1, wx, y + 10, wz, 0.8, 2, 6);
      }
      B.prism(x, y + 22, z, 0.4, x, y + 38, z, 0.15, 2, 5);
      B.box(x + 3.4, y + 36, z, 7, 2.6, 0.3, yaw, 5);
      B.end();
    }
    // Spice crystal clusters, glowing slot.
    for (let i = 0; i < 34; i++) {
      const [x, z] = place(42, 220); const y = ground(x, z);
      B.begin(x, z, 2.6, 4, 6, "crystal");
      for (let j = 0; j < 4; j++) {
        const cx = x + (rnd()-0.5)*3.4, cz = z + (rnd()-0.5)*3.4;
        B.prism(cx, ground(cx, cz) - 0.4, cz, 0.42 + rnd()*0.4,
          cx + (rnd()-0.5)*1.6, ground(cx, cz) + 1.6 + rnd()*2.6, cz + (rnd()-0.5)*1.6, 0.05, 6, 6, rnd()*3);
      }
      B.end();
    }
    // Banner poles along a riding ring, spice cloth pennants.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.2;
      const x = Math.sin(a) * 96, z = Math.cos(a) * 96; const y = ground(x, z);
      B.begin(x, z, 1.6, 9.5, 7, "banner");
      B.prism(x, y - 0.5, z, 0.22, x, y + 9.5, z, 0.10, 7, 6);
      B.box(x + Math.cos(a)*2.1, y + 8.6, z - Math.sin(a)*2.1, 4.4, 1.5, 0.18, a, 5);
      B.box(x, y + 0.7, z, 2.4, 1.4, 2.4, a, 1);
      B.end();
    }
    // Desert plants: barrel trunks with arms, original design.
    for (let i = 0; i < 40; i++) {
      const [x, z] = place(38, 200); const y = ground(x, z);
      const h = 1.8 + rnd() * 2.2;
      B.begin(x, z, 1.4, h, 4, "plant");
      B.prism(x, y - 0.3, z, 0.42, x, y + h, z, 0.34, 4, 8);
      B.prism(x + 0.55, y + h*0.45, z, 0.20, x + 0.95, y + h*0.85, z, 0.16, 4, 6);
      B.prism(x - 0.55, y + h*0.6, z, 0.18, x - 0.9, y + h*0.95, z, 0.14, 4, 6);
      B.end();
    }
    // Giant rib bones half buried, old worm sign.
    for (let i = 0; i < 7; i++) {
      const [x, z] = place(60, 210); const yaw = rnd() * Math.PI;
      B.begin(x + Math.sin(yaw) * 8.4, z + Math.cos(yaw) * 8.4, 10, 7, 7, "ribs");
      for (let rI = 0; rI < 5; rI++) {
        const bx = x + Math.sin(yaw) * rI * 4.2, bz = z + Math.cos(yaw) * rI * 4.2;
        const y = ground(bx, bz); const h = 7 - Math.abs(rI - 2) * 1.1;
        B.prism(bx - Math.cos(yaw)*3.4, y - 1, bz + Math.sin(yaw)*3.4, 0.34, bx, y + h, bz, 0.20, 7, 6);
        B.prism(bx + Math.cos(yaw)*3.4, y - 1, bz - Math.sin(yaw)*3.4, 0.34, bx, y + h, bz, 0.20, 7, 6);
      }
      B.end();
    }
    const mesh = new Mesh("desertProps", scene);
    const vd = new VertexData();
    vd.positions = B.pos; vd.normals = B.nor; vd.uvs = B.uv; vd.indices = B.idx;
    vd.applyToMesh(mesh);
    mesh.setVerticesData("aux", new Float32Array(B.aux), false, 2);
    mesh.metadata = { triangles: B.idx.length / 3 };
    this.triangles = B.idx.length / 3;
    this.mesh = mesh;
    this.obstacles = B.obstacles;
    this._origPos = new Float32Array(B.pos);
    this._livePos = new Float32Array(B.pos);
    this._time = 0;
    this.onBreak = null; // (obstacle) => shake, audio, spice bonus
    this._initDebris(scene);
    this.material = this._makeMaterial();
    mesh.material = this.material;
    mesh.renderingGroupId = 1;
    mesh.alwaysSelectAsActiveMesh = true;
    this._depthMats = [];
    shadows.registerCaster(mesh, (c) => this._makeDepthMaterial(c), 2);
  }
  _makeMaterial() {
    const mat = new ShaderMaterial("props", this.scene, { vertex: "props", fragment: "props" }, {
      attributes: ["position", "normal", "uv", "aux"],
      uniforms: ["viewProjection", "cameraPos", "sunDir", "sunRadiance", "shR",
        "cascadeMatrices", "cascadeSplits", "cascadeParams", "shadowTexel",
        "shadowSoftness", "shadowBias", "propsAlbedo", "fogDensity",
        "fogHeightFalloff", "fogStart", "aerialStrength", "ambientIntensity",
        "sssStrength", ...SPELL_LIGHT_UNIFORMS],
      samplers: ["skyLUT", "cascade0", "cascade1", "cascade2"],
      shaderLanguage: ShaderLanguage.WGSL,
    });
    mat.backFaceCulling = false;
    mat.setTexture("skyLUT", this.sky.lut);
    for (let i = 0; i < CASCADE_COUNT; i++) mat.setTexture("cascade" + i, this.shadows.maps[i]);
    mat.setArray4("propsAlbedo", ALBEDO);
    return mat;
  }
  _makeDepthMaterial(cascade) {
    const mat = new ShaderMaterial("propsDepth" + cascade, this.scene,
      { vertex: "propsDepth", fragment: "terrainDepth" }, {
        attributes: ["position"], uniforms: ["lightViewProjection"],
        shaderLanguage: ShaderLanguage.WGSL, defines: ["PROPS_CASCADE " + cascade],
      });
    mat.backFaceCulling = false;
    this._depthMats.push(mat);
    return mat;
  }
  registerPrepass(depth) {
    const mat = new ShaderMaterial("propsPrepass", this.scene,
      { vertex: "propsPrepass", fragment: "prepass" }, {
        attributes: ["position"], uniforms: ["viewProjection"],
        shaderLanguage: ShaderLanguage.WGSL,
      });
    mat.backFaceCulling = false;
    this.prepassMat = mat;
    depth.registerCaster(this.mesh, mat);
  }

  // Pooled debris: 240 tetra chunks, one dynamic mesh, zero allocation
  // per frame. Pieces fly, spin, land, sink into sand, then recycle.
  _initDebris(scene) {
    const N = 240;
    this._debris = [];
    const pos = new Float32Array(N * 4 * 3), nor = new Float32Array(N * 4 * 3);
    const uv = new Float32Array(N * 4 * 2), aux = new Float32Array(N * 4 * 2);
    const idx = [];
    for (let i = 0; i < N; i++) {
      this._debris.push({ alive: false, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0,
        rot: 0, spin: 0, size: 1, life: 0, slot: 0 });
      const b = i * 4;
      idx.push(b, b + 1, b + 2, b, b + 3, b + 1, b + 1, b + 3, b + 2, b + 2, b + 3, b);
      for (let v = 0; v < 4; v++) { nor[(b + v) * 3 + 1] = 1; aux[(b + v) * 2 + 1] = 0.85; }
    }
    const mesh = new Mesh("debris", scene);
    const vd = new VertexData();
    vd.positions = pos; vd.normals = nor; vd.uvs = uv; vd.indices = idx;
    vd.applyToMesh(mesh, true);
    mesh.setVerticesData("aux", aux, true, 2);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    this.debrisMesh = mesh;
    this._debrisPos = pos; this._debrisAux = aux;
    this._debrisCursor = 0;
  }
  _spawnDebris(ob, fx, fz, speed) {
    const count = Math.min(42, 8 + Math.round(ob.height * 1.6));
    const gy = this.terrain.heightAt(ob.x, ob.z);
    for (let k = 0; k < count; k++) {
      const d = this._debris[this._debrisCursor];
      this._debrisCursor = (this._debrisCursor + 1) % this._debris.length;
      const a = Math.random() * Math.PI * 2, rr = Math.random() * ob.radius * 0.7;
      d.alive = true; d.life = 0;
      d.x = ob.x + Math.sin(a) * rr; d.z = ob.z + Math.cos(a) * rr;
      d.y = (Number.isFinite(gy) ? gy : 0) + Math.random() * Math.min(ob.height, 9);
      d.vx = fx * speed * (0.35 + Math.random() * 0.5) + Math.sin(a) * (2 + Math.random() * 5);
      d.vz = fz * speed * (0.35 + Math.random() * 0.5) + Math.cos(a) * (2 + Math.random() * 5);
      d.vy = 3 + Math.random() * 7;
      d.rot = Math.random() * 6.28; d.spin = (Math.random() - 0.5) * 9;
      d.size = 0.35 + Math.random() * Math.min(1.6, ob.height * 0.14);
      d.slot = ob.slot;
    }
  }
  _setObstacleVisible(ob, visible) {
    for (let v = ob.start; v < ob.start + ob.count; v++) {
      const o = v * 3;
      this._livePos[o] = this._origPos[o];
      this._livePos[o + 1] = this._origPos[o + 1] + (visible ? 0 : -300);
      this._livePos[o + 2] = this._origPos[o + 2];
    }
    this.mesh.updateVerticesData("position", this._livePos);
  }
  // Worm breaks obstacles: head and rider station sweep, emerge gated.
  update(dt, ch, worm) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this._time += dt;
    const emerge = worm ? worm._emerge : 0;
    if (ch && emerge > 0.35 && ch.speed > 2) {
      const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
      const hx = ch.position.x + fx * 13, hz = ch.position.z + fz * 13;
      for (const ob of this.obstacles) {
        if (!ob.alive) continue;
        const reach = ob.radius + 3.0;
        const dh = Math.hypot(ob.x - hx, ob.z - hz);
        const dr = Math.hypot(ob.x - ch.position.x, ob.z - ch.position.z);
        if (dh < reach || dr < reach) {
          ob.alive = false;
          ob.respawnAt = this._time + 45 + Math.random() * 30;
          this._setObstacleVisible(ob, false);
          this._spawnDebris(ob, fx, fz, ch.speed);
          if (this.onBreak) this.onBreak(ob);
        }
      }
    }
    // Respawn away from rider so the desert never empties.
    for (const ob of this.obstacles) {
      if (ob.alive || this._time < ob.respawnAt) continue;
      if (ch && Math.hypot(ob.x - ch.position.x, ob.z - ch.position.z) < 70) continue;
      ob.alive = true;
      this._setObstacleVisible(ob, true);
    }
    // Debris physics: gravity, spin, land, sink, recycle.
    let dirty = false;
    for (let i = 0; i < this._debris.length; i++) {
      const d = this._debris[i];
      if (!d.alive) continue;
      dirty = true;
      d.life += dt;
      d.vy -= 22 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      d.rot += d.spin * dt;
      const gy = this.terrain.heightAt(d.x, d.z);
      const floor = (Number.isFinite(gy) ? gy : 0) + d.size * 0.4;
      if (d.y < floor) {
        d.y = floor; d.vy = 0; d.vx *= 0.82; d.vz *= 0.82; d.spin *= 0.8;
        if (d.life > 3.2) d.y -= dt * 0.55; // sink into sand
      }
      if (d.life > 6) { d.alive = false; d.y = -100; }
      const s = d.size, c = Math.cos(d.rot), sn = Math.sin(d.rot);
      const corners = [[0, s, 0], [-s, -s * 0.6, s * 0.7], [s, -s * 0.6, s * 0.7], [0, -s * 0.6, -s]];
      for (let v = 0; v < 4; v++) {
        const [lx, ly, lz] = corners[v];
        const o = (i * 4 + v) * 3;
        this._debrisPos[o] = d.x + lx * c - lz * sn;
        this._debrisPos[o + 1] = d.y + ly;
        this._debrisPos[o + 2] = d.z + lx * sn + lz * c;
        this._debrisAux[(i * 4 + v) * 2] = d.slot;
      }
    }
    if (dirty) {
      this.debrisMesh.updateVerticesData("position", this._debrisPos);
      this.debrisMesh.updateVerticesData("aux", this._debrisAux);
    }
  }
  sync(cameraPos) {
    if (cameraPos) this._camPos.copyFrom(cameraPos);
    if (this.debrisMesh && !this.debrisMesh.material) this.debrisMesh.material = this.material;
    const m = this.material, sky = this.sky, sh = this.shadows;
    m.setVector3("cameraPos", this._camPos);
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
  }
  async warmUp() {
    this.sync(this._camPos);
    await whenReady(this.material, "props material", [this.mesh, false]);
    for (const d of this._depthMats) await whenReady(d, "props depth", [this.mesh, false]);
    if (this.prepassMat) await whenReady(this.prepassMat, "props prepass", [this.mesh, false]);
  }
}
