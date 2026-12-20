# r8-059 Step 8 riding: lift the rider onto the back

Employee 59, topic 8-riding. Proposal only. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-061, r7-065, r7-070
riding notes, plus current src/character/controller.js,
src/character/figure.js, src/core/camera.js, src/core/input.js,
src/main.js, src/worm/worm.js, src/worm/wormGeometry.js and
src/shaders/lib/worm.wgsl, line by line for the parts below.

## Where Step 8 stands

PROGRESS.md round 8: Step 8 riding pushing, gate pending. Worm head
tracks ahead of the rider, spine comes from path history, undulation
runs, mouth opens with speed, NaN guards sit on every write.
Current code matches that line. src/worm/worm.js _headTarget puts the
head 11 m ahead of rider facing, centre y at terrain height plus
1.05 m. update() pushes that point into _history once it moves past
0.45 m, caps history at 220 points, and _writeSpine resamples the
history by arc length into the 96 station spine texture. Sway is a
lateral sine, 0.55 m amplitude scaled by min(arc / 14, 1). Vertical
bob is 0.16 m scaled by min(arc / 18, 1). _upload scans the whole
texture for finite values, reseeds once on a bad value, then hides
the mesh and warns once if the reseed also fails. That guard design
stays as is. This note adds zero spine writes.

## Teach-back: original Snow Flow mechanism riding reuses

Original Snow Flow has zero mount system. Riding reuses surf mode.

- controller.js constants: SURF_MAX 19.5, SURF_THRUST 11.0,
  SURF_DRAG 0.42, SURF_TURN 2.35 rad/s, SURF_GRIP 7.5.
- input.js: right mouse held sets input.surf. Pointer lock loss and
  window blur clear it. WASD resolve to moveX and moveZ each frame.
- controller.js update(): surf eases toward the held flag at rate
  2.6 in and 3.4 out through expDamp from camera.js. Physics picks
  _surfStep once surf passes 0.5, else _walkStep. Pose, contact and
  wake blend across the full 0 to 1 range.
- _surfStep(): steer equals moveX times 0.85 plus camera yaw lead
  angleDelta(facing, rig.yaw) times 1.25, clamped to -1..1. Thrust
  runs along facing every frame with zero key held. Slope assist is
  terrain normal dot forward times -26, so downhill gains speed and
  uphill scrubs speed. S subtracts 14 and brakes. Lateral grip
  bleeds sideways velocity at rate 7.5, residual reads as drift.
  Quadratic drag plus the 19.5 cap set top speed. Hard carve at
  speed adds camera trauma as a rate.
- Grounding: XZ integrates velocity, terrain heightAt and normalAt
  sample the new spot, position.y eases to groundY at rate 26.
  Vertical velocity stays zero. Airborne state does not exist.
- Lean chain: acceleration equals velocity change divided by h.
  Lateral acceleration sets lean and carve. camera.js roll follows
  lean, FOV widens with speed01, pivot chases position plus 1.62 m.
- figure.js: rootY equals terrain heightAt at rider XZ, minus sink,
  plus hipY, plus bob. Surf feet sit at terrain heightAt minus sink,
  wide and staggered, blended by surf. The figure reads terrain
  height directly. Controller position.y alone moves zero bones.
- Gait freezes while surfing, so feet stay planted in surf stance.
  Wake and contact read surf and speed, and both stamp at terrain
  height, so the trench stays in the sand under any lift.

## The defect the gate shot will show: rider inside the worm

Maths from current values, straight surf run:

- Head sits 11 m ahead, so the spine station under the rider sits
  near arc 11 m once history fills.
- wormGeometry.js PROFILE radius at arc 11 m: between 2.45 at 6 m
  and 2.30 at 12 m, giving 2.325 m.
- Spine centre under the rider sits near terrain plus 1.05 m, from
  _headTarget history heights. Top of back sits near terrain plus
  1.05 plus 2.325, equal to terrain plus 3.375 m, plus or minus the
  0.16 m vertical bob scaled by 11/18, near plus or minus 0.10 m.
- Lateral sway at arc 11 m reaches 0.55 times 11/14, near 0.43 m.
  Back height under a centred rider drops by near 0.04 m at full
  sway. Small. Fixed lift survives sway.
- Rider feet and pelvis sit at terrain height today. Figure height
  is 1.79 m. Whole rider sits below the 3.375 m back line, inside
  the body tube, on every straight run. Camera pivot sits at
  terrain plus 1.62 m, also inside the tube radius near the rider.
- Surf still needs right mouse held. surf starts at 0. Walk mode
  leaves the worm trailing through the rider at walk speed.

Top recommendation: land the lift below as the next single commit,
gate it, then pin surf at 1 in its own commit per r7-070. Lift first
keeps the mount transition visible and reversible on the mouse.

## Exact smallest next diff proposal

Two files, four small edits, zero shader edits, zero new materials,
zero new uniforms, zero warmUp change.

### Edit 1: src/character/controller.js, NaN guard completion

Replace the h clamp at the top of update() with an early return.
Current clamp passes NaN dt straight through, since Math.max(NaN, x)
returns NaN, and the acceleration division then poisons lean, carve
and camera roll for good. SNOWFLOW_NOTES.md root cause 1 is this
exact chain.

