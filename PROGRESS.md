# Sandworm Progress Log
Round 6, Dec 20 2026. Company: 101 agents. CEO plus 100 employees.
Step 1 exact Snow Flow copy commit 25e6800, screenshot gate PASSED in Anthony Chrome.
Step 2 sand palette commit 538e17a, screenshot gate PASSED with notes: warm golden sand, desert sky, character centre, click plus W advanced. Watch items: distant ridges and shadowed faces blue-grey teal, sky deep blue, hood tip only after W in one frame, track hard to see in that shot.
Step 2b palette trim commit cbfb94a: warm ridge, bounce, horizon and deep tints, terrain albedo held. Gate pending parent screenshot.
NaN guard commit 4ebf2bc: controller never steps with dt 0. Only dt division in tree, now clamped.
Step 3 UI reskin commit 86ed9a8: SANDWORM title, desert palette vars, boot DOM ids preserved. Gate pending.
Step 3b commit d9bf293: warm boot gradient, bar track, bar glow, hint colours. Gate pending with Step 3.
Step 4a stillsuit palette prepared locally in src/character/character.js, UNPUSHED until Step 2b and Step 3 gates pass. Four numeric lines: suit, cloak, spice trim, fur.
Headcount evidence round 6: workflow sandworm-round6-100, 100 of 100 employees completed, notes docs/company/r6-*.md. CEO integrated and pushed.
Next: parent screenshot gate for Step 2b plus Step 3, then Step 4a push, Step 5 wake, Step 6 spells, Step 7 worm slices, Step 8 riding, Step 9 spice loop, Step 10 audio, max shaders last.
Round 7, Dec 20 2026. Step 2b plus Step 3 screenshot gate PASSED in Anthony Chrome 19:01 HKT: SANDWORM title, sand dunes golden ridges, hooded character, deep footprint track, no black scene. Hint text minor watch item.
Step 4a stillsuit palette pushing now, gate pending parent screenshot.
Step 5 wake/trench recolour pushing, gate pending. Step 4a commit c0f3038.
Step 6 spells rename/recolour pushing, gate pending. Step 5 commit eb53fd1. Names: Crescent Surge, Spice Lash, Spice Blow, Spice Shards, Dust Devil.
Step 6 commit 5040c4a pushed, gate pending parent screenshot (cast 1 to 5, hint fit, amber clipping watch).
Step 4b scarf panel prepared locally in src/character/cloth.js, build passes, UNPUSHED until 4a/5/6 gate passes. One file, fifth cloth panel, spice trim slot, dt guard.
Round 7 headcount: workflow sandworm-round7-100, 100 of 100 employees completed, notes docs/company/r7-*.md covering 4b, 5, 6, 7a, 7b, 7c, 8, 9, 10, max shaders. CEO integrated steps 4a, 5, 6 and prepared 4b.
Next: parent screenshot gate on live link, then push 4b, then worm slices 7a beauty, 7b shadow, 7c prepass, riding, spice loop, audio, max shaders.
Round 8, Dec 20 2026. Steps 4a, 5, 6 screenshot gate PASSED in Anthony Chrome 19:19-19:22 HKT: dark stillsuit, burnt-orange sash, warm trench, hint exact, Surge/Blow/Shards/Devil amber with no hard clipping, no black scene. Watch: Lash barely visible in stills, spray wall unverified, Blow core nearest clipping.
Step 4b scarf streaming panel pushing now, build passes, gate pending parent screenshot (speed plus carve, tail twist/collapse watch).
Round 8 headcount: workflow sandworm-round8-100 launched, 100 employees across 4b gate, lash, worm 7a/7b/7c, riding, spice, audio, max shaders, QA.
Step 4b scarf commit eda2679 pushed, gate pending parent screenshot.
Lash check: original Ribbon is a held cast, spellSystem polls spellHeld2, tap gives tiny puff by design. Capture artefact, no code change. Hint wording candidate for later UI step: hold 2 lash.
Step 7a worm beauty pushing: parked 63 m segmented worm beside spawn, mouth, teeth, ring grooves, spine NaN guard, warmUp gate. Gate pending.
Step 7a worm beauty commit 62bbbad pushed, gate pending.
Step 7b worm shadow pushing: depth vertex reuses wormSkinPoint, 2 cascades, terrainDepth fragment. Gate pending.
Step 7b worm shadow commit 4a49a5f pushed, gate pending.
Step 7c worm prepass pushing: wormPrepass vertex, shared prepass fragment, vMask 0. Gate pending.
Step 7c worm prepass commit 71655e6 pushed, gate pending.
Step 8 riding pushing: worm head tracks ahead of rider, spine from path history, undulation, mouth opens with speed, NaN guards on every write. Gate pending.
Step 8 riding commit 55e8b0b pushed, gate pending.
Step 9 spice loop plus HUD pushing: 12 spice, 120 s, compass arrow plus distance, speed, R restart, DOM only. Gate pending.
Step 9 spice commit f18d662 pushed, gate pending.
Step 10 procedural audio pushing: wind noise, worm rumble, speed tracked, M mute, gesture start. Gate pending.
Step 10 audio commit 436508a pushed, gate pending.
Max shaders pass 1 pushing: worm sun rim, hint reads hold 2 lash. Gate pending.
Round 8 headcount: workflow sandworm-round8-100, 100 of 100 employee notes in docs/company/r8-*.md. CEO integrated and pushed steps 4b, 7a, 7b, 7c, 8, 9, 10, max shaders 1.
Next: parent screenshot gate on live link for scarf speed/carve, worm beauty/shadow/prepass, riding, spice HUD, audio check by ear.
Round 9, Dec 20 2026. Anthony order: worm only appears on right-click surf hold. Workflow: plan, code, execute, ONE commit only.
Gate failure evidence: worm floated overhead at spawn as flat black slab, camera clipped inside worm and scarf, scarf rigid strip.
Fix: emergence eased 2.0 up 2.6 down toward surfActive, spine sunk underground per station with head-first wave, mesh hidden at zero, spine top profile head 1.15 m above sand and 0.22 m at rider, hide albedo brightened, belly ambient raised, scarf tail pin rates lowered, camera arm lengthens and lifts while surfing, R restart resets worm and camera, hint reads hold right click ride worm.
Headcount: workflow sandworm-round9-100, 100 of 100 employee notes docs/company/r9-*.md. CEO coded and integrated.
Execute evidence: node emergence tests pass, build passes, preview serves 200.
Testing rule update Dec 20 19:55 HKT: all game testing and screenshot gates on Muse cloud computer and browser, never Anthony Windows Chrome. Cloud WebGPU support is the open question; if cloud has no adapter, report plainly and Anthony own playtest is the render proof.
Round 9 mechanics addendum Dec 20 19:56 HKT: Anthony ordered staged slow appearance mechanics after the round 9 commit 74698a57 had landed, so mechanics ship as one follow-up commit, reported plainly. Stages: sand bulge spray ahead, crown breach curtain, head and mouth rise, full body riding. Emergence rate slowed to 1.25 up, dive 1.9 down. Mouth opens with speed, undulation amplitude grows with speed, body banks into carve lean, breach spray scales through emergence. Cloud testing only.

