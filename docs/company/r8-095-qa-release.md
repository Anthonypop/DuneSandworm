# R8 095 QA Release

Employee 95, round 8, topic qa-release. Read only except this note.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r5-27-qa-build.md,
r5-30-release.md, src/main.js, src/core/gpuUtil.js,
src/shaders/registry.js, package.json, vite.config.js, index.html.

## Teach-back: original mechanism

Boot in src/main.js runs staged phases. Phase values: device 0.05,
scene 0.12, atmosphere 0.2, heightfield 0.34, character 0.62,
pipelines 0.78, render targets 0.92. Every system compiles behind
the loading screen. Order at pipelines phase: terrain, figure,
spray, wake, worm, spells, sky, depthPass, then each post pass.
Three real scene.render() frames follow, then spells.finishWarmUp(),
then the run loop starts, then loading.done().

whenReady in src/core/gpuUtil.js polls isReady() on
requestAnimationFrame. Timeout is 25000 ms. A WGSL compile error
shows up as a material that never becomes ready, so boot rejects
with a label naming the material. boot().catch prints the error and
calls loading.fail. A bad shader therefore stalls boot with a named
suspect, provided the material sits inside the warmUp chain.

Vite bundles JS plus WGSL strings imported with ?raw. registry.js
holds 55 such imports today. Vite never parses WGSL. npm run build
green proves imports resolve and JS parses. Shader truth arrives
only at GPU compile time in a real browser. package.json scripts:
dev, build, preview. Zero test, lint, or shader check script exists.
No scripts/ folder exists in this tree.

Run loop dt: dtMs clamped at 100, dt equals dtMs / 1000, freezeTime
forces dt 0. Controller clamps h into [1/240, 1/30] at
controller.js line 117, so the old dt 0 division stays closed.
Worm update guards dt and every spine write with Number.isFinite
checks at worm.js lines 97 to 265, and worm.warmUp awaits beauty,
depth, and prepass materials. QA verdict: worm joined the warmUp
chain correctly in main.js line 184, ahead of spells.

Release state today: steps 4a, 5, 6 gate passed 19:19 to 19:22 HKT.
Pushed with gate pending: 4b eda2679, 7a 62bbbad, 7b 4a49a5f,
7c 71655e6, step 8 riding. Five ungated pushes stack on the live
link. Each new push widens the suspect list for the next black
frame and blurs the revert point.

## Exact smallest next diff proposal

One new file plus one line. Zero game code touched.

File 1, new: scripts/qa-scan.mjs, about 40 lines, plain Node.

- Walk src/shaders recursively, collect every .wgsl file.
- Strip // line comments and /* */ block comments per file.
- Fail with exit 1 on any declaration match:
  /\b(let|var|const|override|fn|struct|alias)\s+(patch|filter|pass|type|match|move|final|common|varying|sample|ref|get|set|static|smooth|shared|layout|precision|attribute|active|resource|new|this|self|super)\b/
- Print file, line, matched word for each hit.
- Print pass line with file count when clean. Exit 0.
- Second check, same file: fail on /\bNaN\b/ or /\/\s*dt\b/ inside
  src/**/*.js outside comments, with file and line printed. Division
  by raw dt stays banned; clamped h stays legal.

File 2, package.json scripts, add one line after build:
"qa": "node scripts/qa-scan.mjs",

CEO run order per step from then on: npm run qa, npm run build,
push, live gate shots. Scan today returns clean; the grep run for
this note found zero reserved declarations across src/shaders.

## NaN guards

- Scan blocks new raw dt division at commit time.
- Controller h clamp [1/240, 1/30] stays frozen.
- Worm spine finite checks stay frozen; QA reads them in every
  worm diff review, lines 97, 99, 100, 111, 131, 153, 203, 207,
  212, 229 in worm.js.
- Any future system with a spine or dt division ships its finite
  guard in the same commit, plus a warmUp line in main.js.

## Gate screenshots needed

Freeze new pushes until one gate session clears the stack. Live
link, Anthony Chrome, player path: cold load, title wait 5 s,
click, ride. Shots in order:

1. Title plus boot done, hint line readable.
2. Speed run with scarf streaming, then hard carve left and right.
   Watch tail twist and collapse (4b).
3. Worm beside spawn, full body plus mouth and teeth (7a).
4. Worm shadow on sand, sun side visible (7b).
5. Riding shot, worm head ahead of rider, mouth open at speed (8).
6. Hold 2 for lash, 2 s hold, strand visible. Tap gives a tiny
   puff by original design; hold shot settles the watch item.
7. Cast 1, 3, 4, 5 once each. Amber clipping watch on Blow core.

Each shot viewed, bugs listed from pixels. Console errors copied
into the gate log. HUD alive alone never passes a gate.

## Risks

- Stacked ungated pushes: a black frame now has five suspect steps.
  Gate session before step 9 keeps the suspect list short.
- Scan covers declaration positions only. A reserved word used as a
  struct field or parameter slips through. Accept for v1; widen
  after first real catch or first miss.
- dt regex may flag legal code with a clamped local named dt.
  Reviewer reads the line; scan stays advisory until CEO promotes
  it to blocking.
- Sourcemap true in vite.config.js ships large maps. Players fetch
  JS only. Ship policy stays a CEO call, unchanged here.
- Text fetch of the live link proves HTML serving only. Render
  verdict needs the Chrome gate shots above, every step.

## Revert point

Last fully gated state: step 6 commit 5040c4a, gate passed
19:19 to 19:22 HKT with 4a c0f3038 and 5 eb53fd1. Any black frame
in the gate session reverts live to 5040c4a first, then steps
return one at a time with a shot each. The qa-scan diff touches
zero game files, so reverting it means deleting scripts/qa-scan.mjs
plus the one package.json line.
