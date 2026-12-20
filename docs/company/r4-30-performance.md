# R4-30 Performance: settings presets and perf overlay

Employee 30, round 4 SANDWORM. Owner Anthony. Revert point 25e6800.
Scope owned: settings presets, perf overlay. Owned diff per COMPANY.md:
original defaults preserved, measure after green.
This report proposes zero code edits before the step 1 screenshot gate.
Every quality change below waits for a green playable game plus measured
numbers from Anthony Chrome.

Files read line by line: `src/core/settings.js` (269 lines),
`src/core/perf.js` (184 lines), plus the consumers that decide cost:
`src/main.js` frame loop, `src/ui/overlay.js`, `src/post/postChain.js`,
`src/render/shadows.js`, `src/render/depthPass.js`,
`src/terrain/deformation.js`, `src/terrain/clipmapMesh.js`,
`src/terrain/terrain.js` update path.
Evidence the defaults are original: `git status` shows `settings.js` and
`perf.js` unmodified against upstream commit 5450397. Only README,
index.html and package files differ in this tree so far.

## Line-by-line map: settings.js

- Lines 1 to 10, header contract: `S` is one flat plain object read
  directly every frame. No getters, no proxies, no allocation. `SCHEMA`
  drives overlay widgets. `onChange` exists for edits that need work,
  such as rebuilding a target.
- Lines 12 to 115, `S`: 55 keys in nine groups. Full table below.
- Lines 117 to 215, `SCHEMA`: widget metadata, float slider, bool
  toggle, enum. 52 of 55 keys get a widget. Three keys get none:
  `preset` (buttons instead), `fogStart` (fixed at 24, read by seven
  materials), `deformResolution` (see trap 2 below).
- Lines 217 to 226, `PRESETS`: three presets, four keys maximum each.
  Matrix below.
- Lines 228 to 248, `onChange`: Map of key to Set of listeners, returns
  an unsubscribe function. Live subscribers in the whole tree:
  `resolutionScale`, `showTerrain`, `showCharacter`, `showWake`, all in
  `main.js`. Every other key works by being sampled next frame.
- Lines 250 to 261, `set(k, v)`: same-value writes return early, then
  listeners fire. Header comment states it is never called from the
  render loop, only from overlay and preset application.
- Lines 263 to 269, `applyPreset(name)`: unknown name returns silently,
  sets `S.preset`, then `set()` for each listed key. It writes only the
  keys a preset lists. Trap 1 follows from this.
- Dead slider found: `ambientBlue` (line 26, widget line 127) has zero
  consumers anywhere in `src`. Moving it changes nothing. Recorded
  here, left alone until after green.
- No persistence anywhere: no localStorage or sessionStorage in `src`.
  Reload restores every default in the table below. This matters for
  the measurement protocol.

## Original defaults table (all 55 keys, as shipped)

| Group | Key = default |
|---|---|
| Quality | preset = "ultra", resolutionScale = 1.0 |
| Sun | sunAzimuth = 118, sunElevation = 13.0, sunIntensity = 4.2, sunTempWarm = 1.0, ambientIntensity = 1.0, ambientBlue = 1.0 (dead, no consumer) |
| Atmosphere | fogDensity = 0.0072, fogHeightFalloff = 0.045, fogStart = 24, aerialStrength = 1.0, windDirection = 42, windStrength = 1.0, showMountains = true, mountainHeight = 2150, shaftStrength = 0.30 |
| Snow | glintIntensity = 0.55, glintGrazing = 0.72, sssStrength = 1.0, sssRadius = 1.0, detailNormalStrength = 1.0, macroHeightScale = 1.0, sastrugiStrength = 1.0 |
| Deformation | deformDepth = 1.0, deformBerm = 1.0, refillRate = 1.0, deformResolution = 2048 |
| Snow-surf | wakeHeight = 1.0, wakeSpray = 1.0, windStreaks = true, streakStrength = 1.0 |
| Spells | showSpells = true, spellLight = 1.0, spellSpray = 1.0, waterDepthTint = 1.0 |
| Post | taa = true, ssr = true, dof = true, bloom = true, grain = true, sharpen = true, tonemap = "agx", exposure = 0.105, contrast = 1.14, bloomStrength = 0.22, grainStrength = 0.022, sharpenStrength = 0.55 |
| Systems | showTerrain = true, showCharacter = true, showWake = true, showLightShafts = true, wireframe = false, freezeTime = false |
| Debug | debugView = "beauty" |

