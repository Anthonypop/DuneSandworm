/**
 * Offline verification suite for Mission 2: Long Flying Grey Banner Scarf.
 *
 * Verifies:
 *   - Texture row budget (63 <= 64) & slot 6 isolation (0 body verts on slot 6)
 *   - Bind-pose geometry: rest length >= 3.60 m, ribbon width >= 0.26 m,
 *     flatness >= 10:1, jagged swallowtail tip span >= 0.10 m, starts above ground
 *   - Frame-0 settle + dt=0 / NaN guard
 *   - Scenario 1: Idle (0 m/s, 240 frames)
 *   - Scenario 2: Run (5.4 m/s, 240 frames)
 *   - Scenario 3: Surf (19.5 m/s on flat & ±15° dunes, 300 frames)
 *   - Scenario 4: Hard Carve (lean = ±1, carve = ±1, 120 frames @ 60 Hz & 30 Hz)
 *   - Scenario 5: Dive Settle (emerge 1 -> 0, 120 frames)
 *   - Scenario 6: Camera-Intrusion Stress Test (dist >= 0.78 m)
 *
 * Run: `node scripts/verify-scarf.mjs`
 */

import { registerHooks } from "node:module";

registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier.startsWith("@babylonjs/") && !specifier.endsWith(".js")) {
            return nextResolve(specifier + ".js", context);
        }
        return nextResolve(specifier, context);
    },
});

const { terrainFineHeight } = await import("../src/terrain/terrainFine.js");
const { buildBodyData, M_SCARF } = await import("../src/character/build.js");
const { CharacterController } = await import("../src/character/controller.js");
const { Figure, B_ROOT, B_NECK, B_HEAD } = await import("../src/character/figure.js");
const { makePanels, ClothSolver } = await import("../src/character/cloth.js");
const { Sandworm } = await import("../src/worm/worm.js");
const {
    WORM_LENGTH, RIDER_ARC, SADDLE_TOP_RATIO, SADDLE_FLAT_HALF,
    RIDE_CREST_ABOVE, radiusAt,
} = await import("../src/worm/wormGeometry.js");
const { input } = await import("../src/core/input.js");
const { S } = await import("../src/core/settings.js");

let failures = 0;
function check(label, ok, detail = "") {
    const tag = ok ? "PASS" : "FAIL";
    console.log(`[${tag}] ${label}${detail ? ` (${detail})` : ""}`);
    if (!ok) failures++;
}

// ------------------------------------------------------------------ mock terrain & worm
function makeTerrain({ slopeX = 0, slopeZ = 0, sastrugi = true } = {}) {
    const windAngle = (S.windDirection * Math.PI) / 180;
    const hf = {
        heightAt(x, z) {
            return 2.5 + slopeX * x + slopeZ * z;
        },
        clampToPlayArea(v) {
            const r = 620;
            const d = Math.hypot(v.x, v.z);
            if (d > r) {
                const k = r / d;
                v.x *= k;
                v.z *= k;
            }
        },
    };
    return {
        heightfield: hf,
        heightAt(x, z) {
            return hf.heightAt(x, z);
        },
        normalAt(x, z, out) {
            out.set(-slopeX, 1, -slopeZ);
            out.normalize();
            return out;
        },
        surfaceHeightAt(x, z) {
            const hC = hf.heightAt(x, z);
            if (!sastrugi) return hC;
            const wd = 3.0;
            const lap = (
                hf.heightAt(x - wd, z) + hf.heightAt(x + wd, z) +
                hf.heightAt(x, z - wd) + hf.heightAt(x, z + wd) - 4 * hC
            ) / (wd * wd);
            const exposure = Math.max(0, Math.min(1, 0.5 - lap * 2.2));
            return hC + terrainFineHeight(x, z, windAngle, exposure, S.sastrugiStrength);
        },
        surfaceNormalAt(x, z, out) {
            const e = 0.08;
            const hx = this.surfaceHeightAt(x + e, z) - this.surfaceHeightAt(x - e, z);
            const hz = this.surfaceHeightAt(x, z + e) - this.surfaceHeightAt(x, z - e);
            out.set(-hx / (2 * e), 1, -hz / (2 * e));
            out.normalize();
            return out;
        },
    };
}

function makeRig(yaw = 0) {
    return {
        yaw,
        getFlatForward(out) {
            out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
            return out;
        },
        getFlatRight(out) {
            out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
            return out;
        },
        addTrauma() {},
    };
}

