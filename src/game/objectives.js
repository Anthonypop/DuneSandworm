/**
 * Game loop and objectives: spice blooms, score, timer, win, restart.
 *
 * Five glowing spice blooms float on the dunes ahead of the rider. Ride
 * through one to collect it. A fresh bloom spawns ahead, so the hunt keeps
 * pulling the rider forward across endless sand. Collect 12 spice inside
 * 120 seconds to win. The clock running out ends the run.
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
 */

import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";

const ACTIVE_BLOOMS = 5;
const SPICE_GOAL = 12;
const TIME_LIMIT = 120; // seconds

const COLLECT_RADIUS = 7; // metres, horizontal, generous at worm speed
const HOVER_HEIGHT = 2.4; // metres above the sand surface
const BEACON_HEIGHT = 30; // metres, tall enough to spot over a dune crest

// Placement cone ahead of the rider. First scatter staggers the blooms so
// the opening view shows a chain leading away. Respawns land further out.
const FIRST_DISTANCES = [45, 72, 100, 128, 156];
const RESPAWN_MIN = 95;
const RESPAWN_MAX = 175;
const SPREAD_RADIANS = 0.55; // half angle of the placement cone
const RECYCLE_DISTANCE = 280; // a bloom left far behind jumps ahead again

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
        this._placed = false; // first update scatters blooms around the rider
        this._markers = [];
        for (let i = 0; i < ACTIVE_BLOOMS; i++) {
            this._markers.push({
                x: 0,
                z: 0,
                groundY: 0,
                phase: i * 1.7,
                mesh: null,
                beacon: null,
            });
        }

        this._coreMaterial = null;
        this._beaconMaterial = null;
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
                    event = "timeup";
                }
            }
        }

        this._recycleStrays(px, pz, facing);
        this._animateMarkers();
        this._updateNearest(px, pz);
        return event;
    }

    /**
     * Reset score and clock, then scatter fresh blooms ahead of the rider.
     * Safe to call in any state, including mid run.
     * @param {{ position: {x: number, z: number}, facing: number }} [controller]
     */
    restart(controller) {
        this.spice = 0;
        this.timeLeft = TIME_LIMIT;
        this.state = "playing";
        const px = controller ? controller.position.x : 0;
        const pz = controller ? controller.position.z : 0;
        const facing = controller ? controller.facing || 0 : 0;
        this._scatter(px, pz, facing);
        this._placed = true;
        this._animateMarkers();
        this._updateNearest(px, pz);
    }

    /** Remove meshes and materials from the scene. */
    dispose() {
        for (const marker of this._markers) {
            if (marker.mesh) marker.mesh.dispose();
            if (marker.beacon) marker.beacon.dispose();
            marker.mesh = null;
            marker.beacon = null;
        }
        if (this._coreMaterial) this._coreMaterial.dispose();
        if (this._beaconMaterial) this._beaconMaterial.dispose();
        this._coreMaterial = null;
        this._beaconMaterial = null;
    }

    // ------------------------------------------------------------- internals

    _groundY(x, z) {
        if (this.terrain && typeof this.terrain.heightAt === "function") {
            const y = this.terrain.heightAt(x, z);
            return Number.isFinite(y) ? y : 0;
        }
        return 0;
    }

    _buildMeshes() {
        if (!this.scene) return;
        try {
            // The scene runs without stock lights, so both materials are
            // unlit and carry their colour in the emissive channel.
            const core = new StandardMaterial("spiceBloomCore", this.scene);
            core.disableLighting = true;
            core.diffuseColor = new Color3(0, 0, 0);
            core.emissiveColor = new Color3(1.0, 0.42, 0.05);
            core.specularColor = new Color3(0, 0, 0);
            this._coreMaterial = core;

            const beacon = new StandardMaterial("spiceBloomBeacon", this.scene);
            beacon.disableLighting = true;
            beacon.diffuseColor = new Color3(0, 0, 0);
            beacon.emissiveColor = new Color3(1.0, 0.5, 0.1);
            beacon.specularColor = new Color3(0, 0, 0);
            beacon.alpha = 0.16;
            beacon.depthWrite = false;
            this._beaconMaterial = beacon;

            for (let i = 0; i < this._markers.length; i++) {
                const marker = this._markers[i];

                const mesh = MeshBuilder.CreateIcoSphere(
                    "spiceBloom" + i,
                    { radius: 1.7, subdivisions: 1, flat: true },
                    this.scene
                );
                mesh.material = core;
                mesh.isPickable = false;
                mesh.renderingGroupId = 1;
                marker.mesh = mesh;

                const column = MeshBuilder.CreateCylinder(
                    "spiceBeacon" + i,
                    {
                        height: BEACON_HEIGHT,
                        diameterTop: 0.7,
                        diameterBottom: 1.8,
                        tessellation: 12,
                    },
                    this.scene
                );
                column.material = beacon;
                column.isPickable = false;
                // Group 2 is the alpha blended group in main.js. It depth
                // tests against the opaque scene, so dunes hide the column
                // base while the top still shows over a crest.
                column.renderingGroupId = 2;
                marker.beacon = column;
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
            this._place(
                this._markers[i],
                px,
                pz,
                facing + spread * SPREAD_RADIANS * 0.8,
                FIRST_DISTANCES[i]
            );
        }
    }

    /** Place one bloom ahead of the rider at a random bearing and range. */
    _respawn(marker, px, pz, facing) {
        const angle = facing + (Math.random() * 2 - 1) * SPREAD_RADIANS;
        const distance =
            RESPAWN_MIN + Math.random() * (RESPAWN_MAX - RESPAWN_MIN);
        this._place(marker, px, pz, angle, distance);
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
            if (this.spice >= this.spiceGoal) {
                this.state = "won";
                return "won";
            }
            event = "collected";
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

    _animateMarkers() {
        for (const marker of this._markers) {
            if (!marker.mesh) continue;
            const bob = Math.sin(this._time * 1.6 + marker.phase) * 0.45;
            const pulse = 1 + Math.sin(this._time * 3.1 + marker.phase) * 0.18;

            marker.mesh.position.set(
                marker.x,
                marker.groundY + HOVER_HEIGHT + bob,
                marker.z
            );
            marker.mesh.scaling.set(pulse, pulse, pulse);
            marker.mesh.rotation.y = this._time * 0.9 + marker.phase;

            if (marker.beacon) {
                marker.beacon.position.set(
                    marker.x,
                    marker.groundY + BEACON_HEIGHT / 2,
                    marker.z
                );
            }
        }
    }

    _updateNearest(px, pz) {
        let best = Infinity;
        let bearing = this.nearestBearing;
        for (const marker of this._markers) {
            const dx = marker.x - px;
            const dz = marker.z - pz;
            const dist = Math.hypot(dx, dz);
            if (dist < best) {
                best = dist;
                bearing = Math.atan2(dx, dz);
            }
        }
        this.nearestDistance = best;
        this.nearestBearing = bearing;
    }
}
