# Snow Flow Notes: what the company learned

Source: Noniv/snowflow_demo, MIT licence, exact copy pushed as Step 1 commit 25e6800. Step 1 screenshot gate passed in Anthony Chrome Dec 20 2026: snow terrain, shadows, peaks, hooded character, W downhill with track, camera follows. Green base proven.

## System map
- Terrain: nested-ring clipmap, one draw, heightfield baked to 4096 RG float texture, CPU mirror for grounding. Deformation: two 2048 RGBA16F ping-pong targets, 80 m window, toroidal addressing, brush API.
- Sky: Nishita integral baked to equirect LUT plus SH irradiance. Skybox, ambient, reflections, aerial inscatter all read the one LUT.
- Character: 18-bone procedural skeleton, IK feet planted once, Verlet cloth panels, one data texture for bones plus cloth.
- Wake and spells: swept meshes along spines in vertex shader. Five spells share one water body, eight strands, four pooled lights.
- Post: depth prepass, TAA, bloom, shafts, DoF, SSR on ice, AgX/ACES tonemap, sharpen, grain, vignette.
- Boot: staged loading, warmUp with whenReady gates every material and pipeline behind the loading screen.

## Load-bearing values, frozen until their own step
- Sun azimuth 118, elevation 13.0, intensity 4.2. Exposure 0.105. Tonemap curve tuned to these.
- Sky LUT and SH formats, ground bounce albedo input to bake.
- Deformation buffer format, coverage, channel meanings: depression, displaced mass, compression, ice.
- Uniform names and layouts in every WGSL file must match JS uniform lists and onApply setters.
- Cloth texture rows and panel slots. Wake spine constants derive texture and lattice sizes.
- Boot DOM ids: view, boot, boot-bar, boot-phase, hint, nogpu.
- dt rules: never feed dt 0 into damp or division. Clamp and damp pass NaN through forever.

## What happened: the black scene, ranked root causes
1. NaN camera roll. Our title gate fed dt 0 into the controller every title frame. Acceleration divided by h equals 0, lean and carve became NaN, camera roll inherited NaN, view matrix went NaN, every vertex projected to NaN. HUD is DOM, so HUD stayed live over a black canvas. Shot mode bypassed the gate, which hid it from QA. Evidence: broken main.js gameDt line, controller acceleration lines, camera roll lines, r3-08 audit with isolated reproduction.
2. Reserved WGSL word. Our sand shader declared a variable named patch. Patch is reserved in WGSL, so the terrain material failed compile and warmUp rejected. Renamed patchMask in the debug round. The original code even warns about this trap in lib/terrain.wgsl.
3. Stock materials with no warm-up. Objectives and props used Babylon StandardMaterial in a scene with zero stock lights and no whenReady gate, first compiling inside render frames. Risky pattern, replaced by custom WGSL rule for new systems.
4. Auto-start. Original code runs the render loop before loading done and click only takes pointer lock. Our HUD timer ran before click because we copied that flow and added a timer. Needs an explicit started flag in main.js at the game-loop step, with dt guard.
Cleared by audit: sky bake maths, post uniform wiring, settings defaults, terrain albedo values, camera geometry, title DOM layering. Each cleared with file and value evidence in r3 and r5 notes.

## Safe diff rules
- One system at a time. Own commit, own push, own screenshot gate. Revert to last green on any break.
- Palette steps change numeric literals only. Zero new identifiers, zero logic change.
- Reread the original file line by line before every diff. Cite the note section.
- Reserved WGSL words banned as identifiers: patch, filter, pass, sample, type, match, move, final, common, varying outside Babylon dialect.
- Every new material gets warmUp whenReady. Every new uniform gets JS list entry plus setter.
- Never claim playable from build success or HUD. Player POV screenshot decides.
- Anthony Windows browser is for screenshot gates only.

## Step log
- Step 1 exact copy: commit 25e6800, gate PASSED.
- Step 2 palette only: sand albedo, warm tints, desert sky bounce and ridge colours, thinner cirrus. Sun, exposure, logic frozen. Gate pending parent screenshot.
