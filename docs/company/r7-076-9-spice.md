# r7-076 Step 9 spice loop plus HUD: performance cost estimate

Role: performance cost estimator. Scope: read-only estimate plus exact proposed diff. Zero source files edited by this note.

Verdict up front: ship Step 9 as one merged custom WGSL marker mesh with emissive colour plus bloom, zero spell-light slots, HUD text updated on change plus a 4 Hz timer. Estimated added cost at 1080p: 1 draw call, 48 triangles, under 0.01 ms CPU per frame, under 0.02 ms GPU per frame in normal view. The expensive version is the one that borrows a spell light. That version taxes every terrain pixel every frame and steals one of four pooled slots from real spells.

All millisecond figures below are estimates from code structure and pixel counts. Measured figures must come from the F1 overlay at the screenshot gate, same spot, same resolution, before and after.

## Teach-back of the original code

### Main loop, src/main.js lines 205 to 285

- Boot builds sky, shadows, depth prepass, terrain, character, figure, spray, contact, wake, spells, post, overlay, input. Then a warm-up block awaits every system warmUp plus every post pass, renders 3 real frames, calls spells.finishWarmUp(), and only then starts engine.runRenderLoop.
- The loop already runs before any click. Click only requests pointer lock (src/core/input.js line 46). There is zero started flag today. SNOWFLOW_NOTES.md root cause 4 names this exact gap: a HUD timer copied onto this flow starts counting before the player starts.
- dt today: dtMs clamped above at 100 ms, then dt = S.freezeTime ? 0 : dtMs / 1000. Zero is a legal dt in this loop every freeze frame. The controller survives it through its own guard at controller.js line 117, h clamped into 1/240 to 1/30 before the acceleration division at lines 144 to 145. That guard covers the controller only. Any new system dividing by dt, damping with dt, or accumulating a timer needs its own guard.
- Frame order matters for wiring: character, figure, contact, rig, post, sky, shadows, spells, terrain, figure sync, wake, spray, scene.render, post.endFrame, perf marks, overlay.update, endFrame. Perf marks already split cpu character, spells, terrain, wake+spray, submit, total. A cpu spice mark slots into the same pattern for free, and the overlay grows a budget row for it automatically (overlay.js update loop over systemMs).
- stats.triangles is hand-summed in main.js. A new mesh stays invisible to that readout until its triangle count joins the sum. Add it, or the gate compares a lying number.

### Hint DOM, index.html plus src/core/loading.js

- Boot DOM ids are frozen: view, boot, boot-bar, boot-phase, hint, nogpu. The hint is one fixed div, bottom centre, z-index 50, pointer-events none, opacity transition, shown by loading.done() and hidden again after 6000 ms.
- Hint cost today: zero per frame. One class toggle at boot end, one at 6 s. CSS opacity transition runs on the compositor.
- HUD lesson from the black scene: DOM stays live over a dead canvas. HUD presence proves nothing about the 3D scene. Gate screenshots must judge dunes, character, and markers first, HUD second.

### Spell light pool, src/spells/spellLights.js plus lib/spellLights.wgsl

- Fixed pool, MAX_SPELL_LIGHTS = 4, two pre-allocated Float32Arrays, zero allocation, declared fresh each frame, dropped silently when full. spellSystem.js update calls lights.begin(), updates spells, then lights.apply() into every consumer material. Consumers registered in main.js: terrain, figure body, figure cloth, wake, spray. Five materials receive two setArray4 uploads of 16 floats plus one float each frame spells run.
- Shader side: spellLighting loops up to 4 slots per fragment, with a count gate that skips the loop outright when count is 0. The WGSL header states the design intent plainly: the count gate skips the loop on the overwhelming majority of frames, where nothing is cast. Each live slot runs windowed inverse-square attenuation, wrapped diffuse, and the full snowSubsurface transmission lobe, per terrain pixel.
- Cost shape: one live light costs a distance test plus attenuation on every terrain fragment on screen, then the full lobe inside its radius. Radius shrinks the expensive lobe area. Radius never shrinks the per-pixel loop entry, because attenuation is computed before the early-out.
- At 1920 by 1080 with terrain covering roughly half to two thirds of the frame, one permanent light touches roughly 1.0M to 1.4M fragments per frame before any early-out. Estimated 0.1 to 0.4 ms GPU on a desktop part, every frame, forever, plus one quarter of the spell light budget gone during casts. That is 5 to 20 times the whole marker mesh cost, paid for a glow that emissive colour plus the existing bloom pass already delivers.

### Existing cost anchors in tree

