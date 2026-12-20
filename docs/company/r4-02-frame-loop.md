# Employee 2, Frame Loop, Round 4

Status: gate waiting. Step 1 screenshot in Anthony Chrome is still the render proof. Owned diff until green: none. Revert point per COMPANY.md: 25e6800.

Scope read line by line: `src/main.js` loop half, lines 203 to 283, plus the three loop-adjacent lines outside it (79, 286, 288 to 292). `src/core/perf.js` lines 1 to 184. Consumer check only: `src/ui/overlay.js` reads `stats`, `systemMs`, `spikes`, `FrameGraph`; `src/core/input.js` defines `pollInput` and `endFrame`.

## Frame order map

One callback registered with `engine.runRenderLoop` at line 207. No second loop, no fixed timestep, no accumulator, no substeps anywhere in the frame.

| # | Lines | Call | Why it sits there |
|---|-------|------|-------------------|
| 1 | 208 to 213 | Clock: `dtMs` from `performance.now()` delta, capped at 100; `dt` in seconds; `time` accumulates `dt` | Every system below consumes the same `dt`. `S.freezeTime` forces `dt` to 0 and holds `time` still while polling, rendering and perf sampling continue |
| 2 | 215 | `pollInput()` | Movement axes, sprint and edge inputs are fresh before any consumer reads them |
| 3 | 220 | `tFrame` timestamp | CPU timing starts after clock and input, so those two costs sit outside every CPU row |
| 4 | 222 to 228 | `character.update(dt, rig)`, `terrain.heightfield.clampToPlayArea(...)`, `figure.update(dt)`, `contact.update(dt)` | Controller moves first, play-area clamp corrects the position, figure poses and simulates, contact stamps footprints at the solved boot position. Comment at lines 224 to 226 states this dependency |
| 5 | 229 | `tChar` timestamp | Closes the `cpu character` segment |
| 6 | 231 to 232 | `_vel.copyFrom(character.velocity)`, `rig.update(dt, position, _vel, lean, speed01)` | Camera follows the settled character state. `_vel` is module-scope scratch, line 37, so the copy allocates nothing |
| 7 | 238 | `post.update(dt, character.streak01, rig.distance)` | Jitters the projection and republishes camera-derived screen-space data. Comment at lines 234 to 237: after the rig moves, before anything reads `scene.getTransformMatrix()` |
| 8 | 239 to 241 | `sky.update()`, `sky.render(rig, time)`, `shadows.update(rig.camera, sky.sunDir)` | Sky is the only loop consumer of accumulated `time`. Shadow cascades refit against the final camera and sun |
| 9 | 245 | `spells.update(dt, rig.camera.position)` | After the shadow refit so spell surfaces carry this frame cascade matrices; before terrain so spell brushes are staged when the deform simulation runs. Comment at lines 242 to 244 |
| 10 | 246 to 247 | `tSpells` timestamp, `terrain.update(cameraPos, characterPos, dt)` | Terrain consumes contact stamps and spell brushes from this same frame |
| 11 | 248, 251 | `tTerrain` timestamp, `figure.sync(rig.camera.position)` | Figure uniforms pick up this frame cascade matrices. Comment at lines 249 to 250 |
| 12 | 254 to 255 | `wake.update(dt, cameraPos)`, `spray.update(dt, cameraPos)` | Wake decides its lip and sheds grains into the spray pool before the pool uploads. Comment at lines 252 to 253 |
| 13 | 256 | `tVfx` timestamp | Closes the `cpu wake+spray` segment |
| 14 | 258 to 259 | `scene.render()`, `post.endFrame()` | The single render submission, then post chain frame close |
| 15 | 260 | `tRender` timestamp | Closes the `cpu submit` segment |
| 16 | 262 to 268 | Six `mark(...)` calls, `stats.gpuMs` refresh | Per-system CPU rows written once per frame; GPU row from the engine timestamp counter |
| 17 | 270 to 276 | `endFrameDraws()`, `stats.triangles` hand sum | Draw count latched whole; triangle estimate assembled from terrain, figure, wake, spells and spray terms |
| 18 | 278 to 280 | `sample(dtMs)`, `checkSpike(dtMs)`, `overlay.update(dtMs, engine)` | Stats ingest the frame, spike check runs against the median, overlay reads the finished numbers |
| 19 | 282 | `endFrame()` from input | Clears look deltas, zoom delta and `spellPressed`. Last line of the frame, so edge inputs stay readable by every consumer above |

Loop-adjacent lines outside the callback:

- Line 79, boot half: `installDrawCounter(engine)` wraps the engine draw entry points before any system builds.
- Line 286: `setTimeout(() => overlay.resetSpikes(), 800)` after `loading.done()`, clearing startup spikes from the counter.
- Lines 288 to 292: `globalThis.SNOWFLOW` exposes the systems plus `perfStats: stats` for console inspection.

