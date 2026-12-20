# r9-004 surf-state: worm visibility tied to the eased surf blend

## Verdict

Gate the worm on `controller.surf`, the eased blend, and drive a geometric
breach from that same value: spine sunk 8.5 m under the sand at `surf = 0`,
rising head first as `surf` climbs, diving back as `surf` decays after RMB
release. `mesh.isVisible` flips only at the buried end of that travel, so the
player sees a breach and a dive, never a spawn. One file changes:
`src/worm/worm.js`. This fits the one-commit order.

A plain `isVisible = input.surf` toggle satisfies the letter of the order and
fails the eye: the full 63 m body (length at `src/worm/wormGeometry.js:7`)
appears in one frame. The eased blend already exists to prevent exactly that
kind of switch, and every other surf system spends it the same way.

## Evidence

Input chain, raw button to eased blend:

- `src/core/input.js:21` declares `surf: false` (RMB held).
  `src/core/input.js:68-70` sets it on `mousedown` button 2, only while
  pointer locked. `src/core/input.js:73-75` clears it on `mouseup`,
  `src/core/input.js:55` clears it on pointer-lock loss, and
  `src/core/input.js:111` clears it on window blur. No stuck-on path exists.
- `src/character/controller.js:57-59` declares `surf` (0 walking, 1 fully
  surfing, eased) and `surfActive`.
- `src/character/controller.js:120` copies `input.surf` into `surfActive`
  each update. `src/character/controller.js:123` eases the blend:
  `expDamp(this.surf, target, surfActive ? 2.6 : 3.4, h)`, with `expDamp`
  defined at `src/core/camera.js:234-236` as an exponential approach.
  Measured from that formula: `surf` crosses 0.06 at 0.024 s, 0.5 at 0.27 s,
  0.85 at 0.73 s, 0.93 at 1.0 s after RMB press. After release it falls
  through 0.5 at 0.20 s, 0.2 at 0.47 s, 0.06 at 0.83 s, 0.02 at 1.15 s.
  Surf physics itself starts at `surf > 0.5`
  (`src/character/controller.js:128`), so the blend leads the motion by
  roughly a quarter second. That lead is the breach window.
- `src/character/controller.js:155` shows the house pattern for spending the
  blend: `streak01 = surf * clamp((speed - 7) / 11, 0, 1)`, a product of the
  eased value with a second factor, never a boolean.

Wake gates, the precedent to copy:

- `src/vfx/surfWake.js:281`: wake lays samples only while
  `ch.surf > 0.06 && ch.speed > 1.6`.
- `src/vfx/surfWake.js:335`: sample strength is
  `ch.surf * clamp01((ch.speed - 2.2) / 9.0)`, so amplitude eases in with
  the blend and the wall grows from zero height. Visibility then follows
  amplitude: `src/vfx/surfWake.js:294` sets
  `mesh.isVisible = enabled && count >= 2 && maxAmp > 0.01`. The boolean
  flips only once the geometry has already shrunk to nothing. That ordering
  is the whole trick, and the worm needs the same ordering with sink depth
  playing the role of amplitude.
- `src/character/snowContact.js:77-78`: groove splats run while
  `surf > 0.02`, walk scuff while `surf < 0.98`. Both systems overlap during
  the blend, weighted by `surf` and `1 - surf`
  (`src/character/snowContact.js:174`, `:213`).
- `src/vfx/surfWake.js:309-313`: a fresh run after a gap over 0.25 s resets
  the spine, so a stale path never sweeps across the field. The worm needs
  the equivalent on each RMB rising edge (below).

Why the worm floats overhead at spawn today:

- `src/worm/worm.js:39` starts the mesh hidden, then
  `src/worm/worm.js:135-145` (`_upload`) sets `mesh.isVisible = true`
  unconditionally on every finite upload. `warmUp()` calls it at
  `src/worm/worm.js:259-261`, before the first frame, and `update()` calls
  it again at `src/worm/worm.js:231`. Nothing in `worm.js` reads
  `surf`, `surfActive`, or `input` at all. The worm is simply always on.
