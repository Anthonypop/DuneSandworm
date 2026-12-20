# R5 27 QA Build: Teach-Back Study

Employee 27, round 5 study. Read only except this note. Sources:
pristine `~/workspace/snowflow-reference/package.json` and
`vite.config.js`, prior maps `docs/company/27-qa-build.md` and
`docs/company/r2-27-qa-build.md`, current
`scripts/screenshot.mjs` (672 lines) in the broken tree, plus the
round 3 black scene audits for the lessons section. No build and no
harness run happened in this round, so nothing below claims a fresh
pass.

## 1. Build pipeline, taught back

### The whole pipeline in one line

`index.html` loads `/src/main.js` as a module, Vite bundles the JS
graph plus every `.wgsl` file imported with `?raw` as plain strings,
Babylon registers those strings in its WGSL shader store at boot,
and the browser GPU compiler validates WGSL only when a material
first compiles at runtime. That last step is where this project
keeps bleeding, because every earlier step can pass green over a
shader that cannot compile.

### Pristine config, exactly what it says

`package.json` (snowflow 1.0.0, type module):

- Scripts are only `dev`, `build`, `preview`, each a bare Vite call.
  There is no test, lint, typecheck, or shader check script.
- Runtime deps: `@babylonjs/core` and `@babylonjs/materials`, both
  `^9.18.0`. Dev dep: `vite ^8.1.5`.
- The broken tree `package.json` is the same file with name,
  description, and keywords swapped to sandworm. Same scripts, same
  versions. Round 2 already noted `@babylonjs/materials` has zero
  imports in src, so it costs install size only.

`vite.config.js` (identical in pristine and broken trees):

- `server.port 5173` with `strictPort true`. Dev fails loud when the
  port is taken instead of silently moving. Preview has no port in
  config, so the harness passes `--port 4174 --strictPort
  --host 127.0.0.1` on the command line and leaves 4173 free.
- `build.target esnext`. Output assumes a modern browser, which is
  safe here since WebGPU already demands one.
- `build.sourcemap true`. Round 2 measured maps at 69.3 percent of
  dist bytes (8,168,483 of 11,791,393). Players download JS only.
  Ship policy for maps is still a CEO call.
- `assetsInclude` covers `**/*.hdr` and `**/*.env` only. The config
  comment says it plainly: `.wgsl` imported via `?raw`. WGSL files
  enter the bundle as string literals. Vite never parses them.

### What each stage proves, and what it cannot prove

| Stage | Command | Proves | Cannot prove |
|---|---|---|---|
| Syntax check | `node --check scripts/screenshot.mjs` | That one JS file parses | Anything about game JS or WGSL |
| Bundle | `npm run build` | Imports resolve, JS parses and minifies, raw WGSL strings embed, dist writes | WGSL validity, uniform binding, runtime boot |
| Serve | `npm run preview` plus curl 200 | dist serves over HTTP with game markers | That the game boots or renders |
| Boot | Harness title and fallback gates | DOM, boot screen, adapter probe result | Any 3D pixel |
| Render | Harness ride, ability, breach, boost gates | Real POV pixels plus live state JSON | Feel, perf on real hardware |

Round 1 numbers for scale: build exit 0 twice, main chunk
1,742.68 kB, gzip 461.39 kB, one chunk size warning over 500 kB.
A green build with a fat chunk warning is normal for this engine.
A green build says zero about shaders. Say that sentence in every
gate report until it stops being news.

### Why WGSL slips through

`src/shaders/registry.js` imports 62 WGSL files in the broken tree
(58 in pristine) with `?raw`, puts 14 shared libraries into
`ShaderStore.IncludesShadersStoreWGSL` under names like
`snowNoise`, and puts whole shaders into `ShadersStoreWGSL` as
`<name>VertexShader` and `<name>PixelShader`. Materials pull
libraries in with Babylon `#include<snowNoise>` style lines. There
are about 90 include lines across the tree. Babylon expands
includes, injects its own declarations, and hands the assembled
text to WebGPU at material compile time, usually inside a
`warmUp()` that awaits `whenReady`. So the unit that must validate
is the assembled shader, and no file on disk is that unit. Any
offline validator has to expand includes first or it will report
false errors on every `#include` line.

