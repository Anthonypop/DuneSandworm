/**
 * Game loop and objectives: spice blooms, score, timer, win, restart.
 *
 * Five glowing spice blooms float on the dunes ahead of the rider. Ride
 * through one to collect it. A fresh bloom spawns ahead, so the hunt keeps
 * pulling the rider forward across endless sand. Collect 12 spice inside
 * 120 seconds to win. The clock running out ends the run.
 *
 * Round 2 visual pass:
 *   - Each bloom pulses its own emissive colour on its own phase, pushing
 *     past 1.0 at the peak so the post bloom pass catches the glow.
 *   - A halo shell, a tall beacon column and a breathing ground ring make
 *     every bloom readable across a dune crest. Core and beacon widen
 *     with distance, holding their screen size far away.
 *   - The nearest bloom burns brighter and faster, guiding the eye.
 *   - Collecting fires a pooled burst: expanding ring, flash sphere and
 *     eight spice shards thrown upward with gravity.
 *   - Winning turns every bloom gold and lifts them skyward with a burst
 *     volley. Time running out dims and sinks them. Restart replays a
 *     staggered spawn-in, so a fresh run reads clearly at a glance.
 *   - Under 15 seconds the pulse quickens, matching the clock pressure.
 *
 * CEO wiring (src/main.js):
 *   import { Objectives } from "./game/objectives.js";
 *   const objectives = new Objectives(scene, terrain);
 *   // once per frame, after controller.update:
 *   const event = objectives.update(dt, controller);
 *   if (event === "collected") audio.chime();
 *   if (event === "won") hud.showMessage("Spice gathered. You win.");
 *   if (event === "timeup") hud.showMessage("The spice eludes you.");
 *   // on R key or a restart button:
 *   objectives.restart(controller);
 *
 * HUD and compass read these public fields every frame:
 *   objectives.spice           collected count, also exposed as .score
 *   objectives.spiceGoal       12
 *   objectives.timeLeft        seconds remaining, counts down from 120
 *   objectives.state           "playing" | "won" | "timeup"
 *   objectives.nearestBearing  world yaw in radians toward the nearest
 *                              bloom, same convention as controller.facing
 *                              (forward = sin(yaw), cos(yaw) in x, z), so a
 *                              compass uses nearestBearing - facing
 *   objectives.nearestDistance metres to the nearest bloom, horizontal
 *
 * The controller argument only needs position.x, position.z and facing.
 * Meshes are a visual layer over plain marker records. A missing scene or
 * a mesh build failure leaves the logic running headless.
 *
 * Mesh budget is fixed at build time: 4 meshes per bloom (core, halo,
 * beacon, ground ring) plus a pool of 4 bursts (ring, flash, 8 shards
 * each). Update paths allocate nothing per frame.
 */

import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";

const ACTIVE_BLOOMS = 5;
const SPICE_GOAL = 12;
const TIME_LIMIT = 120; // seconds

const COLLECT_RADIUS = 7; // metres, horizontal, generous at worm speed
const HOVER_HEIGHT = 2.4; // metres above the sand surface
const BEACON_HEIGHT = 42; // metres, tall enough to spot over a dune crest

// Placement cone ahead of the rider. First scatter staggers the blooms so
// the opening view shows a chain leading away. Respawns land further out.
const FIRST_DISTANCES = [45, 72, 100, 128, 156];
const RESPAWN_MIN = 95;
const RESPAWN_MAX = 175;
const SPREAD_RADIANS = 0.55; // half angle of the placement cone
const RECYCLE_DISTANCE = 280; // a bloom left far behind jumps ahead again

// Pulse and glow tuning. Emissive peaks above 1.0 feed the bloom pass.
const PULSE_RATE = 3.4; // radians per second, base heartbeat
const URGENCY_SECONDS = 15; // pulse quickens inside this window
const CORE_BASE = 1.15; // emissive intensity at pulse trough
const CORE_PEAK = 2.6; // emissive intensity at pulse crest

const BURST_POOL = 4;
const BURST_SHARDS = 8;
const BURST_LIFE = 0.8; // seconds

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Ease with a small overshoot, used for spawn-in pop.
function easeOutBack(t) {
    const u = t - 1;
    return 1 + 2.2 * u * u * u + 1.2 * u * u;
}