- The same mesh sits in the shadow render lists
  (`src/render/shadows.js:153-163`, registered at `src/worm/worm.js:44-46`)
  and the depth prepass list (`src/render/depthPass.js:111-115`, registered
  at `src/worm/worm.js:81-92`). The wake already relies on `isVisible` to
  gate all three passes together (`src/vfx/surfWake.js:256-259`, `:294`),
  so one flag on the worm mesh covers beauty, shadow, and prepass.

## Exact proposed change (src/worm/worm.js only)

1. Constants and state, near `STATIONS` at `src/worm/worm.js:14`:

   ```js
   const EMERGE_LO = 0.04;   // surf value where the breach starts
   const EMERGE_HI = 0.88;   // surf value where the worm rides fully up
   const SINK = 8.5;         // metres below spine height while hidden
   ```

   In the constructor, beside `this._mouth` at `src/worm/worm.js:40`:
   `this._emerge = 0; this._wasSurf = false;`

2. In `update()`, after the validity check at `src/worm/worm.js:205-208`
   and before history handling at `src/worm/worm.js:213`:

   ```js
   const s = Math.min(Math.max(ch.surf ?? 0, 0), 1);
   const t = Math.min(Math.max((s - EMERGE_LO) / (EMERGE_HI - EMERGE_LO), 0), 1);
   this._emerge = t * t * (3 - 2 * t); // smoothstep
   if (ch.surfActive && !this._wasSurf) this._history.length = 0;
   this._wasSurf = !!ch.surfActive;
   ```

   Clearing history on the rising edge makes the existing reseed at
   `src/worm/worm.js:215-218` lay 40 points trailing the current facing, so
   a turn made while walking never whips the body across the camera on the
   next press. History keeps updating while hidden, so the spine is always
   current at the moment of the breach.

3. In `_writeSpine()`, after the undulation offsets at
   `src/worm/worm.js:190-192`, sink each station with an arc stagger:

   ```js
   const local = Math.min(Math.max(this._emerge * 1.45 - (arc / WORM_LENGTH) * 0.45, 0), 1);
   y -= SINK * (1 - local);
   ```

   Head (`arc = 0`) reaches full height at `_emerge = 0.69`; tail
   (`arc = 63`) at `_emerge = 1.0`. Timing against the blend: at 0.15 s of
   RMB hold `surf` is near 0.32, `_emerge` near 0.30, head still sunk about
   4.8 m, fully buried. At 0.27 s `surf` crosses 0.5, `_emerge` near 0.57,
   head sunk about 1.5 m, back and mouth rim breaking the surface as surf
   physics engages. At 0.73 s `surf` is 0.85 and the whole body rides at
   spine height. SINK 8.5 m clears the largest radius 2.75 m
   (`src/worm/wormGeometry.js:10`) plus the head height offset 1.05 m
   (`src/worm/worm.js:155`) with about 4.7 m to spare for dune slope along
   the body.

4. Visibility ordering. In `_upload()` (`src/worm/worm.js:135-145`), delete
   the unconditional `this.mesh.isVisible = true;` at line 144 and keep the
   finite check plus texture update. At the end of `update()`, after
   `src/worm/worm.js:231`:

   ```js
   this.mesh.isVisible = this._emerge > 0.002;
   ```

   `_emerge` passes 0.002 only once `surf` exceeds about 0.06 on entry
   (head still sunk past 7 m, invisible under sand) and drops back through
   it near `surf = 0.06` on exit, 0.83 s after release, again fully buried.
   The boolean therefore flips while the geometry is underground in both
   directions. Shadow and prepass follow the same flag.

5. In `warmUp()` (`src/worm/worm.js:259-267`), after the three `whenReady`
   calls, add `this.mesh.isVisible = false;` so pipeline compilation during
   loading leaves a clean spawn even before the first `update()` runs.