## Round 10, Dec 21 night swarm, morning commit ready

Anthony order 00:40 HKT: redesign the character with similar physics to a
Dune outfit, Tripo allowed. Schedule 00:42: swarm until 02:00, push the
final commit tomorrow morning. Nothing pushed tonight.

Design shipped locally: fitted stillsuit with shader panel seams, chest
harness with bronze buckle, belt pouches, water tube to the face wrap,
sand face wrap with spice stripe, hood plus shoulder cape, forearm
guards, knee pads, boot cuffs, bronze maker hooks in both hands, spice
scarf. Skeleton, IK feet, Verlet cloth, scarf panel, controller kept.
About 2,200 added body triangles, zero new draw calls, zero new
materials, slot 7 hardware reuses the spare palette slot.

Tripo: one generation plus one export, both success, rider reference
held local at ~/workspace/DuneSandworm/public/models/rider-r10.glb,
design reference only, licence tier caution for public shipping, zero
Tripo geometry in game. Credit charge not shown by the API.

Swarm: wave 1 redesign desks 100 of 100, wave 2 whole-game audit 100 of
100, wave 3 final verification 100 of 100. Notes in docs/company/r10,
r10b, r10c. Fixes integrated: harness hug, arm capsules, scarf axis and
rows, seam distance fade, worm crest radius matching geometry, spray
rate per second, HUD contrast plus timer gate plus behind arrow, Lash
milkiness, audio 10 Hz plus partial-start guard plus loop seam, HUD
write cache, worm triangle counter, README.