function makeOfflineWorm(terrain, ch) {
    const STATIONS = 96;
    const w = Object.create(Sandworm.prototype);
    w.mesh = { isVisible: false };
    w._texData = new Float32Array(STATIONS * 4 * 4);
    w._cum = new Float32Array(256);
    w._stations = new Float32Array(STATIONS * 3);
    w._stationDir = new Float32Array(STATIONS * 2);
    w._stationLock = new Float32Array(STATIONS);
    w._stationRad = new Float32Array(STATIONS);
    for (let i = 0; i < STATIONS; i++) {
        const t = i / (STATIONS - 1);
        const arc = t * WORM_LENGTH;
        const r = radiusAt(arc);
        const dorsalH = (arc >= 1.8 && arc <= 56.5 && Math.abs(arc - RIDER_ARC) >= 4.0)
            ? (0.38 * Math.min(1, r / 2.4) + 0.08)
            : 0;
        const uHead = Math.min(Math.max((0.13 - t) / 0.13, 0), 1);
        const headMask = uHead * uHead * (3 - 2 * uHead);
        w._stationRad[i] = Math.max(r * (1 + 0.22 * headMask), r + dorsalH * 0.5);
    }
    w._time = 0;
    w._emerge = 0;
    w._speed01 = 0;
    w._lean = 0;
    w._mouth = 0.5;
    w.contactError = 0;
    w.terrain = terrain;
    w.controller = ch;
    w._history = [];
    w.stepOffline = (dt) => {
        w._time += dt;
        w._emerge = Math.min(Math.max(ch.emerge || 0, 0), 1);
        w._speed01 = ch.speed01 || 0;
        w._lean = ch.lean || 0;
        w.mesh.isVisible = w._emerge > 0.015;
        if (!w.mesh.isVisible) return;
        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        const hx = ch.position.x + fx * RIDER_ARC;
        const hz = ch.position.z + fz * RIDER_ARC;
        const hy = terrain.heightAt(hx, hz) + 0.55;
        if (w._history.length === 0) {
            for (let i = 0; i < 45; i++) {
                w._history.push([hx - fx * i * 1.8, hy, hz - fz * i * 1.8]);
            }
        } else {
            const dx = hx - w._history[0][0];
            const dz = hz - w._history[0][2];
            if (dx * dx + dz * dz > 0.45 * 0.45) {
                w._history.unshift([hx, hy, hz]);
                while (w._history.length > 220) w._history.pop();
            } else {
                w._history[0][0] = hx;
                w._history[0][1] = hy;
                w._history[0][2] = hz;
            }
        }
        w._writeSpine();
    };
    return w;
}

function settlePanels(panels, fig) {
    const skin = fig.skin;
    for (let pi = 0; pi < panels.length; pi++) {
        const p = panels[pi];
        for (let k = 0; k < p.count; k++) {
            const b = p.bone[k] * 16;
            const o = k * 3;
            const x = p.bindPos[o], y = p.bindPos[o + 1], z = p.bindPos[o + 2];
            p.pos[o] = skin[b] * x + skin[b + 4] * y + skin[b + 8] * z + skin[b + 12];
            p.pos[o + 1] = skin[b + 1] * x + skin[b + 5] * y + skin[b + 9] * z + skin[b + 13];
            p.pos[o + 2] = skin[b + 2] * x + skin[b + 6] * y + skin[b + 10] * z + skin[b + 14];
        }
        p.prev.set(p.pos);
    }
}

