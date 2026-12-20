# R5-07 Worm Animation: frame order study

Employee 7, round 5. Read-only study of the pristine reference
(`~/workspace/snowflow-reference/src/main.js`,
`src/character/character.js`, `src/character/controller.js`), prior map
`07-worm-animation.md`, body note `r2-07-worm-body.md`, and the black scene
audit `r3-08-character-debug.md`. Only this note was written.

## Teach-back: one pristine frame, in order

The loop lives at `main.js:207`. Each frame runs these steps in this exact
sequence:

1. Clock. `dtMs` is clamped to 100 ms, then `dt = S.freezeTime ? 0 :
   dtMs / 1000` (`main.js:211-212`). `time` accumulates `dt`.
2. `pollInput()` (`main.js:215`). Input edges for this frame are latched
   before anyone reads them.
3. `character.update(dt, rig)` (`main.js:222`). This is the controller,
   `CharacterController` in `controller.js`. It reads input plus the rig flat
   forward and right from last frame, eases the surf blend, steps walk or
   surf physics with `h = Math.min(dt, 1 / 30)`, integrates XZ, snaps Y
   toward `terrain.heightAt` with `expDamp` at rate 26, then derives speed,
   speed01, acceleration, lean, carve, streak01, and gait. After this line,
   controller state is final for the frame.
4. `terrain.heightfield.clampToPlayArea(character.position)`
   (`main.js:223`). Position gets fenced before any visual system reads it.
5. `figure.update(dt)` (`main.js:227`). This is `Character.update` in
   `character.js:341`. Inside, order is skeleton first
   (`figure.update(dt, ch)`), one-time cloth settle on the first frame, cloth
   solver, then one transform texture upload. Pose and cloth read the fresh
   controller state from step 3, same frame, zero lag.
6. `contact.update(dt)` (`main.js:228`). Footprints and groove stamp after
   the figure solve, so stamps land at the planted boot position.
7. `rig.update(dt, character.position, _vel, character.lean,
   character.speed01)` (`main.js:232`). Camera moves after the character, so
   it frames this frame position and lean. Note the rig reads lean here,
   which matters for the black scene verdict below.
8. `post.update(dt, ...)` (`main.js:238`). Projection jitter and screen
   space data republish after the rig move, before anything reads the
   transform matrix.
9. `sky.update()`, `sky.render(rig, time)`, `shadows.update(rig.camera,
   sky.sunDir)` (`main.js:239-241`). Sun and cascade matrices refit against
   the final camera.
10. `spells.update(dt, rig.camera.position)` (`main.js:245`), then
    `terrain.update(rig.camera.position, character.position, dt)`
    (`main.js:247`). Spells go first so their terrain brushes sit in the
    staging array when the terrain simulation pass runs.
11. `figure.sync(rig.camera.position)` (`main.js:251`). This is
    `Character.sync` in `character.js:363`, uniforms only. It sits after the
    shadow refit on purpose: the figure uniforms carry this frame cascade
    matrices. The split between `update` at step 5 and `sync` at step 11 is
    the core pattern of this codebase. Simulation runs early, uniform push
    runs late, and neither waits a frame.
12. `wake.update(dt, rig.camera.position)` then
    `spray.update(dt, rig.camera.position)` (`main.js:254-255`). Wake before
    spray, because the wake sheds grains into the pool the spray uploads.
13. `scene.render()`, `post.endFrame()` (`main.js:258-259`), then perf
    marks, overlay, and `endFrame()` for input edge clearing
    (`main.js:282`).

Warm-up mirrors the same order once behind the loading screen
(`main.js:171-186`): shadows, sky, terrain, `figure.update(0)`,
`figure.sync(...)`, spray, wake, spells, depth pass, post, then three real
`scene.render()` frames. Two facts in that list carry weight later. Warm-up
calls several updates with dt 0, and it never calls `character.update(0)`.

## Where a worm update safely slots

Prior map 07 already placed it correctly, and the pristine order confirms
the slot: immediately after `figure.sync(rig.camera.position)` at step 11,
before `wake.update` at step 12.

```js
figure.sync(rig.camera.position);
worm.update(dt, character, terrain);   // new line, this slot
wake.update(dt, rig.camera.position);
spray.update(dt, rig.camera.position);
```

Why this slot is safe, point by point:

- Controller state is final. Position, velocity, facing, speed, lean, and
  carve were settled at step 3 and fenced at step 4. The spine history
  samples the exact ridden path, and the rider station sits on
  `controller.position` this frame.