## Timing

### Clock and dt

- Variable dt, one step per rendered frame. At low frame rates each system takes one large step, up to the 100 ms cap at line 211, equal to `dt` 0.1 s. A frame slower than 100 ms advances simulation by 100 ms only, so game time falls behind wall time during hitches and `time` drifts with it.
- `prev` is set at line 204, before `runRenderLoop` registration and before `await loading.done()` at line 285. The first callback delta can include loading teardown time. The 100 ms cap bounds the damage to one 0.1 s step.
- `freezeTime` zeroes `dt` and `time` growth. Rendering, input polling, overlay and perf sampling keep running at full rate, and `dtMs` still records real frame intervals.

### perf.js, section by section

- Lines 13 to 18: ring buffer `times` and scratch `sorted`, both `Float32Array(512)` created at module load, roughly 5.7 s of history at 90 fps. `head` and `count` track the ring.
- Lines 20 to 36: exported mutable singletons. `systemMs` is a null-prototype object keyed by mark name. `stats` holds last, median, mean, p99, p95, max, fps, fpsLow, drawCalls, triangles, gpuMs. Both objects are mutated in place and never reassigned, so the overlay and `SNOWFLOW.perfStats` hold live references.
- Lines 44 to 55, `sample(ms)`: writes one frame time into the ring, sets `stats.last`, accumulates toward a 250 ms recompute threshold. The accumulator sums sampled `dtMs` values, and those arrive capped at 100, so recompute cadence tracks capped time.
- Lines 57 to 81, `recompute()`: copies the ring into `sorted`, sorts in place, derives mean, max, median at index `n * 0.5`, p95, p99, `fps` from the median, `fpsLow` from p99. Percentile headline numbers follow the header rationale at lines 4 to 6: hitches stay visible. `stats.max` covers the full retained ring, so one hitch holds the graph axis up until it ages out of 512 frames.
- Lines 91 to 110, draw counter: `installDrawCounter` wraps `engine.drawElementsType` and `engine.drawArraysType`, each call increments `drawAccum` then delegates. `endFrameDraws()` latches the total into `stats.drawCalls` and zeroes the accumulator. Header comment at lines 85 to 90 explains the wrap: the engine internal counter counts something else and resets off-boundary.
- Lines 112 to 115, `mark(name, ms)`: overwrites `systemMs[name]`. One call per system per frame. The overlay creates a readout row lazily for each new name, so a new mark appears in the overlay with zero overlay edits.
- Lines 117 to 128, spikes: `checkSpike(ms)` increments `sinceReset` every call and `count` when `ms` exceeds `stats.median + 4`. In the loop it runs after `sample`, so on recompute frames the median already includes the current frame; between recomputes the median is up to 250 ms stale. `resetSpikes()` zeroes both counters.
- Lines 136 to 184, `FrameGraph`: 2D canvas bars, oldest to newest via ring index maths at line 171. Y axis `maxMs` eases toward `stats.max * 1.25`, clamped 22 to 60. Budget guides at 11.1 ms and 16.7 ms. Bar colours: blue at or under 11.1, amber to 16.7, red above. Median line drawn last. The overlay calls `graph.draw()` on a 50 ms accumulator and refreshes numeric readouts on a 250 ms accumulator, only while visible.

### What the CPU rows actually cover

Segment boundaries at lines 220, 229, 246, 248, 256, 260. Labels understate their contents in two places:

- `cpu character` (tFrame to tChar): character, clamp, figure, contact. Accurate.
- `cpu spells` (tChar to tSpells): rig, post update, sky update and render, shadow refit, plus spells. Five systems share one label.
- `cpu terrain` (tSpells to tTerrain): terrain only. Accurate.
- `cpu wake+spray` (tTerrain to tVfx): figure sync, wake, spray.
- `cpu submit` (tVfx to tRender): `scene.render()` plus `post.endFrame()`. This measures CPU submission time. GPU completion happens later and shows up only in `stats.gpuMs`.
- `cpu total` (tFrame to tRender): excludes clock, `pollInput`, the marks themselves, stats work, overlay update and input `endFrame`.

`stats.gpuMs` at line 268 is `engine.getGPUFrameTimeCounter().lastSecAverage / 1e6`: a rolling one-second average of whole-frame GPU time from timestamp queries, refreshed every frame. Zero when the adapter lacks timestamp query support; the overlay renders a dash for zero.

`sample(dtMs)` measures the interval between callback starts, capped at 100. That interval includes vsync idle, the previous frame overlay work and any main-thread stall between frames. It is a cadence measure. `cpu total` is the work measure. The two numbers answer different questions and both belong on screen.