function measureScarfFrame(scarf, fig, ch, terrain, worm, cameraPos) {
    const { cols, rows, pos, restV, cumRestV } = scarf;
    let nonFinite = 0;
    let maxSegStretch = 0;
    let maxLraStretch = 0;
    let floorViolations = 0;
    let torsoViolations = 0;
    let headViolations = 0;
    let wormViolations = 0;
    let minCamDist = Infinity;

    for (let i = 0; i < pos.length; i++) {
        if (!Number.isFinite(pos[i])) nonFinite++;
    }
    for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols; i++) {
            const ka = j * cols + i;
            const kb = (j + 1) * cols + i;
            const a = ka * 3, b = kb * 3;
            const d = Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]);
            const s = d / Math.max(restV[ka], 1e-6);
            if (s > maxSegStretch) maxSegStretch = s;
        }
    }
    for (let j = 2; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const kb = j * cols + i;
            const a = i * 3, b = kb * 3;
            const d = Math.hypot(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]);
            const s = d / Math.max(cumRestV[kb], 1e-6);
            if (s > maxLraStretch) maxLraStretch = s;
        }
    }

    // Body capsule torso + head checks on free rows j >= 2
    const joint = fig.joint;
    const ax = joint[B_ROOT * 3], ay = joint[B_ROOT * 3 + 1], az = joint[B_ROOT * 3 + 2];
    const bx = joint[B_NECK * 3], by = joint[B_NECK * 3 + 1], bz = joint[B_NECK * 3 + 2];
    const ex = bx - ax, ey = by - ay, ez = bz - az;
    const elen2 = ex * ex + ey * ey + ez * ez || 1e-6;
    const hx = joint[B_HEAD * 3], hy = joint[B_HEAD * 3 + 1] + 0.10, hz = joint[B_HEAD * 3 + 2];

    for (let j = 2; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const o = (j * cols + i) * 3;
            const px = pos[o], py = pos[o + 1], pz = pos[o + 2];

            // Floor check (allow 1 cm tolerance for tiny post-tether numerical slack)
            const surfY = terrain.surfaceHeightAt(px, pz);
            if (py < surfY - 0.01) floorViolations++;

            // Torso check (capsule r = 0.198, check strict penetration < 0.185)
            let t = ((px - ax) * ex + (py - ay) * ey + (pz - az) * ez) / elen2;
            t = Math.max(0, Math.min(1, t));
            const dt = Math.hypot(px - (ax + ex * t), py - (ay + ey * t), pz - (az + ez * t));
            if (dt < 0.185) torsoViolations++;

            // Head check (r = 0.24, allow 2 cm tolerance -> < 0.21)
            const dh = Math.hypot(px - hx, py - hy, pz - hz);
            if (dh < 0.21) headViolations++;

            // Worm hide/dorsal-plate check when emerged
            if (worm && worm.mesh.isVisible && worm._emerge > 0.5) {
                const st = worm._stations;
                const invSpan = WORM_LENGTH / 95;
                for (let si = 12; si <= 40; si++) {
                    const o0 = si * 3, o1 = o0 + 3;
                    const sax = st[o0], say = st[o0 + 1], saz = st[o0 + 2];
                    const sbx = st[o1], sby = st[o1 + 1], sbz = st[o1 + 2];
                    const sabx = sbx - sax, saby = sby - say, sabz = sbz - saz;
                    const sabLen2 = sabx * sabx + saby * saby + sabz * sabz;
                    let u = sabLen2 > 1e-8
                        ? ((px - sax) * sabx + (py - say) * saby + (pz - saz) * sabz) / sabLen2
                        : 0;
                    u = Math.max(0, Math.min(1, u));
                    const cx = sax + sabx * u, cy = say + saby * u, cz = saz + sabz * u;
                    const ddx = px - cx, ddy = py - cy, ddz = pz - cz;
                    const arc = (si + u) * invSpan;
                    const rad = radiusAt(arc);
                    const distR = Math.abs(arc - RIDER_ARC);
                    let surfRad = rad;
                    if (ddy > 0.35 * rad) {
                        if (distR < 4.0) {
                            const dS = Math.max(0, distR - SADDLE_FLAT_HALF);
                            const sad = Math.exp(-(dS * dS) / (2.8 * 2.8));
                            surfRad = rad * (1 + (SADDLE_TOP_RATIO - 1) * sad);
                        } else {
                            surfRad = rad + (0.38 * Math.min(1, rad / 2.4) + 0.08);
                        }
                    }
                    const d3 = Math.hypot(ddx, ddy, ddz);
                    if (d3 < surfRad - 0.01) {
                        wormViolations++;
                        break;
                    }
                }
            }

            if (cameraPos) {
                const dc = Math.hypot(px - cameraPos.x, py - cameraPos.y, pz - cameraPos.z);
                if (dc < minCamDist) minCamDist = dc;
            }
        }
    }

    // Collar center vs tip center
    let colX = 0, colY = 0, colZ = 0;
    let tipX = 0, tipY = 0, tipZ = 0;
    const lastOff = (rows - 1) * cols;
    for (let i = 0; i < cols; i++) {
        colX += pos[i * 3]; colY += pos[i * 3 + 1]; colZ += pos[i * 3 + 2];
        tipX += pos[(lastOff + i) * 3];
        tipY += pos[(lastOff + i) * 3 + 1];
        tipZ += pos[(lastOff + i) * 3 + 2];
    }
    colX /= cols; colY /= cols; colZ /= cols;
    tipX /= cols; tipY /= cols; tipZ /= cols;

    const fwdX = Math.sin(ch.facing), fwdZ = Math.cos(ch.facing);
    const rightX = fwdZ, rightZ = -fwdX;
    const dxCT = tipX - colX, dzCT = tipZ - colZ;
    const horizontalTrail = Math.hypot(dxCT, dzCT);
    const trailBack = -(dxCT * fwdX + dzCT * fwdZ);
    const tipLat = dxCT * rightX + dzCT * rightZ;

    // Mid-banner width and thickness (row 12)
    const midOff = 12 * cols;
    const midWidth = Math.hypot(
        pos[(midOff + 3) * 3] - pos[(midOff + 9) * 3],
        pos[(midOff + 3) * 3 + 1] - pos[(midOff + 9) * 3 + 1],
        pos[(midOff + 3) * 3 + 2] - pos[(midOff + 9) * 3 + 2]
    );
    const midThick = Math.hypot(
        pos[(midOff + 0) * 3] - pos[(midOff + 6) * 3],
        pos[(midOff + 0) * 3 + 1] - pos[(midOff + 6) * 3 + 1],
        pos[(midOff + 0) * 3 + 2] - pos[(midOff + 6) * 3 + 2]
    );

    return {
        nonFinite,
        maxSegStretch,
        maxLraStretch,
        floorViolations,
        torsoViolations,
        headViolations,
        wormViolations,
        minCamDist,
        horizontalTrail,
        trailBack,
        tipLat,
        tipY,
        colY,
        midWidth,
        midThick,
    };
}