Verification: build passes, syntax sweep clean, reserved WGSL scan
clean, crest maths checked numerically, manifest 974 files 9.19 MB
inside snapshot limits, zero GLB in manifest. Cloud browser has no
WebGPU, render proof is Anthony playtest screenshot after morning push.

Morning: follow docs/company/r10-morning-push.md exactly. One commit:
"Round 10: stillsuit rider redesign, same physics, plus worm crest,
HUD, audio and performance polish". Expected main head before push:
aead3c7e330dd0b77da992c787bcce33d0b4f071.

## Round 11, Dec 21 2026 night, READY for morning push

Anthony orders: worm never leaves character feet, entirely new character
model, Tripo worm rebuild, sand reacts to worm, winter coat gone, whole
game different from Snow Flow original, two character references merged.
Round 10 shipped first as commit 39a6b206448bdff31990f13cc5f5b954ab1886bd.
Round 11 ships as its own commit at the morning push about 09:15 HKT.

What looks new versus the original, item by item for Anthony approval:
1. Character: tall black deep hood framing face, matte black garment,
   reference 1. Winter coat silhouette gone.
2. Long flowing bell sleeves and long streaming scarf panel with
   tasselled waist ties, cloth physics kept.
3. Cinched waist with hanging ties, layered skirt overskirt, high front
   and long back layers.
4. Taupe face wrap covering nose and mouth, long draped scarf down the
   chest, reference 2.
5. Shoulder pauldrons, angular chest plate, shoulder harness, arm band,
   wrapped forearms, big gauntlets, longer bronze maker hooks.
6. Baggy cargo trousers, cargo pockets, hanging straps, chain loops,
   long dusty boots.
7. Back banner pole with spice pennant, tall silhouette marker.
8. Worm: thicker head, wide mouth, four tooth rows, deep ring grooves,
   dorsal armor plates, flattened rider saddle, Tripo-informed rebuild.
9. Worm crest locked under boot soles while riding, saddle hide touches
   feet, emergence rises to meet feet and stays glued.
10. Sand reacts everywhere: buried bulge and ripple wake, breach sheets,
    riding trench with berms, tail sweep, dive collapse filling trench,
    feet kick spray on crest, abilities already write deformation.
11. Desert landmarks, one merged mesh: 26 rock spire clusters, 10 ruined
    arches, 8 wreckage sites, harvester silhouette on legs with mast,
    34 spice crystal clusters, 16 banner poles on a riding ring, 40
    desert plants, 7 giant rib bone arcs. Spawn bowl kept clear.
12. Palette: black garment, taupe wrap, spice accents, sandstone ruins,
    rust wreckage, glowing spice crystals.

Tripo: one worm generation, task 01a2949a-19ef-7388-9ace-5fe4834a1dc1,
model 01a2949b-245b-764d-9acc-4d2a27a3fd00, export success, GLB held
local at ~/workspace/DuneSandworm/public/models/worm-r11.glb, 883064
bytes, 31808 verts, 27659 triangles, bounds 0.80 x 0.40 x 1.00.
Blocker for direct GLB shipping: EXT_meshopt_compression plus
KHR_mesh_quantization required, no spine attributes for the worm shader
pattern, licence tier unclear for public shipping. Zero Tripo geometry
ships. Procedural worm rebuilt from its proportions: thick head, wide
mouth, ring grooves, armored plates, tapered tail. Credit charge not
shown by the API.

Feet contact proof: docs/company/r11-contact-test.mjs, 6000 cases across
speed, lean, slope, undulation phase, emergence. Worst crest error
0.000 mm against the 1 cm contact target. Saddle flatten 0.333 m is
inside the anchor maths. Bank, sway, undulation and emergence sink fade
to zero at the rider station. Camera surf clearance 2.25 m, arm length
times 1.38, crest at boot soles, camera stays clear of the body.

Sand physics budget: stamps distance gated every 0.85 m, worst stamp
43 brushes against the shared 96 brush frame cap, worm update moved
before terrain update so brushes land the same frame. No new stock
materials, props use the worm lighting pattern with warm-up, shadow
caster and depth prepass registered.

Verification: npm run build passes, syntax sweep clean across src,
reserved WGSL scan clean, contact test passes, static preview serves
HTTP 200 title SANDWORM. Cloud browser has no WebGPU, render proof is
Anthony playtest screenshot from Vercel. Employee notes r11 and r11p
desks in docs/company, kept local, excluded from push manifest.

