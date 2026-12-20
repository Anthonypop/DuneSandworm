# Dept G9: next steps, order and risks

Release and Comms planning note. Read only except this file.
Sources: COMPANY.md round 5 entry, r5 employee notes, r5-28-qa-visual.md,
r5-30-release.md, r5x-f04-deploy.md.

## Where we stand

Step 1 passed its screenshot gate in Anthony Chrome on Dec 20, 2026.
The snow scene renders, W moves downhill with a track, camera follows.
Green base commit is 25e6800. The live Vercel page serves the Step 1 build
with title "SANDWORM step 1 snowflow copy" and HTTP 200.

## Lock the step numbering first

Two numbering schemes exist in the notes. Employee notes put palette at
Step 2, title and HUD at Step 3, rider and scarf at Step 4, trench at
Step 5, abilities at Step 6, worm at Step 7, riding and camera at Step 8,
objectives at Step 9, audio at Step 10. The QA visual note shifts every
number by one and ends at a Step 10 ship gate.

Risk: two people say "Step 5" and mean different systems. Screenshots,
commits and reports then point at the wrong gate.

Fix before any Step 2 code lands: CEO publishes one canonical list in
COMPANY.md. This note uses the employee scheme, since COMPANY.md already
calls palette preparation "Step 2". QA gate names get renamed to match.

## Step order

One system at a time. Each step ends with a player POV screenshot gate in
Anthony Chrome, a build pass, one commit, one push, one live check.
The next step starts only after the gate passes.

| Step | System | Gate evidence | Main risk |
|---|---|---|---|
| 2 | Sand palette, terrain and sky values only | POV shot at grazing angle and top down, sand reads warm, no blue tint | Values interact through sky bake, SH ambient and exposure. A black or blown frame here has a short suspect list only if code shape stays fixed. |
| 3 | Title reskin and HUD | Title shot plus gameplay shot, boot ids intact, HUD live over a lit scene | DOM layers can hide a black scene and fake a pass. Judge the 3D pixels, never the HUD. |
| 4 | Rider stillsuit palette and scarf | Side and behind POV, suit reads dark against sand, scarf streams at speed | Palette slots are shared. One slot change can recolour cloth or hood parts by surprise. |
| 5 | Trench and wake recolour | POV looking back along a fresh trench, walls and berms read as sand | Colour only. Geometry, life and gate values stay untouched, or the suspect list grows. |
| 6 | Abilities rename and recolour | One shot per ability cast, spice colours, no blue water look | Load-bearing API names stay. Renaming internals breaks callers for zero player gain. |
| 7 | Worm body in the frame | Behind and side POV, ringed body follows rider, mouth and teeth visible | Highest risk step. New geometry, shaders, registration order and per-frame upload all arrive together. Split registration from animation if the first shot fails. |
| 8 | Riding movement, camera, breach | POV at speed, breach arc, landing, camera keeps rider framed | The dt equals 0 NaN chain lived here. Title frames and first click frames must stay finite. |
| 9 | Objectives, props, compass | POV with spice marker visible, collect event fires, compass points true | Marker materials must follow the pristine material pattern. Warm-up rules apply to new pipelines. |
| 10 | Audio, settings, touch, ship gate | Full run POV set, mute and restart work, title to finish in one sitting | Audio starts on user gesture only. Autoplay errors must stay silent in console. |

## Standing risks, every step

1. Black scene returns. HUD and timer keep running over a dead frame, so
   they prove nothing. Every gate checks scene pixels first.
2. Build passes while WGSL is broken. Vite does not validate shader
   compile on this VM. The screenshot gate is the real shader test.
3. The VM has no WebGPU adapter. Ride POV proof needs Anthony Chrome.
   Plan each gate around his screen time and keep recipes short:
   click, hold W three seconds, capture.
4. Local tree drift. The working tree holds many modified files from
   earlier rounds. Each step diff must start from the last green commit,
   with the file list named in the report before the push.
5. Stale deploy. Vercel cache can serve the old build after a push.
   Verify by a changed string, starting with the page title, plus the
   commit read back on GitHub. HTTP 200 alone proves little.
6. Snapshot push limits. The connector carries UTF-8 text only, deletes
   nothing, and needs a divergence check against the sync record.
   Binary models stay out until CEO picks a route for them.
7. Comms ahead of product. README already describes a max shaders
   version 2 while the live link serves a Step 1 snow scene. Until the
   ship gate, public words must match the live build: work in progress,
   current step named, controls checked against code.
8. Scope creep inside a step. Round 2 shader upgrades stay parked until
   their system passes its plain gate. Polish on a broken frame repeats
   the round 3 mistake.

## Release rhythm per step

1. Owner applies the smallest diff from the r5 note for that system.
2. node --check on every touched JS file. npm run build.
3. CEO reviews the diff file list against the step scope.
4. Push one commit. Read the commit back. Record the SHA.
5. Fetch the live page. Confirm the title step number changed.
6. Anthony Chrome gate: capture the listed POV shots, view each one,
   list visual bugs seen, fix, re-shoot.
7. Gate pass gets one line in PROGRESS.md with commit SHA and shot paths.
   Gate fail stops the line. Fix or revert to the last green commit.

## Comms plan

- Title string carries the step number until the ship gate, so anyone
  opening the link knows which build they see.
- README play link stays, with a short status line naming the current
  step and the snow to sand rebuild in progress.
- No launch post, no feature list claims, until Step 10 passes.
- At Step 10: README rewritten against final controls, version notes
  from gate evidence, then one announcement with a real gameplay shot.

## First move

CEO locks the canonical step list, then Step 2 palette lands alone:
terrain and sky values only, exposure and sun elevation held at pristine
values, gate shots at grazing angle and top down.