export class Objectives {
    /**
     * @param {import("@babylonjs/core/scene").Scene | null} scene
     * @param {{ heightAt(x: number, z: number): number }} terrain
     */
    constructor(scene, terrain) {
        this.scene = scene || null;
        this.terrain = terrain;

        this.spice = 0;
        this.spiceGoal = SPICE_GOAL;
        this.timeTotal = TIME_LIMIT;
        this.timeLeft = TIME_LIMIT;
        this.state = "playing";
        this.nearestBearing = 0;
        this.nearestDistance = Infinity;

        this._time = 0;
        this._step = 0;
        this._endT = 0; // seconds since win or timeup, drives end visuals
        this._placed = false; // first update scatters blooms around the rider
        this._nearestIndex = 0;
        this._markers = [];
        for (let i = 0; i < ACTIVE_BLOOMS; i++) {
            this._markers.push({
                x: 0,
                z: 0,
                groundY: 0,
                phase: i * 1.7,
                spawnT: 1, // 0 to 1 spawn-in progress, negative means delay
                mesh: null,
                halo: null,
                beacon: null,
                ring: null,
                coreMat: null,
                haloMat: null,
                beaconMat: null,
                ringMat: null,
            });
        }
        this._bursts = [];
        for (let i = 0; i < BURST_POOL; i++) {
            this._bursts.push({
                active: false,
                age: 0,
                delay: 0,
                x: 0,
                y: 0,
                z: 0,
                ring: null,
                flash: null,
                shards: null, // filled with preallocated shard records
                ringMat: null,
                flashMat: null,
                shardMat: null,
            });
        }

        this._buildMeshes();
        this._scatter(0, 0, 0);
    }

    /** Score alias for HUD code that prefers that name. */
    get score() {
        return this.spice;
    }

    /**
     * Advance the loop one frame.
     * @param {number} dt seconds since the last frame
     * @param {{ position: {x: number, z: number}, facing: number }} controller
     * @returns {"collected" | "won" | "timeup" | null} event for this frame
     */
    update(dt, controller) {
        const step = Math.min(Math.max(dt || 0, 0), 0.1);
        this._step = step;
        this._time += step;

        const px = controller ? controller.position.x : 0;
        const pz = controller ? controller.position.z : 0;
        const facing = controller ? controller.facing || 0 : 0;

        if (!this._placed) {
            this._scatter(px, pz, facing);
            this._placed = true;
        }

        let event = null;

        if (this.state === "playing") {
            event = this._checkCollects(px, pz, facing);
            if (this.state === "playing") {
                this.timeLeft = Math.max(0, this.timeLeft - step);
                if (this.timeLeft <= 0) {
                    this.state = "timeup";
                    this._endT = 0;
                    event = "timeup";
                }
            }
        } else {
            this._endT += step;
        }

        this._recycleStrays(px, pz, facing);
        this._updateNearest(px, pz);
        this._animateMarkers(px, pz);
        this._animateBursts();
        return event;
    }

    /**
     * Reset score and clock, then scatter fresh blooms ahead of the rider.
     * Safe to call in any state, including mid run. Blooms replay their
     * staggered spawn-in and any live bursts clear, so the new run reads
     * as a clean start.
     * @param {{ position: {x: number, z: number}, facing: number }} [controller]
     */
    restart(controller) {
        this.spice = 0;
        this.timeLeft = TIME_LIMIT;
        this.state = "playing";
        this._endT = 0;
        const px = controller ? controller.position.x : 0;
        const pz = controller ? controller.position.z : 0;
        const facing = controller ? controller.facing || 0 : 0;
        for (const burst of this._bursts) this._hideBurst(burst);
        this._scatter(px, pz, facing);
        this._placed = true;
        this._updateNearest(px, pz);
        this._animateMarkers(px, pz);
    }