Morning push: one commit, message "Round 11: feet-locked worm, sand
physics, new black hooded rider, desert landmarks". Expected main head
before push: 39a6b206448bdff31990f13cc5f5b954ab1886bd. Manifest excludes
docs/company notes, same as round 10 ship. Anthony approves from Vercel
screenshots: spawn, walking, surf emergence, riding feet contact close
view, carve, character against both references, landmarks on horizon.

## Round 12 (Muse Team), Dec 21 2026

Muse cloud team pushed `aa5b6d9` ("Round 12: planted rider on raised worm crest, closed hollow worm, breakable ultra detail obstacles") plus `docs/antigravity-join-prompt.md` while Antigravity Team 2 worked in parallel on Windows with local Blender 5.3 and live 60 FPS WebGPU screenshots. Merged cleanly into `main`, preserving `docs/antigravity-join-prompt.md` and shipping Team 2's fully verified Blender-baked + WebGPU-tested implementation below.

## Round 12b, Dec 21 2026, Second Engineering Team (Antigravity, 5 Subagents)

All three open bugs plus sand physics and QA hardening shipped across five scoped commits, each verified with offline numeric proofs, build checks, and live WebGPU 60 FPS player POV screenshot gates:

1. Character grounding and boot contact (`7b3e5b6`):
   - Added CPU mirror of `terrainFine` (`src/terrain/terrainFine.js`) and `surfaceHeightAt` / `surfaceNormalAt` so walking boots match the rendered sastrugi sand.
   - Flattened boot soles in bind pose to 0.000 m, decoupled foot bones from torso pitch/roll, added dynamic pelvis IK reach clamping, and snapped frame-0 foot placement.
   - Moved worm emergence (`emerge`, `wormCrestY = groundY + 1.55 m`, `wormSlope`, `surfaceY = max(groundY, wormCrestY)`) to a single source of truth in `controller.js` with a flat-top worm saddle so the worm smoothly scoops and lifts the rider from sand to 1.55 m above the dunes with <= 2.0 mm error across walking, emergence, full riding, and hard carving.
   - Added elliptical boot contact shadows in `snow.fragment.wgsl` and `worm.fragment.wgsl`.
   - Caught pointer-lock rejections cleanly and allowed right-click hold on canvas plus Space hold alias.
   - Verified with `scripts/verify-contact.mjs` (15/15 checks pass) and live WebGPU Screenshot Gate 1.

2. Closed watertight sandworm model and 3D camera clearance (`5128df5`):
   - Removed the `step(spineT, 0.12)` double-offset bug in `lib/worm.wgsl` that tore a 5.74 m fold-back hole at `arc = 7.56 m` and flattened dorsal plates behind it.
   - Rebuilt `wormGeometry.js` as a closed watertight 2-manifold (20,012 triangles, 0 open edges, 100% outward Babylon LH winding): rolled muscular mouth lip, curved ridged inner throat, opaque gullet plug, closed tail cap, 100 closed 3D curved fangs, and 33 closed 3D armored dorsal plates.
   - Enabled hardware `backFaceCulling = true` across beauty, shadow depth, and prepass; removed backface normal flip; fixed inverted ring-groove darkening; wired 3-lobe jaw flare and saddle-masked peristaltic pulse.
   - Upgraded spine to 2-pass true 3D tangent frames with rolling trailing coils and added zero-allocation `surfaceCeilingAt` and `pushOutCamera` capsule clearance in `camera.js` and `main.js`.
   - Verified with `scripts/verify-worm.mjs` (24/24 checks pass) and live WebGPU Screenshot Gate 2.

3. Sand physics, spray budget, and outboard worm bow waves (`db60da1`):
   - Raised deformation caps (`maxDepth = 1.45`, `maxBerm = 0.95`), allowed negative depression for buried wormsign bulges with slump guard (`max(0.0, min(berm, dep))`), and added `stampCrater` and `emitSandBurst`.
   - Fixed 90-degree brush yaw mismatch, station-local berm offsets, breach spray billboard sizing (`0.09..0.22 m` puffs + `0.028..0.058 m` clods), and continuous crest kick spray. Cut steady-state worm brush count from 37 to 15 (peak 22 / 96 cap).
   - Repurposed `surfWake` via `row 2 .w` (`extraLat`) into outboard twin curling sand bow waves flanking the worm without clipping the worm back.
   - Verified with live WebGPU Screenshot Gate 3.

