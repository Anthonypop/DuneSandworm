# R5B-10 Cross-check: movement NaN chain against camera

Employee 10, reassigned. Scope: r5-11 movement NaN chain checked line by
line against r5-10 camera, current `src/main.js`, `src/character/controller.js`
and `src/core/camera.js`, the broken tree, and the pristine Snow Flow
reference. Read-only study. This note is the only write. No code changed.

## Verdict

Confirmed. Every link in the r5-11 chain exists in the current tree at the
cited lines, and the camera side receives the poison through exactly one
channel: `lean` into `rollTarget` into `roll` into `cam.rotation.z`.
`diff -q` reports no difference between the current tree and
`DuneSandworm-broken/` for `main.js`, `controller.js` and `camera.js`, so
this verdict covers both trees. A numeric replay of the exact formulas in
node gives acc, leanWant, lean, roll and post-click lean all NaN.

## Chain, cross-checked

1. Trigger, main. `src/main.js:292` sets `started = !!SHOT`, line 322 sets
   `gameDt = started ? dt : 0`, line 323 calls `character.update(gameDt, rig)`.
   Normal play feeds dt 0 on every title frame. Pristine
   `snowflow-reference/src/main.js:222` passes real dt and has no title gate.
   Shot mode sets `started` true from frame one, which is why QA captures
   rendered while normal play stayed black.
2. Birth, controller. `controller.js:165` sets `h = Math.min(dt, 1 / 30)`,
   so h is 0. Line 204 guards `velocity.y` with `h > 0`. Lines 210 and 211
   divide by h with no guard: `(0 - 0) / 0` is NaN on both axes. The pristine
   controller has the identical division at lines 142 and 143. The fault is
   latent upstream and triggered by the Dune title gate. A second trigger
   exists in current main: `S.freezeTime` at line 300 forces dt 0 even after
   the click, so the guard belongs in the controller regardless of the gate.
3. Spread, controller. Line 218 projects NaN acceleration into `latAcc`.
   Lines 220 to 225 build `leanWant` from `latAcc / 30 * 0.55` plus a steer
   term, clamp it, then scale by `0.35 + 0.65 * surf`. Surf is 0 at h 0, so
   the scale is 0.35, and NaN times 0.35 stays NaN. `Scalar.Clamp` passes
   NaN through, verified numerically. Lines 227 and 228 damp `lean` and
   `carve` toward NaN through `dampAsym` at line 501 into `expDamp` at
   `camera.js:391`, defined as `target + (cur - target) * exp(-rate * dt)`.
   A NaN target gives NaN at any dt, including 0. Line 229 makes
   `carveLoad01` NaN as well, since `Math.abs(NaN) * 0` is NaN.
4. Persistence. NaN is absorbing in `expDamp` from both sides. After the
   click, a finite target with a NaN current value still returns NaN, so
   `lean` and `carve` stay poisoned for the life of the page. The same holds
   for camera `roll`: fixing `lean` mid-session would leave `roll` NaN.
   Recovery requires a fresh page or an explicit finite reset.
5. Impact, camera. `main.js:338` calls `rig.update` with real dt and
   `character.lean`. `camera.js:280` sets
   `rollTarget = -lean * (0.07 + 0.06 * curve)`, lines 281 to 284 damp
   `roll` toward it, and lines 369 to 373 write `roll` into
   `cam.rotation.z`. Real dt in the rig gives no protection, because the
   NaN arrives in the target. A NaN rotation makes the view matrix NaN,
   every vertex projects to NaN clip space, and the frame renders black
   while the DOM HUD stays live. Mesh toggles and safe mode cannot repair a
   broken view matrix, which matches the observed debug behaviour.

## Camera isolation: lean is the sole poisoned input

The other rig inputs stay finite on title frames, which rules out the
competing camera theories:

- `speed01` is `Clamp(0 / SPRINT_BOOST_MAX, 0, 1)` at `controller.js:208`,
  so `curve` at `camera.js:165`, FOV at line 265 and arm stretch at line
  272 all stay finite.
