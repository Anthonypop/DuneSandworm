# R5x C6: Rider Mount Point

Dept C, seat 6. Read-only study. Sources: pristine
`~/workspace/snowflow-reference/src/character/figure.js`,
`src/character/controller.js`, `src/main.js`, checked against current
`src/character/figure.js`, `src/character/controller.js`, `src/worm/worm.js`,
`src/main.js`, `src/character/cloth.js`, `src/character/snowContact.js`, and
prior notes `08-rider.md`, `r2-08-rider.md`, `r3-08-character-debug.md`,
`r5-07-worm-animation.md`, `r5-08-rider.md`. This note is the only write.
No source files were changed.

## Pristine truth: there is no rootOffset

Pristine `figure.js` has no `rootOffset`, no `rootOffsetY`, and no mount
field of any kind. The figure grounds itself from the terrain, every frame,
in five places:

- Pelvis: `groundY = terrain.heightAt(gx, gz)` at the controller XZ, then
  `rootY = groundY - sink + hipY + bob`.
- Touchdown plant: `heightAt(nx, nz) - sink * 0.7`.
- Standing plant: damped toward `heightAt(plantX, plantZ) - sink * 0.7`.
- Swing target: `heightAt(nx, nz) - sink * 0.7`, plus the swing arc.
- Surf stance: `sy = heightAt(sx, sz) - sink`, feet lateral plus or minus
  0.17, staggered plus or minus 0.11, blended in by `surf`.

Two consequences drive the whole mount design:

1. The figure reads controller XZ, facing, surf, speed, lean, carve, cast,
   gait and acceleration. It never reads `controller.position.y`. Lifting
   the controller alone lifts the worm and the camera pivot. The rider
   stays on the sand.
2. Pristine grounding has one source of truth, `heightAt`, sampled fresh.
   There is no smoothed ground field in the figure and no seed to get
   wrong. Pristine controller Y is `expDamp(position.y, groundY, 26, h)`,
   and pristine main seeds `character.position.y = terrain.heightAt(0, 0)`
   before the first update, so the damped state itself starts correct.

`rootOffsetY` is a Round 1 addition in current `figure.js`, default 0,
added at the same five sites listed above. Default 0 reproduces pristine
ground behaviour exactly. That part of the design is sound and should stay.

## Mount math

Definitions, all metres, world Y unless stated:

- `Hc = terrain.heightAt(controller.x, controller.z)`, raw sand at centre.
- `P = controller.position.y`. Current controller sets
  `P = _groundSmoothY + breachHeight - dip`.
- `R = RIDER_BACK_OFFSET = 1.2`, exported by `worm.js`. The rider ring
  sits at signed distance `d = 0`, spine centre equals controller
  position, undulation amplitude is zero at that station, and `_writeBody`
  forces ring radius to exactly `R` at the rider ring, exempt from banding
  and the peristaltic pulse. Crown of the back: `P + R`, to within the
  pitch residual below.
- Current main wiring, per frame, after `character.update`, before
  `figure.update`:

```js
figure.figure.rootOffsetY =
    character.position.y + RIDER_BACK_OFFSET -
    terrain.heightAt(character.position.x, character.position.z);
```

That is `rootOffsetY = P + R - Hc`. Substitute into the figure:

- Pelvis ground line: `Hc + rootOffsetY = P + R`. The raw terrain term
  cancels exactly. Pelvis height:
  `rootY = P + R - sink + hipY + bob`.
- Riding foot target, per foot:
  `sy = heightAt(footX, footZ) + rootOffsetY - sink`
  `= P + R - sink + (heightAt(footX, footZ) - Hc)`.
  The bracket is the slope leak, covered below. On flat sand it is zero.
- Ankle: `sy + 0.09`, from `_poseLeg`.

Steady riding numbers at `surf = 1`. Sink damps to 0.008. Hip height damps
to `0.95 - (0.14 + 0.05 * speed01)`, so 0.81 at rest and 0.76 at full
speed01. Bob is `0.012 * sin(t * 2.3)`. Therefore:

| Quantity | Value relative to P |
| --- | --- |
| Worm spine centre, rider ring | 0 |
| Crown of back | +1.200 |
| Boot sole target, flat sand | +1.192 |
| Ankle | +1.282 |
| Pelvis, rest | +2.002 plus bob |
| Pelvis, full speed01 | +1.952 plus bob |

