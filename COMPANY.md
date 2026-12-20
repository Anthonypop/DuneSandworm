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

## Round 2: Max Shaders (Anthony order, Dec 20 18:20 HKT)

V1 shipped first: commit a7495f65058de4a4d6077c0761d9f3d1ac6a8f45 on Anthonypop/DuneSandworm main, read back and confirmed. Vercel check in progress.
Then all 30 employees return for a max shaders pass. Every employee has a shader or visual mission, owned files, a deliverable, and an acceptance test. Early finishers take QA and polish tasks. CEO integrates, re-runs screenshot gates, builds, pushes v2, verifies Vercel serves the new build.

Performance guard for everyone: Medium preset stays playable on a mid GPU. Expensive features scale with quality settings or stay cheap by construction (few extra texture fetches, no new full-screen passes unless the CEO approves). The VM has no WebGPU adapter, so frame cost claims stay honest estimates. Ride POV screenshots still need Anthony desktop Chrome; title and fallback gates run here.

1. Terrain Architect. Mission: slip-face geometry shading, sharper crest lines, mesa strata feel. Owns: src/terrain/heightfield.js, src/shaders/heightBake.fragment.wgsl, src/shaders/lib/ridge.wgsl. Test: heightAt matches drawn surface, build passes, report in docs/company/r2-01-terrain.md.
2. Sand Shader Artist. Mission: richer ripple normals, grain glints at grazing angles, spice fleck sparkle in trench. Owns: src/shaders/snow.fragment.wgsl. Test: WGSL compiles in build, no blue tint, report r2-02.
3. Shading Library. Mission: warm subsurface back-scatter, wrapped diffuse tuning, fresnel sand rim. Owns: src/shaders/lib/shading.wgsl, src/shaders/lib/terrain.wgsl. Test: shared include API stable, build passes, report r2-03.
4. Sky and Atmosphere. Mission: dust haze gradient, sun disc glow, light shafts through dust. Owns: src/render/sky.js, src/shaders/sky.fragment.wgsl, src/shaders/skyBake.fragment.wgsl, src/shaders/lib/atmosphere.wgsl, src/shaders/post/shafts.fragment.wgsl. Test: sky solve runs, build passes, report r2-04.
5. Post-Processing. Mission: filmic grade polish, bloom threshold for spice glow, vignette and grain balance, breach speed chromatic edge if cheap. Owns: src/post/postChain.js, src/shaders/post/tonemap.fragment.wgsl, src/shaders/post/bloomDown.fragment.wgsl, src/shaders/post/bloomBlur.fragment.wgsl. Test: post chain constructs, build passes, report r2-05.
6. Sandworm Skin. Mission: ring segment shading, dust coating, sun fresnel rim, mouth wet sheen, teeth translucency. Owns: src/shaders/worm.fragment.wgsl. Test: build passes, uniform interface stable, report r2-06.
7. Sandworm Body. Mission: segment relief in vertex stage, breathing scale, mouth interior darkening data. Owns: src/shaders/worm.vertex.wgsl, src/worm/wormGeometry.js. Test: geometry API stable, syntax check, report r2-07.
8. Rider Character. Mission: stillsuit weave detail, panel contrast, spice accent glow trim. Owns: src/shaders/char.fragment.wgsl, src/character/figure.js. Test: build passes, report r2-08.
9. Scarf and Cloth. Mission: scarf translucency backlit by sun, cloth weave, hood trim. Owns: src/shaders/cloth.vertex.wgsl, src/shaders/fur.fragment.wgsl, src/character/cloth.js. Test: cloth stable, build passes, report r2-09.
10. Controls and Camera. Mission: speed FOV curve, breach camera feel, look smoothing. Owns: src/core/input.js, src/core/camera.js. Test: input API stable, report r2-10.
11. Worm Movement. Mission: breach arc feel, landing weight, carve lean data for shaders. Owns: src/character/controller.js. Test: controller API stable, report r2-11.
12. Sand Particles. Mission: lit spray grains, sun through spray curtain, airborne dust motes. Owns: src/vfx/particles.js, src/shaders/spray.vertex.wgsl, src/shaders/spray.fragment.wgsl. Test: pool API stable, build passes, report r2-12.
13. Trench Wake. Mission: trench wall shading, spice flecks in trench floor, berm crest highlight. Owns: src/vfx/surfWake.js, src/shaders/wake.vertex.wgsl, src/shaders/wake.fragment.wgsl, src/shaders/lib/wake.wgsl. Test: wake API stable, build passes, report r2-13.
14. Abilities I. Mission: Sand Sweep and Spice Ribbon shader identity, spice glow ribbon. Owns: src/spells/sweep.js, src/spells/ribbon.js, src/shaders/water.fragment.wgsl, src/shaders/lib/water.wgsl. Test: build passes, report r2-14.
15. Abilities II. Mission: Spice Bloom eruption glow, amber crystal refraction, vortex dust. Owns: src/spells/bloom.js, src/spells/crystallize.js, src/spells/crystals.js, src/spells/vortex.js, src/shaders/crystal.fragment.wgsl, src/shaders/lib/crystal.wgsl. Test: build passes, report r2-15.
16. Procedural Audio. Mission: wind and rumble track visual speed and breach state, spice chime polish. Owns: src/game/audio.js. Test: syntax check, guarded AudioContext, report r2-16.
17. Title Screen UI. Mission: animated sand gradient backdrop, stronger Dune type, quality picker polish. Owns: index.html. Test: boot element ids intact, screenshot gate, report r2-17.
18. HUD. Mission: spice counter glow pulse on collect, timer urgency colour, ability flash. Owns: src/game/hud.js. Test: syntax check, report r2-18.
19. Settings Overlay. Mission: shader sliders labelled in desert words, preset buttons clear. Owns: src/ui/overlay.js. Test: overlay toggles, build passes, report r2-19.
20. Loading and Fallback. Mission: boot screen visual polish, plain stage words, Low quality path clear. Owns: src/core/loading.js. Test: loading API stable, fallback screenshot gate, report r2-20.
21. Objectives. Mission: spice bloom pulsing emissive, collect burst feel, marker readability at distance. Owns: src/game/objectives.js. Test: syntax check, API stable, report r2-21.
22. World Props. Mission: rock strata shading, spice patch glow, prop palette depth. Owns: src/game/props.js. Test: syntax check, bounded count, report r2-22.
23. Tripo Models. Mission: licence tier check from connector docs and account reads, title hero prototype decision. Owns: docs/company/r2-23-tripo.md only, plus prototype notes. No new generations. Test: report gives clear ship or hold call with reasons.
24. Compass. Mission: spice marker glow, heading readability. Owns: src/game/compass.js. Test: syntax check, report r2-24.
25. Touch Controls. Mission: button visual polish, desert styling, safe areas. Owns: src/game/touch.js. Test: syntax check, desktop unaffected, report r2-25.
26. Performance and Shadows. Mission: quality scaling for new shader cost, shadow cascade quality on worm self-shadow and trench walls. Owns: src/core/settings.js, src/render/shadows.js, src/shaders/lib/shadowLookup.wgsl. Test: settings exports stable, build passes, report r2-26 with honest frame cost notes.
27. QA Build and Screenshots. Mission: build, preview, screenshot harness rerun for title and fallback, bundle size. Owns: scripts/screenshot.mjs, docs/company/r2-27-qa-build.md. Test: build exit code and screenshot paths reported honestly.
28. QA Visual. Mission: view title and fallback screenshots, proofread UI text, controls accuracy. Owns: docs/company/r2-28-qa-visual.md. Test: evidence paths and bug list, fixes requested from CEO.
29. README. Mission: v2 shader notes, play link, controls match code. Owns: README.md. Test: no em dashes, credit intact, report r2-29.
30. Release. Mission: Vercel deployment verification method, changed-string check for v2, release notes draft. Owns: vercel.json, docs/company/r2-30-release.md. Test: live URL status evidence in report. CEO does the push.

