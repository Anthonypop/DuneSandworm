/**
 * The sand trench wake behind the worm.
 *
 * Three things come out of this module and they are deliberately one system:
 *
 *   the walls   a swept mesh built from the path the worm has taken, shaped as
 *               two broad trench walls of thrown sand. They rise just behind
 *               the head, lean inward at the crest, and slump back into the
 *               trench over a few seconds.
 *   the plume   sand thrown off the crest of those walls, emitted from the
 *               crest position the mesh is actually drawing.
 *   the bow     the head. The two walls converge ahead of the rider, so the
 *               pair reads as sand splitting around a giant body moving
 *               through it.
 *
 * They are one system because they share one spine. A plume emitted from an
 * independent guess at where the wall is will drift out of register with it the
 * moment the worm turns, and the failure is plain: sand comes off the wrong
 * side of a carve.
 *
 * Riding is the default state and surf stays on, so the wake gates on speed
 * alone. Any riding pace lays spine samples and raises walls.
 *
 * The spine is a ring of samples laid every 55 cm of travel. Nothing is
 * rebuilt: the mesh is a static lattice of (column, row, side) and the vertex
 * shader places every vertex from a 160 x 3 data texture, exactly as the spray
 * billboards are placed. A long trench and a short one cost the same buffer
 * and the same upload.
 *
 * Allocation per frame: none.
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

/** Spine capacity. At 55 cm a sample this covers about 88 m of trench. */
const SPINE_MAX = 160;
/** Metres of travel between committed samples. */
const SPINE_STEP = 0.55;

/**
 * Seconds a thrown wall of sand stays up before it finishes slumping.
 *
 * This number sets how long the trench is, because length is `LIFE * speed`:
 * about 50 m at a fast cruise, less at a crawl. Sand holds its shape far
 * longer than thrown snow, so the collapse runs slow and the trench stays
 * readable well behind the worm.
 */
const LIFE = 3.0;

/** How far ahead of the rider the bow sits, metres. The head leads. */
const BOW_LEAD = 2.2;

/**
 * Peak wall height at a full-speed hard carve, metres.
 *
 * The worm is giant, so its trench walls tower over the rider. Straight
 * running still raises a solid wall on each side. A hard carve piles most of
 * the sand on the outside of the turn.
 */
const MAX_HEIGHT = 4.8;

// Mesh lattice. Columns are along the spine, rows across the wall section.
const COLS = 192;
const ROWS = 18;

/** How many cascades the wake casts into. Same reasoning as the character. */
const WAKE_CASCADES = 2;

// ------------------------------------------------------- module-scope scratch
const _splits = new Vector4();
const _fwd = new Vector3();

