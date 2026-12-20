# Sandworm Progress Log

CEO: agent 31. Updated Dec 20, 2026.

## Roster audit (all 30 employees)

| # | Employee | Status | Evidence |
|---|----------|--------|----------|
| 1 | Terrain Architect | Done, integrated | docs/company/01-terrain.md |
| 2 | Sand Shader Artist | Done, integrated | docs/company/02-sand-shader.md |
| 3 | Deformation Engineer | Done, integrated | docs/company/03-deformation.md |
| 4 | Sky and Atmosphere | Done, integrated | docs/company/04-sky.md |
| 5 | Post-Processing | Done, integrated | docs/company/05-post.md |
| 6 | Sandworm Geometry | Done, shaders registered by CEO | docs/company/06-worm-geometry.md |
| 7 | Sandworm Animation | Done, wired in main.js | docs/company/07-worm-animation.md |
| 8 | Rider Character | Done, integrated | docs/company/08-rider.md |
| 9 | Scarf Cloth Physics | Done, integrated | docs/company/09-scarf.md |
| 10 | Controls and Camera | Done, integrated | docs/company/10-controls-camera.md |
| 11 | Worm Physics and Movement | Done, integrated | docs/company/11-movement.md |
| 12 | Sand Particles | Done, integrated | docs/company/12-particles.md |
| 13 | Trench Wake | Done, integrated | docs/company/13-wake.md |
| 14 | Abilities I | Done, integrated | docs/company/14-abilities1.md |
| 15 | Abilities II | Done, integrated | docs/company/15-abilities2.md |
| 16 | Procedural Audio | Done, wired in main.js | docs/company/16-audio.md |
| 17 | Title Screen UI | Done, integrated | docs/company/17-title-ui.md |
| 18 | HUD | Done, wired in main.js | docs/company/18-hud.md |
| 19 | Settings Overlay | Done, preset buttons fixed by CEO | docs/company/19-overlay.md |
| 20 | Loading and Fallback | Done, integrated | docs/company/20-loading.md |
| 21 | Game Loop and Objectives | Done, wired in main.js | docs/company/21-objectives.md |
| 22 | World Props | Done, wired in main.js | docs/company/22-props.md |
| 23 | Tripo 3D Models | Done, 2 GLBs generated, held local | docs/company/23-tripo.md |
| 24 | Minimap and Compass | Done, wired in main.js | docs/company/24-compass.md |
| 25 | Mobile and Touch | Done, wired in main.js | docs/company/25-touch.md |
| 26 | Performance Engineer | Done, presets wired at boot | docs/company/26-performance.md |
| 27 | QA Build and Screenshot Harness | Done, harness built, adapter null on VM | docs/company/27-qa-build.md |
| 28 | QA Visual and Playtest | Done, title and fallback viewed, bugs fixed by CEO | docs/company/28-qa-visual.md |
| 29 | README and Licence | Done | docs/company/29-readme.md |
| 30 | Release Engineer | Done prep, CEO pushes | docs/company/30-release.md |

Nobody idle. Nobody duplicating: file ownership held all wave, zero merge conflicts at integration.

## CEO integration done

- Worm shaders registered, wormDepth and wormPrepass vertex shaders added, worm casts and receives shadows, depth prepass registered.
- Rider lifted onto worm back every frame, grounded and through breach arcs.
- Quality preset applied at boot from title screen pick, default Medium.
- Objectives, props, HUD, compass, audio, touch wired into the run loop. M mute, R restart, breach and landing sounds plus camera trauma, spice chime and messages.
- Stillsuit palette in character.js, spice orange scarf slot, sandy hood trim.
- Overlay preset buttons fixed to low, medium, high. Perf graph colour sand. Global renamed SANDWORM with SNOWFLOW alias kept.
- Boot stage labels in plain desert words, failure messages plain.
- Dev screenshot mode: ?shot=1 or ?shot=boost auto-rides for repeatable POV captures.
- vercel.json added. Screenshots and Tripo GLBs gitignored for now.
- npm run build passes. Preview server serves 200 on port 4173.

## Screenshot gates status

Anthony standing order: constant real player POV screenshots, view them, fix visual bugs, re-shoot. Written into COMPANY.md.
Blocker found by CEO: the VM Chrome at /opt/meta-chromium/chrome refuses headless startup with error "Hatch WebGL domain policy is required for browser startup". Puppeteer Chrome download timed out with empty cache. No Firefox or other renderer on the VM.
Employees 27 and 28 are attacking the harness from two angles now. If the VM truly cannot render WebGPU, POV shots need Anthony desktop Chrome on the live Vercel link, and visual QA stays honestly unpassed until then. Code inspection alone never counts as visual QA.

## Tripo outcome

Two models generated with Anthony permission, first try each, credits charge not shown in responses.
Hero sandworm GLB 0.46 MiB and desert rider GLB 0.66 MiB in public/models, preview checked by Employee 23.
Held out of v1 ship: binary files cannot ride the GitHub snapshot push, licence tier needs a Studio check, meshes need meshopt decoding plus custom WGSL to sit in this scene. Procedural worm and rider ship in v1. Tripo pair is ready for a title hero pass next.

## Ship checklist

- [x] All 30 employees delivered or working
- [x] Integration and build pass
- [x] Title and fallback screenshot gates viewed, visual bugs fixed (bar, favicon, Low button). Ride POV gates open: VM WebGPU adapter returns null, needs Anthony desktop Chrome
- [ ] GitHub snapshot push to Anthonypop/DuneSandworm main, commit read back
- [ ] Vercel live URL fetched and verified
- [ ] README play link filled with live URL