    /** Remove meshes and materials from the scene. */
    dispose() {
        for (const marker of this._markers) {
            if (marker.mesh) marker.mesh.dispose();
            if (marker.halo) marker.halo.dispose();
            if (marker.beacon) marker.beacon.dispose();
            if (marker.ring) marker.ring.dispose();
            if (marker.coreMat) marker.coreMat.dispose();
            if (marker.haloMat) marker.haloMat.dispose();
            if (marker.beaconMat) marker.beaconMat.dispose();
            if (marker.ringMat) marker.ringMat.dispose();
            marker.mesh = null;
            marker.halo = null;
            marker.beacon = null;
            marker.ring = null;
            marker.coreMat = null;
            marker.haloMat = null;
            marker.beaconMat = null;
            marker.ringMat = null;
        }
        for (const burst of this._bursts) {
            if (burst.ring) burst.ring.dispose();
            if (burst.flash) burst.flash.dispose();
            if (burst.shards) {
                for (const shard of burst.shards) {
                    if (shard.mesh) shard.mesh.dispose();
                }
            }
            if (burst.ringMat) burst.ringMat.dispose();
            if (burst.flashMat) burst.flashMat.dispose();
            if (burst.shardMat) burst.shardMat.dispose();
            burst.ring = null;
            burst.flash = null;
            burst.shards = null;
            burst.ringMat = null;
            burst.flashMat = null;
            burst.shardMat = null;
            burst.active = false;
        }
    }

    // ------------------------------------------------------------- internals

    _groundY(x, z) {
        if (this.terrain && typeof this.terrain.heightAt === "function") {
            const y = this.terrain.heightAt(x, z);
            return Number.isFinite(y) ? y : 0;
        }
        return 0;
    }

    // The scene runs without stock lights, so every material here is
    // unlit and carries its colour in the emissive channel.
    _glowMaterial(name, r, g, b, alpha) {
        const mat = new StandardMaterial(name, this.scene);
        mat.disableLighting = true;
        mat.diffuseColor = new Color3(0, 0, 0);
        mat.emissiveColor = new Color3(r, g, b);
        mat.specularColor = new Color3(0, 0, 0);
        if (alpha < 1) {
            mat.alpha = alpha;
            mat.depthWrite = false;
        }
        return mat;
    }

    _buildMeshes() {
        if (!this.scene) return;
        try {
            for (let i = 0; i < this._markers.length; i++) {
                const marker = this._markers[i];
                // Per-bloom materials: each pulse runs on its own phase,
                // and the nearest bloom can outshine the rest.
                marker.coreMat = this._glowMaterial("spiceCore" + i, 1.4, 0.55, 0.08, 1);
                marker.haloMat = this._glowMaterial("spiceHalo" + i, 1.0, 0.45, 0.08, 0.16);
                marker.beaconMat = this._glowMaterial("spiceBeaconMat" + i, 1.0, 0.5, 0.1, 0.17);
                marker.ringMat = this._glowMaterial("spiceRingMat" + i, 1.0, 0.5, 0.1, 0.4);

                const mesh = MeshBuilder.CreateIcoSphere(
                    "spiceBloom" + i,
                    { radius: 1.7, subdivisions: 1, flat: true },
                    this.scene
                );
                mesh.material = marker.coreMat;
                mesh.isPickable = false;
                mesh.renderingGroupId = 1;
                marker.mesh = mesh;

                const halo = MeshBuilder.CreateSphere(
                    "spiceHaloMesh" + i,
                    { diameter: 5.6, segments: 12 },
                    this.scene
                );
                halo.material = marker.haloMat;
                halo.isPickable = false;
                halo.renderingGroupId = 2;
                marker.halo = halo;

                const column = MeshBuilder.CreateCylinder(
                    "spiceBeacon" + i,
                    {
                        height: BEACON_HEIGHT,
                        diameterTop: 1.1,
                        diameterBottom: 2.6,
                        tessellation: 12,
                    },
                    this.scene
                );
                column.material = marker.beaconMat;
                column.isPickable = false;
                // Group 2 is the alpha blended group in main.js. It depth
                // tests against the opaque scene, so dunes hide the column
                // base while the top still shows over a crest.
                column.renderingGroupId = 2;
                marker.beacon = column;

                const ring = MeshBuilder.CreateTorus(
                    "spiceGroundRing" + i,
                    { diameter: 8, thickness: 0.22, tessellation: 40 },
                    this.scene
                );
                ring.material = marker.ringMat;
                ring.isPickable = false;
                ring.renderingGroupId = 2;
                ring.rotation.x = Math.PI / 2;
                marker.ring = ring;
            }

            for (let i = 0; i < this._bursts.length; i++) {
                const burst = this._bursts[i];
                burst.ringMat = this._glowMaterial("spiceBurstRing" + i, 1.6, 0.7, 0.15, 0);
                burst.flashMat = this._glowMaterial("spiceBurstFlash" + i, 1.8, 0.85, 0.3, 0);
                burst.shardMat = this._glowMaterial("spiceBurstShard" + i, 1.7, 0.65, 0.12, 1);

                const ring = MeshBuilder.CreateTorus(
                    "spiceBurstRingMesh" + i,
                    { diameter: 3.4, thickness: 0.3, tessellation: 36 },
                    this.scene
                );
                ring.material = burst.ringMat;
                ring.isPickable = false;
                ring.renderingGroupId = 2;
                ring.rotation.x = Math.PI / 2;
                burst.ring = ring;

                const flash = MeshBuilder.CreateSphere(
                    "spiceBurstFlashMesh" + i,
                    { diameter: 3.2, segments: 12 },
                    this.scene
                );
                flash.material = burst.flashMat;
                flash.isPickable = false;
                flash.renderingGroupId = 2;
                burst.flash = flash;

                burst.shards = [];
                for (let s = 0; s < BURST_SHARDS; s++) {
                    const shardMesh = MeshBuilder.CreateIcoSphere(
                        "spiceBurstShardMesh" + i + "_" + s,
                        { radius: 0.34, subdivisions: 0, flat: true },
                        this.scene
                    );
                    shardMesh.material = burst.shardMat;
                    shardMesh.isPickable = false;
                    shardMesh.renderingGroupId = 1;
                    burst.shards.push({
                        mesh: shardMesh,
                        vx: 0,
                        vy: 0,
                        vz: 0,
                        spin: 0,
                    });
                }
                this._hideBurst(burst);
            }
        } catch (err) {
            // Logic keeps running without visuals. The CEO sees the warning
            // in the console and the HUD still tracks spice and time.
            console.warn("[objectives] spice marker meshes unavailable", err);
            this.dispose();
        }
    }