Round 2 rules: same as round 1. Edit only owned files. Keep APIs stable. No em dashes. No "not X but Y" phrasing. node --check every JS file touched. Report to docs/company/r2-NN-name.md. Visual work gets a POV screenshot where the VM can render it, title and fallback at minimum, ride POV flagged for Anthony desktop Chrome.

## Round 3: Black Scene Debug (Anthony order, Dec 20 18:23 HKT)

Evidence: Anthony gameplay screenshot plus parent check in his own Chrome. HUD live, timer and speed running, 3D scene uniformly near-black with faint reddish vignette, from title backdrop onward. Auto-start before click is a second bug. Max shaders pass stopped. Shader upgrades on a black frame are banned until the scene renders.

Method, Anthony words in spirit: copy Snow Flow first, study it, change its code, reread it when stuck. Pristine reference cloned at ~/workspace/snowflow-reference (commit 5450397). Every fix justified against the original file it modifies.

Debug roster, all 30 employees reassigned, nobody polishing UI while the scene is black:
1. Terrain diff audit. 2. Sand shader diff audit. 3. Shared includes semantic audit. 4. Sky and IBL bake audit. 5. Post chain uniform wiring audit. 6. Worm geometry audit. 7. Worm animation audit. 8. Character and cloth audit. 9. Scarf audit. 10. Camera math audit. 11. Controller grounding audit. 12. Particles audit. 13. Wake audit. 14. Abilities I audit. 15. Abilities II audit. 16. Audio stays out of render path, verify. 17. Index and canvas overlay audit. 18. HUD layer audit. 19. Overlay settings audit. 20. Loading and boot audit. 21. Objectives mesh audit. 22. Props mesh audit. 23. Tripo held, no render impact. 24. Compass layer audit. 25. Touch layer audit. 26. Settings presets and shadows audit. 27. Screenshot harness plus WGSL validation. 28. Visual QA of debug and safe mode screens. 29. README debug instructions. 30. Release verification of the fix push.
CEO owns main.js, the debug panel, safe mode, integration, push, and Vercel verification.