// =========================================================================
// 0. Budget, Slot 6 Isolation & Bind-Pose Geometry
// =========================================================================
console.log("\n=== 0. Texture Budget, Slot 6 Isolation & Bind-Pose Geometry ===");

const panels0 = makePanels();
const scarf0 = panels0.find((p) => p.name === "scarf");
const totalRows = 4 + panels0.reduce((acc, p) => acc + p.rows, 0);
const maxCols = Math.max(...panels0.map((p) => p.cols));
check("Transform texture row budget <= 64 (exact 63)", totalRows === 63 && totalRows <= 64, `rows=${totalRows}/64`);
check("Transform texture col budget <= 48", maxCols <= 48, `maxCols=${maxCols}/48`);
check("Scarf panel uses matId === M_SCARF (6) and isBanner === true", scarf0.matId === M_SCARF && M_SCARF === 6 && scarf0.isBanner);

const bodyData = buildBodyData();
let slot6BodyVerts = 0;
for (let vi = 0; vi < bodyData.aux.length; vi += 2) {
    if (Math.round(bodyData.aux[vi]) === M_SCARF) slot6BodyVerts++;
}
check("Zero body vertices use material slot 6 (M_SCARF isolated)", slot6BodyVerts === 0, `bodyVertsOnSlot6=${slot6BodyVerts}`);

// Bind-pose metrics
let meanRestLen = 0;
for (let i = 0; i < scarf0.cols; i++) {
    meanRestLen += scarf0.cumRestV[(scarf0.rows - 1) * scarf0.cols + i];
}
meanRestLen /= scarf0.cols;

let minMidW = Infinity, maxMidW = 0, minFlatness = Infinity;
for (let j = 4; j <= 18; j++) {
    const w = scarf0.restWidth[j];
    const th = scarf0.restThick[j * 5 + 0];
    if (w < minMidW) minMidW = w;
    if (w > maxMidW) maxMidW = w;
    const flat = w / Math.max(th, 1e-6);
    if (flat < minFlatness) minFlatness = flat;
}

let minTipZ = Infinity, maxTipZ = -Infinity, minBindY = Infinity;
for (let k = 0; k < scarf0.count; k++) {
    const y = scarf0.bindPos[k * 3 + 1];
    if (y < minBindY) minBindY = y;
}
const tipRow = (scarf0.rows - 1) * scarf0.cols;
for (let i = 0; i < scarf0.cols; i++) {
    const z = scarf0.bindPos[(tipRow + i) * 3 + 2];
    if (z < minTipZ) minTipZ = z;
    if (z > maxTipZ) maxTipZ = z;
}
const tipSpan = maxTipZ - minTipZ;

check("Bind-pose rest length >= 3.60 m (~3.90 m)", meanRestLen >= 3.60, `restLen=${meanRestLen.toFixed(3)} m`);
check("Mid-banner ribbon width >= 0.26 m", minMidW >= 0.26, `width=${minMidW.toFixed(3)}..${maxMidW.toFixed(3)} m`);
check("Flatness ratio >= 10:1", minFlatness >= 10, `minFlatness=${minFlatness.toFixed(1)}:1`);
check("Jagged swallowtail tip span >= 0.10 m", tipSpan >= 0.10, `tipSpan=${tipSpan.toFixed(3)} m`);
check("Bind-pose starts cleanly above ground (minY > 0.10 m)", minBindY > 0.10, `minBindY=${minBindY.toFixed(3)} m`);

// =========================================================================
// 1. Frame-0 Settle + dt=0 / NaN Guard
// =========================================================================
console.log("\n=== 1. Frame-0 Settle & dt=0 / NaN Guard ===");
{
    const terrain = makeTerrain({ slopeX: 0, slopeZ: 0 });
    const ch = new CharacterController(terrain);
    ch.position.set(0, 0, 0);
    ch.snapToGround();
    const fig = new Figure(terrain);
    const panels = makePanels();
    const solver = new ClothSolver(panels, terrain);
    const scarf = panels.find((p) => p.name === "scarf");

    fig.update(0, ch);
    settlePanels(panels, fig);
    solver.update(0, fig, ch, { x: 0, y: 4, z: -5 });
    solver.update(NaN, fig, ch, { x: 0, y: 4, z: -5 });
    solver.update(-0.016, fig, ch, { x: 0, y: 4, z: -5 });

    const m0 = measureScarfFrame(scarf, fig, ch, terrain, null, { x: 0, y: 4, z: -5 });
    check("Frame-0 settle + dt=0/NaN/neg guard: zero NaN & zero underground",
        m0.nonFinite === 0 && m0.floorViolations === 0,
        `nonFinite=${m0.nonFinite}, floorViol=${m0.floorViolations}`);
}