    /** Place every bloom in a staggered chain ahead of a point. */
    _scatter(px, pz, facing) {
        for (let i = 0; i < this._markers.length; i++) {
            const spread = (i / (this._markers.length - 1) - 0.5) * 2;
            const marker = this._markers[i];
            this._place(
                marker,
                px,
                pz,
                facing + spread * SPREAD_RADIANS * 0.8,
                FIRST_DISTANCES[i]
            );
            marker.spawnT = -i * 0.14; // staggered spawn-in
        }
    }

    /** Place one bloom ahead of the rider at a random bearing and range. */
    _respawn(marker, px, pz, facing) {
        const angle = facing + (Math.random() * 2 - 1) * SPREAD_RADIANS;
        const distance =
            RESPAWN_MIN + Math.random() * (RESPAWN_MAX - RESPAWN_MIN);
        this._place(marker, px, pz, angle, distance);
        marker.spawnT = 0;
    }

    _place(marker, px, pz, angle, distance) {
        marker.x = px + Math.sin(angle) * distance;
        marker.z = pz + Math.cos(angle) * distance;
        marker.groundY = this._groundY(marker.x, marker.z);
    }

    _checkCollects(px, pz, facing) {
        let event = null;
        for (const marker of this._markers) {
            const dx = marker.x - px;
            const dz = marker.z - pz;
            if (dx * dx + dz * dz > COLLECT_RADIUS * COLLECT_RADIUS) continue;

            this.spice += 1;
            const burstY = marker.groundY + HOVER_HEIGHT;
            if (this.spice >= this.spiceGoal) {
                this.state = "won";
                this._endT = 0;
                // Volley: a burst at every bloom, staggered outward.
                for (let i = 0; i < this._markers.length; i++) {
                    const m = this._markers[i];
                    this._fireBurst(m.x, m.groundY + HOVER_HEIGHT, m.z, i * 0.16);
                }
                return "won";
            }
            event = "collected";
            this._fireBurst(marker.x, burstY, marker.z, 0);
            this._respawn(marker, px, pz, facing);
        }
        return event;
    }

    /** Blooms the rider rode away from rejoin the hunt ahead. */
    _recycleStrays(px, pz, facing) {
        for (const marker of this._markers) {
            const dx = marker.x - px;
            const dz = marker.z - pz;
            if (dx * dx + dz * dz > RECYCLE_DISTANCE * RECYCLE_DISTANCE) {
                this._respawn(marker, px, pz, facing);
            }
        }
    }