- Camera is final. The rig moved at step 7, so `scene.activeCamera` gives
  the true eye position for camera facing work and distance fades.
- Shadow cascades are final. `shadows.update` ran at step 9, so the worm
  uniform push inside `update` carries this frame cascade matrices, the same
  guarantee `figure.sync` relies on.
- Terrain state is final. `terrain.update` ran at step 10, so
  `terrain.heightAt` answers agree with the surface about to draw. The tail
  sink and head height read true ground.
- Wake and spray still come after. Anything that reads worm readouts such
  as `headPosition`, `riderBackY`, or `mouth01` for spray emission gets
  fresh values in the same frame, matching the wake before spray rule.
- Render comes last. Vertex buffers rewritten in `update` upload before
  `scene.render()` at step 13, so the drawn worm matches the simulated
  worm with zero frame lag.

Slots to avoid, with the failure each one causes:

- Before `character.update`: spine samples last frame position, the back
  trails the feet by one frame, visible as sliding at surf speed.
- Between `figure.update` and `contact.update`: the figure pose already
  read the controller, so a worm move there cannot lift the rider this
  frame, and contact stamps would read a half moved world.
- Before `shadows.update`: worm uniforms carry last frame cascades, shadow
  edge lag during fast carves, the exact symptom `character.js:355` warns
  about.
- After `scene.render()`: one full frame of visual lag everywhere.

One refinement worth keeping from map 07: if rider lift ever needs the worm
back height before the figure poses, split the worm the same way the
character splits. A cheap `worm.pose(dt, character, terrain)` before
`figure.update` for spine and `riderBackY`, then `worm.sync(cameraPos)`
after the shadow refit for buffers and uniforms. Today the lift is the
constant `RIDER_BACK_OFFSET = 1.2`, so the single late `update` is enough.
Adopt the split only when back height becomes dynamic.

## dt rules: never feed dt 0 into damp or division

The pristine code has one latent trap, and our title gate stepped in it.

- `expDamp(cur, target, rate, dt)` in `camera.js:234` returns
  `target + (cur - target) * Math.exp(-rate * dt)`. At dt 0 the factor is 1,
  so it returns `cur` unchanged. That looks harmless. The danger is the
  target: if the target is NaN, the result is NaN at every dt, including 0.
  Damp never washes NaN out. Once a damped field goes NaN, it stays NaN for
  the life of the session.
- `angleDamp` in `controller.js:303` has the same property.
- The division is the source. `controller.js:142-143` computes
  `acceleration = (velocity - prevVelocity) / h` with
  `h = Math.min(dt, 1 / 30)`. At dt 0, h is 0, velocity is unchanged, and
  `0 / 0` is NaN. Acceleration NaN makes `latAcc` NaN, `leanWant` NaN, and
  `Scalar.Clamp` passes NaN straight through, so `lean` and `carve` go NaN
  and never recover.
- Pristine main only reaches dt 0 through `S.freezeTime`
  (`main.js:212`), a debug toggle. Warm-up carefully avoids the controller:
  `figure.update(0)`, `terrain.update(..., 0)`, `spray.update(0, ...)` all
  run, `character.update` never runs with 0. So the reference ships the trap
  armed and simply never steps on it in normal play. Turning freeze time on
  in the pristine build would poison lean the same way. Treat that as a
  known reference bug to guard against, never as behaviour to copy.

Rules for our build, in priority order:

1. Gate the title screen with input and speed, never with dt. Pass real dt
   to every update from the first frame. A title backdrop that breathes and
   undulates is a feature anyway.
2. Guard every division by dt or h at the division site:
   `h > 0 ? (v - prev) / h : 0`. The controller acceleration lines are the
   first fix. Audit worm code for the same shape: phase advance, peristaltic
   rate, history sampling by travel distance, and any speed over dt term.
3. Clamp dt at the top of each update the way the controller does,
   `h = Math.min(dt, 1 / 30)`, and treat h 0 as a valid frozen frame:
   rewrite buffers from current state, push uniforms, advance nothing.
   Warm-up depends on this, since warm-up calls updates with 0 to compile
   pipelines.
4. Sanitize damped fields once at read time where a NaN would be fatal.
   Camera roll input is the prime candidate: a finite check on lean before
   `rig.update` costs nothing and caps the blast radius of any future NaN.
5. Keep the 100 ms dtMs clamp (`main.js:211`). It bounds every integrator
   after a hitch, worm undulation included.