## 2. WGSL validation options on this VM

### What is actually installed, checked this round

- Node v24.22.1, npm, Python 3.12.3.
- Chrome at `/opt/meta-chromium/chrome`.
- `node_modules/.bin` holds only `vite`, `rolldown`, `nanoid`.
- No `tint`, no `naga`, no `wgsl-analyzer`, no `glslangValidator`,
  no SPIR-V tools on PATH.

So today the VM has exactly three validation layers, ranked by
strength:

1. **Reserved word and declaration scan (grep or Python).** Catches
   the exact bug class that blacked the scene in round 3. Cheap,
   runs anywhere, zero installs. Details and list below.
2. **Vite build.** Catches missing files and broken imports. Blind
   to WGSL contents, as established above.
3. **Headless Chrome through the screenshot harness.** The only
   true compiler on the VM, since Chrome carries Tint inside
   WebGPU. It validates assembled shaders the real way, through
   Babylon, and the harness already captures console errors,
   exceptions, adapter state, and PNG evidence. The catch is the
   adapter question in section 3. When `requestAdapter` returns
   null, this layer validates nothing and the fallback gate is the
   honest result.

### Options that need a CEO approved install

None of these were installed in this read only round. Each is a
real option if the CEO wants a pre-browser shader gate:

- **Tint standalone** (Dawn project). The same compiler Chrome
  uses. Validates one assembled WGSL module at a time and prints
  line numbered errors. Best fidelity match for our target.
- **Naga CLI** (`cargo install naga-cli`, or the wgpu release
  binaries). Parses and validates WGSL, can also emit other
  targets. Slightly different strictness from Tint, still catches
  reserved words, type errors, and bad bindings.
- **wgsl-analyzer** (language server). Editor grade diagnostics.
  Heavier to wire into a gate script than Tint or Naga.
- **A small Node script using a WGSL parser package.** Only worth
  it if the CEO wants the check inside `npm run` with no native
  binary. Parser packages lag the spec, so treat results as a
  smoke check.

Whichever route wins, the script must first expand Babylon
`#include<...>` lines from the registry include map, then feed each
assembled vertex and fragment module to the validator. Validating
raw files as they sit on disk will fail on include lines and teach
everyone to ignore the gate. A gate people ignore is worse than no
gate.

A cheaper middle step exists inside Chrome itself: once an adapter
works, a probe page can call `device.createShaderModule` per
assembled shader and read `getCompilationInfo()` for structured
errors with line numbers. That gives compiler truth without new
binaries, at the cost of assembling shaders the way Babylon does.

### Reserved word scan: the list and the method

The round 3 terrain audit found the smoking gun: `let patch = ...`
in `snow.fragment.wgsl`. `patch` is a WGSL reserved word. The
shader failed validation, `Terrain.warmUp()` awaited `whenReady`,
`whenReady` rejects after 25 seconds, boot stalled, player saw
black. The reference even documented the trap in
`lib/terrain.wgsl`: scour, not patch, the latter is a reserved
keyword in WGSL. Current tree check this round: `patch` survives
only inside comments, so that identifier is gone. Comments are
safe. Declarations are the crime scene.

WGSL has 26 keywords. Using one as an identifier always fails:

```text
alias break case const const_assert continue continuing default
diagnostic discard else enable false fn for if let loop override
requires return struct switch true var while
```

WGSL reserved words, 146 of them. A module must not contain one as
an identifier. Full list for the scan script:

```text
NULL Self abstract active alignas alignof as asm asm_fragment async
attribute auto await become binding_array cast catch class co_await
co_return co_yield coherent column_major common compile
compile_fragment concept const_cast consteval constexpr constinit
crate debugger decltype delete demote demote_to_helper do
dynamic_cast enum explicit export extends extern external
fallthrough filter final finally friend from fxgroup get goto
groupshared highp impl implements import inline instanceof
interface layout lowp macro macro_rules match mediump meta mod
module move mut mutable namespace new nil noexcept noinline
nointerpolation noperspective null nullptr of operator package
packoffset partition pass patch pixelfragment precise precision
premerge priv protected pub public readonly ref regardless register
reinterpret_cast require resource restrict self set shared sizeof
smooth snorm static static_assert static_cast std subroutine super
target template this thread_local throw trait try type typedef
typeid typename typeof union unless unorm unsafe unsized use using
varying virtual volatile wgsl where with writeonly yield
```

