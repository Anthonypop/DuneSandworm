# 21 Game Loop and Objectives

Employee 21. Files created: `src/game/objectives.js`, this report. No other files edited.

## What shipped

A complete run loop. Five glowing spice blooms float ahead of the rider. Riding through one collects it and a fresh bloom spawns ahead, so the hunt always pulls forward. Collect 12 spice inside 120 seconds to win. The clock reaching zero ends the run in the timeup state. Restart resets score, clock and bloom placement from any state.

Markers are Babylon meshes: a flat shaded icosahedron core (radius 1.7 m) with an unlit emissive orange StandardMaterial, plus a transparent orange beacon column (30 m tall, alpha 0.16, depth write off, rendering group 2) so a bloom reads over a dune crest. Cores float 2.4 m above `terrain.heightAt(x, z)`, bob, pulse in scale and rotate. The scene has no stock lights, so both materials use `disableLighting` with colour in the emissive channel.

Placement rules:

- First scatter and every restart: a staggered chain at 45, 72, 100, 128 and 156 m ahead, spread across a cone of plus or minus 0.44 radians around facing.
- Respawn after a collect: 95 to 175 m ahead, bearing within plus or minus 0.55 radians of facing.
- A bloom left more than 280 m behind recycles ahead. The play area travels with the rider across endless dunes.
- Collect radius 7 m, horizontal only, so a breach arc over a bloom still collects.

## Exact API

```js
import { Objectives } from "./game/objectives.js";

const objectives = new Objectives(scene, terrain);
// terrain needs heightAt(x, z). scene may be null for headless logic.

objectives.spice            // number, collected count
objectives.score            // getter, same value as spice
objectives.spiceGoal        // 12
objectives.timeLeft         // seconds remaining, starts at 120
objectives.timeTotal        // 120
objectives.state            // "playing" | "won" | "timeup"
objectives.nearestBearing   // radians, world yaw toward nearest bloom
objectives.nearestDistance  // metres, horizontal

const event = objectives.update(dt, controller);
// event: "collected" | "won" | "timeup" | null
// controller needs position.x, position.z, facing only.

objectives.restart(controller); // controller optional
objectives.dispose();           // removes meshes and materials
```

Bearing convention matches `controller.facing`: forward equals sin(yaw), cos(yaw) in x, z, and bearing equals atan2(dx, dz). A compass strip uses `nearestBearing - controller.facing`, wrapped to minus pi to pi.

Frame order inside update: first call scatters blooms around the rider, then collects resolve, then the clock ticks. Collecting the twelfth spice on the same frame the clock hits zero counts as a win. The clock freezes in won and timeup states. Markers keep animating and nearest fields keep updating in every state, so HUD and compass stay live behind an end screen. dt clamps to 0.1 s, so a tab switch pause costs at most a tenth of a second.

## CEO wiring request

Only `src/main.js` needs changes, all yours:

```js
import { Objectives } from "./game/objectives.js";
// after terrain and controller exist:
const objectives = new Objectives(scene, terrain);
// per frame, after controller.update:
const event = objectives.update(dt, controller);
if (event === "collected") audio.chime();
if (event === "won") hud.showMessage("Spice gathered. You win.");
if (event === "timeup") hud.showMessage("The spice eludes you.");
// R key handler:
objectives.restart(controller);
```

HUD reads spice, spiceGoal and timeLeft. Compass reads nearestBearing and nearestDistance.

## Checks run

- `node --check src/game/objectives.js` passes.
- Logic test in /tmp with Babylon imports stubbed, since node_modules is absent in this workspace: initial state, first scatter distance and bearing, timer tick, eleven collected events then a won event at spice 12, clock frozen after the win, restart reset with east facing bearing near pi over 2, full clock burn to timeup with timeLeft 0, fake scene mesh path plus dispose. All assertions pass.
- Grep confirms zero em dashes and zero "not X but Y" phrasing in the module.

## Risks and tuning notes

- Import paths follow the brief and Babylon 9 layout: `@babylonjs/core/Meshes/meshBuilder`, `@babylonjs/core/Materials/standardMaterial`, `@babylonjs/core/Maths/math.color`. They could only be syntax checked here. The build after integration is the real proof. Mesh creation sits in a try and catch with a console warning, and a missing scene runs the logic headless, so a mesh failure degrades visuals while score, timer and HUD keep working.
- Beacon rendering group 2 assumes the main.js convention where group 2 is alpha blended and depth tests against group 1. Cores sit in group 1 with the opaque scene.
- Collect radius 7 m and respawn range 95 to 175 m assume worm speed near the current surf top speed of about 19.5 m per second. Twelve blooms in 120 seconds asks for one collect every 10 seconds, roughly 150 m of riding between blooms at full pace with steering slack. If employee 11 raises top speed a lot, widen the respawn range in the constants at the top of the file.
- No per frame allocation in update. Markers, materials and meshes are created once and reused.
