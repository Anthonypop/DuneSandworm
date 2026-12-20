# Dune Sandworm: Company Plan

CEO: agent 31. Owner: Anthony. Reference engine: Snow Flow by Noniv, MIT licence, LICENSE kept untouched, credit in README.
Goal: click the Vercel link, ride a giant sandworm across endless dunes, collect spice, use sand abilities. Playable v1 shipped to github.com/Anthonypop/DuneSandworm main, Vercel auto-deploys.

## Architecture decisions (CEO, locked before coding)

1. Keep the Snow Flow engine. Transform theme and mechanics. No rewrite.
2. Riding is the default state. The surf physics in character/controller.js becomes worm riding: always on, faster, carving turns, breach on Space.
3. The worm is a new procedural module, src/worm/. Segmented tube body following a spine history behind the rider, ring segments, open mouth with teeth rings at the head. Animated in engine every frame.
4. The rider is the existing procedural figure, recoloured as a desert stillsuit rider, standing on the worm back. Existing Verlet cloth panels become the long flowing scarf and cloak.
5. Snow becomes sand through palette and shader colour work: warm albedo, ripple normals kept, glints become sand grain sparkle, subsurface becomes warm sand bounce.
6. The five spells become sand and spice abilities by recolour and rename. Mechanics stay.
7. New game systems live in src/game/ as separate modules. Only the CEO edits src/main.js to wire modules in. That keeps 30 people out of each other's way.
8. Quality presets Low, Medium, High. Default Medium. Boot screen names the exact failing stage in plain words. Never a blank page.
9. UI palette: sand, ink, spice orange. Elegant serif display type, thin rules, wide letter spacing. No generic dashboard look. No em dashes in any UI text, README, or report. No "not X but Y" phrasing.
10. Tripo: at most 2 generations, only if a static GLB clearly improves the game and integrates cleanly. The rideable worm and rider stay procedural because they must undulate, breach, and flow.

## Waves

- Wave A, employees 1 to 10: world, worm, rider, scarf, controls.
- Wave B, employees 11 to 20: movement, particles, wake, abilities, audio, UI, HUD, settings, loading.
- Wave C, employees 21 to 30: game loop, props, Tripo, minimap, touch, performance, QA, README, release.
- Anyone who finishes early takes a polish task from the backlog at the bottom. Nobody idles.
- CEO integrates after each wave, resolves conflicts, runs the build, and logs results in PROGRESS.md.

## The 30 employees

Each employee: mission, files owned (edit only these), deliverable, acceptance test. Every employee also writes a short report to docs/company/NN-name.md with what changed and how it was checked.

