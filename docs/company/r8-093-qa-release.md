# R8 093 QA Release

Employee 93, round 8, topic qa-release. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r5-27-qa-build.md,
r5-30-release.md, original package.json, vite.config.js,
src/main.js, src/core/loading.js, src/core/gpuUtil.js, plus current
index.html and src/worm/worm.js guard lines.

## Teach-back: original mechanism

Build path: index.html loads /src/main.js as a module. Vite bundles
the JS graph. Every .wgsl file rides in as a plain string through
?raw imports. vite.config.js sets server port 5173 with strictPort,
build target esnext, sourcemap true, assetsInclude for .hdr and .env
only. package.json holds three scripts only: dev, build, preview.
Zero test script. Zero lint script. Zero shader check script.

Key fact for QA: Vite never parses WGSL. A green build proves
imports resolve and JS parses. A green build proves zero about
shader compile, uniform binding, or first frame pixels. The GPU
compiler judges WGSL at runtime, inside the browser, at material
compile time.

Boot path in original main.js: boot() checks navigator.gpu, builds
the WebGPUEngine, registers shaders, then builds sky, shadows,
depth prepass, terrain, character, figure, spray, contact, wake,
spells, post, overlay in fixed order. Loading phases mark progress
0.05, 0.12, 0.2, 0.34, 0.62, 0.78, 0.92, then 1. loading.js keeps
progress moving forward only, yields two animation frames per
phase so the DOM repaints, fades the boot card, shows the hint for
6 seconds, then removes both. Boot DOM ids stay frozen: view, boot,
boot-bar, boot-phase, hint, nogpu.

Warm-up path: every system compiles behind the loading screen.
terrain, figure, spray, wake, spells, sky, depthPass, and each post
pass await whenReady from gpuUtil.js. whenReady polls isReady on
animation frames and rejects after 25000 ms with a message naming
WGSL compile error as the likely cause. Three real scene.render()
frames follow, then spells.finishWarmUp(). A shader error here
stalls boot at the compiling pipelines phase. That stall shape
points at WGSL first.

Frame path: dtMs clamps at 100 ms. dt equals dtMs over 1000, with
freezeTime forcing dt 0. Systems update in fixed order, scene
renders, post ends the frame. HUD and hint live in DOM, so live DOM
over a black canvas proves DOM only. Player POV pixels decide
every gate. SNOWFLOW_NOTES.md records the proof: one dt 0 division
once sent NaN through lean, carve, and camera roll, and one
reserved WGSL word, patch, once failed terrain compile.

## Current state, from PROGRESS.md

Steps 4a, 5, 6 passed the screenshot gate Dec 20, 19:19 to 19:22
HKT. Step 4b scarf commit eda2679 pushed, gate pending. Steps 7a,
7b, 7c pushed as 62bbbad, 4a49a5f, 71655e6, gates pending. Step 8
riding pushing, gate pending. Five slices now sit ahead of the
last passed gate. Each new push widens the gap between the live
build and the last build a human eye approved. Deploy identity
becomes the first QA question: which build did the screenshot
actually judge?

## Exact smallest next diff proposal

One file, one line, zero logic. File: index.html, line 183, the
tagline div inside the boot card.

Current value:
`<div class="tagline">ride the maker, collect the spice</div>`

Proposed value:
`<div class="tagline">ride the maker, collect the spice · r8 gate</div>`

Why this line: tagline copy sits in static HTML body copy. A plain
text fetch of https://dunesandworm.vercel.app extracts it with zero
WebGPU, zero bundle load, zero canvas. Marker present plus a fetch
stamp after the push time proves the production alias serves the
new build. Marker absent with a fresh stamp proves the alias still
serves an older build, so screenshots wait. r5-30-release.md
records this changed-string method in full. Boot-phase text fails
this job because loading.js overwrites it each phase. Hint text
stays frozen this slice; the hold 2 lash wording rides a later UI
slice with its own gate.

