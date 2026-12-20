# E2 Camera feel: FOV and shake plan, NaN guards

Dept E2 note. Read only audit of `src/core/camera.js`,
`src/character/controller.js`, and the rig call sites in `src/main.js`,
against `r5-10-camera.md`. No code changed. Numbers below are the live
build values, checked 2026-12-20.

## Current state in one line

The feel system is already well shaped: speed curve drives FOV, arm
stretch, lead, and banking together, breach pulses layer on top, and
shake is trauma based. The risks are double counted trauma from two
owners and a still open NaN path from the title gate into camera roll.

## FOV plan

Live values: baseFov 1.04 rad, about 59.6 degrees vertical. Target is
`baseFov * (1 + curve * 0.26) + breachBlend * 0.045 + launchPulse *
0.035 - landPulse * 0.04`, eased with expDamp at rate 4.6 widening and
2.3 relaxing. The shaped speedCurve anchors: brake 11 m/s reads 0.01,
cruise 26 m/s reads 0.64, W boost 30.5 m/s reads 0.84, full boost
37.5 m/s reads 1.

| State | curve | FOV target | Degrees |
|---|---|---|---|
| Brake / slow | 0.01 | 1.043 rad | 59.7 |
| Cruise | 0.64 | 1.213 rad | 69.5 |
| W boost | 0.84 | 1.267 rad | 72.6 |
| Full boost | 1.00 | 1.310 rad | 75.1 |
| Full boost plus breach plus launch | 1.00 | 1.390 rad peak | 79.6 |
| Touchdown squeeze | any | minus 0.04 rad | minus 2.3 |

Plan, keep and tune in this order:

1. Keep the single speedCurve as the shared driver. FOV, stretch
   (curve * 0.20), lead (0.05 to 0.16 s), and bank (0.07 to 0.13 rad)
   already agree with each other. Tuning one in isolation breaks the
   agreement and reads as swim.
2. Keep asymmetric easing. Widen fast at 4.6, relax slow at 2.3 gives
   surge on boost and exhale on release. If cruise feels nervous,
   lower the 0.26 gain to 0.22 before touching rates. Rates change
   timing feel, gain changes total kick. Test gain first.
3. Cap the stacked peak. Full boost breach launch reaches 1.390 rad.
   That is the widest the frame ever gets and it lands exactly when
   the worm leaves the sand, so some drama is wanted. If edge stretch
   on the worm head looks fisheye in POV shots, clamp fovWant to
   1.35 rad rather than cutting the breach terms. The clamp only
   bites at the stacked peak and leaves cruise untouched.
4. Keep the touchdown squeeze at minus 0.04 with the 0.5 m eye dip.
   Together they sell mass. Either alone reads as a glitch.
5. Zoom stays independent. distance 6 to 44 m, default 16 m, speed
   stretch multiplies the arm without writing distance. Do not fold
   FOV into zoom. Post chain reads cam.fov for projInfo and shadow
   cascades refit from FOV, so FOV changes are already downstream
   safe as long as post.update runs after rig.update, which main.js
   already guarantees.

Acceptance: POV screenshots at brake, cruise, full boost, breach peak,
and touchdown frame. Check worm head edge stretch at peak and rider
size change between cruise and boost. Rider should shrink slightly
and stay low in frame, never drift to centre.

## Shake plan

Live system: trauma 0..1, shake equals trauma squared, decay is
`dt * (0.75 + 0.9 * trauma)` so hard hits clear fast and leave a low
rumble. Position noise amplitude 0.28 m scaled by clamp(distance / 16,
0.7, 2.2), Z at 0.65 of that. Rotation noise 0.028 rad pitch and yaw,
0.055 rad roll, all gated at shake above 0.0001. Noise rates 19 for
position, 24, 22, 17 for rotation. Deterministic value noise, no
allocation. This core is sound. Keep it.

The problem is ownership. Trauma is added in three places:

| Source | Launch | Landing | Continuous |
|---|---|---|---|
| main.js | 0.35 on breachPressed | 0.55 on landedPulse | none |
| controller.js | 0.10 to 0.22 by launch01 | 0.16 to 0.46 by landingImpact | carve load above 0.25 adds (load minus 0.25) * 1.1 * h |
| Stacked total | 0.45 to 0.57 | 0.71 to 1.01, clamped at 1 | small |

Plan:

1. Pick one owner. Controller is the right owner because it knows
   launch01 and landingImpact, so shake scales with the arc. Main.js
   flat adds erase that scaling and push every landing near the
   clamp, where trauma squared stops distinguishing a soft landing
   from a dive landing. Remove or zero the main.js adds, then retune
   controller values up to fill the gap: launch 0.22 to 0.38 by
   launch01, landing 0.35 to 0.75 by landingImpact. Suggested
   starting point only, tune from POV video.