1. Terrain Architect. Mission: bigger transverse dunes, slip faces, rock outcrops feel. Owns: src/terrain/heightfield.js, src/shaders/heightBake.fragment.wgsl, src/shaders/lib/ridge.wgsl. Deliverable: tuned dune scale and ridge shaping for a desert. Test: heightAt still matches the drawn surface, build passes.
2. Sand Shader Artist. Mission: snow shading becomes sand. Owns: src/shaders/snow.fragment.wgsl, src/shaders/lib/shading.wgsl. Deliverable: warm sand albedo, ripple detail, grain glints, warm bounce, spice-orange tint in compressed trench. Test: no blue snow tint remains in the terrain fragment path, build passes.
3. Deformation Engineer. Mission: deep trench and berms behind the worm, sand slump and refill. Owns: src/terrain/deformation.js, src/shaders/deformSim.fragment.wgsl, src/character/snowContact.js. Deliverable: wider, deeper worm trench stamps, faster berm slump. Test: brush API unchanged for callers, build passes.
4. Sky and Atmosphere. Mission: desert sun, dust haze, warm horizon. Owns: src/render/sky.js, src/shaders/sky.fragment.wgsl, src/shaders/skyBake.fragment.wgsl, src/shaders/lib/atmosphere.wgsl. Deliverable: golden desert sky, dustier aerial perspective. Test: sky solve still runs, build passes.
5. Post-Processing. Mission: warm grade, spice bloom, filmic finish. Owns: src/post/postChain.js, src/shaders/post/tonemap.fragment.wgsl, src/shaders/post/bloomDown.fragment.wgsl. Deliverable: warm AgX defaults wired through settings where possible. Test: post chain constructs, build passes.
6. Sandworm Geometry. Mission: procedural segmented worm body, ring segments, mouth with teeth rings. Owns: new src/worm/wormGeometry.js, new src/shaders/worm.vertex.wgsl, new src/shaders/worm.fragment.wgsl, plus shader registration lines requested from CEO in report (CEO edits registry). Deliverable: geometry builder plus WGSL for a ringed desert worm hide. Test: module imports cleanly in node syntax check, vertex counts sane.
7. Sandworm Animation. Mission: undulation, breaching arcs, head steering, spine follows rider path. Owns: new src/worm/worm.js. Deliverable: Sandworm class with update(dt, controller, terrain), spine history, breach state, mesh upload per frame with preallocated buffers. Test: class API documented in report, syntax check passes, no per-frame allocation in update.
8. Rider Character. Mission: stillsuit style desert rider, maker hooks look, palette. Owns: src/character/build.js, src/character/figure.js, src/shaders/char.fragment.wgsl. Deliverable: dark stillsuit palette, hood, spice-orange accents, surf stance reads as standing on a worm. Test: figure builds, build passes.
9. Scarf Cloth Physics. Mission: long flowing scarf from existing Verlet cloth, wind and speed response. Owns: src/character/cloth.js, src/shaders/cloth.vertex.wgsl. Deliverable: longer scarf panel, stronger streaming at speed, stable solver. Test: cloth solve stable at 60fps step, build passes.
10. Controls and Camera. Mission: steer the worm, orbit camera, zoom, speed FOV, breach shake. Owns: src/core/input.js, src/core/camera.js. Deliverable: Space breach key, M mute key, R restart key in input state, camera tuned for a huge worm (longer arm, higher target). Test: input struct documented, build passes.
11. Worm Physics and Movement. Mission: acceleration, carving, slope speed, breach jump, landing. Owns: src/character/controller.js. Deliverable: always riding, W boost, S brake, Shift sprint boost, Space breach with airborne arc and landing flag for spray and shake, top speed feels huge. Test: controller API kept (position, velocity, facing, speed, speed01, lean, carve, streak01, surf), build passes.
12. Sand Particles. Mission: spray curtain, ballistic grains, dust trail. Owns: src/vfx/particles.js, src/shaders/spray.vertex.wgsl, src/shaders/spray.fragment.wgsl. Deliverable: sand coloured spray, denser plume at speed. Test: particle pool API unchanged, build passes.
13. Trench Wake. Mission: surf wake becomes sand trench walls behind the worm. Owns: src/vfx/surfWake.js, src/shaders/wake.vertex.wgsl, src/shaders/wake.fragment.wgsl, src/shaders/lib/wake.wgsl. Deliverable: wider, sand coloured trench walls, slower collapse. Test: wake API unchanged, build passes.
14. Abilities I. Mission: spells 1 and 2 become Sand Sweep and Spice Ribbon. Owns: src/spells/sweep.js, src/spells/ribbon.js. Deliverable: sand and spice colours, names in code comments and exported labels if present. Test: spell system still constructs, build passes.
15. Abilities II. Mission: spells 3 to 5 become Spice Bloom, Crystal Shards, Sand Vortex. Owns: src/spells/bloom.js, src/spells/crystallize.js, src/spells/crystals.js, src/spells/vortex.js, src/shaders/water.fragment.wgsl, src/shaders/crystal.fragment.wgsl, src/shaders/lib/water.wgsl. Deliverable: water and ice recoloured to sand, spice, amber crystal. Test: build passes, no blue water look remains.
16. Procedural Audio. Mission: WebAudio wind, worm rumble, breach whoosh, spice chime, mute toggle. Owns: new src/game/audio.js. Deliverable: GameAudio class, starts on first user gesture, update(speed01, dt), breach(), chime(), setMuted(). No audio files. Test: syntax check, guarded when AudioContext is missing.
17. Title Screen UI. Mission: Dune aesthetic boot and title screen. Owns: index.html. Deliverable: SANDWORM title, tagline, click to ride prompt, controls card, quality picker (Low, Medium, High buttons storing choice in localStorage key sandworm-quality and window.__SANDWORM_QUALITY), boot bar and phase kept with same element ids, nogpu screen kept and improved with plain instructions. Test: ids boot, boot-bar, boot-phase, nogpu, hint, view all still exist.
18. HUD. Mission: speed, spice count, timer, ability list, minimal desert style. Owns: new src/game/hud.js. Deliverable: Hud class creating its own DOM, update(state), showMessage(text), serif and thin rules, pointer-events none. Test: syntax check, no external assets.
19. Settings and Perf Overlay. Mission: reskin F1 overlay to desert palette, label groups for sand and abilities. Owns: src/ui/overlay.js. Deliverable: warm palette, renamed labels where safe. Test: overlay still toggles and updates, build passes.
20. Loading and Fallback. Mission: staged boot, named stage errors, plain WebGPU help. Owns: src/core/loading.js. Deliverable: fail(message) shows stage name plus plain next steps, phase labels pass through, done() reveals click to ride hint. Test: loading API kept (phase, fail, done, nextFrame), syntax check.
21. Game Loop and Objectives. Mission: spice blooms to collect, score, timer, win and restart. Owns: new src/game/objectives.js. Deliverable: Objectives class, glowing spice markers placed ahead of the rider using simple Babylon meshes with emissive material, collect radius check, score and timeLeft, respawn ahead, restart(). CEO wires it. Test: syntax check, API documented.
22. World Props. Mission: procedural rocks, dead trees, marker stones, spice patches. Owns: new src/game/props.js. Deliverable: Props class scattering instanced or merged low poly props around the rider, recycling as the rider moves, sand and rock palette. Test: syntax check, bounded prop count.
23. Tripo 3D Models. Mission: evaluate Tripo for at most 2 GLBs, integrate only if clean. Owns: docs/company/23-tripo.md and, only if CEO approved in advance, public/models/. Deliverable: read the Tripo connector doc, check account with a read call, decide with reasons. Default ship decision: procedural worm and rider, Tripo only for a title hero or props if clearly better and small. Test: report states credits risk, licence note, and final call. No generation without CEO sign-off in the task brief.
24. Minimap and Compass. Mission: compass strip showing spice direction. Owns: new src/game/compass.js. Deliverable: Compass class, canvas or DOM strip, update(facing, targetBearing), desert styling. Test: syntax check.
25. Mobile and Touch Check. Mission: touch steer if feasible, else clear desktop notice. Owns: new src/game/touch.js. Deliverable: TouchControls adding on-screen steer, boost, breach buttons that write into the shared input state, shown only on touch devices, plus a desktop-first note in the report. Test: syntax check, desktop unaffected.
26. Performance Engineer. Mission: quality presets, default Medium, frame budget. Owns: src/core/settings.js. Deliverable: preset values for low, medium, high (resolutionScale, deformResolution, post toggles, exposure and warm defaults), applyPreset(name) export, sand themed labels in SCHEMA. Test: settings exports kept (S, SCHEMA, onChange), build passes.
27. QA Build. Mission: install, build, preview, console sweep. Owns: docs/company/27-qa-build.md plus fixes only in files CEO assigns after integration. Deliverable: build log summary, bundle size, preview serves index, list of warnings. Test: npm run build exit code reported honestly.
28. QA Visual and Playtest. Mission: boot and fallback screens, UI text, controls accuracy. Owns: docs/company/28-qa-visual.md. Deliverable: screenshot or DOM check of boot screen and nogpu screen, text proofread, controls list matches code. Test: report with evidence paths.
29. README and Licence. Mission: README with controls, credits, run instructions. Owns: README.md, package.json name and description only. Deliverable: SANDWORM README, credit to Noniv and Snow Flow MIT, Anthony as creator, fan-made non-commercial note, no copied Dune logos or assets, controls match the game. LICENSE untouched. Test: README renders, no em dashes.
30. Release Engineer. Mission: push to GitHub, read back, check Vercel. Owns: docs/company/30-release.md, vercel.json if needed. Deliverable: snapshot push to Anthonypop/DuneSandworm main following the connector snapshot guide, commit read back, Vercel URL fetched and status reported. Test: commit hash and live URL in report.