// =========================================================================
// 2. Scenario 1: Idle (0 m/s, 240 frames)
// =========================================================================
console.log("\n=== 2. Scenario 1: Idle (0 m/s, 240 frames) ===");
{
    const terrain = makeTerrain({ slopeX: 0, slopeZ: 0 });
    const ch = new CharacterController(terrain);
    const rig = makeRig(0);
    ch.position.set(0, 0, 0);
    ch.snapToGround();
    const fig = new Figure(terrain);
    const panels = makePanels();
    const solver = new ClothSolver(panels, terrain);
    const scarf = panels.find((p) => p.name === "scarf");

    input.moveX = 0; input.moveZ = 0; input.moving = false; input.sprint = false; input.surf = false;
    fig.update(0, ch);
    settlePanels(panels, fig);

    let worstStretch = 0, floorV = 0, torsoV = 0, headV = 0, nonFin = 0;
    let lastM = null;
    for (let f = 0; f < 240; f++) {
        ch.update(1 / 60, rig);
        fig.update(1 / 60, ch);
        const cam = { x: ch.position.x + 2.5, y: ch.position.y + 2.2, z: ch.position.z - 5.5 };
        solver.update(1 / 60, fig, ch, cam);
        lastM = measureScarfFrame(scarf, fig, ch, terrain, null, cam);
        nonFin += lastM.nonFinite;
        floorV += lastM.floorViolations;
        torsoV += lastM.torsoViolations;
        headV += lastM.headViolations;
        worstStretch = Math.max(worstStretch, lastM.maxSegStretch, lastM.maxLraStretch);
    }
    const tipAboveGround = lastM.tipY - terrain.surfaceHeightAt(ch.position.x, ch.position.z);
    check("Idle: zero NaN, stretch <= 1.06, drapes naturally near ground",
        nonFin === 0 && worstStretch <= 1.06 && tipAboveGround < 0.75,
        `maxStretch=${worstStretch.toFixed(4)}, tipAboveGround=${tipAboveGround.toFixed(2)} m`);
    check("Idle: zero floor/torso/head clipping",
        floorV === 0 && torsoV === 0 && headV === 0,
        `floor=${floorV}, torso=${torsoV}, head=${headV}`);
}

// =========================================================================
// 3. Scenario 2: Run (5.4 m/s, 240 frames)
// =========================================================================
console.log("\n=== 3. Scenario 2: Run (5.4 m/s, 240 frames) ===");
{
    const terrain = makeTerrain({ slopeX: 0, slopeZ: 0 });
    const ch = new CharacterController(terrain);
    const rig = makeRig(0);
    ch.position.set(0, 0, 0);
    ch.snapToGround();
    const fig = new Figure(terrain);
    const panels = makePanels();
    const solver = new ClothSolver(panels, terrain);
    const scarf = panels.find((p) => p.name === "scarf");

    input.moveX = 0; input.moveZ = 1; input.moving = true; input.sprint = true; input.surf = false;
    fig.update(0, ch);
    settlePanels(panels, fig);

    let worstStretch = 0, floorV = 0, torsoV = 0, headV = 0, nonFin = 0;
    let lastM = null;
    for (let f = 0; f < 240; f++) {
        ch.update(1 / 60, rig);
        fig.update(1 / 60, ch);
        const cam = { x: ch.position.x + 2.0, y: ch.position.y + 2.2, z: ch.position.z - 5.5 };
        solver.update(1 / 60, fig, ch, cam);
        lastM = measureScarfFrame(scarf, fig, ch, terrain, null, cam);
        nonFin += lastM.nonFinite;
        floorV += lastM.floorViolations;
        torsoV += lastM.torsoViolations;
        headV += lastM.headViolations;
        worstStretch = Math.max(worstStretch, lastM.maxSegStretch, lastM.maxLraStretch);
    }
    check("Run (5.4 m/s): zero NaN, stretch <= 1.06, trails behind rider",
        nonFin === 0 && worstStretch <= 1.06 && ch.speed >= 5.0 && lastM.horizontalTrail >= 2.2,
        `speed=${ch.speed.toFixed(2)} m/s, trail=${lastM.horizontalTrail.toFixed(2)} m, maxStretch=${worstStretch.toFixed(4)}`);
    check("Run (5.4 m/s): zero floor/torso/head clipping",
        floorV === 0 && torsoV === 0 && headV === 0,
        `floor=${floorV}, torso=${torsoV}, head=${headV}`);
}

