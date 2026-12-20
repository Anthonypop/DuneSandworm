# R5B-06 Cross-check: worm animation r5-07, Step 7 readiness

Employee 6, reassigned. Read-only cross-check of
`docs/company/r5-07-worm-animation.md` against the live tree
(`src/main.js`, `src/worm/worm.js`, `src/character/controller.js`),
plus `r5-06-worm-geometry.md` and `r5x-c01-worm-body.md` for scope.
Only this note was written. No code was run, built, or edited.

## Verdict

Step 7 is NOT ready to start as r5-07 writes it. The frame slot in
r5-07 is correct and already present in the live tree. Its stated
prerequisite is still missing, and that prerequisite is the black
scene cause. Land the dt fix first, prove a visible title backdrop,
then Step 7 becomes a small, safe wiring job.

## What r5-07 got right, verified in code

1. Frame slot. `src/main.js:357-358` already reads
   `figure.sync(rig.camera.position);` then
   `worm.update(dt, character, terrain);`, with `wake.update` and
   `spray.update` after it at lines 392-393. Controller, camera,
   shadow cascades, and terrain all settle before that line, exactly
   as r5-07 argues. Keep this slot in any rebuild.
2. Worm dt 0 safety. `worm.js:381` clamps h to 0 at dt 0, the clock
   and swim phase only add h, history sampling is distance driven,
   and a grep found no division by dt or h anywhere in `worm.js`.
   Warm-up calling `worm.update(0, ...)` at `main.js:258` is safe.
3. wormTime wiring. The uniform sits in the material list
   (`worm.js:297`), gets pushed per frame (`worm.js:1012`), and is
   declared and read in `worm.vertex.wgsl:51` and `:114`. Breathing
   compiles on paper. r5-07 step 4 is already done.
4. Warm-up registration. The worm constructs after terrain and
   figure (`main.js:177`), registers shadow caster and prepass
   (lines 179-180), and warms up at line 259. r5-07 step 2 matches
   the tree, with one ordering note below.

## What blocks Step 7

1. Title gate still feeds dt 0 to the controller.
   `main.js:322-323`: `const gameDt = started ? dt : 0;` then
   `character.update(gameDt, rig);` every title frame. This is the
   exact gate r5-07 says to replace with input and speed gating.
   It is still live.
2. Acceleration division still unguarded.
   `controller.js:210-211` divides by h with no h check, while
   `velocity.y` one screen earlier at line 204 already carries the
   `h > 0 ? ... : 0` guard. At dt 0, h is 0, acceleration goes NaN,
   `leanWant` goes NaN through `latAcc` (lines 218-225), and
   `dampAsym` preserves NaN in `lean` and `carve` (lines 227-228).
   r5-07 priority rule 2 names this fix first. It has not landed.
3. No finite check on lean before the rig. `main.js:338` passes
   `character.lean` straight into `rig.update`. r5-07 rule 4 asks
   for a finite check there as blast radius cover. Absent today.
4. Freeze time hits the same trap. `main.js:300` sets dt 0 under
   `S.freezeTime`, which flows into the same unguarded division.
   The r5-07 freeze toggle regression test would fail today.
5. NaN also enters the worm. `worm.js:393-394` reads
   `controller.lean || 0`; NaN is truthy, so it passes through, and
   `clampRange` at `worm.js:1065-1067` returns NaN for NaN input
   since both comparisons are false. Bend and roll state then go
   NaN and stay NaN. The worm is dt safe and NaN fragile. One
   finite check at worm entry, or the controller guard alone,
   closes this. The controller guard is the root fix.

Net effect today: title frames poison lean before the first click,
the rig rolls NaN, and the whole scene projects to black while the
HUD stays alive. That matches the reported screenshot and the
r5-07 black scene verdict. Any Step 7 screenshot taken before the
dt fix proves nothing about the worm.

## Scope conflict the CEO should settle before Step 7

r5-07 Step 7 integrates the full worm: mouth01 readouts, breach
arc checks, warm-up, the lot. r5-06 slices the same step into five
gated pieces (static tube, uniforms, shadow, prepass, spine bend),
and r5x-c01 narrows it further to body tube only, mouth and teeth
deferred. These plans disagree on what Step 7 ships. The sliced
plan fits the round 5 rule of one system at a time with gates, and
it isolates a black frame to one slice. Recommendation: adopt the
r5-06 slice order, keep the r5-07 frame slot and dt rules inside
every slice, and treat r5-07 Step 8 rider checks as the gate after
the spine bend slice.

One smaller ordering note: r5-07 puts `worm.warmUp()` after
`wake.warmUp()`. The tree warms the worm at `main.js:259`, before
spray and wake. Nothing in the worm warm-up reads wake state, so
either order works. Leave the tree order alone.

## Readiness checklist for Step 7

- [ ] Guard `controller.js:210-211` with `h > 0 ? ... : 0`.
- [ ] Replace the `gameDt = 0` title gate with input and speed
      gating, real dt from the first frame.
- [ ] Finite check on lean before `rig.update`, and at worm entry.
- [ ] Title backdrop screenshot in Anthony Chrome: scene visible,
      worm breathing, lean and roll finite in the console.
- [ ] Freeze time on and off mid ride: scene holds, then recovers.
- [ ] CEO picks the Step 7 scope: r5-06 slices recommended.
- [ ] Then wire the worm in the existing slot after `figure.sync`,
      one slice per screenshot gate.

## Summary

- Slot: correct, already in the tree, keep it.
- Worm internals: dt 0 safe, wormTime wired, warm-up registered.
- Blocker: title dt gate plus unguarded acceleration division,
  the black scene root cause, still unfixed.
- Scope: r5-07 full integration versus r5-06 slices. Pick slices.
- Step 7 readiness: ready to start the moment the dt fix lands and
  the title backdrop renders. Starting before that wastes a gate.