Sequence for CEO:
1. Apply the one line. Run npm run build. Record exit code.
2. Push with the next slice, or alone if the stack pauses here.
3. Fetch the live URL at roughly 2, 5, and 10 minutes after push.
   Log each fetch time in HKT plus marker present or absent.
4. Marker present starts the screenshot gate. Marker absent past
   10 minutes sends CEO to the Vercel dashboard deployment list
   before any screenshot counts.

## NaN guards to verify before the gate

- dt rule from SNOWFLOW_NOTES.md: never feed dt 0 into damp or
  division. Clamp and damp pass NaN through forever. Controller
  guard from commit 4ebf2bc stays in place.
- Worm spine guards already in src/worm/worm.js: update() returns
  early through sync() when dt fails Number.isFinite or dt sits at
  or below 0, line 203. simDt clamps into 0.0001 to 0.1, line 204.
  Character position, facing, and speed each pass Number.isFinite
  before use, lines 97 to 111 and 207 to 212. Texture data scans
  for non-finite values, line 131. Keep every one of these lines
  through slices 7a to 8. A spine NaN spreads into beauty, depth,
  and prepass vertices at once, so one bad write blacks three
  passes together.
- Reserved WGSL word scan before build, per r5-27: grep declaration
  positions in src/shaders for patch, filter, pass, type, match,
  move, final, common, sample. Comments stay legal. Declarations
  break compile.
- Every new material keeps a warmUp whenReady await in main.js
  order. Worm already follows the pattern: await worm.warmUp()
  sits between wake and spells, and worm.js awaits beauty, depth,
  and prepass materials in turn.

## Gate screenshots needed

Anthony Chrome, live link, after marker proof. Six shots, in order:
1. Boot card mid-load, tagline marker readable, bar moving.
2. Spawn view after click, worm body beside spawn, mouth and ring
   grooves visible, sand and sky lit, zero black regions.
3. Speed plus carve shot for 4b scarf: tail streaming, tail shape
   holding, twist or collapse flagged in plain words.
4. Lash held: hold key 2 for a full 2 seconds, shot mid-hold.
   PROGRESS.md records the verdict already: original Ribbon is a
   held cast, a tap gives a tiny puff by design, capture artefact,
   zero code change. This shot closes the watch item with pixels.
5. Worm shadow shot: shadow falls on sand, shadow edge follows
   body shape, terrain under shadow stays readable.
6. Riding shot from step 8: head ahead of rider, mouth state
   matching speed, camera roll sane, trench behind.

Each shot gets viewed and judged in words before the next slice
pushes. Black shape naming per r5-27: uniform black points at
compile failure or NaN camera; far field black points at sky LUT
feeding fog; near black with faint vignette points at post input.

## Risks

- Stack risk: five ungated slices mean one black screenshot carries
  five suspects. Marker proof plus shot order above splits the
  suspects by system. Freeze further pushes until this gate lands.
- Sourcemap weight: build.sourcemap true ships large maps beside
  the bundle. Players download JS only. Ship policy stays a CEO
  call, flagged in r5-27, zero change proposed here.
- Marker drift: the r8 gate string must change or drop at the next
  release slice, else a stale marker fakes fresh deploy proof.
- Warm-up stall reads as a hang to a player. whenReady rejects at
  25 s and boot().catch shows the fail card. Console text carries
  the real cause, so gate reports quote console lines verbatim.

## Revert point

Last passed gate build: step 6 commit 5040c4a, with 4a at c0f3038
and step 5 at eb53fd1 beneath it. Any black scene, boot stall, or
NaN camera shape at this gate reverts the live build to 5040c4a
first, then slices 4b, 7a, 7b, 7c, 8 re-land one at a time with a
shot each. The marker line reverts alone by restoring the tagline
value above; it touches zero logic, so its revert stays trivial.

Top recommendation: land the one-line tagline marker, prove deploy
identity by text fetch, then run the six-shot gate and freeze
pushes until it passes.