High risk subset for graphics code, the words a shader author
reaches for naturally: `patch`, `filter`, `sample` is predeclared
rather than reserved and still unsafe as a name, plus `pass`,
`type`, `ref`, `get`, `set`, `match`, `move`, `new`, `this`,
`self`, `super`, `static`, `smooth`, `flat` is predeclared,
`active`, `common`, `shared`, `resource`, `layout`, `precision`,
`highp`, `mediump`, `lowp`, `varying`, `attribute`, `demote`,
`discard` is a keyword. Also ban identifiers starting with double
underscore, which WGSL reserves.

Scan method that keeps false positives near zero:

1. Strip `//` line comments and `/* */` block comments first.
   Comment mentions of `patch` are legal and common in this tree.
2. Match declaration positions only: after `let`, `var`, `const`,
   `override`, `fn`, `struct`, `alias`, plus function parameters
   and struct fields. A reserved word in a declaration position is
   a certain compile breaker.
3. Also flag any reserved word standing alone as a token outside
   declarations for human review, since a use site means a
   declaration exists somewhere.
4. Run it over `src/shaders/**/*.wgsl` on every shader change and
   at integration, before the build. It takes under a second.
5. Extend the same scan to duplicate function definitions across
   an assembled include set and to uniforms declared in WGSL with
   no matching JS binding. Those are the next two silent killers
   after reserved words.

Example core pattern for the declaration pass, Python or grep:

```bash
grep -rnE '\b(let|var|const|override|fn|struct|alias)\s+(patch|filter|pass|type|ref|match|move|static|smooth|shared|layout|precision|varying|attribute|active|common|resource|get|set|new|this|self|super)\b' src/shaders --include='*.wgsl'
```

The full list version belongs in a small script under `scripts/`
when the CEO approves adding one. This round only documents it.

## 3. Screenshot gate method

### How the harness works, taught back

`scripts/screenshot.mjs` is plain Node, no Playwright. Node 22 plus
ships a global WebSocket client, and that carries the Chrome
DevTools Protocol. Viewport is 1600 by 900. Flow:

1. **Preflight, also available as `--dry-run`.** Checks Node
   WebSocket and fetch, Chrome executable, `preview` script equals
   `vite preview`, vite bin present, `dist/index.html` exists,
   exactly one `dist/assets/index-*.js` chunk, numeric args,
   transport value. A failed check exits 2 with the exact fix in
   the message. The single chunk check exists because parallel
   builds polluted dist in round 2 with three index chunks and 158
   files against a stable 122. Shooting a mixed dist judges a
   build nobody shipped.
2. **Preview with identity check.** The harness spawns
   `npm run preview -- --port 4174 --strictPort --host 127.0.0.1`
   detached, so killing the group takes npm and vite together.
   A server already answering on the port gets reused only when
   the body carries SANDWORM text plus `id="boot"`. A 200 alone
   proves little. Wrong content on the port stops the run with a
   free port instruction. `SHOT_BASE` gets the same probe.
3. **Chrome launch with VM quirks handled.** The VM Chromium exits
   code 13 with a WebGL domain policy error unless the harness
   passes the policy file and its sha256 as
   `--hatch-webgl-allowed-domains-file` and
   `--hatch-webgl-allowed-domains-sha256`. It adds both only when
   the policy file exists, so desktop Chrome needs nothing.
   `CHROME=/path` overrides the binary. `SHOT_DROP_FLAGS` and
   `SHOT_CHROME_FLAGS` support flag sweeps.