2. Keep carve rumble continuous and small. At full load it adds about
   0.83 per second against decay of 0.75 plus, so it sustains a low
   trauma near 0.1 to 0.2 in a hard carve and dies when the carve
   releases. That balance is correct. Do not raise it.
3. Keep amplitude scaling with distance. At 44 m zoom the factor caps
   at 2.2, giving 0.62 m position shake at full trauma, which reads
   at that range. At 6 m it floors at 0.7, giving 0.20 m, civilised
   up close. Roll at 0.055 rad, about 3.2 degrees at full trauma, is
   the dominant term. If players report seasickness, cut roll first,
   position second.
4. Add a shake scale setting later if settings work allows. One
   multiplier on shake after trauma squared, default 1, range 0 to 1.
   Accessibility win, zero feel change at default.

Acceptance: record POV at 6 m, 16 m, and 44 m for soft landing, dive
landing, and hard carve. Soft and dive landings must read visibly
different. If they look the same, trauma is still saturating.

## NaN guards

The known chain is still live in the current build. main.js passes
`gameDt = started ? dt : 0` into character.update on title frames.
Controller sets `h = min(dt, 1 / 30)`, so h is 0. velocity.y is
guarded with `h > 0`, but acceleration is not:
`(velocity.x - prevVelocity.x) / h` is 0 / 0, which is NaN. NaN flows
through latAcc into leanWant. Scalar.Clamp passes NaN through.
dampAsym and expDamp pass NaN through and a damped NaN stays NaN
forever. Lean and carve are NaN from the first title frame. main.js
passes character.lean into rig.update. Roll target and roll go NaN,
cam.rotation.z goes NaN, view matrix goes NaN, frame goes black with
live HUD. This matches the r3-08 and r5-10 verdict exactly.

Guard plan, root first, boundary second, output last:

1. Root fix in controller: guard acceleration the same way velocity.y
   already is. `h > 0 ? delta / h : 0` for both axes. Better still,
   stop feeding dt 0: gate the title by skipping character.update or
   by gating input and speed while passing real dt. Any division by
   dt or h anywhere gets the same audit. Search for `/ h` and `/ dt`
   across src before closing this item.
2. Boundary sanitize in rig.update, belt and braces. One bad input
   must never black out the frame again:
   - dt: finite and clamped 0 to 0.1, fallback 0.
   - lean: finite check, fallback 0, clamp minus 1 to 1. The rig
     currently trusts lean raw. This is the exact hole NaN roll
     entered through.
   - speed01: finite check, fallback 0, then clamp 0..1. Clamp alone
     does not stop NaN.
   - targetPos and targetVel: finite check per component. On failure,
     keep last good pivot target and zero velocity lead.
   - input.lookX, lookY, zoomDelta: finite check before the reservoir
     and zoom math. A NaN in the look reservoir poisons yaw and
     pitch permanently, same failure shape as roll.
   - groundAt return: finite check per probe. One NaN height makes
     need NaN, groundLift NaN, eye Y NaN.
   - addTrauma amount: finite check, fallback ignore. Math.min(1,
     NaN) is NaN, so one bad add poisons trauma, and Math.max(0, NaN)
     keeps it NaN through decay. Shake then writes NaN into position
     and rotation every frame.
3. Self heal damped state. After computing fov, roll, trauma,
   groundLift, distance, and pivot, a finite check resets any NaN
   field to its base value (fov to baseFov, roll and trauma and
   groundLift to 0, distance to distanceTarget). expDamp cannot
   recover on its own because NaN in cur stays NaN. The reset makes
   one poisoned frame cost one frame, not the session.
4. Keep the bug visible in dev. Sanitizing silently absorbs upstream
   bugs. Log a console warning with the field name when a guard
   fires, throttled to once per field per session. Production stays
   clean, dev still sees the root cause.
5. Same treatment for other lean and carve readers. Figure roll,
   cloth targets, and wake amplitude read the same poisoned values.
   Camera hardening alone leaves those broken. Fix at controller
   root, guard at each reader boundary only where cheap.

Helper shape, no allocation, module scope in camera.js:

```js
function fin(v, fallback) {
    return Number.isFinite(v) ? v : fallback;
}
```

Apply as `const leanIn = Scalar.Clamp(fin(lean, 0), -1, 1)` and the
same pattern for speed01, dt, and trauma adds.

## Verification

1. Normal load, no shot param, no click. Console read of
   character.lean, character.carve, rig.roll, rig.camera.rotation.z,
   rig.fov, rig.trauma. All finite on the title screen.
2. Click to start. Scene visible, carve left and right banks the
   horizon the correct way and settles.
3. Inject NaN into lean for one frame from console, then into
   speed01, then addTrauma(NaN). Frame recovers next tick, warning
   logged once per field, no black frame persists.
4. Freeze time and long hitch frame. Pivot does not fling, FOV does
   not jump.
5. POV screenshots at the five FOV states and three shake zooms
   listed above, viewed before calling feel done. Code inspection
   alone does not close a feel item.