### Known quirks, frozen until green

1. Hitch understatement: the 100 ms cap at line 211 applies before `sample` and `checkSpike`, so a 500 ms stall records as 100 ms in the ring, the graph and the spike count. Simulation protection and stats honesty share one variable.
2. First-frame draw count: the counter installs at line 79 and accumulates through warm-up renders, including the three `scene.render()` calls at lines 195 to 198. The first loop frame latches warm-up draws plus its own into `stats.drawCalls`. Frame two onward is clean. The 800 ms spike reset at line 286 leaves draw counts untouched.
3. Triangle estimate is partial: sky, shadow cascades, depth prepass and post passes contribute nothing to the sum at lines 271 to 276. Spray counts `liveCount * 2`. Wake term reads `wake.mesh.metadata.triangles` whenever the mesh is visible, with no metadata guard; terrain term has the guard.
4. Segment labels bundle neighbours, detailed above. Keep labels stable through step 2 and step 3 so before and after numbers stay comparable. Splitting segments is its own reviewed diff after green.

## Where new systems hook later, smallest diff

Standing rule for every hook: existing order stays untouched. A new system earns one construction line in boot, one update line in the loop, one warm-up line beside its peers when it compiles pipelines, and optionally one mark. No new loop, no reorder, no timestep rewrite.

| Step | System | Hook point | Diff shape |
|------|--------|------------|------------|
| 3c | Wake trench colours | Existing `wake.update` slot, line 254 | Zero loop lines. Colour constants inside surfWake only |
| 3d | Spells rename and recolour, spray colours | Existing `spells.update` line 245, `spray.update` line 255 | Zero loop lines |
| 3e | Worm body, visual only | One `worm.update(dt, rig.camera.position)` between `terrain.update` line 247 and `figure.sync` line 251 | One loop line, one construction line, one warm-up line beside `wake.warmUp()`. Terrain state is final there, shadow matrices are current, render still ahead |
| 3e | Worm writing deform or shedding spray | Split following the figure pattern: logic half before `terrain.update` when it stamps deform brushes, sync half at the visual slot; emitter half before `spray.update` line 255, mirroring wake | Two loop lines maximum. A deform write after line 247 lands one frame late, so placement follows the data, decided from the worm design at step 3e |
| 3e | Worm surface lit by spells, casting into prepass | Construction time only: `spells.addConsumers(...)` list and `depthPass.registerCaster(...)`, same pattern as lines 151 and 163 | Zero loop lines |
| 3f | Riding mechanics | Inside controller surf state, employee 24 territory. `character.update` already runs first at line 222 | Zero loop lines preferred. If riding needs the worm transform, pass the worm reference at construction and keep the loop untouched |
| 3g | Spice objectives | End of frame, beside `overlay.update` line 280, after `scene.render()` | One loop line. Character position is settled and clamped by then, HUD text updates same frame, render path carries zero new risk. World-spawning objectives would move the update before line 247 plus a warm-up line; start with the end-of-frame version |
| 3h | Procedural audio | End of frame with objectives, after line 258 render | One loop line, `audio.update(dt, rig.camera.position, character)`. State from character, wake and spray is final, mute-safe by construction, zero visual risk. Listener position comes from the rig camera already in scope |
| Later | Camera worm framing | Inside `rig.update` line 232, or its inputs `lean` and `speed01` | Zero loop lines. `post.update` must stay after the rig, line 238, whatever framing changes |
| Later | New post effect | Inside PostChain; `post.update` line 238 and `post.endFrame` line 259 slots stay | Zero loop lines |
| Later | Perf row for a new system | Fold into the neighbouring segment first. Split with one extra timestamp plus one `mark` only when a segment grows enough to hide the cost | Zero to two lines. New mark names surface in the overlay automatically |

Order invariants any future diff must preserve:

1. `pollInput` before consumers; input `endFrame` last, line 282. Any new input reader goes above line 282.
2. Character, clamp, figure, contact in that sequence, lines 222 to 228.
3. Rig before `post.update`, lines 232 then 238.
4. Shadow refit before spells and before `figure.sync`, lines 241, 245, 251.
5. Deform writers before `terrain.update`, line 247.
6. Particle emitters before `spray.update`, line 255.
7. `scene.render()` before `endFrameDraws`, `sample`, `checkSpike`, `overlay.update`, lines 258 to 280.

## Verdict

Loop is clean, single-callback, dependency-ordered with the reasons written in comments at each tight joint. Nothing here needs restructuring for steps 2 or 3. Every planned system fits as an added module plus one or two loop lines at the slots above. Recommendation: freeze frame order and perf exactly as mapped until the step 1 gate passes, then hold the same freeze through step 2 palette work, since palette diffs need stable frame numbers for comparison.
