# r8-060 Step 8 riding: put the rider on the back

Scope: proposal only. Zero source files edited by this note.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-061 to r7-070 riding notes,
src/character/controller.js, src/character/figure.js lines 200 to 480,
src/core/input.js, src/core/camera.js, src/main.js,
src/worm/worm.js, src/worm/wormGeometry.js, src/shaders/lib/worm.wgsl.

State: Steps 4a, 5, 6 passed the gate Dec 20 19:19 to 19:22 HKT.
Steps 7a, 7b, 7c pushed. Step 8 riding pushed, gate pending.
PROGRESS.md Step 8 line: head tracks ahead of rider, spine from path
history, undulation, mouth opens with speed, NaN guards on writes.

## Teach-back: original Snow Flow mechanism

Input, src/core/input.js: right mouse held sets input.surf true.
Pointer unlock and window blur clear it. W, A, S, D fill moveX and
moveZ. Mouse look needs pointer lock. Spell 2 is a held cast through
spellHeld2, separate from this topic.

Controller, src/character/controller.js: surf eases 0 to 1 at rate
2.6 in and 3.4 out. Physics picks _surfStep once surf passes 0.5,
else _walkStep. Surf constants: SURF_MAX 19.5, SURF_THRUST 11.0,
SURF_DRAG 0.42, SURF_TURN 2.35, SURF_GRIP 7.5. Thrust runs along
facing with no W key needed. Slope assist adds or scrubs speed from
the terrain normal. S subtracts 14 from thrust and brakes. A and D
plus mouse yaw drift steer. Lateral grip kills most sideways
velocity and leaves a drift residue. Position XZ integrates
velocity. Position Y eases to terrain height at rate 26. Speed,
speed01, lean, and carve derive from velocity each frame. Lean and
carve feed figure pose, camera bank, and wake shape. Gait stepping
stops while surf passes 0.5, so feet stay planted in surf stance.

Figure, src/character/figure.js: surf pose crouches, pitches the
chest, rolls with lean, and blends both feet to a wide staggered
stance. Root height reads terrain height at the rider XZ, minus
sink, plus hip height and bob. Feet in surf stance read terrain
height at each foot XZ, minus sink. Controller position Y plays no
part in figure height. This split decides the diff shape below.

Camera, src/core/camera.js: pivot chases controller position plus
1.62 m, with speed lead, FOV widening from speed01, bank from lean,
and ground clearance probes along the arm. Wake and contact read
surf, speed, and XZ, so the trench forms under the rider path.

Current worm, src/worm/worm.js: head target sits 11 m ahead of
facing, centre Y at terrain height plus 1.05. Head path history
feeds 96 spine stations over 63 m. Lateral sway reaches 0.55 m,
vertical sway reaches 0.16 m, both scaled down near the head.
Mouth eases toward 0.25 plus 0.75 times speed01. Geometry radius
at arc 11 m is about 2.33 m, from the profile in wormGeometry.js
(2.45 at 6 m, 2.30 at 12 m). Spine top at the rider station sits
near terrain plus 1.05 plus 2.33, about 3.38 m over the sand.
The rider feet sit on the sand at that same station. The tube
therefore swallows the rider whole. The Step 8 gate shot should
confirm this read. Riding needs the rider lifted onto the back,
about 3.2 m up, with a small sink into the hide.

## Exact smallest next diff: Step 8b, after the Step 8 gate

Four files. No shader change. No new uniform. No new material.

1. src/character/controller.js
   - Constructor: add `this.rideLift = 3.20;` beside groundY.
   - update top, before prevVelocity copy, add the dt guard:
     `if (!Number.isFinite(dt) || dt <= 0) return;`
     Keep the h clamp line as second defence.
   - Replace `this.surfActive = input.surf;` with
     `this.surfActive = input.locked;`
     Click starts the ride. Unlock eases surf out and walk decel
     bleeds momentum. Spawn stays still behind the title, so the
     worm waits with the rider already on its back.
   - Replace the position Y line with:
     `this.position.y = expDamp(this.position.y, this.groundY + this.rideLift, 26, h);`
     Camera pivot, spell origin, and overlay all inherit the lift.
     Wake and contact keep XZ and terrain reads, so the trench
     stays on the sand under the worm.

2. src/character/figure.js
   - In update, after groundY, add a guarded lift read:
     `const lift = Number.isFinite(ch.rideLift) ? Math.min(Math.max(ch.rideLift, 0), 3.4) : 0;`
   - rootY line gains `+ lift`.
   - Surf foot target sy gains `+ lift`.
   - Plant heights stay on terrain. The surf blend pulls feet from
     plant height to lifted stance height as surf rises, so entry
     reads as settling onto the back.
   - Arms, chest, head, cloth anchors all derive from rootY and
     chest position, so they lift with zero extra lines.