Leg check: hip joint sits 0.05 below pelvis along the body up axis and
0.10 lateral. Foot sits 0.24 lateral and 0.18 staggered. At rest the
hip-to-ankle vector is about (0.14, 0.67, 0.18), length about 0.71,
against a two-bone reach cap of `(0.44 + 0.37) * 0.995 = 0.806`. Knees
stay bent with margin. At full speed01 the length drops to about 0.66,
a deeper crouch. The mount never stretches the leg, because pelvis and
feet receive the same lift.

Regime behaviour of the formula:

- Grounded cruise: `P` tracks smoothed ground, so rider and worm ride the
  smoothed line together. Raw terrain ripples under the centre cancel out
  of the figure entirely. Good.
- Breach: `breachHeight` peaks at 3.2 to 8.5 depending on launch speed.
  It enters `P`, so `rootOffsetY` grows by the same amount and the rider
  stays glued through the arc. The worm spine rider ring also sits at
  `P`, with airborne falloff along the body. Same input, same height, no
  separation. A constant `rootOffsetY = 1.2` would fail here by the full
  breach height, leaving the rider on the sand while the worm flies.
  The constant is only correct while `P = Hc` exactly, which holds in
  warm-up after main seeds `position.y`, and almost nowhere else.
- Landing dip: `dip` subtracts from `P`, so figure and worm sink together
  through the settle spring. Contact reads as weight. Good.
- Carve: figure foot targets stay in a horizontal plane. Worm roll is
  `lean * 0.22` applied to ring frames. A circular tube rolled about its
  own spine axis presents the same surface, so roll changes hide pattern
  orientation and leaves mount height untouched. Do not switch the mount
  to `worm.riderBackY`: that readout is `spineY + ringR * upY`, and `upY`
  falls with roll, so at full lean it reports about `P + 1.171` while the
  true crown stays at `P + 1.2`. Feeding it to the figure would sink the
  rider about 29 mm in every hard carve, plus one frame of lag, since
  `worm.update` runs after `figure.update` in the frame. The analytic
  constant is the correct mount input. `riderBackY` stays a readout for
  spray and audio.
- Spine pitch: the one place the crown truly drops. Cross-section plane
  tilts with spine tangent, so crown height is `P + R * cos(pitch)`.
  Neighbour lift profile gives a few degrees grounded, worth about 2 mm.
  Breach arc lift adds slope near the rider worth roughly 7 mm at peak.
  Boots float by that much at most. Ignore it.
- Back curvature: feet at lateral 0.24 on a 1.2 radius tube. Hide height
  under each boot centre is `P + sqrt(1.2^2 - 0.24^2) = P + 1.176`.
  Boot sole target is `P + 1.192`, so each boot floats about 16 mm over
  the hide at its centre, while the crown between the boots rises to
  `P + 1.2`, 8 mm above sole level. Read: boots grip either side of a
  ridge, toes out 0.38 rad. That is plausible and probably reads well.
  If screenshots show hovering, raise riding sink from 0.008 toward
  0.016 as the single knob. At sink 0.024 the sole touches hide at boot
  centre and the crown pokes 24 mm into the space between boots. Tune
  from a side screenshot, never from arithmetic alone.
- Surf blend: every foot path, plant, swing and riding target, carries
  `rootOffsetY`, so blending `surf` from 0 to 1 widens the stance on the
  back with no fall to the sand in between. At spawn `surf` eases in at
  rate 2.2, so the title stance takes about a second to reach full width
  and crouch. Seeding `surf = 1` before warm-up pose would give the title
  frame the finished stance. Optional, visual call for the CEO.

## Slope leak: the one real mount error left

The bracket term `(heightAt(footX, footZ) - Hc)` reintroduces raw terrain
slope into a stance that stands on a horizontal tube. Foot offset from
centre has magnitude `sqrt(0.24^2 + 0.18^2) = 0.30`. On a 17 degree face,
gradient about 0.3, each foot shifts up to 0.09 from the mount plane and
the two feet can differ by up to 0.18, since their offsets point opposite.
On a slip face near 32 degrees, gradient about 0.62, the shift reaches
0.19 per foot. One boot buries into the hide, the other hovers, on
exactly the steep faces where screenshots look best. During breach the
same term drags raw ground variation back into a rider who should be
fully airborne with the worm.

Along-track spine shape accounts for only about 1 cm of this. Lift profile
slope near `d = 0` moves spine centre by roughly 0.01 at the staggered
foot stations, and radius change there is smaller still. The lateral
component has no counterpart in the tube at all.

Smallest fix, for the figure owner, one line in the surf branch of
`_updateFeet`: sample the centre ground, matching the pelvis, so the
stance is a plane at mount height.

