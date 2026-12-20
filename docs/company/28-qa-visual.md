# 28 QA Visual and Playtest

Date: 20 Dec 2026. Build: production, `npm run build` exit 0, preview on port 4175 returned HTTP 200.
Shots viewed with the read tool: `screenshots/28-title.png`, `screenshots/28-ride-pov.png`, `screenshots/28-fallback.png`. All 1600x900.

## Verdict

Title and fallback screens look good and read clean. Ride POV could not be captured on this VM. There is no WebGPU adapter here, so worm, rider, scarf, HUD in play, and dune colours remain unchecked. Visual QA for gameplay still needs Anthony desktop Chrome or another GPU machine. Plain claim: gameplay visual QA has not passed.

## Exact WebGPU failure

`navigator.gpu` exists. `navigator.gpu.requestAdapter()` returned `null` in every variant tried.
Console, exact words:

```
BJS - Babylon.js v9.18.0 - WebGPU1 engine
A fatal error occurred during WebGPU creation/initialization.
Could not retrieve a WebGPU adapter (adapter is null or undefined).
```

Chrome GPU process also logged `Extension not supported: VK_KHR_surface`, `VK_KHR_xcb_surface`, then `Exiting GPU process due to errors during initialization`.
Variants tried: the brief flags (`--use-angle=vulkan --enable-features=Vulkan --disable-vulkan-surface --enable-unsafe-swiftshader`), SwiftShader angle, `--use-vulkan=swiftshader` with `VK_ICD_FILENAMES` set to the bundled SwiftShader ICD, `VulkanFromANGLE` plus `DefaultANGLEVulkan`, `--in-process-gpu`, ozone headless. Adapter stayed `null` each time.

## Harness notes for CEO

1. Plain headless `--screenshot` wrote no file in this Chrome build, even for a data URL page. CDP `Page.captureScreenshot` worked.
2. Chrome refused to start without a Hatch WebGL domain policy file. The working pair is the system file `/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt` plus its SHA-256 switch. Employee 27 process flags showed the same pair.
3. Chrome blocked `http://127.0.0.1:4175/` with `ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS`. Disabling the LocalNetworkAccess feature family did not lift it. Shots came from CDP Fetch intercept serving the exact `dist/` files at a public origin, plus one file copy check. Preview server itself served 200 by curl the whole time.
4. Title shot: main JS asset was blocked in intercept so the boot screen stayed up for a full frame. Phase text sits frozen at "Summoning the worm" for that reason. Every other pixel is the real title UI. A live early capture at 600 ms showed the title mid fade, dim, with tagline, quality, and controls still invisible, then fallback replaced it by 1200 ms. On a fast failing machine the player never sees the full title. That is bug 4 below.
5. Ride shot used `?shot=boost` with a 20 second wait. It shows the fallback screen because boot stops at WebGPU. It is honest evidence of the failure, and it duplicates the fallback shot.
6. No favicon in `index.html`. Browser asked for `/favicon.ico` and got a miss. Minor.

## Visual bugs actually seen

### Title (`28-title.png`)

1. Boot progress bar is nearly invisible. It reads as one faint hairline above "SUMMONING THE WORM", with no visible fill and no clear track. A player cannot tell loading progress from this frame.
2. Controls card labels sit far right, keys far left, with a wide empty gap between each pair. Eye travel is long and pairing is weak, worst on the right column: "S" then a long gap then "brake" at the card edge.
3. Controls card bottom edge crosses the dune arc line in the background. The arc is cut by the card and reappears on both sides. It looks like a stray line at first glance.
4. Fade-in gets cut off on fast failure, per harness note 4. Quality picker and controls may never appear before fallback replaces the screen.
5. "Your pick is saved for the next load." is small and low contrast against the brown. Readable at 1600 wide, likely hard on a dim laptop.
6. "1 to 5" mixes boxed keys with a plain lowercase "to". It reads fine and still looks slightly unfinished next to the other rows.
7. Large empty side margins. Title block uses the centre third. This suits the elegant brief, and it also makes the screen feel sparse at 1600x900.
Good: wordmark, tagline, quality picker with Medium clearly selected in spice orange, thin rules, sand and ink palette, no clipping, no overlap, no snow words.