4. **Transport.** Auto tries the preview URL first. VM Chrome
   blocks loopback navigation from about:blank with
   `ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`, so the harness
   switches to CDP Fetch interception and serves dist files on the
   preview origin, which stays a secure context for WebGPU.
   Intercept has a MIME table, a path escape check requiring the
   dist directory plus separator, and a bundle hold: every
   `assets/*.js` response waits until the title shot lands, so a
   fast adapter failure cannot replace the boot screen before the
   capture. Title capture then waits 2.2 seconds for the fade-in
   to settle, because early round 1 captures judged a mid fade
   frame and reported missing UI that was only still fading.
5. **Gates in order.** Title and boot. Adapter probe on the game
   origin, since `navigator.gpu` is undefined on about:blank and
   probing there proves nothing. The probe tries default,
   high-performance, low-power, and forceFallbackAdapter variants
   and records adapter info, features, and limits. When boot
   reaches `window.SANDWORM`, the harness reloads with `?shot=1`
   for the auto ride POV, waits `--ride-ms` (default 8000), shoots
   ride, fires Digit1 for ability, holds Space for breach mid arc,
   then reloads with `?shot=boost` and waits `--boost-ms` for the
   boost gate. Reload is required because `src/main.js` reads the
   shot param once at boot. When boot fails, it shoots fallback
   plus a `chrome://gpu` evidence page instead.
6. **State JSON and exit codes.** Every gate records DOM state,
   boot phase, canvas size, character position, speed, speedKmh,
   airborne, breach01, boost01, spice count, and perf stats, with
   optional chaining so a renamed field yields null instead of a
   crash. Console messages, page exceptions, and log errors print
   in the summary JSON. Exit 0 means ride and boost gates both
   reached. Exit 1 means a ride gate was missed, title or fallback
   captured. Exit 2 means harness or preflight failure. On this VM
   exit 1 with adapter evidence has been the honest result.
7. **Viewing is part of the gate.** PNGs land in `screenshots/`
   under a `--prefix` so rounds never overwrite each other. The
   gate closes only when a human or agent opens each PNG and
   lists visual bugs seen. Round 1 viewing caught a boot bar with
   no fill contrast and a fallback screen missing its wordmark.
   Neither bug exists in code review. Both exist in pixels.

### Adapter status: an open discrepancy to settle at integration

Round 1 evidence: `navigator.gpu` present, secure context true,
every `requestAdapter` variant null, across a long flag sweep,
with console errors naming WebGPU creation failure and a null
adapter. `chrome://gpu` is blocked by organisation policy on this
VM. Conclusion then: ride POV needs Anthony desktop Chrome.

Current harness flags tell a newer story. The flag list now uses
`--use-angle=swiftshader-webgl`, `--enable-unsafe-swiftshader`,
`--use-vulkan=swiftshader`, and a comment claims this SwiftShader
set yields an adapter here, with `--use-angle=vulkan` and
`--disable-vulkan-surface` tried and dropped. This study ran
nothing, so that claim is unverified in round 5. One harness run
at integration settles it: adapter JSON in the summary either
shows an adapter with features and limits, or null variants again.
Until that run exists, reports should say adapter status is
claimed fixed in flags and unproven by a fresh capture. Also note
`screenshots/28-ride-pov.png` is byte size identical to
`28-fallback.png` at 558,157 bytes. A ride PNG that equals the
fallback PNG is fallback evidence wearing a ride name. Check file
sizes and view the image before counting any gate.

### Exact integration commands, unchanged from round 2

```bash
cd ~/workspace/DuneSandworm
rm -rf dist
npm run build; echo "build exit: $?"
node --check scripts/screenshot.mjs
node scripts/screenshot.mjs --dry-run; echo "dry-run exit: $?"
node scripts/screenshot.mjs --prefix r5-27 --port 4174 --ride-ms 8000 --boost-ms 8000 --boot-ms 90000 2>&1 | tee screenshots/r5-27-harness.log; echo "harness exit: ${PIPESTATUS[0]}"
ls -lh screenshots/r5-27-gate-*.png
```

The `rm -rf dist` matters. It clears duplicate hashed chunks from
parallel builds before the single integration build. Desktop
Chrome variant for the 3D gates:

```bash
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/screenshot.mjs --prefix r5-27 --port 4174
```

## 4. Black scene lessons