```js
const sy = this.terrain.heightAt(ch.position.x, ch.position.z)
    + this.rootOffsetY - this.sink;
```

Walk plants and swing targets keep per-foot terrain sampling, which is
pristine behaviour and correct on sand. Only the riding stance changes.
Equivalent cleaner contract for a later step: pass an explicit `mountY`
into the figure and let the surf branch use it directly, with
`rootOffsetY` retired. That is a bigger diff touching main, figure and
every reader of `footPos`. The one-line version keeps the API and fixes
the geometry. Either way, acceptance is feet at equal Y on a slope.

Consumers already agree with the lift. Cloth pins follow figure joints,
so garments ride up automatically. Cloth ground collision tests raw
`heightAt + 0.012` for robe hem rows only, which sits a full back-height
below the boots while mounted, so it stays inert until a hem truly
reaches the sand. `snowContact` stamps the worm trench from controller
position and only stamps boot prints while `stepping`, which the riding
controller holds false, so lifted `plant` values never print on sand.
Spray origins read `position.y` plus small offsets and track the worm.

## Ground seed bug: mechanism

Current controller added a second ground state that pristine never had:

- Constructor: `position = (0, 0, 0)`, `groundY = 0`,
  `_groundSmoothY = 0`.
- Main then sets `character.position.y = terrain.heightAt(0, 0)`. The
  smoothed field stays 0. Nobody seeds it.
- First `character.update` overwrites the seeded value:
  `_groundSmoothY = expDamp(_groundSmoothY, groundY, 26, h)`, then
  `position.y = _groundSmoothY + breachHeight - dip`.
- On the title screen the gate passes `gameDt = 0`. `expDamp` at dt 0
  returns its current value, so `_groundSmoothY` holds 0 and
  `position.y` snaps to exactly 0 for every title frame.
- Mount formula then gives `rootOffsetY = 0 + 1.2 - Hc`, figure ground
  line lands at absolute 1.2, worm spine centre sits at 0, crown at 1.2.
  Rider and worm still agree with each other. The pair as a unit sits at
  the wrong world height, buried by `Hc` when spawn sand is above zero,
  floating by `Hc` when below. Camera pivot targets controller position,
  so title framing inherits the same error.
- After the click, `_groundSmoothY` heals toward ground at rate 26, time
  constant about 38 ms, roughly 95 percent settled in 115 ms. During the
  heal, `velocity.y = (position.y - prevY) / h` spikes: first frame at
  60 fps moves about 35 percent of the gap, so `velocity.y` reads about
  `21 * Hc` metres per second. Camera breach detection keys off vertical
  velocity with a threshold near 5, so a spawn height past about 0.25
  can trip a false breach blend. Cloth, settled once during warm-up at
  the correct height, gets dragged through the same excursion by its
  pins, with the robe hem ground test at raw terrain height fighting the
  drop whenever `Hc` is positive.

Warm-up itself mounts correctly, by accident of ordering: main seeds
`position.y`, warm-up sets constant `rootOffsetY = 1.2`, formula and
constant agree while `P = Hc`, figure poses on the back, cloth settles
there. The first title controller update is what breaks it. Any check
that only inspects warm-up or shot mode will miss the bug. Shot mode
starts immediately, so the heal finishes before anyone looks.

## Ground seed avoidance: recipe

Rule: seed every ground state from the same sample, at the same moment,
before the first update of any kind. The triple
`position.y = groundY = _groundSmoothY = heightAt(spawnX, spawnZ)` must
hold at spawn, at restart, and after any teleport. Breach and dip state
zero at the same moment. `rootOffsetY` then comes from the per-frame
formula, which yields 1.2 at a grounded spawn with no special case.

Recommended implementation, controller owner, lazy seed on first update.
It survives main moving the spawn point after construction, which a
constructor seed cannot, since main sets spawn height after `new
CharacterController(terrain)`:

```js
// constructor
this._groundSeeded = false;

// in update, after groundY is sampled, before the damp
if (!this._groundSeeded) {
    this._groundSmoothY = this.groundY;
    this._groundSeeded = true;
}
```

Plus a public reseed for restart and teleport paths, so future callers
never poke the private field:

```js
seedGround(x, z) {
    this.position.x = x;
    this.position.z = z;
    this.groundY = this.terrain.heightAt(x, z);
    this._groundSmoothY = this.groundY;
    this.position.y = this.groundY;
    this.breachHeight = 0;
    this._dip = 0;
    this._dipVel = 0;
    this._groundSeeded = true;
}
```

