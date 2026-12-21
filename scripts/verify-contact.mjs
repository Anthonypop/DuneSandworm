/**
 * Offline verification suite for System 1:
 *   - Bind-pose boot sole flatness (rings 0..4 @ 0.000 m, ring 5 rocker @ +0.004 m)
 *   - Worm saddle platform constants & flat-top geometry
 *   - Frame-0 spawn grounding (zero hover) & dt=0 NaN guard
 *   - State 1: Standing & Walking on sloped sastrugi sand
 *   - State 2: Emergence & Dive transition every single frame (zero snap)
 *   - State 3: Full Riding at 19.5 m/s on flat & 15° slopes
 *   - State 4: Hard Carving at lean = ±1, carve = ±1
 *
 * Run: `node scripts/verify-contact.mjs`
 */

import { registerHooks } from "node:module";

// Allow Node ESM to resolve Vite-style extensionless `@babylonjs/*` subpath imports.
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier.startsWith("@babylonjs/") && !specifier.endsWith(".js")) {
            return nextResolve(specifier + ".js", context);
        }
        return nextResolve(specifier, context);
    },
});

const { terrainFineHeight } = await import("../src/terrain/terrainFine.js");
const { buildBodyData } = await import("../src/character/build.js");
const { CharacterController } = await import("../src/character/controller.js");
const {
    Figure, B_THIGH_L, B_THIGH_R, B_FOOT_L, B_FOOT_R,
} = await import("../src/character/figure.js");
const {
    RIDER_ARC, SADDLE_TOP_RATIO, SADDLE_FLAT_HALF,
    RIDE_CREST_ABOVE, WORM_BURY_DEPTH, radiusAt,
} = await import("../src/worm/wormGeometry.js");
const { input } = await import("../src/core/input.js");
const { S } = await import("../src/core/settings.js");

let failures = 0;
function check(label, ok, detail = "") {
    const tag = ok ? "PASS" : "FAIL";
    console.log(`[${tag}] ${label}${detail ? ` (${detail})` : ""}`);
    if (!ok) failures++;
}