Worm specific check from map 07: undulation phase ties to ground speed with
an idle breathing rate, and history sampling is distance driven at 0.6 m of
travel. Both shapes survive dt 0 cleanly, since zero travel adds zero
samples and zero phase. The clock accumulator for `wormTime` from
`r2-07-worm-body.md` adds dt, so dt 0 freezes breathing, which is correct
for a frozen frame. The worm is safe at dt 0 as long as rule 2 holds inside
it. The controller was the unsafe one.

## Black scene verdict

Verdict: the worm did not cause the black scene, and no worm mesh covered
the camera. The cause is the dt 0 NaN chain documented in
`r3-08-character-debug.md`, confirmed against the pristine order above.

Chain, in frame order terms: our title gate passed `gameDt = 0` into
`character.update` every title frame. Step 3 divided by h 0, lean and carve
went NaN permanently. Step 7 fed NaN lean into `rig.update`, camera roll
went NaN, the view matrix went NaN, and every vertex in every system
projected to NaN clip space. The frame became clear colour and post black.
Sky, terrain, worm, and prop toggles could never help, because the camera
itself was broken. Shot mode masked it by starting immediately, so QA never
saw the title path.

What this means for the worm slot: the slot after `figure.sync` is innocent
and stays. Even a perfect worm update draws nothing through a NaN view
matrix. Fix order matters though. Land the dt guard and the title gate
change first, confirm a visible title backdrop with finite lean, roll, and
camera rotation z in the console, then judge worm visuals. Any worm visual
verdict taken before that fix is void.

## Step 7 and Step 8 plan

No step list exists in `docs/company` yet, so this plan names the two steps
by their content. Step 7 is worm integration into the frame. Step 8 is
rider on back verification. If the CEO step numbering differs, the content
and order still hold.

### Step 7: worm in the frame, dt safe

1. Prerequisite, same commit or earlier: controller acceleration guard
   `h > 0 ? ... : 0`, title gate switched from dt 0 to input and speed
   gating, finite check on lean before `rig.update`.
2. Construct the worm after terrain and figure, register prepass and shadow
   caster before warm-up, `await worm.warmUp()` in the warm-up block after
   `wake.warmUp()`, matching the map 07 wiring.
3. Add the single line `worm.update(dt, character, terrain)` after
   `figure.sync(rig.camera.position)` and before `wake.update`.
4. Confirm the `wormTime` uniform wiring from `r2-07-worm-body.md` is in
   the material list and pushed per frame, so breathing compiles.
5. Checks: node syntax check on touched files, build pass, then real
   machine screenshots. Title backdrop with worm visible and breathing,
   click to start, straight ride, hard carve, breach arc. Console readouts
   finite: lean, carve, roll, `worm.riderBackY`, `worm.mouth01`.
6. Freeze time toggle test: turn it on and off mid ride. Scene must hold
   still and recover cleanly. This is the regression test for the whole dt
   rule set.

### Step 8: rider on back, contact truth

1. Apply `RIDER_BACK_OFFSET = 1.2` lift to the figure root, seeded so the
   title frame already stands on the back. Watch the ground smoothing seed
   issue from `r3-08-character-debug.md` finding 2, since a wrong spawn
   height puts the rider inside the worm or floating over it.
2. Verify feet against `worm.riderBackY` at rest, at speed, in a carve, and
   at breach peak. Amplitude envelope is zero at the rider station, so the
   platform should stay planted while head and tail swim.
3. Cloth ground collision still tests raw terrain height. Confirm the robe
   hem clears the back with the lift applied, screenshots from side and
   rear three quarter views.
4. Wake and spray read worm readouts after the worm update in the same
   frame. Confirm spray origin tracks the body sides in a carve with no
   one frame offset.
5. Only after these pass, tune head height and mouth openness against
   camera framing, per the open risk in map 07. Head centre near 3.6 m over
   the rider at full speed must clear the silhouette without blocking the
   view line.

## Summary

- Pristine order: input, controller, clamp, figure pose, contact, camera,
  post, sky, shadows, spells, terrain, figure sync, wake, spray, render.
- Worm slots after `figure.sync`, before `wake.update`. Controller, camera,
  cascades, and terrain are all final there, and wake plus spray still read
  fresh worm state.
- dt 0 into a division makes NaN, damp preserves NaN forever, and the
  pristine build only avoids this by never calling the controller with 0.
  Guard divisions, gate the title with input, keep warm-up dt 0 safe.
- Black scene verdict: NaN camera roll from the title dt gate. Worm is
  cleared. Fix dt first, then judge visuals.
- Step 7 integrates the worm dt safe. Step 8 proves the rider stands on the
  back in every regime.