4. Blender-baked realistic destructible obstacles (`5cbbe32`):
   - Added `tools/build_obstacles.py` run via Blender 5.3 headless to sculpt, bevel, decimate, and BVH-raycast-AO-bake 10 hero desert landmarks and 6 fractured debris chunks into `src/world/obstacleMeshes.js` (132 KB, 100% outward LH winding).
   - Rewrote `src/world/props.js` and props WGSL shaders around a `256 x 3` RGBA32F `propTex` (128 intact monuments in 1 draw call, 96 pooled ballistic debris chunks in 0 idle / 1 active draw call), stratified weathered rock and GGX rusted metal shaders, worm smash collision, sand bursts, craters, camera trauma, procedural shatter audio (`audio.js` NaN `_acc` fix + `impact`), walking push-out with arch pass-through, and smooth rise-from-sand respawn.
   - Verified with `scripts/verify-obstacles.mjs` (22/22 checks pass) and live WebGPU Screenshot Gate 4.

5. QA hardening, post-dive refill calibration, and automated QA gate:
   - Calibrated dive-collapse sand refill so dismounting lands cleanly on refilled sand (neither hovering over a pit nor buried in a mound), and reset player/camera cleanly to spawn on `R` restart.
   - Added exact failing-stage boot reporting in `loading.js` and `main.js`, viewport 0-dim guards in `postChain.js`, `dt` finite guards in `camera.js`, and `npm run qa` (`scripts/qa-gate.mjs`, 19/19 checks pass).
   - Verified with full `npm run qa`, `npm run build`, and Final WebGPU Screenshot Gate 5 (0 console errors).

## Round 13, Dec 22 2026, MEGACOOK Brutalist Desert World + Long Grey Banner Scarf (Antigravity Team 2)

Four scoped commits built and verified with offline suites, full `npm run qa`, production builds, and live WebGPU player POV screenshot gates (0 console errors):

1. Long flying ash-grey banner scarf (`156795b`):
   - Rebuilt scarf in `src/character/cloth.js` as a 3.99 m wide flat banner ribbon (`cols: 12, rows: 24`, fitting `63 / 64` rows in `charTex`, `renderCols: 28, renderRows: 64`) on dedicated isolated material slot 6 (`M_SCARF`), leaving spice-orange trim on slot 5 untouched.
   - Calibrated neutral ash-grey palette (`[0.245, 0.242, 0.238, 0.84]`) with charcoal selvedge woven stripes, tail weft bands, and frayed swallowtail tassel cutout in `src/shaders/char.fragment.wgsl`.
   - Added co-moving substep target interpolation, frame-coherent relative-velocity damping, speed-responsive aerodynamic lift and travelling S-waves, lateral carve whip, inextensible top-down + LRA tether (`maxStretch <= 1.025`), shoulder-plane braking guard, tight 3D worm hide/plate clearance (`worm.pushOutClothPoint`), and 0.85 m camera-eye exclusion sphere.
   - Verified with `scripts/verify-scarf.mjs` (29/29 pass across 60 Hz & 30 Hz idle, run, ±15 deg surf, hard carve, dive settle, camera stress) and WebGPU Screenshot Gates 1 / 1b.

2. Brutalist desert monuments baked in Blender 5.3 (`ad88ad1`):
   - Tripo AI MCP status: unavailable in this environment (`antigravity-plugins-partners/plugin/tripo-3d` plugin not installed; zero Tripo MCP tools registered). Cooked all 10 original brutalist monuments + 3 oversized brutalist debris chunks in Blender 5.3 headless (`tools/build_monuments.py` -> `src/world/monumentMeshes.js`, 100% original MIT design, 48-ray BVH canyon AO, convex edge wear, 100% outward Babylon LH winding).
   - Built `src/world/monuments.js` (`DesertMonuments`) + 4 brutalist WGSL shaders (`monument.{vertex,fragment,Depth,Prepass}.wgsl`): 19 static megastructures (Hero Opening Panorama Complex: colossal Trapezoidal Gate Pylons with 16 m riding corridor, sun-aligned Oculus Vault on azimuth 118 deg, Sunken Courtyard, Stepped Ziggurat Citadel, Ribbed Towers, Causeway Span, plus 4 outer sanctuary clusters) and 33 smashable brutalist ruins (`smallBastionRuin`, `spiceSilo`, `screenWall`) + 31 pooled 2 m brutalist debris chunks with `"monolith"` sub-bass collapse audio, craters, sand bursts, trauma, and 45 m-gated respawn.
   - Added `shadows.setHeightBounds` expansion so 28 to 54 m tall monuments cast full 3-cascade shadows without near-plane clipping, plus OBB walk/worm/camera collision and `DesertProps` exclusion zones. Combined `monuments + props` = 80,548 tris across +2 beauty draw calls.
   - Verified with `scripts/verify-monuments.mjs` (30/30 pass) and WebGPU Screenshot Gate 2.

