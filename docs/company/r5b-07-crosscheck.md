# R5B-07 Cross-check: movement dt rules in r5-11

Scope: read-only check of the dt claims and rules in `r5-11-movement.md`
against the current tree: `src/character/controller.js`,
`src/main.js`, and `src/core/camera.js`. This note is the only write.
No code was run. Line numbers are current-tree lines.

## Verdict

r5-11 is right on the core fault and it is still live. The current
controller is the riding version from maps 11 and r2-11, and it kept
the unguarded division. Every normal title frame still poisons lean,
carve, and the camera roll with NaN, and NaN never recovers. Two
r5-11 details are stale for the current tree (grip numbers, lean
formula), and the cross-check found three dt hazards r5-11 did not
list: a second dt=0 source, breach input firing during dt=0, and
1/h lean spikes from one-frame velocity events.

## Rule by rule

| r5-11 claim or rule | Current tree | Verdict |
| --- | --- | --- |
| `h = Math.min(dt, 1 / 30)`, upper clamp only, no lower bound, no substeps | `controller.js:165`, identical | Holds |
| Below 30 fps the sim runs in slow motion | Yes. `main.js:299` caps dtMs at 100, so dt tops out at 0.1 s, then the controller clamps to 1/30. At 10 fps real, movement advances at one third speed | Holds, with a split: objectives get unclamped `gameDt` (`main.js:359`) and figure, worm, rig, wake get unclamped `dt`, so only the controller slows down |
| dt=0 gives h=0, negative dt gives negative h | Yes. Nothing clamps the low side in `main.js` or the controller. `performance.now()` is monotonic, so negative dt needs a caller bug; the controller would then run thrust, grip, timers, and expDamp backwards | Holds |
| Semi-implicit Euler: velocity first, then position | Yes for thrust, grip, drag, bleed, then integrate at `controller.js:191-192`. Two exceptions: launch surge lands before the step and integrates the same frame; landing scrub in `_advanceBreach` runs after integrate, so the scrubbed velocity moves the character from the next frame | Holds with exceptions noted |
| expDamp terms are framerate independent; thrust, turn, grip, drag are linear in h | Yes. `expDamp` at `camera.js:391-392` is exact for a constant target. Steer and pedal targets are resampled each frame, so those are approximations in practice. Dip spring (`controller.js:327-332`) is explicit Euler on a spring with omega about 8.4 rad/s, stable at h=1/30 | Holds |
| Grip deletes 12.5 percent per frame at 60 fps, 25 percent at the clamp | Stale. Current grip rate is 10.5 at low speed easing to 7.0 at cruise, times 1.4 after landing, 1.0 airborne (`controller.js:428-430`). Deletion per frame: 17.5 to 11.7 percent at 60 fps, 35 to 23.3 percent at h=1/30, up to 49 percent at h=1/30 right after landing. Still capped by `Math.min(1, gripRate * h)`, so grip alone cannot overshoot past full deletion | Numbers stale, mechanism holds |
| Only two divisions: speed01 by a constant, acceleration by h | Almost. `speed01` divides by 37.5 (`controller.js:208`). Acceleration divides by h at lines 210-211, unguarded. `velocity.y` divides by h at line 204 and is guarded. Breach progress divides by `_breachTime`, a constant range 1.15 to 1.75, safe. Drag and bleed divide by speed `s`, guarded by `s > 0.0001` and `s > cap` | Holds |
| dt=0 chain: acceleration NaN, latAcc NaN, leanWant NaN, lean and carve NaN, carveLoad01 NaN | Re-verified. Title frames: `main.js:292` `started = !!SHOT`, line 322 `gameDt = started ? dt : 0`, line 323 update. h=0, velocity unchanged, lines 210-211 compute 0/0. Current leanWant (`controller.js:220-225`) adds a finite steer term to NaN latAcc, still NaN, times `(0.35 + 0.65 * surf)` with surf stuck at 0. `dampAsym` delegates to `expDamp`, NaN target gives NaN at any h. `carveLoad01 = abs(NaN) * 0` is NaN | Holds |
| NaN is absorbing; lean never recovers after the click | Yes. `expDamp(NaN, finite, rate, h)` stays NaN. No finite check exists anywhere in the controller or rig | Holds |
| Camera roll goes NaN and blacks the scene | Yes. `main.js:338` passes `character.lean` with real dt. `camera.js:280` rollTarget is `-lean * (0.07 + 0.06 * curve)`, NaN. Line 281 damps roll to NaN. `cam.rotation.set` writes NaN roll. Shot mode sets started true from frame one, so QA screenshots render | Holds |
| Secondary poison: figure, cloth, wake read NaN lean, carve, acceleration | Yes, with one exception. Figure roll, head yaw, pitch, contact lean, and wake carve read the NaN fields directly. Worm body is protected by accident: `worm.js:393-394` uses `controller.lean || 0`, and NaN is falsy, so the worm gets 0 | Holds, worm exempt |
| Root fix: guard both acceleration axes with `h > 0 ? ... : 0` | Still the right one-line fix. It matches the existing `velocity.y` guard at line 204 | Holds, not yet landed |
| Belt and braces: clamp h into [0, 1/30], zero derived signals at h=0, finite check on lean and carve | None of the three exists yet | Open |
| Safe rule 7: seed smoothed ground height on first update | Not done. `_groundSmoothY` starts at 0 (`controller.js:157`), position starts at origin, expDamp with h=0 holds Y at 0 through the title. On the first real frame Y moves about 35 percent of the gap to groundY at 60 fps, and `velocity.y` reports that jump divided by h, a large one-frame spike into cloth and camera | Open |
| Safe rule 8: guard new divisions and optional inputs, strict `=== true` for breach | Breach input uses strict checks (`controller.js:252`). Sprint too. The acceleration division is the one unguarded case left | Mostly holds |
| Safe rule 9: cap changes bleed, never snap | Done in the riding controller. Bleed rate 7 to 16 m/s per second, 9 to 18 while braking (`controller.js:452-460`) | Holds |