Supporting rules, each cheap, each closing a door the bug used:

1. Title gate passes real dt and gates input and speed instead, per
   `r5-07-worm-animation.md`. With real dt the seed error would still
   show for a few frames, so this rule complements the seed, and the
   seed complements it. Both land.
2. Guard the acceleration division, `h > 0 ? (v - prev) / h : 0`, so a
   frozen frame can never poison lean and carve. Separate bug, same
   title path, fix in the same commit.
3. Warm-up uses the per-frame mount formula in place of the constant
   1.2, one source of truth. Order: seed ground, set `rootOffsetY` from
   formula, `figure.update(0)` so cloth settles at mount height,
   `worm.update(0, character, terrain)`, then pipeline warm-up. Cloth
   settle is one-shot behind `_needSettle`, so whatever height the first
   figure update sees is baked into garment rest state. That height must
   be the mount height.
4. Worm history already reseeds on jumps over 10 m and after warm-up.
   Restart paths that move the rider call `seedGround` and let the worm
   teleport guard handle the spine, or reseed both in the same place.
   Rider, worm and camera pivot must never hold three different ground
   beliefs in the same frame.

## Frame order, confirmed

Current main order is correct for the mount and should stay:
`character.update` settles `P`, clamp to play area, set `rootOffsetY`
from formula, `figure.update` poses and settles cloth, `contact.update`
reads feet, camera, shadows, `figure.sync`, `worm.update`, wake, spray,
render. Mount input is analytic, so worm updating late costs nothing.
Moving `rootOffsetY` assignment after `figure.update` would lag the
rider one frame behind the worm through every breach. Keep it where it
is.

## Acceptance checks

Numeric, runnable in a stub harness or console on a real machine:

1. Flat terrain `Hc = 10`, grounded. Expect `rootOffsetY = 1.2`, boot
   sole Y 11.192, pelvis Y about 12.002 at rest, crown 11.2.
2. Breach peak, `P = Hc + 8.5`. Expect `rootOffsetY = 9.7`, sole Y
   `Hc + 9.692`, crown `Hc + 9.7`. Separation stays 8 mm, the sink.
3. Slope face, gradient 0.3 or steeper, riding across the fall line.
   After the slope leak fix, both `footPos` Y values equal within 1 mm.
   Before the fix they differ by up to 0.18. This is the regression test
   that proves the fix.
4. Title screen, no click, 120 frames. `character.position.y`,
   `rootOffsetY`, `lean`, `carve`, camera roll all finite and steady,
   rider standing on the back in the title backdrop screenshot.
5. Spawn with `heightAt(0, 0)` well away from zero. First rendered frame
   already has spine centre at sand level, crown 1.2 over it, boots on
   the crown. No heal motion in the first second.
6. Hard carve at speed. Boot sole Y relative to `P` holds 1.192 while
   `worm.riderBackY` dips toward `P + 1.171`. Confirms the mount ignores
   the roll readout.
7. Freeze time toggle mid ride, on then off. Pose holds, then recovers,
   no NaN in lean, carve, roll or skin matrices.
8. Screenshots, side and rear three quarter, grounded and breach peak:
   boots on hide with no hover gap past the 16 mm curvature allowance,
   robe hem clear of the back, crown ridge visible between boots.

## Summary

- Pristine figure grounds from `heightAt` only and ignores controller Y.
  `rootOffsetY` is our addition, default 0 keeps pristine behaviour.
- Mount invariant: `rootOffsetY = P + 1.2 - Hc` puts boot soles 8 mm
  under the crown and pelvis about 2.0 over spine centre, grounded,
  carving and through breach, with leg bend to spare.
- Constant 1.2 works only while `P = Hc`. The dynamic formula is the
  mount. `worm.riderBackY` is a readout with roll error and frame lag,
  never a mount input.
- Slope leak: per-foot terrain sampling tilts the stance plane on steep
  faces by up to about 0.19 per foot. One-line fix samples centre ground
  in the surf branch.
- Ground seed bug: `_groundSmoothY` starts at 0, main seeds only
  `position.y`, first update overwrites it, title dt 0 freezes the error.
  Rider and worm stay glued to each other at the wrong world height.
- Avoidance: seed `position.y`, `groundY` and `_groundSmoothY` from one
  `heightAt` sample before first update, lazy seed flag plus a public
  `seedGround` for restart and teleport, real dt on the title screen,
  guarded acceleration division, warm-up mount from the same formula so
  cloth settles on the back.