3. Desert atmosphere, sky, volumetric god-rays, heat shimmer, and 4 ground biomes (`969183c`):
   - Replaced alpine peaks in `ridge.wgsl` + `sky.fragment.wgsl` with flat-topped 3-tier stratified desert mesas / shield-wall escarpments.
   - Added giant pale ringed desert planet veiled behind upper-right sky atmosphere (`az 160 deg, el 11.5 deg`) with crescent terminator, ring shadow, and additive atmospheric transmission, plus warm low-altitude dust haze band.
   - Upgraded volumetric light shafts (`shafts.fragment.wgsl`: 32 steps, reach 0.88, decay 0.962, warm desert dust tint) so god-rays cut cleanly through the Oculus Vault, Gate Pylons, and Perforated Screen Walls within frozen sun `118 / 13.0 / 4.2` and exposure `0.105`.
   - Bound existing `depthTex` to `snowTonemap` (`postChain.js` + `tonemap.fragment.wgsl`) for 4-layer depth-gated horizon heat shimmer (`z > 45 m`) and warm sand speed streaks.
   - Added 4 footprint-faded desert ground biomes in `snow.fragment.wgsl`: cracked alkali salt-flat playas, glowing cinnamon spice veins, weathered stone paving slabs & rubble around Gate/Courtyard/Oculus/Harvester plazas, and wind-scoured sand streaks.
   - Verified with WebGPU Screenshot Gate 3 (0 console errors).

4. QA gate expansion:
   - Extended `scripts/qa-gate.mjs` to enforce Round 13 monument hooks in `src/main.js` and run all 5 offline verification suites (`contact`, `worm`, `obstacles`, `scarf`, `monuments` = 121 suite checks inside 22 top-level QA gates).

## Round 14, Dec 22 2026, Solar-Eclipse 2026 VFX UX/UI Redesign (Antigravity Team 2)

Redesigned the boot screen, in-game HUD, and F1 settings console in an original 2026 solar-eclipse cinematic VFX language (amber-gold upper corona, obsidian core, deep teal-abyss lower filaments, twin horizontal anamorphic lens flare, and wide-tracked minimal display type), keeping all 6 frozen boot DOM IDs, `<title>SANDWORM</title>`, all HUD IDs, and all frozen 3D lighting values untouched:

- `index.html`: Live Canvas2D `#boot-corona` drawing 260 smooth quadratic-curved radial solar-corona plasma filaments transitioning from warm amber-gold above to deep teal below, drifting ember motes, dark eclipsed central orb, soft circular axial diamond blooms, twin horizontal anamorphic solar flare and glint across wide-tracked `SANDWORM`, glowing solar progress hairline (`#boot-bar`), matching `#nogpu`, and whisper-thin `#hint` flare strip. Animation loop auto-cancels as soon as `#boot` hides.
- `src/game/spice.js`: Seamless floating diegetic HUD with feathered radial aura backdrops (zero rectangular card borders): top-left inline SVG Eclipse Progress Ring (`#spice-ring`) with solar/teal rim halo and flare pulse on collect, top-center `ECLIPSE CYCLE` countdown + hairline glint + glowing spice compass (`#spice-nav`), top-right speed + expanding golden anamorphic velocity flare bar + live state indicator (`ON FOOT` / `BREACHING` / `RIDING THE MAKER`) that glides smoothly left when F1 opens, subtle edge speed-surge glow, bottom-center 5-key optical Ability Dock (`1 SURGE` through `5 DEVIL`) with live active solar glow, and horizontal-flare center banners (`THE MAKER RISES`, `SPICE X / 12`, `THE SPICE IS YOURS`).
- `src/ui/overlay.js`: Restyled F1 telemetry and settings drawer (`#ov`) to obsidian + solar amber-gold + teal eclipse glass, updated header to `SANDWORM`, relabeled leftover snow sections to desert terms (`Sand`, `Worm-ride`, `SSR (salt glaze)`), and toggled `body.ov-open` so the top-right velocity HUD slides cleanly clear of the drawer.
- Verified via `npm run qa` (22/22 pass, 121/121 suite checks), `npm run build`, and 4 live WebGPU UI screenshots (boot corona, spawn HUD, active riding + `THE MAKER RISES` + `1 SURGE` flare, F1 eclipse drawer) with 0 console errors.

