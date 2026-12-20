# r8-099 QA and release

Employee 99, round 8. Note only. No source edit.

## Teach-back: original mechanism

Read line by line: pristine `src/main.js`, `src/core/loading.js`,
`src/core/gpuUtil.js`, `src/core/perf.js`, `src/shaders/registry.js`,
`vite.config.js`, `package.json`. Plus r5-27, r5-28, r5-30, r5x-f01, r5x-f03.

- Build: `index.html` loads `/src/main.js`. Vite bundles JS. Every `.wgsl`
  file enters as a raw string through `?raw`. Vite never parses WGSL.
  A green build proves imports resolve. It proves zero about shaders.
- Registry: `registerShaders()` runs once, before any material exists.
  Shared libs go to `IncludesShadersStoreWGSL`. Whole shaders go to
  `ShadersStoreWGSL` as `<name>VertexShader` and `<name>PixelShader`.
  Babylon expands `#include<...>` lines at compile time in the browser.
- Boot: phases at 0.05, 0.12, 0.20, 0.34, 0.62, 0.78, 0.92. The bar only
  moves forward. `phase()` yields two animation frames so the DOM repaints.
  `done()` waits 360 ms, fades boot, shows hint, removes boot at 6000 ms.
  `fail()` removes boot and shows the `nogpu` panel.
- Warm-up: every system compiles behind the loading screen. Terrain,
  figure, spray, wake, spells, sky, depth prepass, then each post pass.
  `whenReady()` polls `isReady()` each frame and rejects at 25000 ms.
  A WGSL error shows up there as a texture that never becomes ready.
  Then 3 real `scene.render()` frames bind every target once.
  `spells.finishWarmUp()` runs after those frames, on purpose.
- Frame loop: `dtMs` clamps at 100. `dt` is `dtMs / 1000`, or 0 when
  `S.freezeTime` is on. Perf keeps a 512 sample ring, median, p95, p99.
  Overlay numbers come from that ring. HUD alive proves DOM only.
- Scripts: only `dev`, `build`, `preview`. No test, lint, or shader check.
  That gap is the whole QA hole. The reserved word `patch` once blacked
  the scene while the build stayed green. See SNOWFLOW_NOTES.md.

Current tree check this round: reserved declaration scan over
`src/shaders` came back clean. Worm warm-up sits in `main.js` at line 184,
with beauty, depth, and prepass materials awaited in `src/worm/worm.js`.
Good. The scan ran by hand. Nothing forces it next push.

## Exact smallest next diff proposal

One new file plus one line. Zero game code touched. Zero visual change.

File 1, new: `scripts/qa-check.mjs`, plain Node, no deps. It checks:

1. Boot ids in `index.html`: `view`, `boot`, `boot-bar`, `boot-phase`,
   `hint`, `nogpu`. Missing id exits 1 with the id name.
2. Reserved WGSL words in declaration spots. Strip `//` and `/* */`
   comments first. Then match this pattern over `src/shaders/**/*.wgsl`:
   `\b(let|var|const|override|fn|struct|alias)\s+(patch|filter|pass|type|match|move|final|common|sample|ref|get|set|new|this|self|super|static|smooth|shared|layout|precision|varying|attribute|active|resource)\b`
   Any hit exits 1 with file and line.
3. Registry parity: every `?raw` import path in `src/shaders/registry.js`
   exists on disk. Missing file exits 1 with the path.
4. Warm-up parity: every `new ShaderMaterial` file under `src/` also
   contains `whenReady` or `warmUp`. Missing pair exits 1 with the file.
5. Print one line on pass: `qa-check ok` plus file counts. Exit 0.

File 2, one line in `package.json` scripts, after `"preview"`:
`"check": "node scripts/qa-check.mjs && vite build"`

Run order for every push from now: `npm run check`, then push, then
player POV screenshot gate in Anthony Chrome. Build green alone never
closes a gate. Screenshot decides.

## NaN guards

- The check script reads files only. It feeds no value into the game.
- Keep the standing guards as gate criteria. Controller never steps with
  dt 0. Worm update returns early unless dt is finite and above 0, then
  clamps sim dt to 0.0001 to 0.1. Spine writes check `Number.isFinite`
  on facing, position, speed, and each texture slot before upload.
- Gate fail signs: black canvas with live HUD, worm gone, worm stretched
  to one point, camera roll stuck. Any sign means revert first, debug second.

## Gate screenshot needed

Stacked pushes now await gates: 4b scarf `eda2679`, 7a worm beauty
`62bbbad`, 7b worm shadow `4a49a5f`, 7c worm prepass `71655e6`, Step 8
riding after that. One shot set per step, in order, same spawn view:

1. Title and boot bar, then click in. Wait 5 s on title before click.
   This covers the player entry path. Shot mode skips that path.
2. Speed run with carve. Scarf tail streams, holds shape, no twist collapse.
3. Worm beside spawn, full body in frame. Mouth, teeth, ring grooves read.
4. Worm shadow on sand, sun side visible. Shadow hugs the body line.
5. Same view again for prepass. No halo edge, no see-through body.
6. Riding view at speed. Head ahead, spine follows path, mouth opens.
7. Hold key 2 for Lash, full 2 s hold, shot mid hold. Tap gives a tiny
   puff by design. Hold is the real cast. Judge only the hold shot.

Each shot: console clean, no black scene, character centred, hint exact.

## Risks

- Five ungated steps stacked. A break in shot 5 could come from any of
  the five. Bisect cost grows with each new push. Freeze new pushes
  until the shot set above passes in order.
- The check script catches reserved words and missing warm-up only.
  WGSL type errors still need the browser compile behind warm-up.
- Sourcemaps stay on in `vite.config.js`. Dist ships large maps.
  Players download JS only. Ship call stays with CEO.
- WebGPU only, by design. No WebGL fallback exists. The `nogpu` panel
  is the whole fallback story. Say so in release notes.
- `freezeTime` feeds dt 0 into every system. Any new system dividing by
  dt breaks there first. Test one freeze toggle in the gate set.

## Revert point

Last screenshot green: Steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT,
Step 6 commit `5040c4a`. Revert target is `5040c4a`. The qa-check diff
reverts by deleting `scripts/qa-check.mjs` and the one `package.json`
line. Game code stays untouched either way.

Top recommendation: add the qa-check script, freeze stacking, run the
seven shot gate in order from 4b to riding.
