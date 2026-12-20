# Employee 21, Round 2: Objectives

Mission: spice bloom pulsing emissive, collect burst feel, marker readable at distance, win and restart clarity.
Files touched: src/game/objectives.js (only code file), this report.
API stable: constructor(scene, terrain), update(dt, controller) returning "collected" | "won" | "timeup" | null, restart(controller), dispose(), and public fields spice, score, spiceGoal, timeLeft, timeTotal, state, nearestBearing, nearestDistance all keep round 1 meaning. No main.js change needed.

## What changed

Pulsing emissive:
- Round 1 shared one static emissive material across all five blooms and pulsed scale only. Each bloom now owns its core, halo, beacon and ring materials, so every pulse runs on its own phase.
- Core emissive intensity rides a sharpened heartbeat crest (pow curve) from 1.15 at trough to 2.6 at crest, pushing past 1.0 so the post bloom pass catches the peak. Scale, halo alpha and beacon alpha ride the same crest, so glow and size breathe together.
- Inside the final 15 seconds the pulse rate climbs up to 1.9x, matching clock pressure.

Readable at distance:
- Beacon column grew from 30 m to 42 m tall and wider at the base.
- New halo shell around each core and a breathing ground ring at each base. The ring marks the exact collect spot, the halo softens the core edge, the beacon carries over crests.
- Distance compensation: core, halo and beacon widen with rider distance (full size past 70 m, capped at 2.3x), holding screen size far away while close blooms keep true size.
- The nearest bloom burns 1.35x brighter, pulses faster, and gets stronger halo, beacon and ring alpha. The eye gets a clear lead target, matching the compass bearing.

Collect burst feel:
- Pooled burst system, 4 slots, each with an expanding ground ring, a flash sphere and 8 spice shards thrown upward with gravity, spin and shrink. Life 0.8 s, easeOutCubic expansion, alpha fades. Collecting fires a burst at the bloom before it respawns ahead.
- Respawned blooms pop in with an easeOutBack scale and a beacon that grows upward, so new targets announce themselves.

Win and restart clarity:
- Win: a staggered burst volley fires at every bloom, all blooms turn gold (emissive shifts from spice orange toward gold), lift up to 7 m skyward and spin faster. The state change reads in the world itself, backing the HUD message.
- Timeup: blooms dim to 28 percent, sink, slow their spin and fade their beacons. A dead run looks dead.
- Restart: score and clock reset as before, live bursts clear, and blooms replay a staggered spawn-in chain ahead of the rider. A fresh run looks fresh from any state.

## Bounds and allocation

- Fixed mesh budget built once: 5 blooms x 4 meshes = 20, plus 4 bursts x 10 meshes = 40. Total 60 low poly meshes, zero created after construction.
- Update paths allocate nothing per frame: plain records, preallocated shard velocities, emissive colours written in place with copyFromFloats, positions and scales written with .set.
- Headless safety kept: a missing scene or a mesh build failure leaves score, timer, bearing and events running.

## Checks run

- node --check src/game/objectives.js: passes.
- Grep for em dashes and the banned phrasing pattern: clean.
- Headless logic test (imports stripped, scene null, stub terrain): opening scatter places nearest bloom at 45 m; twelve teleported collects return eleven "collected" events then "won" at spice 12; clock freezes after the win; restart returns state "playing", spice 0, timeLeft 120 with staggered spawn timers; forced timeup returns "timeup" at timeLeft 0; second restart clean; burst pool holds 4 slots, markers hold 5.
- Babylon API check against installed types: Color3.copyFromFloats, MeshBuilder.CreateTorus and CreateIcoSphere all present in node_modules/@babylonjs/core.
- Ride POV screenshot: VM has no WebGPU adapter, so bloom intensity, halo alpha and burst feel still need a look on Anthony desktop Chrome. Values are tuned conservatively (crest 2.6, halo alpha max about 0.24 before nearest boost) so the first look should sit near target.

## Risks and requests for CEO

- Emissive crest strength depends on employee 5 bloom threshold work. If blooms look washed or weak in the POV gate, the two knobs are CORE_BASE and CORE_PEAK at the top of objectives.js.
- Ground rings sit 0.55 m above terrain height at the bloom point. On a steep slip face one edge may clip into sand. Acceptable at alpha levels used; flag if the POV gate shows hard clipping.
- No requests. main.js wiring from round 1 works unchanged.