    _fireBurst(x, y, z, delay) {
        // Reuse the oldest slot when the pool is busy.
        let burst = this._bursts[0];
        for (const candidate of this._bursts) {
            if (!candidate.active) {
                burst = candidate;
                break;
            }
            if (candidate.age > burst.age) burst = candidate;
        }
        burst.active = true;
        burst.age = 0;
        burst.delay = delay;
        burst.x = x;
        burst.y = y;
        burst.z = z;
        if (burst.shards) {
            for (let s = 0; s < burst.shards.length; s++) {
                const shard = burst.shards[s];
                const angle = (s / burst.shards.length) * Math.PI * 2 +
                    Math.random() * 0.5;
                const speed = 4.5 + Math.random() * 3.5;
                shard.vx = Math.sin(angle) * speed;
                shard.vz = Math.cos(angle) * speed;
                shard.vy = 6.5 + Math.random() * 4;
                shard.spin = 4 + Math.random() * 7;
            }
        }
        if (burst.ring) burst.ring.setEnabled(delay <= 0);
        if (burst.flash) burst.flash.setEnabled(delay <= 0);
        if (burst.shards) {
            for (const shard of burst.shards) {
                if (shard.mesh) shard.mesh.setEnabled(delay <= 0);
            }
        }
    }

    _hideBurst(burst) {
        burst.active = false;
        burst.age = 0;
        burst.delay = 0;
        if (burst.ring) burst.ring.setEnabled(false);
        if (burst.flash) burst.flash.setEnabled(false);
        if (burst.shards) {
            for (const shard of burst.shards) {
                if (shard.mesh) shard.mesh.setEnabled(false);
            }
        }
    }

    _animateBursts() {
        for (const burst of this._bursts) {
            if (!burst.active) continue;
            if (burst.delay > 0) {
                burst.delay -= this._step;
                if (burst.delay > 0) continue;
                if (burst.ring) burst.ring.setEnabled(true);
                if (burst.flash) burst.flash.setEnabled(true);
                if (burst.shards) {
                    for (const shard of burst.shards) {
                        if (shard.mesh) shard.mesh.setEnabled(true);
                    }
                }
            }
            burst.age += this._step;
            const t = burst.age / BURST_LIFE;
            if (t >= 1) {
                this._hideBurst(burst);
                continue;
            }
            const fade = 1 - t;
            const ease = 1 - fade * fade * fade; // easeOutCubic

            if (burst.ring) {
                const ringScale = 0.6 + ease * 3.6;
                burst.ring.position.set(burst.x, burst.y - 1.2, burst.z);
                burst.ring.scaling.set(ringScale, ringScale, ringScale);
                burst.ringMat.alpha = 0.85 * fade;
            }
            if (burst.flash) {
                const flashScale = 0.7 + ease * 2.2;
                burst.flash.position.set(burst.x, burst.y, burst.z);
                burst.flash.scaling.set(flashScale, flashScale, flashScale);
                burst.flashMat.alpha = 0.65 * fade * fade;
            }
            if (burst.shards) {
                const age = burst.age;
                const shardScale = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
                for (const shard of burst.shards) {
                    if (!shard.mesh) continue;
                    shard.mesh.position.set(
                        burst.x + shard.vx * age,
                        burst.y + shard.vy * age - 7.5 * age * age,
                        burst.z + shard.vz * age
                    );
                    shard.mesh.rotation.y = age * shard.spin;
                    shard.mesh.rotation.x = age * shard.spin * 0.7;
                    shard.mesh.scaling.set(shardScale, shardScale, shardScale);
                }
            }
        }
    }