- Spray: CAPACITY 5120 billboard quads, 10240 triangles worst case, CPU pool scan per frame, data texture upload per frame (src/vfx/particles.js). The game already pays this happily.
- Crystals: CRYSTAL_MAX 96 instances in one merged mesh with a data texture (src/spells/crystals.js). This is the exact pattern a spice marker field should copy, at one quarter of the count.
- Overlay DOM discipline: graph at 20 Hz, camera text at 10 Hz, perf text at 4 Hz, textContent writes guarded by a change check helper. HUD should copy the 4 Hz cadence. Per-frame textContent writes force style, layout, and paint work plus string allocation, and buy nothing a player can read at 60 Hz.
- Post chain already runs TAA, bloom, shafts, DoF, SSR, tonemap, sharpen at resolutionScale 1.0 by default. Full-screen passes dominate the GPU budget. Anything Step 9 adds at marker scale is rounding error beside them, provided it stays marker scale and stays out of the terrain fragment loop.

## Cost estimate for the proposed design

Design assumed for pricing: 24 live spice markers, one merged mesh, camera-facing quads built in the vertex shader from a small data texture or instanced attribute, pulse and bob computed in shader from a time uniform, emissive amber colour feeding bloom, depth test on, depth write off, rendering group 2 with water and spray, zero depth prepass registration, zero shadow caster registration, zero spell lights.

| Item | Estimate | Basis |
| --- | --- | --- |
| Draw calls | +1 beauty pass only | One merged mesh, group 2, no prepass, no shadow cascades |
| Triangles | +48 | 24 quads times 2 |
| Vertex work | 96 vertices | Trivial beside clipmap terrain |
| Fragment work | Marker screen area only, capped | Fade inside 2 m, cap quad world size at 1.2 m |
| CPU per frame | under 0.01 ms | 24 distance-squared checks, zero allocation, respawn work only on collect |
| GPU per frame | under 0.02 ms normal view | Small additive coverage, bloom already paid |
| Upload per frame | 16 bytes of uniforms | time, camera right, camera up, count |
| Upload on collect | 384 bytes | 24 markers times vec4 position plus seed, rewritten whole |
| Memory | under 64 KB | Geometry, data texture, shader |
| Boot cost | One pipeline compile behind loading screen | whenReady await in existing warm-up block, est. 20 to 200 ms once |
| HUD DOM | 3 nodes, writes on collect plus 4 Hz | Copy overlay cadence |
| Spell pool | 0 slots | Emissive plus bloom carries the glow |

Worst case worth naming: a marker quad held against the camera becomes a full-screen additive layer, and overdraw spikes for those frames. The 2 m fade plus size cap closes this. A second worst case: registering markers as shadow casters or prepass casters multiplies the single draw by cascade count plus one. Keep markers out of both systems. Glow markers need no shadow and no depth prepass entry; TAA and DoF read the terrain depth behind them, which reads correctly for an additive glow.

Rejected pricier options, with reasons:

- One spell light on the nearest marker: 0.1 to 0.4 ms GPU every frame, breaks the count-equals-zero fast path permanently, steals a cast slot. Rejected.
- One mesh per marker: 24 draws plus 24 material binds, and 24 warmUp gates if done honestly. Rejected.
- Babylon StandardMaterial or PBRMaterial markers: scene ambient is black and stock lights number zero, so markers render black or near black, and first compile lands inside a render frame. SNOWFLOW_NOTES.md root cause 3. Rejected outright. Custom WGSL only.
- Per-frame HUD text and width-animated bar: layout and paint every frame. Use transform scaleX for the bar, text at 4 Hz. Rejected in per-frame form.
- CPU pulse per marker per frame: 24 sin calls is cheap, and shader time uniform is cheaper and allocation-free. Shader wins.

## Exact proposed diff

New files:

1. src/game/spice.js: SpiceField class. Fixed pool of 24 markers in pre-allocated Float32Arrays, positions seeded on a ring 25 to 90 m from spawn, y from terrain.heightAt at seed and respawn time only. update(gameDt, playerPos) does distance-squared pickup checks at radius 2.2 m, respawn on collect at a fresh ring position, count and elapsed state, HUD writes on change. Zero allocation inside update. warmUp() awaits whenReady on the marker material with its mesh. Exposes triangles = 48 and a mark-friendly update for main.js timing.
2. src/shaders/spice.vertex.wgsl plus src/shaders/spice.fragment.wgsl: billboard quad expanded in vertex shader from marker centre plus seed, pulse scale and bob from time uniform, radial falloff alpha in fragment, emissive amber output above 1.0 so bloom picks it up. Identifier names: spiceCentre, spiceSeed, glowPulse, markerAlpha. Every division guarded with max(value, 1e-4). Zero normalize of a possibly zero vector; camera right and up arrive as uniforms from JS.

Edited files:

3. src/shaders/registry.js: import the two spice shaders, register spiceVertexShader and spicePixelShader beside the crystal entries.
4. index.html: HUD block beside the hint div, ids spice-hud, spice-count, spice-time, spice-bar-fill. Fixed position top centre, z-index 50, pointer-events none, palette vars --frost and --accent reused, bar fill uses transform-origin left plus scaleX. Boot ids untouched. Hint text untouched.
5. src/main.js, four small insertions:
   - Import SpiceField, construct after spells, before post, with scene, terrain, character.
   - Warm-up block: await spice.warmUp() after spells.warmUp, markers visible through the 3 warm frames so the group 2 additive pipeline binds behind the loading screen, mirroring the WaterBody pattern.
   - Started flag plus dt guard at the top of the run loop: let started = false beside prev and time; a pointerlockchange listener sets started = true on first lock; const gameDt = started && Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 30) : 0. Spice receives gameDt. Existing systems keep receiving dt exactly as today, so character, camera, and spells behaviour stays byte-identical pre-click.
   - Frame wiring: spice.update(gameDt, character.position) after contact.update, timed with its own mark("cpu spice", ...), plus spice.triangles added into the stats.triangles sum, plus spice added to the globalThis.SNOWFLOW handle for gate inspection.

Timer rule inside spice.js: elapsed += gameDt only, and gameDt is 0 until started, so the HUD clock reads 0:00 through the whole title and boot period and starts on first pointer lock. Pickup checks run on distance only, with zero dt division anywhere in the file. Respawn ring maths guards the sqrt argument with Math.max(0, ...) and re-checks Number.isFinite on heightAt output before writing a marker position.

## Risks

- NaN: the historical killer. Entry points here: dt 0 into a division, normalize of a zero camera vector, sqrt of a negative ring value, heightAt at an unclamped respawn point, atan2 of 0 and 0. Guards listed in the diff cover each one. One NaN marker position poisons one quad; one NaN camera value poisons the frame. Spice writes zero camera state, which keeps blast radius at one quad. Verify with a console check of marker positions at the gate.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move, final, common, varying outside Babylon dialect. The sand shader died on patch once already. Proposed names avoid the list; grep the two new WGSL files against the list before push.
- warmUp: a marker material first compiling on first collect or first view is a multi-hundred-millisecond hitch mid-play, per gpuUtil.js header. The await plus visible-through-warm-frames pattern closes it. Confirm boot still completes; a WGSL compile error surfaces as whenReady timing out at 25 s with the label in the message, which is a loud, safe failure behind the loading screen.
- Stock materials: zero allowed. Scene has zero stock lights and black ambient. StandardMaterial markers would glow black and compile late. Custom ShaderMaterial through registry.js only, matching every other system in tree.
- Uniform drift: every uniform in the WGSL needs a JS uniforms list entry plus an onApply or per-frame setter, per SNOWFLOW_NOTES.md load-bearing values. Keep the list short: time, camera right, camera up, marker count, plus the data texture sampler. Short list, small drift surface.
- HUD over black canvas: HUD rendering proves DOM only. Gate judges the 3D scene in the same screenshot.
- Timer before start: the exact bug root cause 4 warns about. Started flag plus gameDt 0 pre-lock is the fix, and the gate includes a pre-click screenshot with the clock at 0:00.
- Overdraw: marker at camera near plane. Fade inside 2 m, cap quad size. Gate includes walking through a marker.
- Bloom washout: emissive intensity too high blooms into a white blob at exposure 0.105. Tune intensity at the gate screenshot, numeric literal only.
- Perf regression hiding: overlay triangles sum must include spice, and cpu spice mark must exist, or the gate cannot see the cost it is judging.

## Screenshot gate criteria, Anthony Chrome, player POV

1. Pre-click frame: dunes golden, hooded character centre, footprint track visible, HUD visible with count 0 and clock 0:00, hint line present, zero black scene.
2. Wait 10 s pre-click, second frame: clock still 0:00. This proves the started flag.
3. Click, W for 10 s: clock running, at least 3 amber markers visible on the sand at distance, glowing through bloom, character and track normal.
4. Walk through one marker: count increments by 1, marker respawns elsewhere, zero white flash filling the screen, zero hitch visible.
5. Cast spell 1 and spell 3 near a marker: spell light still washes the sand, marker glow stays amber, frame holds together.
6. F1 overlay frame at a fixed spot, before and after Step 9 if a baseline exists: draw calls up by exactly 1, triangles up by 48, cpu spice row under 0.05 ms, median frame time within 0.1 ms of baseline, p99 within 0.5 ms, gpu row within 0.1 ms. Any larger jump sends the step back for profiling before merge.
7. Console clean: zero WGSL errors, zero whenReady timeouts, marker positions finite via the SNOWFLOW handle.

## Revert point

Local git HEAD is 5450397 Init with Steps 2 to 6 sitting as uncommitted changes, so the honest revert point is the commit the CEO makes immediately before Step 9 lands. Step 9 itself lands as one commit touching only: src/game/spice.js, src/shaders/spice.vertex.wgsl, src/shaders/spice.fragment.wgsl, src/shaders/registry.js, index.html, src/main.js. Revert is git revert of that single commit, or checkout of the pre-Step-9 commit for those six paths. Zero terrain, sky, character, spell, or post files are touched, so revert restores the exact Step 8 green state with zero collateral.