## Hazards r5-11 did not list

1. Second dt=0 source. `main.js:300` sets `dt = 0` when the
   freezeTime setting is on. That feeds dt=0 to the controller even
   after the click, mid-ride, with nonzero velocity. The division
   then gives x/0, which is Infinity or NaN depending on the frame,
   and lean poisons the same way. Any fix must cover freezeTime,
   and the test matrix needs a freeze toggle mid-carve.
2. Breach input fires during dt=0. `_readBreachInput` runs before
   the step with no h check. A Space press on the title screen
   launches: airborne true, surge velocity added, trauma added,
   buffer consumed, edge detection spent. The arc then sits at
   breach01 0 until real dt arrives, and the surge velocity is
   already in the bookkeeping. The same applies during freezeTime.
   Guard the launch on h greater than 0, or skip input reads when
   h is 0.
3. Lean spikes scale with 1/h. Acceleration is a finite difference,
   so one-frame velocity events report bigger acceleration at higher
   frame rates. Launch surge adds 0.8 to 2.3 m/s in one frame: at
   60 fps that reads as 48 to 138 m/s squared before projection,
   double at 120 fps. Landing scrub and the first-frame Y jump do
   the same. Lean saturates through the clamp, so the visible cost
   is lean pinning to full on launch and landing frames, harder at
   high refresh rates. If that pinning reads as a snap, cap the
   acceleration magnitude or exclude surge and scrub frames from
   bookkeeping.
4. dt=NaN passes straight through. `Math.min(NaN, 1 / 30)` is NaN,
   and every h-scaled term goes NaN in one frame. No current caller
   produces NaN dt, since dtMs comes from `performance.now()`
   differences. The h clamp in the belt-and-braces fix should map
   non-finite dt to 0 to close this for free. dt=Infinity is already
   safe: the min clamp turns it into 1/30.
5. Pulse fields clear on dt=0 calls. `landedPulse` and `breach01`
   reset at the top of update (`controller.js:170-171`) regardless
   of h. In the current main loop consumers read them the same
   frame, so nothing is lost. A future caller that updates twice
   per frame, or reads after a freeze frame, would miss the pulse.

## Recommended fix, smallest safe set

1. `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 30) : 0;`
   at `controller.js:165`. One line closes dt=0, negative dt, and
   NaN dt at the boundary.
2. Guard lines 210-211: `h > 0 ? (v - prev) / h : 0` on both axes.
   Keep this even with fix 1, since h=0 stays legal input.
3. Skip `_readBreachInput` when h is 0, so title and freeze frames
   cannot launch or spend the press edge.
4. Seed `_groundSmoothY` from terrain height on the first update,
   or snap when the gap is large, per r5-11 safe rule 7.
5. Optional self-heal: after computing lean and carve, replace
   non-finite values with 0. Cheap insurance for any future poison
   source.

## Test matrix additions

- Title 600 frames at dt=0, press Space during title, then click:
  no launch, lean, carve, roll, and camera rotation all finite.
- FreezeTime on mid-carve for 120 frames, then off: lean finite,
  no launch, ride resumes.
- First real frame after title: position.y on the ground line,
  velocity.y near 0, no camera kick.
- Launch and landing at 30, 60, and 120 fps: lean peak compared
  across rates, pinning accepted or capped by decision.
- Normal-load screenshot with no shot param, player POV, as r5-11
  safe rule 1 requires. A green sim with a black screen is the
  failure this round exists to prevent.