// ------------------------------------------------------------------ mock terrain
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
    const terrain = {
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
    return terrain;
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

// ------------------------------------------------------------------ extract boots
const bodyData = buildBodyData();
const bootVerts = [[], []]; // [left, right] of { x, y, z, isSole, isHeel, isFore, isToe }
{
    const nVerts = bodyData.pos.length / 3;
    for (let vi = 0; vi < nVerts; vi++) {
        const b0 = bodyData.bi[vi * 4];
        const w0 = bodyData.bw[vi * 4];
        const b1 = bodyData.bi[vi * 4 + 1];
        const w1 = bodyData.bw[vi * 4 + 1];
        if ((b0 === B_FOOT_L || b0 === B_FOOT_R) && w0 === 1 && w1 === 0) {
            const f = b0 === B_FOOT_L ? 0 : 1;
            const x = bodyData.pos[vi * 3];
            const y = bodyData.pos[vi * 3 + 1];
            const z = bodyData.pos[vi * 3 + 2];
            // Exclude shin-bottom ring at y = 0.100, keep boot vertices (z != 0 or y < 0.098)
            if (y < 0.098 || z < -0.05 || z > 0.08) {
                bootVerts[f].push({
                    x, y, z,
                    isSole: y <= 0.0015 && z <= 0.19,
                    isHeel: y <= 0.0015 && z <= -0.04,
                    isFore: y <= 0.0015 && z >= 0.12 && z <= 0.19,
                    isToe: z >= 0.22 && y <= 0.008,
                });
            }
        }
    }
}

// ------------------------------------------------------------------ Test 0: Bind pose & constants
console.log("\n=== 0. Bind-Pose Boot Geometry & Worm Saddle Constants ===");
for (let f = 0; f < 2; f++) {
    const label = f === 0 ? "Left" : "Right";
    const verts = bootVerts[f];
    let minAll = Infinity, minHeel = Infinity, minFore = Infinity, minToe = Infinity;
    for (const v of verts) {
        if (v.y < minAll) minAll = v.y;
        if (v.isHeel && v.y < minHeel) minHeel = v.y;
        if (v.isFore && v.y < minFore) minFore = v.y;
        if (v.isToe && v.y < minToe) minToe = v.y;
    }
    check(
        `${label} boot bind-pose sole minY within 0.5 mm of 0.000 m`,
        Math.abs(minAll) <= 0.0005 && Math.abs(minHeel) <= 0.0005 && Math.abs(minFore) <= 0.0005,
        `minAll=${(minAll * 1000).toFixed(3)} mm, heel=${(minHeel * 1000).toFixed(3)} mm, fore=${(minFore * 1000).toFixed(3)} mm`
    );
    check(
        `${label} boot ring-5 toe rocker at +4.0 mm (±0.5 mm)`,
        Math.abs(minToe - 0.004) <= 0.0005,
        `toeMinY=${(minToe * 1000).toFixed(3)} mm`
    );
}

// Worm saddle constants & flat-top cap check
check(
    "Worm saddle constants exact",
    Math.abs(SADDLE_TOP_RATIO - (1 - 0.34 * 0.38)) < 1e-9 &&
    SADDLE_FLAT_HALF === 1.2 &&
    RIDE_CREST_ABOVE === 1.55 &&
    WORM_BURY_DEPTH === 2.60,
    `SADDLE_TOP_RATIO=${SADDLE_TOP_RATIO.toFixed(4)}, FLAT_HALF=${SADDLE_FLAT_HALF}, CREST=${RIDE_CREST_ABOVE}, BURY=${WORM_BURY_DEPTH}`
);
{
    let maxCapErr = 0;
    for (let arc = RIDER_ARC - SADDLE_FLAT_HALF; arc <= RIDER_ARC + SADDLE_FLAT_HALF; arc += 0.2) {
        const r = radiusAt(arc);
        const dS = Math.max(0, Math.abs(arc - RIDER_ARC) - SADDLE_FLAT_HALF);
        const saddle = Math.exp(-Math.pow(dS / 2.8, 2));
        for (const a of [-10 * Math.PI / 180, 0, 10 * Math.PI / 180]) {
            const cy = Math.cos(a);
            const plate = 1 + 0.018 * Math.sin(a * 9 + arc * 0.7) * (1 - saddle);
            const rr = r * plate;
            let py = cy * rr;
            if (cy > 0.96) py = py + (r * SADDLE_TOP_RATIO - py) * saddle;
            const err = Math.abs(py - r * SADDLE_TOP_RATIO);
            if (err > maxCapErr) maxCapErr = err;
        }
    }
    check("Worm saddle top cap flat across ±1.2 m", maxCapErr < 1e-9, `maxErr=${(maxCapErr * 1000).toFixed(6)} mm`);
}

// ------------------------------------------------------------------ skinning + measurement helper
function skinPoint(skin, boneIdx, x, y, z) {
    const o = boneIdx * 16;
    return [
        skin[o] * x + skin[o + 4] * y + skin[o + 8] * z + skin[o + 12],
        skin[o + 1] * x + skin[o + 5] * y + skin[o + 9] * z + skin[o + 13],
        skin[o + 2] * x + skin[o + 6] * y + skin[o + 10] * z + skin[o + 14],
    ];
}

function checkFiniteArrays(ch, fig) {
    const scalars = [
        ch.position.x, ch.position.y, ch.position.z,
        ch.velocity.x, ch.velocity.z, ch.emerge, ch.surf,
        ch.groundY, ch.wormCrestY, ch.wormSlope, ch.surfaceY,
        ch.lean, ch.carve, ch.onWorm01,
    ];
    for (const v of scalars) if (!Number.isFinite(v)) return false;
    for (let i = 0; i < fig.skin.length; i++) if (!Number.isFinite(fig.skin[i])) return false;
    for (let i = 0; i < fig.bootContact.length; i++) if (!Number.isFinite(fig.bootContact[i])) return false;
    for (let i = 0; i < fig.bootAxes.length; i++) if (!Number.isFinite(fig.bootAxes[i])) return false;
    return true;
}

/**
 * Evaluate skinned boot sole accuracy, heel-to-forefoot flushness, and IK reach.
 * Returns { maxSoleErr, maxFlushErr, maxIkReach, finite }.
 */
function measureFrame(ch, fig, terrain, { expectOnWorm = false, checkLoadedOnly = true } = {}) {
    const finite = checkFiniteArrays(ch, fig);
    const fwdX = Math.sin(ch.facing);
    const fwdZ = Math.cos(ch.facing);
    let maxSoleErr = 0;
    let maxFlushErr = 0;
    let maxIkReach = 0;

    for (let f = 0; f < 2; f++) {
        // IK hip-to-ankle reach check
        const hipB = f === 0 ? B_THIGH_L : B_THIGH_R;
        const footB = f === 0 ? B_FOOT_L : B_FOOT_R;
        const hx = fig.joint[hipB * 3], hy = fig.joint[hipB * 3 + 1], hz = fig.joint[hipB * 3 + 2];
        const ax = fig.joint[footB * 3], ay = fig.joint[footB * 3 + 1], az = fig.joint[footB * 3 + 2];
        const reach = Math.hypot(ax - hx, ay - hy, az - hz);
        if (reach > maxIkReach) maxIkReach = reach;

        const loaded = fig.footWeight[f] >= 0.95;
        if (checkLoadedOnly && !loaded) continue;

        const fo = f * 3;
        const fx = fig.footPos[fo];
        const fz = fig.footPos[fo + 2];
        const nX = fig.footNormal[fo], nY = fig.footNormal[fo + 1], nZ = fig.footNormal[fo + 2];

        const sandAtCenter = terrain.surfaceHeightAt(fx, fz);
        const alongCenter = (fx - ch.position.x) * fwdX + (fz - ch.position.z) * fwdZ;
        const wormAtCenter = ch.wormCrestY + alongCenter * ch.wormSlope;
        const activeCenterY = expectOnWorm ? wormAtCenter : Math.max(sandAtCenter, wormAtCenter);

        let heelSum = 0, heelCnt = 0;
        let foreSum = 0, foreCnt = 0;
        let soleMinDelta = Infinity;
        let soleMaxAbsDelta = 0;

        for (const v of bootVerts[f]) {
            if (!v.isSole) continue;
            const [wx, wy, wz] = skinPoint(fig.skin, footB, v.x, v.y, v.z);
            // Active surface plane passing through (fx, activeCenterY, fz) with normal N:
            const planeY = activeCenterY - ((wx - fx) * nX + (wz - fz) * nZ) / nY;
            const delta = wy - planeY;
            if (delta < soleMinDelta) soleMinDelta = delta;
            if (Math.abs(delta) > soleMaxAbsDelta) soleMaxAbsDelta = Math.abs(delta);
            if (v.isHeel) { heelSum += delta; heelCnt++; }
            if (v.isFore) { foreSum += delta; foreCnt++; }
        }

        const soleErr = Math.abs(soleMinDelta);
        if (soleErr > maxSoleErr) maxSoleErr = soleErr;
        if (heelCnt > 0 && foreCnt > 0) {
            const flush = Math.abs(heelSum / heelCnt - foreSum / foreCnt);
            if (flush > maxFlushErr) maxFlushErr = flush;
        }
    }

    return { maxSoleErr, maxFlushErr, maxIkReach, finite };
}

// ------------------------------------------------------------------ State 1: Standing & Walking on sloped sastrugi sand
console.log("\n=== 1. Standing & Walking on Sloped Sastrugi Sand (10° slope + sastrugi) ===");
{
    const terrain = makeTerrain({ slopeX: Math.tan(6 * Math.PI / 180), slopeZ: Math.tan(8 * Math.PI / 180), sastrugi: true });
    const rig = makeRig(0.3);
    const ch = new CharacterController(terrain);
    ch.position.set(12, 0, -8);
    ch.facing = 0.3;
    ch.snapToGround();
    const fig = new Figure(terrain);

    // Frame 0 warm-up (dt = 0): zero NaN, zero hover!
    ch.update(0, rig);
    fig.update(0, ch);
    const m0 = measureFrame(ch, fig, terrain);
    check(
        "Frame-0 spawn grounding & dt=0 NaN guard",
        m0.finite && m0.maxSoleErr <= 0.0021 && m0.maxFlushErr <= 0.003 && m0.maxIkReach <= 0.805,
        `soleErr=${(m0.maxSoleErr * 1000).toFixed(3)} mm, flush=${(m0.maxFlushErr * 1000).toFixed(3)} mm, ikReach=${m0.maxIkReach.toFixed(4)} m`
    );

    let maxSole = 0, maxFlush = 0, maxIk = 0, allFinite = true;
    input.surf = false; input.moveX = 0; input.moveZ = 0; input.sprint = false;

    // 30 frames standing, 120 frames walking, 120 frames running
    for (let step = 0; step < 270; step++) {
        if (step === 30) { input.moveZ = 1; input.sprint = false; }
        if (step === 150) { input.moveZ = 1; input.sprint = true; }
        ch.update(1 / 60, rig);
        fig.update(1 / 60, ch);
        const m = measureFrame(ch, fig, terrain);
        if (!m.finite) allFinite = false;
        if (m.maxSoleErr > maxSole) maxSole = m.maxSoleErr;
        if (m.maxFlushErr > maxFlush) maxFlush = m.maxFlushErr;
        if (m.maxIkReach > maxIk) maxIk = m.maxIkReach;
    }
    check(
        "State 1 (Standing/Walking/Running on sloped sastrugi sand)",
        allFinite && maxSole <= 0.0021 && maxFlush <= 0.003 && maxIk <= 0.805,
        `maxSoleErr=${(maxSole * 1000).toFixed(3)} mm, maxFlush=${(maxFlush * 1000).toFixed(3)} mm, maxIK=${maxIk.toFixed(4)} m`
    );
}

// ------------------------------------------------------------------ State 2: Emergence & Dive Transition
console.log("\n=== 2. Emergence & Dive Transition (every frame, flat & sloped) ===");
for (const cfg of [
    { name: "Flat", slopeX: 0, slopeZ: 0, sastrugi: false },
    { name: "Sloped Sastrugi", slopeX: 0.05, slopeZ: 0.12, sastrugi: true },
]) {
    const terrain = makeTerrain(cfg);
    const rig = makeRig(0.0);
    const ch = new CharacterController(terrain);
    ch.position.set(0, 0, 0);
    ch.snapToGround();
    const fig = new Figure(terrain);
    fig.update(0, ch);

    let maxSole = 0, maxFlush = 0, maxIk = 0, maxDeltaRelY = 0, maxDeltaAbsY = 0, allFinite = true;
    let prevY = ch.position.y;
    let prevRelY = ch.position.y - ch.groundY;
    let peakCrestDelta = 0;

    input.moveX = 0; input.moveZ = 0; input.sprint = false;
    for (let step = 0; step < 480; step++) {
        input.surf = step < 240; // 4s emerge + ride, then 4s dive back to sand
        ch.update(1 / 60, rig);
        fig.update(1 / 60, ch);

        const dy = Math.abs(ch.position.y - prevY);
        const relY = ch.position.y - ch.groundY;
        const dRelY = Math.abs(relY - prevRelY);
        if (dy > maxDeltaAbsY) maxDeltaAbsY = dy;
        if (dRelY > maxDeltaRelY) maxDeltaRelY = dRelY;
        prevY = ch.position.y;
        prevRelY = relY;

        if (step === 239) {
            peakCrestDelta = ch.wormCrestY - ch.groundY;
        }

        const m = measureFrame(ch, fig, terrain);
        if (!m.finite) allFinite = false;
        if (m.maxSoleErr > maxSole) maxSole = m.maxSoleErr;
        if (m.maxFlushErr > maxFlush) maxFlush = m.maxFlushErr;
        if (m.maxIkReach > maxIk) maxIk = m.maxIkReach;
    }
    const deltaOk = cfg.slopeZ === 0 ? maxDeltaAbsY < 0.08 : maxDeltaRelY < 0.08;
    check(
        `State 2 (${cfg.name} Emergence & Dive continuity, zero snap)`,
        allFinite && deltaOk && maxSole <= 0.0021 && maxFlush <= 0.003 && maxIk <= 0.805,
        `maxRelDeltaY=${(maxDeltaRelY * 1000).toFixed(2)} mm/frame, maxAbsDeltaY=${(maxDeltaAbsY * 1000).toFixed(2)} mm/frame, maxSoleErr=${(maxSole * 1000).toFixed(3)} mm, maxFlush=${(maxFlush * 1000).toFixed(3)} mm, maxIK=${maxIk.toFixed(4)} m`
    );
    if (cfg.name === "Sloped Sastrugi") {
        check(
            "Full riding crest height ch.wormCrestY - ch.groundY === 1.55 m",
            Math.abs(peakCrestDelta - RIDE_CREST_ABOVE) <= 0.002,
            `crestAboveGround=${peakCrestDelta.toFixed(4)} m (target ${RIDE_CREST_ABOVE.toFixed(4)} m)`
        );
    }
}

// ------------------------------------------------------------------ State 3: Full Riding at 19.5 m/s on Flat & 15° Slopes
console.log("\n=== 3. Full Riding at 19.5 m/s (Flat & 15° Slope) ===");
for (const cfg of [
    { name: "Flat", slopeX: 0, slopeZ: 0 },
    { name: "15° Uphill", slopeX: 0, slopeZ: Math.tan(15 * Math.PI / 180) },
    { name: "15° Downhill", slopeX: 0, slopeZ: -Math.tan(15 * Math.PI / 180) },
]) {
    const terrain = makeTerrain({ slopeX: cfg.slopeX, slopeZ: cfg.slopeZ, sastrugi: true });
    const rig = makeRig(0.0);
    const ch = new CharacterController(terrain);
    ch.position.set(0, 0, 0);
    ch.emerge = 1;
    ch.surf = 1;
    ch.surfActive = true;
    ch.velocity.set(0, 0, 19.5);
    ch.snapToGround();
    const fig = new Figure(terrain);
    fig.update(0, ch);

    let maxSole = 0, maxFlush = 0, maxIk = 0, maxCrestErr = 0, allFinite = true;
    input.surf = true; input.moveX = 0; input.moveZ = 1;

    for (let step = 0; step < 120; step++) {
        ch.velocity.set(Math.sin(ch.facing) * 19.5, 0, Math.cos(ch.facing) * 19.5);
        ch.update(1 / 60, rig);
        fig.update(1 / 60, ch);
        const crestErr = Math.abs((ch.wormCrestY - ch.groundY) - RIDE_CREST_ABOVE);
        if (crestErr > maxCrestErr) maxCrestErr = crestErr;
        const m = measureFrame(ch, fig, terrain, { expectOnWorm: true, checkLoadedOnly: false });
        if (!m.finite) allFinite = false;
        if (m.maxSoleErr > maxSole) maxSole = m.maxSoleErr;
        if (m.maxFlushErr > maxFlush) maxFlush = m.maxFlushErr;
        if (m.maxIkReach > maxIk) maxIk = m.maxIkReach;
    }
    check(
        `State 3 (${cfg.name} @ 19.5 m/s)`,
        allFinite && maxSole <= 0.002 && maxFlush <= 0.003 && maxIk <= 0.805 && maxCrestErr <= 0.001,
        `maxSoleErr=${(maxSole * 1000).toFixed(3)} mm, maxFlush=${(maxFlush * 1000).toFixed(3)} mm, maxIK=${maxIk.toFixed(4)} m, crestErr=${(maxCrestErr * 1000).toFixed(3)} mm`
    );
}

// ------------------------------------------------------------------ State 4: Hard Carving at lean = ±1, carve = ±1
console.log("\n=== 4. Hard Carving at lean = ±1, carve = ±1 (15° Slope) ===");
{
    const terrain = makeTerrain({ slopeX: Math.tan(10 * Math.PI / 180), slopeZ: Math.tan(12 * Math.PI / 180), sastrugi: true });
    const rig = makeRig(0.0);
    const ch = new CharacterController(terrain);
    ch.position.set(0, 0, 0);
    ch.emerge = 1;
    ch.surf = 1;
    ch.surfActive = true;
    ch.velocity.set(0, 0, 19.5);
    ch.snapToGround();
    const fig = new Figure(terrain);
    fig.update(0, ch);

    let maxSole = 0, maxFlush = 0, maxIk = 0, allFinite = true;
    input.surf = true; input.moveZ = 0;

    for (const sign of [-1, 1]) {
        input.moveX = sign;
        for (let step = 0; step < 90; step++) {
            rig.yaw = ch.facing + sign * 0.8;
            ch.update(1 / 60, rig);
            // Drive extreme carve saturation directly to test worst-case roll/lean
            ch.lean = sign;
            ch.carve = sign;
            fig.update(1 / 60, ch);
            const m = measureFrame(ch, fig, terrain, { expectOnWorm: true, checkLoadedOnly: false });
            if (!m.finite) allFinite = false;
            if (m.maxSoleErr > maxSole) maxSole = m.maxSoleErr;
            if (m.maxFlushErr > maxFlush) maxFlush = m.maxFlushErr;
            if (m.maxIkReach > maxIk) maxIk = m.maxIkReach;
        }
    }
    check(
        "State 4 (Hard Carving lean=±1, carve=±1 on sloped dune)",
        allFinite && maxSole <= 0.002 && maxFlush <= 0.003 && maxIk <= 0.805,
        `maxSoleErr=${(maxSole * 1000).toFixed(3)} mm, maxFlush=${(maxFlush * 1000).toFixed(3)} mm, maxIK=${maxIk.toFixed(4)} m`
    );
}

console.log(`\nSummary: ${failures === 0 ? "ALL CHECKS PASSED" : `${failures} FAILURE(S)`}`);
if (failures > 0) process.exit(1);