Slider ranges that matter for cost: resolutionScale 0.5 to 1.5 step
0.05 (SCHEMA line 207). Wake spray and spell spray reach 2.5. Wind
strength reaches 2. Those three raise particle counts, so a perf
reading taken with sliders moved is a different game. Record slider
state with every measurement.

## Preset matrix and three traps

| Key | ultra (boot default) | high | balanced |
|---|---|---|---|
| deformResolution | 2048 (from S) | 2048 | 1024 |
| resolutionScale | 1.0 (from S) | 1.0 | 0.85 |
| ssr | true (from S) | true | false |
| dof | true (from S) | true | false |

Trap 1, ultra restores nothing. `ultra: {}` lists zero keys, so
applying ultra after balanced changes only the preset label. The
balanced values stay live: resolutionScale 0.85, ssr false, dof false,
while the overlay highlights "ultra". High does restore, because high
lists all four keys. Practical rule for testing: use high as the
restore button, or reload the page. Manual slider edits also leave the
preset label stale, since `set()` never clears `S.preset`.

Trap 2, deformResolution is constructor-only. Its single read is
`deformation.js` line 51, `this.res = Math.max(512, S.deformResolution
| 0)`, during boot. No `onChange` listener exists and no widget exists.
Clicking balanced mid-session writes 1024 into `S` and changes zero GPU
work. The deform pass keeps running at 2048 squared. Balanced live
effect is exactly three things: resolutionScale 0.85, ssr off, dof off.

Trap 3, high equals ultra. High lists the same four values the boot
defaults already hold, so on a fresh load ultra and high are identical
in cost and look. The preset row is effectively two levels today:
full, and balanced.

Resolution semantics: `main.js` line 74 maps the slider to
`engine.setHardwareScalingLevel(1 / S.resolutionScale)`. The engine is
created without `adaptToDeviceRatio`, and Babylon defaults that flag to
false, so resolutionScale 1.0 renders at CSS pixel size and ignores
devicePixelRatio. On a Retina Mac at DPR 2 the game already renders at
half native width and half native height, one quarter of native
pixels, then upscales. Balanced 0.85 renders 0.85 of CSS size per
axis, 72 percent of the ultra pixel count. Slider 1.5 supersamples to
225 percent of ultra pixels. The overlay "res" readout shows true
render size; always quote it with fps.

## Line-by-line map: perf.js and overlay

- Lines 13 to 38: ring buffer `CAP = 512` frame times, about 5.7 s at
  90 fps, plus a sorted scratch array, both allocated once at module
  load. `stats` is mutated in place, never reassigned.
- Lines 46 to 58, `sample(ms)`: writes one frame time, triggers
  `recompute()` at most every 250 ms. Zero allocation per frame.
- Lines 60 to 82, `recompute()`: copies the window, sorts the typed
  array in place, publishes mean, max, median, p95, p99. Headline fps
  derives from the median, 1 percent low fps from p99. Percentile
  indices use truncation, so p99 of a full 512 window is index 506.
- Lines 84 to 108, draw counter: wraps `engine.drawElementsType` and
  `engine.drawArraysType`, latched once per frame by `endFrameDraws()`
  after `scene.render()`. It counts every draw the engine issues:
  shadow cascades, depth prepass, beauty, post quads, procedural
  passes. That breadth is correct for a budget number.
- Lines 110 to 124: `mark(name, ms)` overwrites one per-system CPU
  slot. `checkSpike` counts frames past median plus 4 ms. Median can
  be up to 250 ms stale when a spike is judged. `main.js` resets
  spikes 800 ms after load, so warm-up hitches stay out of the count.
- Lines 126 to 184, `FrameGraph`: 304 by 66 canvas, one bar per ring
  slot, oldest to newest. Colour bands: blue to 11.1 ms, amber to
  16.7 ms, red past 16.7 ms. Guide lines at 11.1 ms (90 fps) and
  16.7 ms (60 fps). Y axis eases toward max(22, min(60, max times
  1.25)) ms.
- Overlay (`overlay.js`): hidden by default, F1 or backtick. Readouts
  refresh at 4 Hz, graph at 20 Hz, camera block at 10 Hz, all gated on
  visibility. Hidden overlay costs the sample and mark writes only.
  Visible overlay adds a 336 px panel with backdrop blur, which itself
  costs GPU time on the same frame being measured. Compare presets
  with the overlay in the same state every time.