## Round 15, Dec 22 2026, MEGACOOK 3D Spice Blow Beacon, Patrolling Desert Skimmers, Dune Audio & Eclipse Run Loop (Antigravity Team 2)

Four integrated systems built, verified offline (25/25 QA gates, 130/130 suite checks across 6 suites), and verified live in WebGPU:

1. 3D Volumetric Spice Blow Beacon & Harvest Spectacle (`src/world/spiceBeacon.js`, `src/shaders/spiceBeacon.{vertex,fragment}.wgsl`):
   - Renders the live spice target as a visible desert landmark: opaque spinning faceted molten-cinnamon crystal core + two counter-rotating tilted solar-eclipse rings (group 1) plus a 36 m additive swirling golden-cinnamon light plume + pulsing ground blow ring (group 2), continuous rising spice ember particles in `SprayField`, and a dynamic warm orange point light via `spells.extraLight` that physically lights nearby dunes, monuments, rider, and sandworm.
   - First Spice Blow spawns at `46 m` directly along the opening spawn sightline (`SPAWN_YAW = 2.4 rad`), framed cleanly through the foreground arch and colossal Gate Pylons; subsequent targets avoid all monument exclusion zones and play-area bounds.
   - Harvesting triggers a radial sand/spice burst, ground crater in `terrain.deform`, camera trauma, combo streak + 2.4 s Spice Trance speed surge (+22% top speed in `controller.js`), and warm golden screen-edge flare.

2. Blender-Baked Patrolling 4-Wing Desert Skimmers (`tools/build_skimmers.py` -> `src/world/skimmerMesh.js`, `src/world/skimmers.js`, `src/shaders/skimmer.{vertex,fragment}.wgsl`):
   - Sculpted and BVH-AO-baked an original 4-wing dragonfly-inspired desert reconnaissance skimmer in Blender 5.3 headless (648 tris, 100% outward Babylon LH winding, dark carbon fuselage, reflective obsidian-gold canopy, imperial bronze spine/skids/V-tail, 4 swept wings with span & fore/aft phase weights).
   - 4 skimmers patrol above the Gate Pylons, Stepped Ziggurat Citadel, and outer dunes in 1 single draw call (2,592 tris total) with WGSL vertex-animated counter-phase wingbeats, tip flex, glide tuck, curvature banking, and full Nishita aerial haze integration.

3. Cinematic Dune Procedural Audio Engine (`src/game/audio.js`):
   - Added zero-alloc rhythmic desert thumper pulse while summoning the Maker, seismic breach roar (`breach()`), dive sub-drop (`dive()`), speed-reactive warm desert brass fifth drone while riding, combo-pitched spice harvest harmonic chord (`spiceCollect()`), and 5 distinct desert ability SFX (`ability(1..5)`), all cleanly muted via `M`.

4. Spatial Waypoint Diamond, Ruins Smashed Telemetry & 2026 Eclipse Summary (`src/game/spice.js`, `src/main.js`, `scripts/verify-r15.mjs`, `scripts/qa-gate.mjs`):
   - Added 3D screen-projected solar-diamond waypoint pin (`#spice-pin`), live combo chain readout (`CHAIN xN · SURGE`), ruins-smashed tracking across `DesertMonuments` and `DesertProps`, and the 2026 solar-eclipse `ECLIPSE COMPLETE` / `THE SPICE IS YOURS` end-of-run summary card (Spice Harvested, Peak Speed KM/H, Ruins Smashed, Max Chain, `PRESS R TO RIDE AGAIN`).
   - Added WebGPU `uncapturederror` console reporting in `src/main.js`, `scripts/verify-r15.mjs` (9/9 pass), and permanent WGSL vertex-signature / `setColor3("sunRadiance")` checks in `scripts/qa-gate.mjs` (25/25 pass).