Debug tools shipped with the fix: F2 debug panel (fps, camera, rider, ground height, sun, exposure, adapter, last error on screen, system toggles), ?debug=1, and ?safe=1 forcing original Snow Flow sun, exposure and post values with worm, props and objectives hidden.
Screenshot gates: title, gameplay POV, debug overlay. Final proof is Anthony desktop Chrome or parent driving his Chrome. UI alone never counts as playable.

## Round 5 expansion: 101 agents (Anthony order, Dec 20 18:43 HKT)
CEO + original 30 + 70 new in 7 departments of 10: A Reading Academy, B Shader Lab, C Worm Division, D World and Art, E Gameplay, F QA and Screenshot, G Release and Comms. New 70 write notes/prototypes/reviews in docs/company/r5x-*.md, never edit owned files directly, propose diffs through owners or CEO. Original 30 reassigned to cross-check pairs, root-cause ranking, Step 2 palette preparation (docs/company/r5b-*.md). Step 1 screenshot gate PASSED in Anthony Chrome Dec 20 18:41-18:43 HKT: snow scene renders, W moves downhill with track, camera follows. Green base commit 25e6800. Build one system at a time with gates. No em dashes.

## Round 9: Worm only on right-click surf (Anthony order, Dec 20 19:46 HKT)
Gate evidence: worm floated overhead at spawn as flat black slab, camera clipped inside worm and scarf, scarf rigid strip. Anthony workflow change: plan, code, execute, then ONE commit only.
Plan: worm visibility tied to original surf state (input.surf RMB, controller.surfActive, eased controller.surf). Walking: worm underground, mesh hidden. Hold right click: emergence eases up, head rises ahead of rider first, emergence wave travels down body, spine top sits just under rider feet, head and mouth visible ahead. Release: emergence eases down, worm dives under sand, mesh hides at zero. No pop-in, no spawn overhead.
Fixes in same single commit: spine centre height from terrain plus top-above-ground profile so body never engulfs rider or camera; hide albedo brightened and belly ambient raised so underside reads as hide; scarf tail pin rates lowered for streaming; camera arm lengthens and lifts while surfing; R restart resets worm history, emergence, camera spring.
Execute: build, preview, node tests for emergence transitions and NaN safety, title screenshot harness. Then exactly one snapshot commit to Anthonypop/DuneSandworm main, read back, verify Vercel. Anthony right-click hold in his Chrome is the POV gate.
101 agents: CEO plus 100 employees in 10 review desks of 10 (surf state, emergence, spine, shading, shadow, scarf, camera, restart, NaN, QA), notes docs/company/r9-*.md, CEO codes and integrates.

## Round 10: Character redesign, Dune outfit, similar physics (Anthony order, Dec 21 00:40 HKT)
Workflow: plan, code, execute, then ONE commit only. Cloud testing only, never Anthony Chrome. Cloud browser has no WebGPU, render proof is Anthony own playtest screenshot.
Plan: preserve 18-bone skeleton, IK planted feet, Verlet cloth panels, scarf streaming panel, controller and surf animation exactly as systems. Redesign outfit only: fitted stillsuit with segmented panels and tubing lines, chest harness straps, maker hooks in hands, hood and sand face wrap with spice stripe, flowing scarf, gloves, forearm guards, knee pads, boots with trim cuff, belt pouches, water tube from chest to face wrap, spice-orange accents. Original design language, no copied logos or film assets.
Material slots: 0 stillsuit body, 1 desert cloak and hood outer, 2 sand face wrap and lining, 3 harness leather, 4 skin, 5 spice trim and scarf, 6 sandy hood rim wrap, 7 bronze hardware for hooks, tubes, buckles. Shader adds panel seams and tubing lines by slot from metre UVs. No new stock materials, no reserved WGSL words, NaN guards stay.
Tripo: Anthony authorised. Held round 1 GLBs at ~/workspace/DuneSandworm/public/models rider.glb and worm.glb stay held for licence and integration reasons. At most 2 new generations, one at a time, original prompts, design reference only. In-game rider stays procedural for skeleton, IK, cloth.
101 agents: CEO plus 100 employees in 10 review desks of 10 (torso suit, harness and pouches, hooks and tubes, hood and wrap, arms and gloves, legs and boots, cloth panels, shader seams, Tripo reference, QA and performance), notes docs/company/r10-*.md, CEO codes and integrates, one commit.