// =========================================================================
// 4. Scenario 3: Surf (19.5 m/s on flat & ±15° dunes, 300 frames)
// =========================================================================
console.log("\n=== 4. Scenario 3: Surf (19.5 m/s on flat & ±15° dunes, 300 frames) ===");
const slope15 = Math.tan((15 * Math.PI) / 180);
for (const [label, slopeZ] of [["Flat 0°", 0], ["Uphill +15°", slope15], ["Downhill -15°", -slope15]]) {
    const terrain = makeTerrain({ slopeX: 0, slopeZ, sastrugi: true });
    const ch = new CharacterController(terrain);
    const rig = makeRig(0);
    ch.position.set(0, 0, 0);
    ch.snapToGround();
    ch.surfActive = true;
    ch.surf = 1;
    ch.emerge = 1;
    ch.speed = 19.5;
    ch.speed01 = 1;
    ch.velocity.set(0, 0, 19.5);
    const fig = new Figure(terrain);
    const panels = makePanels();
    const solver = new ClothSolver(panels, terrain);
    const worm = makeOfflineWorm(terrain, ch);
    solver.worm = worm;
    const scarf = panels.find((p) => p.name === "scarf");

    input.moveX = 0; input.moveZ = 1; input.moving = true; input.sprint = false; input.surf = true;
    ch.update(1 / 60, rig);
    worm.stepOffline(1 / 60);
    fig.update(0, ch);
    settlePanels(panels, fig);

    let worstStretch = 0, floorV = 0, torsoV = 0, headV = 0, wormV = 0, nonFin = 0;
    let minTipLat = Infinity, maxTipLat = -Infinity;
    let minTipRelY = Infinity, maxTipRelY = -Infinity;
    let sumTrail = 0, sumHeightAboveCrest = 0, sumMidW = 0, sumMidFlat = 0, steadyCount = 0;

    for (let f = 0; f < 300; f++) {
        // Keep speed pinned near 19.5 m/s across steep climbs/descents for pure aero verification
        ch.update(1 / 60, rig);
        ch.speed = 19.5;
        ch.speed01 = 1;
        ch.velocity.x = Math.sin(ch.facing) * 19.5;
        ch.velocity.z = Math.cos(ch.facing) * 19.5;
        worm.stepOffline(1 / 60);
        fig.update(1 / 60, ch);
        const cam = { x: ch.position.x + 2.5, y: ch.position.y + 2.8, z: ch.position.z - 6.8 };
        solver.update(1 / 60, fig, ch, cam);

        const m = measureScarfFrame(scarf, fig, ch, terrain, worm, cam);
        nonFin += m.nonFinite;
        floorV += m.floorViolations;
        torsoV += m.torsoViolations;
        headV += m.headViolations;
        wormV += m.wormViolations;
        worstStretch = Math.max(worstStretch, m.maxSegStretch, m.maxLraStretch);

        if (f >= 120) {
            if (m.tipLat < minTipLat) minTipLat = m.tipLat;
            if (m.tipLat > maxTipLat) maxTipLat = m.tipLat;
            const relY = m.tipY - (ch.wormCrestY - m.trailBack * ch.wormSlope);
            if (relY < minTipRelY) minTipRelY = relY;
            if (relY > maxTipRelY) maxTipRelY = relY;
            sumTrail += m.horizontalTrail;
            sumHeightAboveCrest += relY;
            sumMidW += m.midWidth;
            sumMidFlat += m.midWidth / Math.max(m.midThick, 1e-5);
            steadyCount++;
        }
    }

    const meanTrail = sumTrail / steadyCount;
    const waveAmpLat = (maxTipLat - minTipLat) * 0.5;
    const waveAmpY = (maxTipRelY - minTipRelY) * 0.5;
    const waveAmp = Math.max(waveAmpLat, waveAmpY);
    const meanAboveCrest = sumHeightAboveCrest / steadyCount;
    const meanMidW = sumMidW / steadyCount;
    const meanFlat = sumMidFlat / steadyCount;

    check(`Surf [${label}]: trail >= 2.8 m, live wave amp >= 0.12 m, stretch <= 1.08`,
        nonFin === 0 && meanTrail >= 2.8 && waveAmp >= 0.12 && worstStretch <= 1.08,
        `trail=${meanTrail.toFixed(2)} m, waveAmp=${waveAmp.toFixed(3)} m (lat=${waveAmpLat.toFixed(3)}, y=${waveAmpY.toFixed(3)}), maxStretch=${worstStretch.toFixed(4)}, tipAboveCrest=${meanAboveCrest.toFixed(2)} m`);
    check(`Surf [${label}]: ribbon width & flatness held (${meanMidW.toFixed(3)} m, ${meanFlat.toFixed(1)}:1)`,
        meanMidW >= 0.24 && meanFlat >= 8.0,
        `midW=${meanMidW.toFixed(3)} m, flatness=${meanFlat.toFixed(1)}:1`);
    check(`Surf [${label}]: zero floor/torso/head/worm clipping`,
        floorV === 0 && torsoV === 0 && headV === 0 && wormV === 0,
        `floor=${floorV}, torso=${torsoV}, head=${headV}, worm=${wormV}`);
}