## Round 16, Dec 22 2026, MEGACOOK 4 Desert Character Models, Solar-Eclipse Start Menu & Dual On-Foot / Riding 1-5 Ability Kits (Antigravity 5-Subagent Swarm)

Built across 5 parallel/staged subagents and verified offline (27/27 QA gates, 140/140 suite checks across 7 suites) and live in WebGPU across 5 showcase screenshots:

1. 3 New Desert Character Models + Instant Hot-Swap (`src/character/outfits.js`, `src/character/build.js`, `src/character/character.js`):
   - Added 3 original desert-wear character silhouettes alongside the classic **Obsidian Rider** (`6,926 tris`), all prebuilt on shared beauty/shadow/prepass materials for ~0.01 ms zero-flicker hot-swap via `figure.setOutfit(id)` (persisted to `localStorage`), keeping exact `0.000 m` flat boot soles and the isolated 3.99 m flying banner scarf on slot 6:
     - **Bone Drifter** (`5,694 tris`): sun-bleached bone/sand-ecru cloak, sculptural stacked storm collar, asymmetric draped left-shoulder poncho capelet, pointed monolith cowl, terracotta trim, sand-wrapped shin gaiters, and terracotta linen scarf.
     - **Badlands Scout** (`7,346 tris`): dark olive-charcoal & scorched-umber tactical chest rig, cross-chest bandolier with brushed-steel canisters, side thigh pouches, coiled forearm wraps, swept recon head-wrap crest, and luminous saffron-ochre banner scarf.
     - **Citadel Nomad** (`6,310 tris`): burnished antique-bronze faceted chest cuirass, curved imperial shoulder pauldrons, gilded brow-diadem & solar spire, wide royal cummerbund & tabards, bronze bracers/greaves, and pale sage-silver silk banner scarf.

2. 2026 Solar-Eclipse Start Menu & Portrait Orbit Camera (`src/ui/startMenu.js`, `src/core/camera.js`, `src/main.js`):
   - Built transparent right-docked Desert Wardrobe (`01/04`..`04/04`) with live 3D portrait showcase orbit camera framing the rider, billowing scarf, glowing Spice Blow Beacon, Gate Pylons, and patrolling skimmers. Supports click & Arrow-key outfit switching, previews both 1-5 ability kits, launches via `ENTER THE DESERT` / `Enter`, and re-opens mid-run via `C`.

3. Dual 5-Ability Dune Kits (`src/spells/spellSystem.js`, `src/character/controller.js`, `src/worm/worm.js`, `src/world/monuments.js`, `src/world/props.js`):
   - **On-Foot Kit (1-5)**: `1 SAND DASH` (+16.5 m/s forward burst + crescent sand slash), `2 THUMPER` (hold rhythmic seismic rings + golden pulse + charges next Maker breach +35%), `3 SPICE GEYSER` (underfoot molten blow launching the rider skyward at +13.5 m/s), `4 GLASS SPIRES` (aimed desert-glass spire arc), `5 KHAMSIN` (swirling dust-devil cyclone).
   - **Riding the Maker Kit (1-5)**: `1 MAKER TURBO` (+45% seismic overdrive up to ~115 KM/H + twin crescent sweeps), `2 DUNE JUMP` (arcs the 63 m sandworm & rider airborne off dunes with a colossal landing Dune Slam crater), `3 SEISMIC ROAR` (28 m shockwave shattering every nearby destructible ruin & obstacle via `shatterWithinRadius`), `4 PRESCIENCE` (5.5 s golden aura expanding spice harvest radius from 9.5 m to 24 m), `5 CORIOLIS` (raging storm vortex ahead of the speeding worm).

4. Dynamic Dual-Kit HUD, Style Score, 10-Ability Audio & QA (`src/game/spice.js`, `src/game/audio.js`, `scripts/verify-r16.mjs`, `scripts/qa-gate.mjs`):
   - Bottom optical ability dock morphs seamlessly between teal `ON FOOT` and gold `MAKER` kits with per-slot cooldown hairlines, floating feat toasts (`+120 · SPICE VAULT!`, `+150 · MAKER TURBO!`, `+350 · SEISMIC SHATTER!`), live `STYLE SCORE`, 10 distinct zero-alloc procedural ability SFX + `outfitSwap()` + `menuEnter()`, and `scripts/verify-r16.mjs` (10/10 pass).
