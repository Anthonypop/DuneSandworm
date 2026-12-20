# R2 27 QA Build and Screenshots

Employee 27, round 2. Files owned and touched:
scripts/screenshot.mjs, docs/company/r2-27-qa-build.md.
No full build was run in this pass, per CEO instruction. Shader
employees were editing in parallel and dist changed under review.

## What changed in the harness

1. Boost gate added. After breach, the harness reloads with
   ?shot=boost, waits for window.SANDWORM, rides for --boost-ms
   (default 8000), saves PREFIX-gate-boost.png, and records state
   label boost with speed, speedKmh and boost01 for comparison
   against the ride state. src/main.js line 253 sets moveZ and
   sprint from the shot param, and reads the param once at boot,
   so the reload is required. A failed boost boot saves
   PREFIX-gate-boost-fallback.png.
2. Exit code 0 now requires ride and boost gates. Exit 1 means a
   ride gate was missed. Exit 2 means harness or preflight failure.
3. --help prints usage and exits 0. --dry-run prints resolved
   config plus preflight checks as JSON and exits before launch.
4. Preflight runs in dry-run mode and at the start of a real run:
   Node WebSocket and fetch, Chrome executable, package.json
   preview script, vite bin, dist/index.html, exactly one
   dist/assets/index-*.js chunk, numeric args, transport value.
   A failed check stops the run with the exact fix in the message.
5. Preview identity check. A reused server must serve SANDWORM
   markers (SANDWORM text plus id boot). A port answering with
   other content stops the run with a free-port instruction.
   SHOT_BASE gets the same probe before Chrome launches.
6. State probe hardened with optional chaining on character,
   objectives and perfStats, plus boost01. A renamed field now
   yields null in the JSON. The boot wait keeps working.