// =========================================================================
// 5. Scenario 4: Hard Carve (lean = ±1, carve = ±1, 60 Hz & 30 Hz)
// =========================================================================
console.log("\n=== 5. Scenario 4: Hard Carve (lean = ±1, carve = ±1, 60 Hz & 30 Hz) ===");
for (const [hzLabel, dtStep, frames] of [["60 Hz", 1 / 60, 120], ["30 Hz", 1 / 30, 120]]) {
    const terrain = makeTerrain({ slopeX: 0, slopeZ: 0 });
    const ch = new CharacterController(terrain);
    const rig = makeRig(0);
    ch.position.set(0, 0, 0);
    ch.snapToGround();
    ch.surfActive = true;
    ch.surf = 1;
    ch.emerge = 1;
    ch.speed = 19.5;
    ch.speed01 = 1;
    ch.velocity.set(0, 0, 19.5);
    const fig = new Figure(terrain);
    const panels = makePanels();
    const solver = new ClothSolver(panels, terrain);
    const worm = makeOfflineWorm(terrain, ch);
    solver.worm = worm;
    const scarf = panels.find((p) => p.name === "scarf");

    input.moveX = 0; input.moveZ = 1; input.moving = true; input.sprint = false; input.surf = true;
    ch.update(dtStep, rig);
    worm.stepOffline(dtStep);
    fig.update(0, ch);
    settlePanels(panels, fig);

    let worstStretch = 0, torsoV = 0, headV = 0, wormV = 0, floorV = 0, nonFin = 0;
    let sumLatPos = 0, countPos = 0;
    let sumLatNeg = 0, countNeg = 0;

    for (let f = 0; f < frames; f++) {
        const sgn = f < frames / 2 ? 1 : -1;
        rig.yaw += sgn * 1.4 * dtStep;
        ch.update(dtStep, rig);
        ch.lean = sgn;
        ch.carve = sgn;
        ch.speed = 19.5;
        ch.speed01 = 1;
        worm.stepOffline(dtStep);
        fig.update(dtStep, ch);
        const fx = Math.sin(ch.facing), fz = Math.cos(ch.facing);
        const cam = {
            x: ch.position.x - fx * 6.5 + fz * 2.2,
            y: ch.position.y + 2.8,
            z: ch.position.z - fz * 6.5 - fx * 2.2,
        };
        solver.update(dtStep, fig, ch, cam);

        const m = measureScarfFrame(scarf, fig, ch, terrain, worm, cam);
        nonFin += m.nonFinite;
        floorV += m.floorViolations;
        torsoV += m.torsoViolations;
        headV += m.headViolations;
        wormV += m.wormViolations;
        worstStretch = Math.max(worstStretch, m.maxSegStretch, m.maxLraStretch);

        if (f >= 15 && f < frames / 2) { sumLatPos += m.tipLat; countPos++; }
        if (f >= frames / 2 + 15) { sumLatNeg += m.tipLat; countNeg++; }
    }
    const meanLatPos = sumLatPos / Math.max(1, countPos);
    const meanLatNeg = sumLatNeg / Math.max(1, countNeg);
    const whipDelta = Math.abs(meanLatPos - meanLatNeg);

    check(`Hard Carve [${hzLabel}]: lateral whip response, zero stretch explosion`,
        nonFin === 0 && worstStretch <= 1.08 && whipDelta >= 0.25,
        `whipDelta=${whipDelta.toFixed(2)} m (+1:${meanLatPos.toFixed(2)}, -1:${meanLatNeg.toFixed(2)}), maxStretch=${worstStretch.toFixed(4)}`);
    check(`Hard Carve [${hzLabel}]: zero floor/torso/head/worm clipping`,
        floorV === 0 && torsoV === 0 && headV === 0 && wormV === 0,
        `floor=${floorV}, torso=${torsoV}, head=${headV}, worm=${wormV}`);
}