    _animateMarkers(px, pz) {
        const won = this.state === "won";
        const timeup = this.state === "timeup";
        // End-state blends, eased over the first second after the run ends.
        const endBlend = clamp01(this._endT * 1.4);
        const dim = timeup ? 1 - 0.72 * endBlend : 1;
        const lift = won ? Math.min(this._endT * 1.6, 7) * endBlend : 0;
        const sink = timeup ? 1.1 * endBlend : 0;
        const urgency = this.state === "playing" && this.timeLeft < URGENCY_SECONDS
            ? 1 - this.timeLeft / URGENCY_SECONDS
            : 0;
        const pulseRate = PULSE_RATE * (1 + urgency * 0.9);

        for (let i = 0; i < this._markers.length; i++) {
            const marker = this._markers[i];
            if (marker.spawnT < 1) {
                marker.spawnT = Math.min(1, marker.spawnT + this._step / 0.45);
            }
            if (!marker.mesh) continue;

            const spawn = clamp01(marker.spawnT);
            const spawnScale = spawn <= 0 ? 0.001 : easeOutBack(spawn);

            const dx = marker.x - px;
            const dz = marker.z - pz;
            const dist = Math.sqrt(dx * dx + dz * dz);
            // Distance compensation: far blooms grow so their screen size
            // holds. Clamped, so close blooms keep their true size.
            const farScale = Math.min(Math.max(dist / 70, 1), 2.3);

            const isNearest = i === this._nearestIndex && this.state === "playing";
            const rate = pulseRate * (isNearest ? 1.35 : 1);
            const wave = Math.sin(this._time * rate + marker.phase);
            // Sharpened heartbeat: long glow, bright crest.
            const crest = Math.pow(0.5 + 0.5 * wave, 2.2);
            const bob = Math.sin(this._time * 1.6 + marker.phase) * 0.45;
            const coreY = marker.groundY + HOVER_HEIGHT + bob + lift - sink;

            const pulseScale = 1 + crest * 0.22;
            const coreScale = pulseScale * farScale * spawnScale;
            marker.mesh.position.set(marker.x, coreY, marker.z);
            marker.mesh.scaling.set(coreScale, coreScale, coreScale);
            marker.mesh.rotation.y =
                this._time * (won ? 2.4 : timeup ? 0.25 : 0.9) + marker.phase;
            marker.mesh.rotation.x = Math.sin(this._time * 0.7 + marker.phase) * 0.35;

            // Emissive colour: spice orange in play, gold in celebration,
            // muted ember after timeup. Intensity rides the crest.
            let intensity = (CORE_BASE + (CORE_PEAK - CORE_BASE) * crest) * dim;
            if (isNearest) intensity *= 1.35;
            if (won) intensity *= 1.25;
            const gr = won ? 0.72 : 0.42;
            const gb = won ? 0.2 : 0.06;
            marker.coreMat.emissiveColor.copyFromFloats(
                intensity,
                intensity * gr,
                intensity * gb
            );

            if (marker.halo) {
                const haloScale = farScale * spawnScale * (1 + crest * 0.3);
                marker.halo.position.set(marker.x, coreY, marker.z);
                marker.halo.scaling.set(haloScale, haloScale, haloScale);
                marker.haloMat.alpha =
                    (0.1 + crest * 0.14) * dim * spawn * (isNearest ? 1.5 : 1);
                marker.haloMat.emissiveColor.copyFromFloats(
                    1.1, 1.1 * gr + 0.05, 1.1 * gb + 0.02
                );
            }

            if (marker.beacon) {
                // Beacon grows upward during spawn-in, widens with distance.
                const beaconY = marker.groundY + (BEACON_HEIGHT * spawn) / 2;
                marker.beacon.position.set(marker.x, beaconY, marker.z);
                marker.beacon.scaling.set(
                    farScale * 0.9,
                    Math.max(spawn, 0.001),
                    farScale * 0.9
                );
                marker.beaconMat.alpha =
                    (0.13 + crest * 0.1) * dim * spawn *
                    (isNearest ? 1.6 : 1) * (won ? 1.7 : 1);
                marker.beaconMat.emissiveColor.copyFromFloats(
                    1.15, 1.15 * gr + 0.04, 1.15 * gb + 0.02
                );
            }

            if (marker.ring) {
                // Ground ring breathes outward and fades as it grows.
                const ringWave = 0.5 + 0.5 *
                    Math.sin(this._time * 2.1 + marker.phase);
                const ringScale = (0.85 + ringWave * 0.45) * spawnScale;
                marker.ring.position.set(
                    marker.x,
                    marker.groundY + 0.55 - sink * 0.4,
                    marker.z
                );
                marker.ring.scaling.set(ringScale, ringScale, ringScale);
                marker.ringMat.alpha =
                    (0.42 - ringWave * 0.24) * dim * spawn *
                    (isNearest ? 1.5 : 1);
            }
        }
    }

    _updateNearest(px, pz) {
        let best = Infinity;
        let bearing = this.nearestBearing;
        for (let i = 0; i < this._markers.length; i++) {
            const marker = this._markers[i];
            const dx = marker.x - px;
            const dz = marker.z - pz;
            const dist = Math.hypot(dx, dz);
            if (dist < best) {
                best = dist;
                bearing = Math.atan2(dx, dz);
                this._nearestIndex = i;
            }
        }
        this.nearestDistance = best;
        this.nearestBearing = bearing;
    }
}