The round 3 audits hunted one symptom: HUD alive, 3D scene black,
speed reading live. Lessons for QA, in the order they should shape
gate design:

1. **A reserved WGSL word blacks the whole game through boot, and
   the build stays green.** `let patch` failed snow material
   compile, warm-up awaited `whenReady`, boot stalled for 25
   seconds, screen black. Defence: the reserved word scan in
   section 2, run before every build, plus console capture in the
   harness so the validation error text lands in the log.
2. **HUD alive proves DOM only.** HUD, compass, and debug panel
   update before `scene.render()`. A throw inside render, a NaN
   view matrix, or a dead post input all leave a lively HUD over
   black. Gate reports must never read HUD state as render proof.
   The state JSON speed and position fields have the same limit.
   Only the PNG judges pixels.
3. **Shot mode can hide the bug it exists to catch.** The
   controller audit found a NaN path through lean and carve on
   the title screen reaching camera roll, while shot mode sets
   started true from frame one and bypasses it. A harness that
   only ever runs `?shot=1` can pass gates over a game that
   blacks for a real player who waits on the title screen. Add a
   manual path gate: load with no shot param, wait on title,
   click to ride, shoot. That gate covers the player entry the
   auto ride skips.
4. **New material families compile where nobody warmed them.**
   StandardMaterial in objectives and props was new in a scene
   with zero stock lights, black ambient, and no warm-up calls.
   First compile landed inside warm-up frames or live render. A
   failure there matches HUD alive over black exactly. QA rule:
   every new material family needs a warm-up await and a console
   error check in the gate log before its first screenshot counts.
5. **Warm-up frames can poison the evidence.** Objectives meshes
   sat stacked at the origin, the spawn point, through the three
   warm-up renders, which can seed TAA history with a bright
   stack. First presented frames are suspect evidence. The ride
   gate already waits 8 seconds, which clears this. Keep that
   wait and resist shortening it for speed.
6. **Black has shapes, and the shape names the suspect.** Uniform
   black including near sand points at compile failure, NaN
   camera, or dead post input. Far field black with near sand lit
   points at the sky LUT feeding fog inscatter. Near black with a
   faint vignette means composite input radiance near zero, so
   walk the post chain textures backward to the first black one.
   Pure black rather than the dark brown clear colour points at
   post output or a render that never presents. Screenshot
   reviewers should record which shape they see, in those words,
   before anyone opens a shader.
7. **Safe mode and toggles are diagnostic gates, so use them in
   order.** Safe mode desert visible convicts new systems. Safe
   mode black convicts the original path. Then toggle props and
   spice, then worm, then post, reading the debug panel last error
   line before touching anything. Each toggle result belongs in
   the gate log next to the PNG name.
8. **Dist hygiene is a visual QA issue.** Parallel builds left
   duplicate index chunks and once left dist holding only GLB
   files mid build. A screenshot of that state judges a mixed
   build and burns a debugging round. Clean build, dry-run green,
   single chunk check, then shoot. The preflight now blocks the
   known case. Keep it that way.
9. **Names lie, bytes and pixels tell the truth.** The identical
   fallback and ride PNG sizes in section 3, the mid fade title
   capture in round 1, and the boot bar that looked complete all
   say the same thing: open the image, check the size, wait for
   settle, then judge. Code inspection never substitutes for a
   viewed screenshot. Anthony standing order already says this.
   Round 3 is what happens when the order meets a black frame.

## Requests for CEO

1. At integration, run the command block in section 3 once, file
   the log, adapter JSON, exit code, and PNG list. That run also
   settles the SwiftShader adapter claim in the current flags.
2. Approve or reject a `scripts/` reserved word scan using the
   list in section 2, wired before build at integration. It is
   the cheapest defence against a repeat of the patch blackout.
3. Decide on a true WGSL validator for the VM: Tint, Naga, or the
   Chrome `getCompilationInfo` probe once an adapter works. Any
   of the three beats discovering compile errors through a black
   screen on a player machine.
4. Add a manual entry gate beside the shot gates: no shot param,
   title wait, click, ride, shoot. Shot mode bypassed at least
   one real black path in round 3.