Deliberate choices inside this change:

- No speed gate. The wake adds `speed > 1.6` (`src/vfx/surfWake.js:281`)
  because displaced snow needs motion. The order here ties appearance to
  the button, and thrust only starts at `surf > 0.5`
  (`src/character/controller.js:128`), so a speed term would delay the
  breach past the moment the player feels the surf engage.
- Exit takes about 0.5 s of visible dive after RMB release (`surf` 0.5 at
  0.20 s, head buried again near `surf` 0.2 at 0.47 s). Strict instant-off
  on release reintroduces the pop this change exists to remove. Flagging
  for Anthony: the worm appears only from holding RMB, and it leaves by
  diving once he lets go.

## Top risk

Slope exposure during the breach. Spine heights come from terrain height at
the head target (`src/worm/worm.js:147-155`) and history points keep the
height they were laid at, so a tail section crossing a hollow can sit
several metres over its local sand. During entry and exit that section can
show through a dune face earlier than the head breaches, reading as a slab
segment instead of a rising body. SINK 8.5 m covers a 4.7 m drop; a deeper
hollow defeats it. Mitigation if screenshots show it: clamp each station
height in `_writeSpine()` against `terrain.heightAt(x, z)` plus the sink
offset, one height sample per station per frame, 96 samples, same cost
class as the existing spine write.

## Test

1. Spawn, walk 10 s, turn in place: no worm, no worm shadow, in every
   frame. Screenshot at spawn and after the turn.
2. Hold RMB from standstill, capture at 0.15 s, 0.3 s, 0.75 s: buried,
   head breaching, full body riding. Head leads, tail follows.
3. Release RMB at speed, capture at 0.25 s and 0.6 s: body diving, then
   gone, with the wake groove still fading on its own schedule.
4. Tap RMB for 0.1 s (`surf` peaks near 0.23): at most a sand bulge from
   the back, never a full body, and no single-frame appearance.
5. Hold RMB, press Esc to drop pointer lock mid-surf: `input.surf` clears
   (`src/core/input.js:55`), worm dives and stays gone.
6. Walk a 180 degree turn, press RMB again: body trails the new facing
   from the first breach frame, no sweep across the camera.

## Live code check, added during this review

The gate landed in `src/worm/worm.js` while this note was being written, in
the same shape proposed above, with a dedicated `_emerge` ease driven from
`surfActive` (`src/worm/worm.js:224-228`, rates 2.0 in, 2.6 out) in place of
reading `controller.surf` directly. Assessment against the surf state:

- Timing holds together. Surf physics engages at `surf > 0.5`, 0.27 s after
  press (`src/character/controller.js:123`, `:128`). `_emerge` reaches 0.42
  at that moment and the head top crosses the sand near `_emerge = 0.48`,
  about 0.33 s after press, given the station sink at
  `src/worm/worm.js:194-197`. The breach lands just after the player feels
  thrust, which reads as cause and effect.
- Exit: `_emerge` decays through 0.48 about 0.28 s after release, head
  submerged by then, and `isVisible` flips at `_emerge <= 0.015`
  (`src/worm/worm.js:145`, `:229-233`) while the body sits metres under the
  sand. No pop in either direction.
- The rising-edge history clear (`src/worm/worm.js:226`) and the warm-up
  reset (`src/worm/worm.js:297-298`) match items 2 and 5 above. The
  per-station terrain height clamp (`src/worm/worm.js:188-193`) already
  covers the slope risk named above.
- Remaining delta worth one decision in the single commit: two eased values
  now describe one transition, `controller.surf` at rates 2.6/3.4 and
  `worm._emerge` at rates 2.0/2.6. Keeping both is fine while the rates
  stay paired as they are. Deriving `_emerge` from `ch.surf` through the
  smoothstep in item 2 removes the second clock and makes future tuning a
  one-place change. Either way, tune by screenshot at 0.3 s and 0.75 s of
  hold, per the test above.