## Polish backlog (early finishers)

- Proofread all UI text for em dashes and snow words.
- Grep for leftover snow, ice, water labels in UI-facing strings.
- Check every new module for per-frame allocation.
- Test quality preset switching logic by reading settings wiring.
- Write controls card text variants, short and plain.
- Audit bundle size and suggest cuts.

## Rules for everyone

- Edit only files you own. Need a change elsewhere: write it in your report, CEO does it.
- Keep public APIs stable. Other systems read them every frame.
- No em dashes anywhere. No "not X but Y" phrasing. Short plain words.
- Syntax check your files: node --check on each JS file you touched.
- Report to docs/company/NN-name.md: what changed, files touched, checks run, risks, requests for CEO.

## Screenshot gates (Anthony standing order, Dec 20 2026)

Test constantly with real player POV screenshots. Never build blindly on code inspection alone.
Gates: 1 baseline Snow Flow POV, 2 sand conversion POV, 3 worm plus rider plus scarf behind and side POV, 4 title and HUD, 5 ability plus breach, 6 pre-ship production build POV set.
At every gate: save PNGs under screenshots/ with stage names, view each image, list visual bugs actually seen, fix, re-shoot. A gate passes when the screenshot looks right.
Employees 27 and 28 own the screenshot harness. Every visual feature acceptance test includes a POV screenshot.
Method: headless Chromium against Vite preview with WebGPU flags and scripted input, true player POV. Dev screenshot mode via URL params stays out of the player UI.
If the VM has no WebGPU adapter after trying flags: screenshot boot and fallback screens, record the exact adapter error in PROGRESS.md, and say POV render shots still need Anthony desktop Chrome. Never claim visual QA passed on code inspection alone.