```js
        // NaN guard: a dead clock means zero step and clean state.
        if (!Number.isFinite(dt) || dt <= 0) {
            this.footfall = false;
            return;
        }
        const h = Math.min(dt, 1 / 30);
```

### Edit 2: src/character/controller.js, rideLift field plus target

Constructor, beside the surf fields:

```js
        /** Metres the rider rises onto the worm back at full surf. */
        this.rideLift = 3.45;
```

Grounding line, position.y damp target:

```js
        const lift = Number.isFinite(this.rideLift)
            ? Math.min(Math.max(this.rideLift, 0), 4) * this.surf
            : 0;
        this.position.y = expDamp(this.position.y, this.groundY + lift, 26, h);
```

Camera pivot follows position.y, so the rig rises with the rider.
Speed, lean, carve, thrust and every feel number stay frozen.

Value check: feet land near terrain plus 3.45 minus sink 0.10 at
full surf, equal to terrain plus 3.35 m. Back top sits near terrain
plus 3.375 m. Feet plant 0.02 m into the back. Planted read, zero
float, zero deep sink. Bob moves the back plus or minus 0.10 m
under fixed feet, so feet kiss and press by turns. Gate shot judges
whether that reads as living body or as clipping.

### Edit 3: src/character/figure.js, root lift

In update(), after groundY reads terrain height:

```js
        const rideLift = Number.isFinite(ch.rideLift)
            ? Math.min(Math.max(ch.rideLift, 0), 4) * surf
            : 0;
        const rootY = groundY - this.sink + this.hipY + this.bob + rideLift;
```

### Edit 4: src/character/figure.js, surf feet lift

In _updateFeet(), surf branch sy line:

```js
                const lift = Number.isFinite(ch.rideLift)
                    ? Math.min(Math.max(ch.rideLift, 0), 4) * surf
                    : 0;
                const sy = this.terrain.heightAt(sx, sz) - this.sink + lift;
```

Walk plants stay at terrain height, so release of right mouse eases
surf to 0 and the rider settles back to the sand as the stance
blends out. Cloth anchors read bones, so scarf and cloak follow the
lift with zero cloth edits. Wake and contact keep terrain heights,
so the trench and spray stay in the sand. Spell aim reads camera
basis and figure joints, both already lifted.

## NaN guards, full list for this slice

- Controller: early return on non-finite or zero dt, footfall
  cleared, h capped at 1/30. The one dt division in the tree stays
  behind a finite positive h.
- rideLift: finite check plus clamp 0..4 at all three read sites.
  A bad lift value degrades to zero lift, rider on sand, scene live.
- Spine: existing worm.js guards stay untouched. Finite checks on
  controller position, facing and speed before any history write,
  400 m teleport reseed, segment lengths floored at 1e-6, full
  texture finite scan before upload, hide plus warn once on failure.
- Shader side: worm.wgsl wormSafeAxis floors axis length, scale
  clamps 0.05..2.0, station column clamps 0..95. Zero change here.
- main.js dt source guard from r7-070 stays queued as its own tiny
  commit. Controller guard above covers the division site first.

## Gate screenshot needed, Anthony Chrome, player POV

1. Load, wait 5 s, click in. Scene alive, horizon level, worm head
   and body visible, rider on sand, zero black canvas.
2. Hold right mouse, straight run 5 s. Shot at speed: rider feet
   planted on the back near arc 11 m, head and mouth clear ahead,
   body trailing behind, trench in sand below, scarf streaming.
3. Carve left then right at speed, two shots. Rider stays on the
   back through sway, lean and camera bank read, feet hold contact,
   spine stays under rider XZ through the turn.
4. Release right mouse. Shot mid settle and one at rest: rider
   eases down to sand, zero snap, zero leg stretch, zero black frame.
5. Uphill and downhill shots. Back height error from slope stays
   small, feet neither float nor bury past the ankle.
6. Console clean in every shot, zero shader errors.

Pass rule: feet on back in shots 2 and 3, clean settle in shot 4.
Fail on float or bury: tune rideLift by 0.15 steps, one value per
gate, zero other change.

## Risks

- Turning chord cut: history resample cuts corners, spine can drift
  sideways off rider XZ in hard carves. Shot 3 judges size. Fix, if
  needed, is a later spine slice, kept apart from lift.
- Slope error: head terrain height and rider terrain height differ
  on steep faces, fixed lift inherits that gap. Shot 5 judges size.
- Mount read: lift scales with surf blend at rate 2.6, rise takes
  near half a second. Fast rise may read as pop. Gate decides, then
  a slower lift ease earns its own commit if needed.
- Camera ground lift in camera.js still samples terrain only. Arm
  can clip the worm back on low pitch. Watch shot 3. Fix waits for
  its own slice.
- Reserved WGSL words stay banned as identifiers per
  SNOWFLOW_NOTES.md. This diff adds JS names only, zero WGSL edits.
- Always-riding pin and Space breach from r7-070 stay queued after
  this gate, each as its own commit with its own gate.

## Revert point

Revert the lift commit alone on any gate failure. Worm tracking,
shadow and prepass stay in place. Named commits in PROGRESS.md:
Step 7c prepass 71655e6, Step 7b shadow 4a49a5f, Step 7a beauty
62bbbad, each gate pending at last log line. Parent records the
Step 8 tracking hash at push time, and that hash plus this lift
commit form the two revert steps, newest first. Keep the controller
dt guard even if lift reverts. The guard stands alone.