3. src/main.js
   - Spawn line becomes
     `character.position.y = terrain.heightAt(0, 0) + 3.20;`
     First camera pivot copy then starts at ride height, with no
     opening swoop.

4. src/worm/worm.js, guard tightening only
   - _headTarget fallback: use `ch.groundY` when finite, else 0.
     Controller position Y now carries rideLift, so the old
     fallback would raise the head centre by 3.2 m on a bad
     terrain sample.
   - _upload: on a non-finite scan hit, skip the upload and keep
     the last good spine texture. Warn once. Drop the reseed call
     from this path. Reseed writes the parked spawn spine, which
     pops the whole body across the map for one frame. Warm-up
     still seeds before first upload, and mesh starts invisible,
     so a bad seed still hides the worm.

Values held frozen: head lead 11 m, centre offset 1.05, sway
0.55 and 0.16, mouth curve, all surf constants, camera distance
6.2, pivot height 1.62. Ride lift 3.20 leaves about 0.18 m of
sink against the 3.38 m spine top, covering sway dip near
0.10 m plus lateral top drop near 0.04 m. Feet should kiss the
hide through the undulation cycle.

Hint text still names right mouse for surf. Wording fix rides a
later UI step, outside this diff.

## NaN guards

- dt: controller returns early on non-finite or zero dt. The
  acceleration division by h then only runs with h in
  1/240 to 1/30. Freeze time and title frames hold pose and
  velocity still. Camera expDamp and spring already tolerate
  dt 0. Worm update already returns through sync on bad dt.
- Spine writes: history points come from a finite-checked head
  target. Segment lengths floor at 1e-6 in _writeSpine.
  Extension direction floors at 1e-6. Full texture scan runs
  before every upload. Bad scan keeps last good texture, per
  the _upload change above. Shader side keeps wormSafeAxis
  fallbacks and clamped station columns.
- Lift: figure clamps rideLift to 0 to 3.4 and falls back to 0
  on non-finite. Controller groundY comes from terrain heightAt,
  same trust level as today.
- Teleport: history reset past 400 m jump stays as is. Play area
  clamp in main runs after controller update, before worm
  update, so the head target reads clamped XZ.

## Gate screenshot needed, Anthony Chrome, player POV

1. Spawn, before click: rider standing on the worm back, feet in
   contact with the hide, head and mouth ahead, body trailing
   behind. No tube swallowing the rider. No black canvas.
2. Click, no keys, 3 s: speed building, trench trailing under
   the body, scarf streaming, mouth opening with speed.
3. Hold A at speed, then D: lean and camera bank visible, feet
   stay on the back through the carve, trench curves.
4. Mouse orbit to a side view at speed: feet to hide gap reads
   zero to a hand width through one undulation cycle. Chase view
   hides this contact, so the side shot is the deciding frame.
5. Hold S: speed scrubs, mouth eases toward 0.25. Release S:
   speed builds back. Unlock pointer: ride eases to a stop,
   rider stays on the back. Console clean in every shot.

## Risks

- Slope mismatch: spine station height comes from past head
  targets, sampled 11 m ahead on earlier frames. Steep dune
  faces can float or bury the feet by a visible margin. Gate
  shot 4 on a slope decides. Fix later through spine Y easing
  toward rider terrain height near arc 11, as its own slice.
- Camera clip: body top behind the rider reaches near terrain
  plus 3.25 m at arc 17. Camera eye sits near pivot height
  4.82 m over terrain at distance 6.2. Crest plus pitch down
  can still dip the eye into the back. Ground clearance probes
  read terrain only. Watch shot 3. Later slice: distanceTarget
  9.5 while riding, gated alone.
- Spell origin rises 3.2 m. Surge, Lash, Blow, Shards, Devil
  casts start from the back. Reads correct for a rider, still
  needs one cast frame in the gate set after 8b lands.
- Contact footprints: surf pinned through lock keeps walk
  stamps off once surf passes 0.98. Entry frames may stamp a
  few prints on sand under the worm. Minor, watch shot 2.
- Unlock stop leaves worm head 11 m ahead with body through the
  rider station, same as spawn. Rider stays lifted, so the
  parked read holds.

## Revert point

Step 8b lands only after the Step 8 gate verdict. If Step 8
passes, revert target for 8b is the Step 8 commit, hash recorded
by CEO at push time, since PROGRESS.md carries no hash yet.
If Step 8 fails its gate, revert Step 8 alone to Step 7c commit
71655e6 and fold the lift into the retry. The dt guard line and
the _upload guard stand alone and stay through any revert.

Top recommendation: land 8b as written, lift 3.20 plus surf on
pointer lock, then judge feet contact from a side orbit shot.