// =========================================================================
// 6. Scenario 5: Dive Settle (emerge 1 -> 0, 120 frames)
// =========================================================================
console.log("\n=== 6. Scenario 5: Dive Settle (emerge 1 -> 0, 120 frames) ===");
{
    const terrain = makeTerrain({ slopeX: 0, slopeZ: 0 });
    const ch = new CharacterController(terrain);
    const rig = makeRig(0);
    ch.position.set(0, 0, 0);
    ch.snapToGround();
    ch.surfActive = true;
    ch.surf = 1;
    ch.emerge = 1;
    ch.speed = 18;
    ch.speed01 = 0.92;
    ch.velocity.set(0, 0, 18);
    const fig = new Figure(terrain);
    const panels = makePanels();
    const solver = new ClothSolver(panels, terrain);
    const worm = makeOfflineWorm(terrain, ch);
    solver.worm = worm;
    const scarf = panels.find((p) => p.name === "scarf");

    input.moveX = 0; input.moveZ = 0; input.moving = false; input.sprint = false; input.surf = false;
    ch.update(1 / 60, rig);
    worm.stepOffline(1 / 60);
    fig.update(0, ch);
    settlePanels(panels, fig);

    let worstStretch = 0, floorV = 0, nonFin = 0;
    let lastM = null;
    for (let f = 0; f < 120; f++) {
        ch.surfActive = false;
        ch.update(1 / 60, rig);
        worm.stepOffline(1 / 60);
        fig.update(1 / 60, ch);
        const cam = { x: ch.position.x + 2.5, y: ch.position.y + 2.4, z: ch.position.z - 5.5 };
        solver.update(1 / 60, fig, ch, cam);
        lastM = measureScarfFrame(scarf, fig, ch, terrain, worm, cam);
        nonFin += lastM.nonFinite;
        floorV += lastM.floorViolations;
        worstStretch = Math.max(worstStretch, lastM.maxSegStretch, lastM.maxLraStretch);
    }
    check("Dive Settle (emerge 1 -> 0): zero NaN, stretch <= 1.08, zero floor clip",
        nonFin === 0 && worstStretch <= 1.08 && floorV === 0 && ch.emerge < 0.05,
        `endEmerge=${ch.emerge.toFixed(3)}, maxStretch=${worstStretch.toFixed(4)}, floorViol=${floorV}`);
}

// =========================================================================
// 7. Scenario 6: Camera-Intrusion Stress Test (dist >= 0.78 m)
// =========================================================================
console.log("\n=== 7. Scenario 6: Camera-Intrusion Stress Test ===");
{
    const terrain = makeTerrain({ slopeX: 0, slopeZ: 0 });
    const ch = new CharacterController(terrain);
    const rig = makeRig(0);
    ch.position.set(0, 0, 0);
    ch.snapToGround();
    ch.surfActive = true;
    ch.surf = 1;
    ch.emerge = 1;
    ch.speed = 19.5;
    ch.speed01 = 1;
    ch.velocity.set(0, 0, 19.5);
    const fig = new Figure(terrain);
    const panels = makePanels();
    const solver = new ClothSolver(panels, terrain);
    const worm = makeOfflineWorm(terrain, ch);
    solver.worm = worm;
    const scarf = panels.find((p) => p.name === "scarf");

    input.moveX = 0; input.moveZ = 1; input.moving = true; input.sprint = false; input.surf = true;
    ch.update(1 / 60, rig);
    worm.stepOffline(1 / 60);
    fig.update(0, ch);
    settlePanels(panels, fig);

    // Warm up into steady high-speed streaming first
    for (let f = 0; f < 60; f++) {
        ch.update(1 / 60, rig);
        ch.speed = 19.5; ch.speed01 = 1;
        worm.stepOffline(1 / 60);
        fig.update(1 / 60, ch);
        solver.update(1 / 60, fig, ch, { x: ch.position.x + 3, y: ch.position.y + 3, z: ch.position.z - 6 });
    }

    // Now place camera directly inside the streaming banner path at varying distances behind rider
    let globalMinCamDist = Infinity;
    let worstStretch = 0;
    let nonFin = 0;
    for (let f = 0; f < 60; f++) {
        ch.update(1 / 60, rig);
        ch.speed = 19.5; ch.speed01 = 1;
        worm.stepOffline(1 / 60);
        fig.update(1 / 60, ch);
        const backDist = f < 30 ? 1.8 : 2.8;
        const cam = {
            x: ch.position.x,
            y: ch.wormCrestY + 1.45,
            z: ch.position.z - backDist,
        };
        solver.update(1 / 60, fig, ch, cam);
        const m = measureScarfFrame(scarf, fig, ch, terrain, worm, cam);
        nonFin += m.nonFinite;
        worstStretch = Math.max(worstStretch, m.maxSegStretch, m.maxLraStretch);
        if (m.minCamDist < globalMinCamDist) globalMinCamDist = m.minCamDist;
    }

    check("Camera-Intrusion Stress Test: every free node stays >= 0.78 m from camera",
        nonFin === 0 && globalMinCamDist >= 0.78 && worstStretch <= 1.08,
        `minCamDist=${globalMinCamDist.toFixed(3)} m, maxStretch=${worstStretch.toFixed(4)}`);
}

// Reset global input state cleanly
input.moveX = 0; input.moveZ = 0; input.moving = false; input.sprint = false; input.surf = false;

console.log(`\nSummary: ${failures === 0 ? "ALL SCARF CHECKS PASSED" : `${failures} FAILURE(S)`}`);
if (failures > 0) process.exit(1);