export class SurfWake {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("../character/controller.js").CharacterController} controller
     * @param {import("./particles.js").SprayField} spray
     * @param {{heightAt(x:number,z:number):number}} terrain
     */
    constructor(scene, sky, shadows, controller, spray, terrain) {
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;
        this.controller = controller;
        this.spray = spray;
        this.terrain = terrain;

        // ---- spine ring ---------------------------------------------------
        this._x = new Float32Array(SPINE_MAX);
        this._y = new Float32Array(SPINE_MAX);
        this._z = new Float32Array(SPINE_MAX);
        this._rx = new Float32Array(SPINE_MAX);
        this._rz = new Float32Array(SPINE_MAX);
        /** Odometer reading when the sample was laid, metres. */
        this._travel = new Float32Array(SPINE_MAX);
        /** Clock reading when the sample was laid, seconds. */
        this._laid = new Float32Array(SPINE_MAX);
        /** Wave strength captured at lay time, 0..1. */
        this._strength = new Float32Array(SPINE_MAX);
        /** Signed carve captured at lay time. */
        this._carve = new Float32Array(SPINE_MAX);

        /** Newest sample. While the worm is moving it is rewritten each frame. */
        this._head = 0;
        this._count = 0;
        this._odo = 0;
        this._clock = 0;
        this._active = false;
        this._plumeOwed = 0;
        this._driftOwed = 0;

        // Per-column resolved amplitude, so the plume leaves from the crest
        // the mesh is actually drawing, with no second estimate to drift.
        this._ampL = new Float32Array(SPINE_MAX);
        this._ampR = new Float32Array(SPINE_MAX);
        this._dist = new Float32Array(SPINE_MAX);
        /** Ring index of each column, newest first. */
        this._col = new Int32Array(SPINE_MAX);

        // ---- GPU ----------------------------------------------------------
        this._texData = new Float32Array(SPINE_MAX * 3 * 4);
        this.dataTex = RawTexture.CreateRGBATexture(
            this._texData, SPINE_MAX, 3, scene,
            false, false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE,
            Constants.TEXTURETYPE_FLOAT
        );
        this.dataTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.dataTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;

        this.mesh = buildLattice(scene);
        this.material = this._makeMaterial();
        this.mesh.material = this.material;
        this.mesh.renderingGroupId = 1;
        this.mesh.isVisible = false;

        /** @type {ShaderMaterial[]} */
        this._depthMats = [];
        shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WAKE_CASCADES);

        this._camPos = new Vector3();
        this._enabled = true;

        /**
         * Per-term diagnostic, settable from the console as
         * `SNOWFLOW.wake.debug = n`. See the switch at the bottom of
         * `wake.fragment.wgsl` for the modes.
         */
        this.debug = 0;
    }

    _makeMaterial() {
        const mat = new ShaderMaterial(
            "surfWake", this.scene, { vertex: "wake", fragment: "wake" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection", "cameraPos",
                    "wakeCount", "wakeCols", "wakeRows",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity", "sssStrength",
                    "glintIntensity", "glintGrazing", "wakeTime", "wakeDebug",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["wakeTex", "skyLUT", "cascade0", "cascade1", "cascade2"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        // An open sheet: both faces are seen, often in the same frame through
        // gaps torn in the crest.
        mat.backFaceCulling = false;
        mat.setTexture("wakeTex", this.dataTex);
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) {
            mat.setTexture("cascade" + i, this.shadows.maps[i]);
        }
        mat.setFloat("wakeCols", COLS);
        mat.setFloat("wakeRows", ROWS);
        return mat;
    }

    _makeDepthMaterial(cascade) {
        const mat = new ShaderMaterial(
            "wakeDepth" + cascade, this.scene,
            { vertex: "wakeDepth", fragment: "wakeDepth" },
            {
                attributes: ["position"],
                uniforms: [
                    "lightViewProjection", "wakeCount", "wakeCols", "wakeRows",
                    "wakeTime",
                ],
                samplers: ["wakeTex"],
                shaderLanguage: ShaderLanguage.WGSL,
                // Forces a distinct Effect per cascade, so each holds its own
                // matrix without any mid-frame uniform juggling.
                defines: ["WAKE_CASCADE " + cascade],
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("wakeTex", this.dataTex);
        mat.setFloat("wakeCols", COLS);
        mat.setFloat("wakeRows", ROWS);
        this._depthMats.push(mat);
        return mat;
    }

    /**
     * The camera-space depth prepass material.
     *
     * The wake belongs in the prepass for two separate reasons: it is one of
     * the largest moving objects in the frame, so the temporal resolve needs
     * its depth to reproject anything in front of it, and a tall wall of sand
     * ought to occlude the trench beside it.
     *
     * It does not *receive* occlusion. The wall's own analytic barrel term is
     * the only occlusion it is allowed, and it stays confined to the inside
     * face under the crest.
     *
     * @param {import("../render/depthPass.js").DepthPass} depth
     */
    registerPrepass(depth) {
        const mat = new ShaderMaterial(
            "wakePrepass", this.scene,
            { vertex: "wakePrepass", fragment: "wakePrepass" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection", "wakeCount", "wakeCols", "wakeRows", "wakeTime",
                ],
                samplers: ["wakeTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("wakeTex", this.dataTex);
        mat.setFloat("wakeCols", COLS);
        mat.setFloat("wakeRows", ROWS);
        this.prepassMat = mat;
        depth.registerCaster(this.mesh, mat);
    }

    setEnabled(v) {
        this._enabled = !!v;
        if (!this._enabled) this.mesh.isVisible = false;
    }

    /**
     * Advance the spine, resolve the walls, upload.
     *
     * Called after the controller has integrated and before the scene renders,
     * so the bow sits where the worm head is actually drawn.
     *
     * @param {number} dt
     * @param {Vector3} cameraPos
     */
    update(dt, cameraPos) {
        this._camPos.copyFrom(cameraPos);
        this._clock += dt;

        const ch = this.controller;
        const moved = Math.hypot(ch.velocity.x, ch.velocity.z) * dt;
        this._odo += moved;

        // Riding is always on, so speed alone gates the wake. The threshold
        // sits below any riding pace, braking included. Only a near stop
        // lays no samples, which keeps a knot of overlapping wall from
        // piling up where the worm halted.
        const active = ch.speed > 0.9;

        if (active) {
            if (!this._active) this._maybeRestart();
            this._writeHead();
            this._active = true;
        } else {
            this._active = false;
        }

        this._retire();
        const maxAmp = this._resolve();

        this.mesh.isVisible = this._enabled && this._count >= 2 && maxAmp > 0.01;
        if (this.mesh.isVisible) {
            this.dataTex.update(this._texData);
            this._pushUniforms();
        }

        if (this.spray) this._plume(dt);
    }

    /**
     * A new run starts a new spine rather than continuing the last one.
     *
     * Reconnecting would sweep a wall of sand across whatever ground lies
     * between where the worm stopped and where it started again. After a
     * turn, that wall would run backwards through the dunes.
     */
    _maybeRestart() {
        if (this._count === 0) return;
        const age = this._clock - this._laid[this._head];
        if (age > 0.4) this._count = 0;
    }

    /** Write (or rewrite) the live bow sample, and commit it once it has moved. */
    _writeHead() {
        const ch = this.controller;
        const i = this._head;

        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        const bx = ch.position.x + fx * BOW_LEAD;
        const bz = ch.position.z + fz * BOW_LEAD;

        this._x[i] = bx;
        this._y[i] = this.terrain.heightAt(bx, bz);
        this._z[i] = bz;
        this._rx[i] = Math.cos(ch.facing);
        this._rz[i] = -Math.sin(ch.facing);
        this._travel[i] = this._odo;
        this._laid[i] = this._clock;
        // Speed sets how much sand there is to throw. The curve starts early
        // and carries a floor, so the walls stand at every riding pace and
        // reach full height at a cruise. Surf stays on while riding, so it
        // plays no part here.
        this._strength[i] = 0.30 + 0.70 * clamp01((ch.speed - 1.0) / 11.0);
        this._carve[i] = ch.carve;

        if (this._count === 0) {
            this._count = 1;
            return;
        }

        // Commit once the bow has travelled a full step from the last fixed
        // sample. The head then freezes exactly where it was and a fresh live
        // sample takes over, so the spine is a record of the path rather than a
        // resampling of it.
        const p = (i - 1 + SPINE_MAX) % SPINE_MAX;
        const dx = this._x[i] - this._x[p];
        const dz = this._z[i] - this._z[p];
        if (this._count === 1 || dx * dx + dz * dz >= SPINE_STEP * SPINE_STEP) {
            this._head = (i + 1) % SPINE_MAX;
            if (this._count < SPINE_MAX) this._count++;
            // Seed the new live sample from the one it follows, so a frame in
            // which the head has not been written yet is still a valid spine.
            const n = this._head;
            this._x[n] = this._x[i]; this._y[n] = this._y[i]; this._z[n] = this._z[i];
            this._rx[n] = this._rx[i]; this._rz[n] = this._rz[i];
            this._travel[n] = this._travel[i]; this._laid[n] = this._laid[i];
            this._strength[n] = this._strength[i]; this._carve[n] = this._carve[i];
        }
    }

    /** Drop samples that have finished collapsing. */
    _retire() {
        while (this._count > 0) {
            const tail = (this._head - this._count + 1 + SPINE_MAX) % SPINE_MAX;
            if (this._clock - this._laid[tail] <= LIFE) break;
            this._count--;
        }
    }

    /**
     * Resolve every column's amplitude and curl and write the data texture.
     *
     * Which side of the worm is the *outside* of the turn is the one thing
     * both sides need to agree on, and it is a fact about the carve. It is
     * decided once, here, and shipped to the shader as a pair of resolved
     * amplitudes, so the vertex shader never re-interprets the carve.
     *
     * @returns {number} the largest amplitude anywhere on the walls, metres
     */
    _resolve() {
        const d = this._texData;
        const n = this._count;
        const heightScale = MAX_HEIGHT * S.wakeHeight;
        let maxAmp = 0;

        for (let j = 0; j < n; j++) {
            const i = (this._head - j + SPINE_MAX) % SPINE_MAX;
            this._col[j] = i;

            const dist = this._odo - this._travel[i] + BOW_LEAD;
            const a01 = clamp01((this._clock - this._laid[i]) / LIFE);

            // Rise: the wall is small at the bow and full a few metres behind
            // the head. Fall: hold, then slump. Fresh thrown sand stands
            // near full height while it is still settling, then gives way
            // faster and faster, settling to exactly zero so the tail
            // column degenerates onto its own spine with no cut edge. The
            // age-squared inside the power is what buys the hold: at half
            // life the wall keeps about two thirds of its height, and the
            // last third of life does most of the falling. The shader adds
            // the matching width spread and crest sag off the same age.
            const shape = 0.30 + 0.70 * smoothstep01((dist - 0.8) / 3.2);
            const env = Math.pow(1 - Math.pow(a01, 1.7), 1.15);
            const base = heightScale * this._strength[i] * shape * env;

            // Outside of the turn takes the sand. `carve` is positive turning
            // right, and the outside of a right turn is the left-hand side.
            const c = this._carve[i];
            const biasL = c < -1 ? -1 : c > 1 ? 1 : c;
            const biasR = -biasL;

            // A giant body displaces sand on both sides even running straight,
            // so each wall keeps a solid share. A hard carve piles the outside
            // wall high and leaves the inside wall low.
            const ampL = base * clampRange(0.62 + 0.38 * biasL, 0.24, 1.0);
            const ampR = base * clampRange(0.62 + 0.38 * biasR, 0.24, 1.0);
            // Sand slumps at its angle of repose, so the crest leans inward
            // only a little. The outside wall of a hard carve leans most.
            // The lean itself relaxes with age: an overhanging lip is the
            // first thing gravity takes back, so curl eases toward a plain
            // berm profile as the wall collapses.
            const curlRelax = 1 - 0.45 * a01 * a01;
            const curlL = clampRange((0.18 + 0.42 * biasL) * curlRelax, 0.08, 0.60);
            const curlR = clampRange((0.18 + 0.42 * biasR) * curlRelax, 0.08, 0.60);

            if (ampL > maxAmp) maxAmp = ampL;
            if (ampR > maxAmp) maxAmp = ampR;
            this._ampL[j] = ampL;
            this._ampR[j] = ampR;
            this._dist[j] = dist;

            const o0 = j * 4;
            const o1 = (SPINE_MAX + j) * 4;
            const o2 = (SPINE_MAX * 2 + j) * 4;
            d[o0] = this._x[i]; d[o0 + 1] = this._y[i]; d[o0 + 2] = this._z[i]; d[o0 + 3] = dist;
            d[o1] = this._rx[i]; d[o1 + 1] = this._rz[i]; d[o1 + 2] = ampL; d[o1 + 3] = ampR;
            d[o2] = curlL; d[o2 + 1] = curlR; d[o2 + 2] = a01; d[o2 + 3] = 0;
        }

        return maxAmp;
    }

    /**
     * Sand off the crest.
     *
     * Emitted from the crest position the mesh is drawing: same spine, same
     * amplitude, same side weighting. The plume leaves the wall itself. Rate
     * is per metre travelled, so it holds steady at any frame rate.
     */
    _plume(dt) {
        const ch = this.controller;
        const sp = this.spray;
        const n = this._count;
        if (n < 3 || ch.speed < 2.2) {
            this._plumeOwed = 0;
            return;
        }

        const travelled = ch.speed * dt;
        this._plumeOwed += travelled;
        this._driftOwed += travelled;

        // Two populations, because sand off a crest is two things and one
        // emitter gets neither right.
        //
        //   curtain   a dense, slow sheet of dust hugging the crest. This is
        //             the mass of it, and it makes the wall look like it is
        //             crumbling as it travels.
        //   throw     ballistic clods flung clear, which give the plume its
        //             reach and its silhouette against the sky.
        //
        // Grains run large. The camera sits far back for a giant worm, so a
        // small puff vanishes and the plume thins into haze.
        const perMetre = 72 * S.wakeSpray;
        let count = (this._plumeOwed * perMetre) | 0;
        if (count > 0) {
            this._plumeOwed -= count / perMetre;
            if (count > 150) count = 150;

            // Sample the live part of the wall, roughly the first nine metres,
            // where the crest is actually shedding. From column zero, so the
            // plume stays attached to the head. Starting metres back leaves a
            // bare gap exactly where the eye is looking.
            //
            // Fractionally, which matters more than the sizing above. Picking
            // a whole column puts every grain on one of a few points and the
            // plume comes out as clumps of dots in a row. Interpolating along
            // the spine spreads the same count over a continuous line.
            const span = Math.min(n - 1, 16);

            for (let k = 0; k < count; k++) {
                const jf = Math.random() * span;
                const j = jf | 0;
                const j2 = j + 1 < n ? j + 1 : j;
                const t = jf - j;

                const aL = this._ampL[j] + (this._ampL[j2] - this._ampL[j]) * t;
                const aR = this._ampR[j] + (this._ampR[j2] - this._ampR[j]) * t;
                const total = aL + aR;
                if (total < 0.25) continue;

                const side = Math.random() * total < aL ? -1 : 1;
                const amp = side < 0 ? aL : aR;
                if (amp < 0.20) continue;

                const i = this._col[j];
                const i2 = this._col[j2];
                const rx = this._rx[i] + (this._rx[i2] - this._rx[i]) * t;
                const rz = this._rz[i] + (this._rz[i2] - this._rz[i]) * t;
                // Forward, from the same basis the shader builds.
                const fx = -rz;
                const fz = rx;

                const sx = this._x[i] + (this._x[i2] - this._x[i]) * t;
                const sy = this._y[i] + (this._y[i2] - this._y[i]) * t;
                const sz = this._z[i] + (this._z[i2] - this._z[i]) * t;
                const dist = this._dist[j] + (this._dist[j2] - this._dist[j]) * t;

                // On the upper face, near the crest's lateral maximum. Mirrors
                // the base offset in `wakePoint`, so the plume leaves the wall
                // the mesh is drawing, with no second guess at where it is.
                const l0 = 1.25 + 0.95 * smoothstep01((dist - 1.0) / 6.0);
                // The section's lateral maximum sits at about 1.8 times the
                // amplitude, and the crest leans a little inside that. Shed
                // grains leave from a band across the upper face.
                const lat = l0 + (1.05 + Math.random() * 0.80) * amp;
                const px = sx + rx * side * lat;
                const pz = sz + rz * side * lat;
                // Spread down the face, weighted toward the crest: a sqrt on a
                // uniform biases the draw upward, so most grains leave where
                // the wall is coming apart, with enough sheeting down the face
                // to avoid a horizontal rope of dots.
                const py = sy + (0.45 + 0.60 * Math.sqrt(Math.random())) * amp;

                // ---- curtain ------------------------------------------------
                // Big, slow, high drag. Blown sand dust is a cloud, and at this
                // framing it needs to be tens of centimetres across to read as
                // a shape at all. It dies before it drifts far enough for the
                // size to look wrong.
                if (Math.random() < 0.72) {
                    sp.emit(
                        px, py, pz,
                        rx * side * (0.7 + Math.random() * 1.8) + ch.velocity.x * 0.16,
                        1.4 + Math.random() * 2.6,
                        rz * side * (0.7 + Math.random() * 1.8) + ch.velocity.z * 0.16,
                        0.10 + Math.random() * 0.16,
                        0.50 + Math.random() * 0.60,
                        0,
                        4.5
                    );
                    continue;
                }

                // ---- throw --------------------------------------------------
                const out = 2.0 + Math.random() * 4.2;
                const back = 0.6 + Math.random() * 3.4;
                const clod = Math.random() < 0.22 ? 1 : 0;

                sp.emit(
                    px, py, pz,
                    rx * side * out - fx * back + ch.velocity.x * 0.30,
                    2.4 + Math.random() * 4.6 + amp * 1.4,
                    rz * side * out - fz * back + ch.velocity.z * 0.30,
                    clod ? 0.035 + Math.random() * 0.040 : 0.075 + Math.random() * 0.090,
                    clod ? 0.9 + Math.random() * 0.7 : 1.1 + Math.random() * 1.5,
                    clod,
                    // Ballistic. A mass of sand leaving a tall wall has to
                    // actually clear the wall. See `drag` in particles.js.
                    clod ? 0.7 : 1.0 + Math.random() * 0.8
                );
            }
        }

        // A separate, slower stream of fine dust hanging low over the trench.
        // The crest throw is ballistic and gone quickly. This stream leaves
        // the trench looking like it is still smoking. Half of it now comes
        // off the ageing wall itself: slump dust kicked up at the foot of a
        // collapsing face, sampled from older columns where the shader
        // lanes are running, drifting outward as the base spreads. The
        // other half keeps the old trench-centre hang.
        const driftPerMetre = 11 * S.wakeSpray;
        let drift = (this._driftOwed * driftPerMetre) | 0;
        if (drift > 0) {
            this._driftOwed -= drift / driftPerMetre;
            if (drift > 18) drift = 18;
            const dspan = Math.min(n - 3, 40);
            for (let k = 0; k < drift; k++) {
                // Slump dust draws from the older half of the live spine.
                const slump = Math.random() < 0.5 && n > 12;
                const jf = slump
                    ? n * 0.35 + Math.random() * Math.min(n * 0.6, 70)
                    : 2 + Math.random() * dspan;
                const j = Math.min(jf | 0, n - 2);
                const j2 = j + 1;
                const t = jf - (jf | 0);
                const i = this._col[j];
                const i2 = this._col[j2];
                const rx = this._rx[i] + (this._rx[i2] - this._rx[i]) * t;
                const rz = this._rz[i] + (this._rz[i2] - this._rz[i]) * t;
                const sx = this._x[i] + (this._x[i2] - this._x[i]) * t;
                const sy = this._y[i] + (this._y[i2] - this._y[i]) * t;
                const sz = this._z[i] + (this._z[i2] - this._z[i]) * t;
                if (slump) {
                    const aL = this._ampL[j];
                    const aR = this._ampR[j];
                    const side = Math.random() * (aL + aR + 0.001) < aL ? -1 : 1;
                    const amp = side < 0 ? aL : aR;
                    // At the spreading foot of the face, low and slow,
                    // easing outward with the slump.
                    const lat = side * (1.6 + amp * (0.7 + Math.random() * 0.9));
                    sp.emit(
                        sx + rx * lat,
                        sy + 0.10 + Math.random() * 0.45,
                        sz + rz * lat,
                        rx * side * (0.3 + Math.random() * 0.7),
                        0.25 + Math.random() * 0.8,
                        rz * side * (0.3 + Math.random() * 0.7),
                        0.06 + Math.random() * 0.09,
                        1.8 + Math.random() * 1.8,
                        0,
                        4.5
                    );
                    continue;
                }
                const lat = (Math.random() - 0.5) * 4.4;
                sp.emit(
                    sx + rx * lat,
                    sy + 0.15 + Math.random() * 0.70,
                    sz + rz * lat,
                    (Math.random() - 0.5) * 1.4,
                    0.35 + Math.random() * 1.1,
                    (Math.random() - 0.5) * 1.4,
                    0.045 + Math.random() * 0.060,
                    2.2 + Math.random() * 2.2,
                    0,
                    // High drag: this stream is meant to hang over the trench
                    // and drift, not to fly.
                    4.5
                );
            }
        }
    }

    _pushUniforms() {
        const m = this.material;
        const sky = this.sky;
        const sh = this.shadows;

        m.setVector3("cameraPos", this._camPos);
        m.setFloat("wakeCount", this._count);
        m.setFloat("wakeTime", this._clock);
        m.setFloat("wakeDebug", this.debug);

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
        m.setFloat("glintIntensity", S.glintIntensity);
        m.setFloat("glintGrazing", S.glintGrazing);

        for (let i = 0; i < this._depthMats.length; i++) {
            this._depthMats[i].setFloat("wakeCount", this._count);
            this._depthMats[i].setFloat("wakeTime", this._clock);
        }
        if (this.prepassMat) {
            this.prepassMat.setFloat("wakeCount", this._count);
            this.prepassMat.setFloat("wakeTime", this._clock);
        }
    }

    /**
     * Compile both pipelines behind the loading screen.
     *
     * A synthetic straight spine is laid first so the warm-up frames in `main`
     * actually rasterise the wake. Compiling a pipeline that has never had a
     * triangle through it proves little. The first real `update` overwrites it.
     */
    async warmUp() {
        this._syntheticSpine();
        this.dataTex.update(this._texData);
        this.mesh.isVisible = true;
        this._pushUniforms();

        await whenReady(this.material, "wake material", [this.mesh, false]);
        for (let i = 0; i < this._depthMats.length; i++) {
            await whenReady(this._depthMats[i], this._depthMats[i].name, [this.mesh, false]);
        }
        if (this.prepassMat) {
            await whenReady(this.prepassMat, "wake prepass", [this.mesh, false]);
        }
    }

    /** A short straight run under the rider, for warm-up only. */
    _syntheticSpine() {
        const ch = this.controller;
        const d = this._texData;
        const n = 24;
        this._count = n;
        for (let j = 0; j < n; j++) {
            const dist = j * SPINE_STEP + BOW_LEAD;
            const x = ch.position.x;
            const z = ch.position.z - dist;
            const a01 = j / n;
            const amp = 2.6 * Math.pow(1 - Math.pow(a01, 1.7), 1.15);
            const o0 = j * 4;
            const o1 = (SPINE_MAX + j) * 4;
            const o2 = (SPINE_MAX * 2 + j) * 4;
            d[o0] = x; d[o0 + 1] = this.terrain.heightAt(x, z); d[o0 + 2] = z; d[o0 + 3] = dist;
            d[o1] = 1; d[o1 + 1] = 0; d[o1 + 2] = amp; d[o1 + 3] = amp;
            d[o2] = 0.35; d[o2 + 1] = 0.35; d[o2 + 2] = a01; d[o2 + 3] = 0;
        }
    }

    dispose() {
        this.mesh.dispose();
        this.material.dispose();
        for (let i = 0; i < this._depthMats.length; i++) this._depthMats[i].dispose();
        this.dataTex.dispose();
    }
}

// -----------------------------------------------------------------------------

/**
 * The static lattice. `position` is (column, row, side) and carries no
 * geometry at all. See `wake.vertex.wgsl`.
 */
function buildLattice(scene) {
    const perSide = COLS * ROWS;
    const pos = new Float32Array(perSide * 2 * 3);
    const idx = new Uint32Array((COLS - 1) * (ROWS - 1) * 2 * 6);

    let vi = 0;
    let ii = 0;
    for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -1 : 1;
        const base = s * perSide;
        for (let c = 0; c < COLS; c++) {
            for (let r = 0; r < ROWS; r++) {
                pos[vi++] = c;
                pos[vi++] = r;
                pos[vi++] = side;
            }
        }
        for (let c = 0; c < COLS - 1; c++) {
            for (let r = 0; r < ROWS - 1; r++) {
                const a = base + c * ROWS + r;
                const b = a + ROWS;
                idx[ii++] = a; idx[ii++] = b; idx[ii++] = b + 1;
                idx[ii++] = a; idx[ii++] = b + 1; idx[ii++] = a + 1;
            }
        }
    }

    const mesh = new Mesh("surfWake", scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.applyToMesh(mesh, false);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.metadata = { triangles: idx.length / 3, vertices: perSide * 2 };
    return mesh;
}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampRange(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

/** Hermite smoothstep on an already-normalised parameter. */
function smoothstep01(t) {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
}

export { COLS as WAKE_COLS, ROWS as WAKE_ROWS };