7. Title capture hold widened from assets/index-*.js to every
   assets/*.js file. Chunk names can change in a shader pass and
   the title screen needs HTML and CSS only.
8. Intercept MIME table gained jpeg, webp, avif, woff, woff2.
   Path escape check now requires the dist directory plus a
   separator, closing a sibling-prefix gap.

## Checks run in this pass

- `node --check scripts/screenshot.mjs` passed.
- `node scripts/screenshot.mjs --help` printed usage, exit 0.
- `node scripts/screenshot.mjs --dry-run` exit 2, with one failed
  check: 3 index chunks in dist/assets (index-B3QWD9oy.js,
  index-BtOs2Lgy.js, index-D1MGSdbc.js). Parallel builds had
  polluted dist. Every other check passed: Node v24.22.1 with
  WebSocket and fetch, Chrome at /opt/meta-chromium/chrome,
  preview script equals vite preview, vite bin present.
- Dry-run with SHOT_BASE set and --transport http passed the
  local dist checks as skipped, as designed for remote serving.
- `npm run preview -- --help` confirmed Vite 8.1.5 preview flags:
  --host, --port, --strictPort, --outDir with default dist. The
  harness command `npm run preview -- --port 4174 --strictPort
  --host 127.0.0.1` matches the installed tool.
- Input assumptions verified by reading code: Digit1 maps to
  spell 1 and Space maps to breach in src/core/input.js, sprint
  feeds boost01 and the sprint speed caps in
  src/character/controller.js, ?shot=boost sets sprint in
  src/main.js.
- The full harness was held back this pass. Dist was volatile:
  index chunk hashes changed between listings, duplicate chunk
  sets appeared (158 files at one listing against 122 in the
  stable v1 set), and dist briefly held only the two GLB files
  during a parallel build. Shooting that state would judge a
  mixed build. The new preflight now blocks exactly that case.

## Exact rerun commands for CEO integration

Run once, after every round 2 employee has landed. One build,
one harness run, in this order:

```bash
cd ~/workspace/DuneSandworm
rm -rf dist
npm run build; echo "build exit: $?"
node --check scripts/screenshot.mjs
node scripts/screenshot.mjs --dry-run; echo "dry-run exit: $?"
node scripts/screenshot.mjs --prefix r2-27 --port 4174 --ride-ms 8000 --boost-ms 8000 --boot-ms 90000 2>&1 | tee screenshots/r2-27-harness.log; echo "harness exit: ${PIPESTATUS[0]}"
ls -lh screenshots/r2-27-gate-*.png
du -sh dist
find dist -type f -printf '%s %p\n' | sort -nr | head -n 15
gzip -c dist/assets/index-*.js | wc -c
```

The rm step matters. It clears duplicate hashed chunks left by
parallel builds before the single integration build. The prefix
r2-27 keeps round 1 captures intact and writes
r2-27-gate-title.png, r2-27-gate-ride.png,
r2-27-gate-ability.png, r2-27-gate-breach.png,
r2-27-gate-boost.png, plus r2-27-gate-fallback.png and
r2-27-gate-gpu.png when WebGPU fails to start.

Manual preview probe, separate terminal, only when the harness
preview step itself needs debugging:

```bash
cd ~/workspace/DuneSandworm
npm run preview -- --port 4174 --strictPort --host 127.0.0.1
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4174/
curl -s http://127.0.0.1:4174/ | grep -o 'SANDWORM' | head -n 1
```

Desktop Chrome run for the 3D gates, on Anthony Mac after the
same clean build:

```bash
cd ~/workspace/DuneSandworm
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" node scripts/screenshot.mjs --prefix r2-27 --port 4174
```

## What this VM can and cannot render

Can render, proven in round 1 and unchanged by round 2 code:
the title and boot screen, the nogpu fallback screen, and the
chrome://gpu policy block page, all at 1600 by 900 through CDP
Fetch interception on the preview origin. Round 1 captures sit
at screenshots/27-gate-title.png, 27-gate-fallback.png and
27-gate-gpu.png.

Cannot render: ride, ability, breach and boost POV. Round 1
adapter probe on the game origin found navigator.gpu present,
secure context true, and requestAdapter returning null for
default, high-performance, low-power and forceFallbackAdapter
variants, across the full flag sweep recorded in
docs/company/27-qa-build.md. Expected VM outcome at CEO
integration: title plus fallback plus gpu evidence, harness
exit 1, adapter JSON in the log. That exit 1 is the honest VM
result. Exit 0 needs a machine with a working WebGPU adapter,
Anthony desktop Chrome first choice. Visual QA of the 3D scene
stays open until those PNGs exist and get viewed.

## Bundle size drivers

Stable v1 snapshot measured at the start of this pass, before
parallel rebuilds churned dist: 122 files, 11,791,393 bytes,
11.25 MiB total.

| Part | Files | Bytes | Share |
|------|-------|-------|-------|
| JS sourcemaps | 59 | 8,168,483 | 69.3 percent |
| JS chunks | 60 | 2,431,339 | 20.6 percent |
| GLB models | 2 | 1,171,836 | 9.9 percent |
| index.html | 1 | 19,735 | 0.2 percent |

Main chunk in that build: index-P78vmthZ.js at 1,742.68 kB,
gzip 461.39 kB, its sourcemap 6,044.61 kB (round 1 build log).
Largest lazy chunks were Babylon default shader chunks near
111 kB and 104 kB, thinEngine.pure near 125 kB, and a tail of
texture loader and audio chunks from Babylon dynamic imports.

Drivers, ranked:

1. Sourcemaps. vite.config.js sets sourcemap true, so maps are
   69 percent of dist bytes. Players download JS only, so the
   cost lands on deploy size and repo-adjacent storage. CEO
   call: sourcemap false or hidden for the v2 ship build keeps
   local debugging through a flag flip.
2. Babylon core in the main chunk. 461 kB gzip is the real
   player download. src imports deep paths already, which keeps
   tree shaking effective. StandardMaterial use in
   src/game/objectives.js and src/game/props.js pulls the
   default material shader chunks. @babylonjs/materials sits in
   package.json dependencies with zero imports in src, so it
   costs install size only. Removing it is a CEO package call.
3. GLB models. public/models holds rider.glb (692,608 bytes)
   and worm.glb (479,228 bytes). Vite copies them into every
   local dist. No code in src or index.html loads a GLB, and
   .gitignore excludes public/models, so the Vercel build from
   git ships without them while local preview carries them.
   Local and live dist diverge by 1.12 MiB until the models
   either load in game or move out of public.
4. Game source itself is small beside the engine: 62 WGSL
   files near 409 kB and 44 JS files near 750 kB at snapshot
   time, both still moving under round 2 edits. Shader growth
   in round 2 lands inside the main chunk as raw strings, so
   watch the gzip line at integration. A jump past roughly
   500 kB gzip deserves a named cause in the CEO log.

## Requests for CEO

1. At integration, run the exact command block above. One clean
   build, dry-run green, then the harness. File the log and
   PNG paths in PROGRESS.md with the exit code stated plainly.
2. Decide sourcemap policy for v2 and the GLB home in public.
   Both files sit outside employee 27 ownership.
3. Get one desktop Chrome harness run for ride, ability, breach
   and boost PNGs, then view each image and list visual bugs
   seen. Gates 5 and 6 stay open until then.