- `targetPos` and `targetVel` stay finite. Position holds still at h 0,
  velocity stays 0, and `velocity.y` has its own h guard. Pivot spring,
  velocity lead and breach blend receive clean numbers.
- Yaw, pitch, distance and ground lift never read `lean`. Pitch clamp and
  basis signs match pristine, per r5-10. Eye placement was cleared with
  numbers in r3-10, and an underground eye would still show sky.
- No finite check exists in `controller.js` or `camera.js`. A grep for
  `isFinite` across `src/` finds guards in cloth, audio, HUD and props,
  with none on the lean to roll path.
- One consumer already defends itself: `worm.js:393` reads
  `controller.lean || 0`, and NaN is falsy, so the worm body stays clean.
  Figure roll and head yaw (`figure.js:282`, `figure.js:345`), cloth
  targets and wake carve (`surfWake.js:341`) read the poison directly.
  Those are symptoms downstream of the same birth point.

## Minor corrections to r5-11

None of these change the verdict. They keep the record exact:

- The lean formula in the broken tree uses divisor 30 with weight 0.55, a
  steer anticipation term, and a surf scale. The pristine divisor 26 form
  in the r5-11 teach-back describes the reference. The verdict section
  already uses the broken tree lines.
- Camera bank in the broken tree is speed shaped, `0.07 + 0.06 * curve`.
  The flat 0.085 coefficient is the pristine value, still present in the
  reference at `camera.js:147`.
- With a NaN target, `dampAsym` takes its release branch, since the
  magnitude and sign comparisons both return false. Release rate 4.2 still
  returns NaN, so the outcome matches r5-11.

## Root cause rank

1. Unguarded division by h, `controller.js:210-211`. The birth point and
   the root fix site. dt 0 is a legitimate input from a title gate, a
   pause, or freeze time, and the controller must tolerate it. Guard both
   axes the same way line 204 already guards `velocity.y`:
   `h > 0 ? (v - prev) / h : 0`.
2. Title gate feeding dt 0, `main.js:322`. The Dune-side trigger that woke
   the latent upstream fault on every normal load. The gate itself is a
   sound design once the controller tolerates dt 0. Skipping the update
   before the click is an equally valid shape. Either way, rank 1 still
   needs its guard, because freeze time reaches the same division.
3. Absorbing dampers with no finite check, `controller.js:227-228` and
   `camera.js:281-284`. The reason one title frame poisons the whole
   session and the click never recovers. A finite check on `lean`,
   `carve` and `roll` that resets to 0 turns a permanent black screen
   into a one frame glitch.
4. Unguarded camera trust boundary, `camera.js:280`. Lean arrives
   unclamped and unchecked, and its NaN lands directly in `rotation.z`,
   which amplifies one bad signal into a full black frame. Sanitize at
   the boundary: finite check with fallback 0, clamp to -1..1. This is
   belt and braces. Camera hardening alone leaves figure, cloth and wake
   reading poisoned lean and carve.
5. Shot mode masking in QA, `main.js:292`. `started` true from frame one
   meant every scripted capture ran with real dt and rendered. The bug
   only existed on the path players take. Acceptance must include a
   normal load with no shot parameter.

Ruled out: eye placement, pitch sign, ground lift, FOV and speed curve,
pivot spring, shader and post chain. Each receives finite inputs on title
frames, and none explains debug toggles and safe mode failing together.
The NaN view matrix explains all of it with one mechanism.

## Fix order and acceptance

1. Land the rank 1 guard alone. Test: normal load, no shot parameter,
   title visible, then click and ride. Console check before any click:
   `character.lean`, `character.carve`, `rig.roll` and
   `rig.camera.rotation.z` all finite.
2. Add rank 3 and rank 4 hardening in the same pass or the next. Test:
   inject NaN into lean for one frame in dev and confirm the frame
   recovers instead of staying black. Toggle freeze time and confirm
   the scene survives.
3. Keep shot mode captures as a regression check, and add the normal
   load title screenshot as a standing gate, per the screenshot order
   in COMPANY.md. Player POV verdict comes from Anthony desktop Chrome.