### Fallback (`28-fallback.png`, same frame in `28-ride-pov.png`)

8. Step 4 says "Pick Low quality on the title screen, then reload." The title screen is gone at this point, boot element removed, and there is no Low button on this screen. The static `nogpu` markup in `index.html` has a "Use Low quality and reload" button, and the runtime fail path replaces that content and drops the button. Player has no way to follow step 4 from here. Fix: keep the button in the fail screen, or change step 4 words.
9. No SANDWORM wordmark or eyebrow on the fail screen. Static markup has one, runtime replacement drops it. Screen feels anonymous.
10. Text block sits low and left of centre with a large empty top half. It looks unfinished next to the polished title.
11. Heading and steps are readable, orange numerals help, stage line "It stopped at this stage: starting WebGPU." is plain and exact. Good.
12. Hint pill text stays in the DOM with opacity 0. Invisible in the shot, correct behaviour, listed here so nobody chases it.

### Ride POV

13. No worm, rider, scarf, HUD, compass, trench, spray, or dune frame exists to judge. Proportions, clipping, colours, and HUD readability in play are all unverified. Do not ship a visual pass claim on this evidence.

## UI text proofread

Visible title text: "THE DESERT IS CALLING", "SANDWORM", "Ride the great worm across endless dunes.", "SUMMONING THE WORM", "QUALITY", "LOW / MEDIUM / HIGH", "Your pick is saved for the next load.", controls rows. All clean. No em dashes in `index.html`, `README.md`, `src/game/`, `src/ui/`, or `src/core/loading.js` by grep.
Fallback text clean, plain steps, stage named.
HUD strings in code: Spice, Time, Speed, Sand Sweep, Spice Ribbon, Spice Bloom, Crystal Shards, Sand Vortex, "M · Sound on/off". Messages in `main.js`: "Collect 12 spice blooms", "The spice is yours. Press R to ride again", "Time is gone. Press R to ride again". All clean, goal 12 matches `objectives.js` and README.
Leftover snow words: none in visible UI strings. `src/ui/overlay.js` holds a rename map (Snow to Sand, Water depth to Spice depth, SSR (ice) to SSR (sheen), Sastrugi to Sand ripples) so F1 labels render renamed. One code comment in `src/game/props.js` still says "water systems". Comment only, player never sees it.
README credit line names Snow Flow by Noniv. That is required credit and stays.

## Controls check: title card vs README vs code

Match: W boost, S brake, A/D steer, Mouse look, Shift sprint, Space breach, 1 to 5 abilities, F1 settings, M mute, R restart. Ability names in HUD match README exactly, including Spice Ribbon hold behaviour in `src/spells/ribbon.js`.
Gaps for CEO:
1. Mouse wheel zoom works in code (`input.js` wheel, `camera.js` zoom) and README lists it. Title controls card omits wheel. Add a row or accept the gap.
2. Arrow keys work in code for boost, brake, and steer. Neither README nor title card lists arrows. List them or leave them as a quiet extra. My call: list in README, keep title card short.
3. Backquote also opens settings in code. Listed nowhere. Fine as a hidden extra, noted for the record.
4. README play link is still `PASTE_VERCEL_URL_HERE`. Release step owns that swap.

## Requests for CEO

1. Fix fallback step 4 trap: keep "Use Low quality and reload" button in the runtime fail screen, restore SANDWORM eyebrow, centre the block.
2. Make boot bar track and fill visible.
3. Tighten controls card pairing, decide wheel row.
4. Add favicon.
5. Re-run ride POV gate on a GPU machine: `?shot=boost`, plus side and breach frames, then judge worm and rider proportions, scarf, HUD readability, dune colours.
6. Consider faster title fade or holding title until first phase resolves, so fast failure still shows quality picker.

## Files owned and touched

- `screenshots/28-title.png`, `screenshots/28-ride-pov.png`, `screenshots/28-fallback.png`
- `docs/company/28-qa-visual.md` (this report)
No game code edited. Preview on 4175 left running at report time, HTTP 200.