- Overlay warning thresholds: fps amber under 88, red under 60.
  1 percent low amber under 75, red under 60. Any spike count above
  zero turns amber.
- GPU row: `main.js` line 268 reads
  `engine.getGPUFrameTimeCounter().lastSecAverage / 1e6`, whole-frame
  GPU milliseconds from WebGPU timestamp queries, averaged over the
  last second. Adapters without timestamp-query leave it at zero and
  the overlay shows a dash. A dash means unmeasured, never free.

## Frame budget notes

Budget lines already in the code: 11.1 ms for 90 fps, 16.7 ms for
60 fps. Display refresh caps the sampled frame interval, so median fps
on a 60 Hz screen can read 60 while GPU time sits far lower. Judge
headroom by gpu ms and p99 together, never by fps alone. `dtMs` is
clamped at 100 ms in `main.js` line 211, so a long hitch records as
100 ms in the ring.

Fixed GPU costs at ultra defaults, every frame, before beauty shading:

| Cost | Size | Cadence |
|---|---|---|
| Shadow cascades, 3 maps, splits 26 / 95 / 330 m | 3 x 2048x2048 R32F, 12.6 M texels | every frame, REFRESHRATE_RENDER_ONEVERYFRAME |
| Depth prepass, RGBA16F | full render size | every frame |
| Deformation sim, ping-pong RGBA16F | 2048x2048, 4.2 M texels, 80 m window, 3.9 cm texels | every frame via terrain.update |
| Terrain clipmap beauty draw | 332,936 triangles, one draw, 8 rings, GRID_N 160 | every frame, plus repeats as caster in 3 cascades and depth prepass |
| Post chain, 9 passes | ssr full, taa full, shafts quarter, bloomA quarter, bloomB sixteenth, bloomC sixteenth, dof full, composite full, sharpen full | every frame, all attached always |

Post toggles save shader work inside a pass. Each pass stays attached
and early-outs to a fullscreen copy (postChain header, lines 31 to
37), so ssr off and dof off in balanced still pay two full-size copy
passes plus their bandwidth. Bloom, grain and sharpen toggles only
zero an amount uniform; the passes run regardless. TAA off also stops
projection jitter (`postChain.js` line 408) while the taa pass still
copies. Light shafts off zeroes both the shafts pass and its composite
amount.

One-time and manual costs, excluded from the per-frame budget:
heightfield 4096x4096, aux 2048x2048, detail 1024x1024, all baked at
boot with refreshRate 0. Sky LUT 512x256 plus 64x32 SH copy re-solve
only when sun settings change. Warm-up compiles every pipeline and
renders 3 real frames behind the loading screen (`main.js` lines 167
to 202), so first-frame compile hitches should already be gone at the
gate screenshot.

CPU marks in `main.js` lines 262 to 267, with true bucket contents:

| Overlay row | Actually contains |
|---|---|
| cpu character | controller update, play-area clamp, figure pose and cloth, contact stamps |
| cpu spells | camera rig, post update and jitter, sky update and render, shadow refit, spells update |
| cpu terrain | terrain update only, including deform sim submission |
| cpu wake+spray | figure sync, wake update, spray update |
| cpu submit | scene.render plus post endFrame, CPU submission time, GPU runs async |
| cpu total | tFrame to tRender; excludes input poll, overlay, sampling |

Read "cpu spells" as a mixed bucket. A rise there can come from the
rig, sky, shadows or post bookkeeping. Triangle readout is a beauty
estimate: terrain metadata plus character plus wake plus spells plus
live spray times 2. It excludes sky, post quads, and every shadow and
depth repeat, and it counts terrain even when showTerrain is false.
Draw calls are the honest count; triangles are a lower bound.

Caps that bound worst case: spray pool 5120 particles with a full
5120-slot CPU scan per frame, wake spine 96 samples, deform brushes
96 per frame, spell lights 4, crystals 96, water strands 8. Cloth
solves 6 iterations. Character fur shells: hood 22, cuffs 18. These
caps are the reason a spell-heavy frame has a ceiling; the worm module
in step 3e needs its own cap in the same style, plus a line in the
`stats.triangles` sum, or its cost stays invisible in the overlay.

