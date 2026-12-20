# 27 QA Build and Screenshot Harness

Employee 27. Files owned and touched: scripts/screenshot.mjs,
screenshots/27-gate-title.png, screenshots/27-gate-fallback.png,
screenshots/27-gate-gpu.png, docs/company/27-qa-build.md.

## Build

- `npm run build` exit code 0, run twice. Second run built in 5.89s.
- Main bundle: dist/assets/index-P78vmthZ.js, 1,742.68 kB,
  gzip 461.39 kB, sourcemap 6,044.61 kB. dist totals 12M.
- Warnings: one chunk size warning over 500 kB after minification,
  plus a plugin timings note (vite:asset 74 percent). No other warnings.
- Preview: `npm run preview` on port 4174 served HTTP 200, title
  SANDWORM. Harness previewStatus also recorded 200. Port 4173 left
  for the CEO.

## Harness

`node scripts/screenshot.mjs` is repeatable with plain Node. No
Playwright. It drives headless Chrome at /opt/meta-chromium/chrome
(Chrome/158.0.8127.123) over the Chrome DevTools Protocol on a
WebSocket, 1600 by 900 viewport. It serves dist itself on port 4174,
reuses a server already answering 200 there, and kills its own
preview process group on exit.

Gates wired in: title and boot, ?shot=1 auto ride POV after 8s,
Digit1 ability, Space breach mid arc. Ride gates run only when
window.SANDWORM appears. Console messages, page exceptions, DOM
state, character speed and position, spice count and perf stats
print as JSON at the end. Exit 0 means the ride gate was reached.
Exit 1 means title or fallback was captured and the ride gate was
not. Exit 2 means the harness itself failed.

VM quirks the harness handles, each found by running it:

1. Chrome exits code 13 with "Hatch WebGL domain policy is required
   for browser startup" unless the image policy file and its sha256
   are passed as --hatch-webgl-allowed-domains-file and
   --hatch-webgl-allowed-domains-sha256. The harness adds both when
   the policy file exists on the machine.
2. Chrome blocks loopback navigation from about:blank with
   ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS, landing on
   chrome-error://chromewebdata/. Transport auto tries the preview
   URL first, then switches to CDP Fetch interception serving the
   same dist files on the preview origin. Force a route with
   --transport http, --transport intercept or --transport file.
3. The main bundle is held during the title capture, so a fast
   adapter failure cannot replace the boot screen before the shot.
   The title shot waits 2.2s for the boot fade-in to settle.

Flag sweeps for adapter hunting: SHOT_DROP_FLAGS=a,b drops flags,
SHOT_CHROME_FLAGS appends flags.

## Adapter status on this VM: failed, exact evidence

navigator.gpu exists on the game origin and window.isSecureContext
is true. Every requestAdapter variant returned null: default,
high-performance, low-power and forceFallbackAdapter.

Console errors captured by the harness, verbatim:

- `BJS - [10:13:47]: A fatal error occurred during WebGPU creation/initialization.`
- `Could not retrieve a WebGPU adapter (adapter is null or undefined).`

The game named the failing stage on screen: "WebGPU could not start
on this device. It stopped at this stage: starting WebGPU."

Flags tried across runs: --enable-unsafe-webgpu,
--use-angle=vulkan, --use-angle=swiftshader-webgl,
--enable-features=Vulkan,AllowSwiftShaderFallback,
--disable-vulkan-surface, --enable-unsafe-swiftshader,
--ozone-platform=headless, --in-process-gpu, --disable-gpu-sandbox,
--use-vulkan=swiftshader, --allow-file-access-from-files,
--no-sandbox, plus --enable-webgpu-developer-features,
--disable-gpu-watchdog and --use-cmd-decoder=passthrough in sweeps,
and dropping each GPU flag in turn. Adapter stayed null in every
combination that completed. chrome://gpu is blocked by organisation
policy on this VM, captured in screenshots/27-gate-gpu.png, so no
deeper GPU status page is available here.

Conclusion: POV ride, ability and breach shots still need Anthony
desktop Chrome, or any machine where requestAdapter returns an
adapter. Run `npm run build && node scripts/screenshot.mjs` there
and the same harness captures all four gates. Visual QA of the 3D
scene has not passed on this VM. Code inspection was never used as
a substitute.

## Screenshots viewed and visual bugs actually seen

screenshots/27-gate-title.png (1600 by 900, viewed):
- Eyebrow, SANDWORM wordmark, tagline, quality picker with Medium
  selected in spice orange, controls card. Layout reads clean.
- Bug: the boot progress bar looks like a full plain rule at the
  "Summoning the worm" phase. Fill and track have no visible
  contrast, so progress reads as already complete.
- Bug, minor: the controls card bottom edge sits close to the
  viewport bottom and crosses the dune arc line. Tight at 900px
  height, still fully visible.
- Early captures during harness work showed the wordmark dim and
  the tagline, quality and controls missing. That was the fade-in
  mid flight. The settled shot above is the fair judgement.

screenshots/27-gate-fallback.png (viewed):
- Plain instructions, stage name, Low quality button. Readable.
- Bug: no SANDWORM wordmark or eyebrow on the fallback screen,
  though index.html carries a nogpu-eyebrow. The fail path appears
  to replace it.
- Bug, minor: content sits low with the top half of the screen
  empty. The column reads left of centre at 1600px wide.

screenshots/27-gate-gpu.png (viewed): Chrome policy block page,
"This page is blocked". Evidence only.

No ride, ability or breach PNG exists from this VM. The harness
writes 27-gate-ride.png, 27-gate-ability.png and
27-gate-breach.png on a machine with a working adapter.

## Requests for CEO

1. Run the harness once on a desktop Chrome with WebGPU and file
   the ride, ability and breach PNGs under screenshots/. Gate 5
   and gate 6 stay open until then.
2. Boot bar fill contrast and the missing fallback eyebrow belong
   to employees 17 and 20. Fixes requested, files untouched here.
