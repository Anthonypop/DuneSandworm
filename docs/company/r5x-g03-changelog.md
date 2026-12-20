# Dept G3: Per-step changelog draft

Status: draft for CEO review. This note changes no live file.
Date: Dec 20, 2026. Scope: read only, plus this note.
Sources: COMPANY.md round 5 expansion, PROGRESS.md, the round 5
step notes in docs/company/r5-*.md, docs/company/r5x-f04-deploy.md.

## How to use this draft

One entry per rebuild step. Each entry has a player-facing line for
release notes and an internal line for the team record. Fill in the
commit hash, push time, and gate result when the step ships. An
entry counts as shipped only after its screenshot gate passes in
Anthony Chrome and the live URL serves the step build. Until then
the entry stays marked planned, and public wording stays at draft.

Step numbering follows COMPANY.md and the majority of round 5
notes: Step 1 pristine copy, Step 2 palette, Step 3 title and HUD,
Step 4 rider and scarf, Step 5 trench and wake, Step 6 abilities,
Step 7 worm, Step 8 riding and camera, Step 9 objectives and
compass, Step 10 audio and ship gate. One note, r5-28-qa-visual.md,
numbers its gates one step higher. CEO to confirm the final map
before any entry goes public.

## History before the rebuild

### v1, first ship, Dec 20, 2026

Player line: SANDWORM v1. Ride the great worm across endless
dunes, gather spice, breach the sand.

Internal: commit a7495f65058de4a4d6077c0761d9f3d1ac6a8f45 on
Anthonypop/DuneSandworm main, read back and confirmed. Vercel
served the v1 page at https://dunesandworm.vercel.app, verified by
changed-string fetch at 18:22 HKT. Ride POV gate stayed open: the
VM has no WebGPU adapter, so title and fallback shots were the
only visual proof from the VM side.

### v2, max shaders pass, Dec 20, 2026, rolled into rebuild

Player line: held. No public v2 note ships.

Internal: shader pass across sand, sky, worm, rider, spray, and
abilities. Anthony gameplay screenshot showed HUD live with the
3D scene near-black, plus auto-start before click. Round 3 froze
shader work and opened the black scene debug. The rebuild below
replaces the v2 route: copy Snow Flow first, change one system at
a time, gate every step with real player POV screenshots.

## Rebuild steps

### Step 1, pristine Snow Flow copy, shipped Dec 20, 2026

Player line: SANDWORM rebuild, step 1. The game now stands on a
clean copy of the Snow Flow engine. Snow scene, working ride,
known good base.

Internal: green base commit 25e6800. Screenshot gate passed in
Anthony Chrome Dec 20, 18:41 to 18:43 HKT: snow scene renders, W
moves downhill with track, camera follows. Live title reads
SANDWORM step 1 snowflow copy, deploy verified live with HTTP 200
at 18:45 HKT. Every later step builds on this frame.

### Step 2, desert palette, planned

Player line: The snow turns to sand. Warm dunes, warm horizon,
dust in the air.

Internal: values only. Terrain, sand shader, sky, and post
palette diffs from r5-01, r5-02, r5-04, and r5-05. Code shape
stays pristine, so a black frame here has a short suspect list.
Gate: sand POV and crest shots, zero blue snow tint, dune shading
bands intact. Commit: pending. Gate: pending.

### Step 3, title screen and HUD, planned

Player line: A title screen and HUD in sand, ink, and spice
orange. Pick Low, Medium, or High, then click to ride.

Internal: title reskin from r5-17, HUD from r5-18. Boot element
ids stay intact, quality pick saves for the next load, timer and
speed stay at rest before the first click. Gate: title wait shot
plus first click shot over a live scene. Commit: pending.
Gate: pending.

### Step 4, rider and scarf, planned

Player line: The rider wears a dark stillsuit with spice orange
accents, scarf streaming in the wind.

Internal: stillsuit palette values from r5-08, scarf panel inside
the existing cloth budget from r5-09. Gate: rider behind and side
shots, finite lean and roll, scarf streams at speed and settles
at rest. Commit: pending. Gate: pending.

### Step 5, trench and wake, planned

Player line: The worm carves a deep trench with raised berms.
Sand slumps and refills behind you.

Internal: trench recolour from r5-03 and r5-13, colour first,
geometry tuning in its own later pass. Gate: look-back shot along
a fresh trench, walls and berms readable, no black trench floor.
Commit: pending. Gate: pending.

### Step 6, sand and spice abilities, planned

Player line: Five abilities, keys 1 to 5: Sand Sweep, Spice
Ribbon, Spice Bloom, Crystal Shards, Sand Vortex.

Internal: rename and recolour from r5-14 and r5-15. Colour
constants only, load-bearing APIs keep their names. Gate: one
shot per ability at peak effect, zero blue water or ice colours.
Commit: pending. Gate: pending.

### Step 7, the worm, planned

Player line: The great worm joins the ride. Ringed body, open
mouth, teeth rings, undulating through the dunes.

Internal: worm geometry and animation from r5-06 and r5-07,
integrated dt safe so a zero frame step can never poison the
camera again. Gate: worm behind, side, and close shots, rings
shade with the sun, body follows the path through a turn.
Commit: pending. Gate: pending.

### Step 8, riding and camera, planned

Player line: Riding is always on. W boost, S brake, A and D
carve, Space breaches into the air, Shift sprints.

Internal: always-riding controller from r5-11, camera rules from
r5-10, rider planted on the worm back with contact truth from
r5-07. Gate: carve left and right, breach apex, landing with
spray, zoom out with worm and rider framed. Commit: pending.
Gate: pending.

### Step 9, spice objectives, compass, props, planned

Player line: Collect 12 spice blooms in 120 seconds. The compass
points to the next bloom. Rocks, dead trees, and marker stones
dot the desert.

Internal: objectives from r5-21, compass from r5-24, props from
r5-22. Gate: spice ahead with compass diamond agreeing, collect
shot with HUD count over a live scene, props sitting on sand
with shadows. Commit: pending. Gate: pending.

### Step 10, audio and ship gate, planned

Player line: Wind, worm rumble, breach whoosh, and a spice
chime, all procedural. M mutes. Touch buttons steer, boost,
brake, and breach on touch screens.

Internal: audio addition from r5-16, touch check, settings
overlay, fallback screen with the Low button present. Final gate:
full production re-shoot on the live URL, title wait through
spice collect, console clean, debug panel showing a real adapter
and no last error. Shipped and playable language unlocks only
after this gate passes. Commit: pending. Gate: pending.

## Standing lines for every release note

Play: https://dunesandworm.vercel.app
Controls: W boost, S brake, A D steer, Mouse look, Shift sprint,
Space breach, 1 to 5 abilities, F1 settings, M mute, R restart.
Needs WebGPU: Chrome or Edge on a desktop computer works best.
Fan-made and non-commercial. Built on Snow Flow by Noniv, MIT
licence, credit in the README.

## Requests for CEO

1. Confirm the step numbering map. r5-28 numbers gates one step
   higher than the other round 5 notes, and public entries need
   one numbering truth.
2. Assign who fills commit hash, push time, and gate result into
   each entry at ship time. Suggestion: release hand, same pass
   as the changed-string deploy check.
3. Decide where the public changelog lives once Step 10 passes:
   README section, GitHub release notes, or both.