## Measurement protocol, after green only

1. Parent opens the deployed build in Anthony Chrome, presses F1,
   records res, fps, 1 percent low, median, p99, gpu ms, draws, tris,
   spikes, and the six cpu rows.
2. Four scenes, 10 seconds each, same camera path where possible:
   idle standing, walking, surfing with wake visible, one spell cast
   chain. Spikes reset between scenes by reloading, since the only
   reset wired today fires 800 ms after load.
3. Preset A/B with a page reload between arms. Reload is mandatory
   because ultra restores nothing (trap 1) and deformResolution never
   applies live (trap 2). Arms: fresh load (ultra), fresh load then
   balanced, fresh load then balanced then high.
4. Quote gpu ms as the primary number, p99 as the hitch number,
   median fps last. Note refresh rate of the display beside every fps
   figure. Note overlay open or closed.
5. Pass bar proposal: gpu ms under 11.1 at ultra on Anthony Mac in the
   surf scene, p99 under 16.7, zero spikes after warm-up in idle and
   walk scenes. Misses route to the proposals below in order.

## Quality proposal, after green only, one small diff each

Each item: own commit, push, parent screenshot gate, revert to last
green on any render break. Order is cheapest and safest first. No item
starts before step 1 green plus one measured baseline from the
protocol above.

1. Preset restore fix, settings.js only. Give ultra the same four
   explicit keys high already lists: deformResolution 2048,
   resolutionScale 1.0, ssr true, dof true. One object literal change.
   Kills trap 1 and trap 3 stays documented. Screenshot gate: balanced
   then ultra returns res readout to the boot value.
2. Honest balanced, settings.js only. Remove deformResolution from
   both presets until a live rebuild exists, so the preset claims only
   what it does. Alternative, bigger and later: rebuild deform targets
   on change behind `onChange("deformResolution")`, with warm-up and
   texture rebind. Recommend the removal first; the rebuild is its own
   step with its own gate, since 1024 squared quarters deform texels
   from 4.2 M to 1.0 M and coarsens texels from 3.9 cm to 7.8 cm.
3. Balanced deepening, only if gpu ms misses the bar. Add
   showLightShafts false to balanced. The toggle and early-out already
   exist, so this stays a preset-table edit. Bloom and grain stay on;
   their passes run either way and the saving is small.
4. Low preset, only if balanced still misses. New button plus table
   row: resolutionScale 0.7, ssr false, dof false, showLightShafts
   false, taa true kept for edge quality at low resolution. Overlay
   preset button list is a fixed array at `overlay.js` line 196, so
   the diff touches two files, both small.
5. Dynamic resolution, only with data showing GPU-bound frames.
   Proposal shape: sample gpu ms once per second, step
   resolutionScale by 0.05 between floor 0.7 and cap 1.0, hold each
   step at least 2 seconds, write through existing `set()` so the
   hardware scaling listener does the work. Needs a TAA history reset
   on scale change; `postChain.resetHistory()` exists and is currently
   uncalled. This is the first item with loop logic, so it goes last
   and gets the longest soak at its gate.
6. Shadow cascade split, only if shadow cost is proven dominant.
   Today one RESOLUTION constant, 2048, feeds all three cascades and
   one texelSize uniform. A 2048 / 2048 / 1024 split cuts shadow
   texels from 12.6 M to 9.4 M. Plumbing texel size per cascade
   touches shadows.js plus every material binding cascadeParams, so
   this is a reviewed multi-file diff, never a palette-step rider.

Explicit non-proposals: no default changes to the table above, no
MSAA (engine antialias false by design, TAA owns edges), no
devicePixelRatio adaptation (it would quadruple pixels on Retina and
break the budget the original was tuned against), no removal of the
perf overlay or draw counter, no fps cap beyond display refresh.

## Risks carried forward

- Step 2 palette work must keep every value in the defaults table
  frozen except colour-bearing keys owned by employee 3. A silent
  resolutionScale or post toggle change would invalidate the baseline.
- Step 3e worm body adds geometry outside every current cap and
  outside the triangle sum. Budget reserve: keep total draws and gpu
  ms headroom from the baseline before the worm lands.
- Step 4 max shaders spend the same headroom. The measurement
  protocol reruns at that gate with identical scenes.
- The dead ambientBlue slider and stale preset label are known
  cosmetic debt. Both wait for their own small diffs after green.
