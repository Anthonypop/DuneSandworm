# Dept A5 Reading Academy: Character Reader

Scope: read-only teach-back from the pristine files in
`~/workspace/snowflow-reference/src/character`, read line by line:
`character.js` (520 lines), `controller.js` (305), `cloth.js` (575),
`figure.js` (619), `build.js` (756), and `snowContact.js` (280).
Focus: skeleton, cloth, controller, and the dt rules that bind them.
No source files were changed. This note is the only write.

## The one-paragraph model

`controller.js` owns motion state and nothing visual. `figure.js` turns
that state into an 18-bone procedural pose with planted feet and two-bone
IK. `cloth.js` runs Verlet garment tubes whose particles chase skinned
targets from that pose. `build.js` authors all geometry once at load.
`character.js` owns the three meshes, their materials, and one small float
texture that carries every per-frame transform to the GPU: bone matrices
in rows 0 to 3, cloth nodes from row 4 on. `snowContact.js` is a pure
consumer that turns foot plants and surf state into terrain brushes.
Data flows one way per frame, and each fact has exactly one writer.

## Controller: motion state, two modes, one integrator

### State contract

The controller publishes: `position`, `velocity`, `prevVelocity`,
`acceleration` (planar, y stays 0 in velocity), `facing` yaw, `speed`,
`speed01` (speed over `SURF_MAX` 19.5, clamped), `surf` blend 0 to 1,
`surfActive`, `lean` and `carve` (signed, right positive), `streak01`,
gait fields (`gaitPhase`, `stepping`, `footfall`, `footIndex`, `footPos`,
`footImpact`), `groundY`, `groundNormal`, and the cast fields (`cast`,
`castAimX/Y/Z`) written by the spell system. Cast lives here on purpose:
the figure already reads the controller for everything, and a second
source of "what is the character doing" is how arms and legs disagree.

Inputs are equally narrow: `input.moveX`, `input.moveZ`, `input.sprint`,
`input.surf`, plus the camera rig for flat forward, flat right, `yaw`,
and `addTrauma`. Terrain contract is two calls: `heightAt(x, z)` and
`normalAt(x, z, out)`.

### Walk step

Camera-relative wish direction, normalised, scaled to `WALK_SPEED` 2.5
or `RUN_SPEED` 5.4. Normalising discards analogue magnitude: any input
past 0.001 asks for full speed. Velocity moves toward the wish by at
most `WALK_ACCEL * h` (26 per second) per axis, clamped component-wise.
Facing eases toward travel direction with `angleDamp` at rate 11, which
takes the shortest arc. With no input, speed decays linearly at
`WALK_DECEL` 30 per second along the current velocity direction.

### Surf step

Steer is `moveX * 0.85` plus the signed angle from facing to camera yaw
times 1.25, clamped to -1..1. Facing turns at `SURF_TURN` 2.35 rad/s at
full steer. Thrust runs along facing: `SURF_THRUST` 11.0 plus slope
assist, where slope assist is the negative dot of terrain normal XZ with
facing XZ, times 26. Downhill adds, uphill scrubs. Holding back
(`moveZ < 0`) subtracts 14 from thrust. Lateral velocity is killed by a
grip fraction `min(1, SURF_GRIP * h)` with `SURF_GRIP` 7.5; the residual
lateral velocity is the drift. Drag is quadratic in form:
`0.42 * s * s * 0.02 + 0.9` metres per second of speed loss, then a hard
cap at `SURF_MAX` 19.5. The cap uses the pre-drag speed `s`, so a capped
frame lands slightly under the max. Camera trauma is added as a rate,
`(load - 0.25) * 1.35 * h` when steer load times speed fraction passes
0.25, so it settles against the rig decay instead of spiking.

### Mode blend and integration

`surf` eases toward 1 or 0 with `expDamp` at rate 2.6 entering and 3.4
leaving. The integrator choice is a threshold: `surf > 0.5` runs the
surf step, otherwise the walk step. Only one step runs per frame; the
blend shapes pose, lean scale, gait gating, and streaks while velocity
carries across the switch untouched. That carry is the whole feel:
momentum survives mode changes because nobody zeroes it.

Position integrates planar velocity, then `position.y` eases toward
`groundY` at rate 26 so micro-ripples do not jitter the rig. Note the
figure ignores `position.y` and reads `terrain.heightAt` itself; the
eased y serves other consumers.

### Derived signals

Acceleration is `(velocity - prevVelocity) / h`, computed after the
step. Lean projects acceleration onto the character right vector,
divides by 26, clamps to -1..1, scales by `0.35 + 0.65 * surf`, then
eases at rate 6.5. Carve eases toward the same target at rate 9, so
wake shaping leads body roll slightly. `streak01` is `surf` times
`clamp((speed - 7) / 11, 0, 1)`: deadbanded well above walking pace.

### Gait events

Phase is distance-driven: `gaitPhase += speed * h / stride`, wrapped to
0..1, with stride `1.55 * (0.72 + 0.28 * min(1, speed / RUN_SPEED))`
metres per full cycle. Footfalls fire when phase crosses 0.5 or wraps,
two plants per cycle, left at phase under 0.5. `footPos` offsets 0.17 m
to the planting side. `footImpact` is `clamp(0.35 + speed / RUN_SPEED,
0, 1.3)`.

`stepping` is the single shared gate: true only when `surf <= 0.5` and
`speed <= RUN_SPEED * 1.2`. The speed clause covers the surf run-out,
where momentum outlives the blend and a distance-driven gait would
answer 19 m/s with a 12 Hz leg blur. When not stepping, phase resets to
0 and no footfall fires. The figure and the contact system read this
flag instead of re-deriving it.

## Skeleton: figure.js

### Bones and bind pose

Eighteen bones, indices exported and shared by cloth and build:
0 root, 1 spine, 2 chest, 3 neck, 4 head, 5 hood, 6 to 8 left upper,
fore, hand, 9 to 11 right upper, fore, hand, 12 to 14 left thigh, shin,
foot, 15 to 17 right thigh, shin, foot. `BONE_COUNT` is 18.

Bind pose is a flat table, nine floats per bone: joint position, bone
direction, front reference. The figure is 1.79 m with pelvis at 0.95,
long in the leg and narrow in the shoulder, because the silhouette is
read at fifteen metres through a robe. Bone local +Y runs from joint
toward child, so a hanging arm has +Y pointing at the floor. Geometry is
authored in bind-pose world space and skinned by `world * inverseBind`.
Four flat arrays hold `world`, `bind`, `invBind`, and `skin` matrices,
plus `joint` world positions that cloth collision reads. Segment
lengths: thigh 0.44, shin 0.37, upper arm 0.28, forearm 0.26.

`composeBasis(yaw, pitch, roll)` builds an orthonormal frame: yaw first,
then pitch about its own right axis, then roll about its own forward
axis. Positive pitch leans forward; positive roll tips right, matching
the sign of controller `lean`. `_setBone` completes each frame from a
bone axis and a front reference via `setFrameFromDir`.

`solveTwoBone` is analytic IK by the cosine rule. The target is pulled
inside 99.5 percent of full reach, since a fully extended leg reads as a
stiff peg. The pole direction is orthogonalised against the root to
target axis every call, which decides knee and elbow bend direction as
the axis swings through a stride. Degenerate cases fall back to a down
axis and a forward pole.

### Feet: plant, hold, swing

This is the load-bearing idea. Stance foot world position is written
exactly once, on touchdown, into `plant`, then read unchanged for the
whole stance while the body travels over it. Leg IK reaches that fixed
point. A stance foot cannot slide because no code path moves it.

Stance and swing derive from the controller gait phase, left foot
leading, right half a cycle behind. Duty factor runs 0.66 walking to
0.46 running, so walk keeps double support and run gains a flight phase.
Touchdown target is half a stride ahead: `0.34 + 0.42 * run` metres
forward, 0.105 m to the side, at terrain height minus `sink * 0.7`.
That half-stride must agree with the controller stride or feet skate.
Swing interpolates from the old plant to the live touchdown target with
smoothstep easing and a sine arc of `0.055 + 0.12 * run` metres; the
target keeps updating as the body moves, so the foot aims where the
body will be. Standing still eases both plants back under the hips at
rate 7, the one sanctioned exception to frozen plants. `footWeight`
eases toward 1 in stance and 0 in swing at rate 22; it drives foot roll.
`touchdown[f]` is true for exactly the touchdown frame and drives spray
and splats downstream.

Surfing blends both feet toward a board stance by the `surf` factor:
0.17 m lateral each side, staggered 0.11 m along facing, at terrain
height minus full `sink`. Blended, never snapped.

### Body attitude and spine

Pitch wants `0.10 * run + 0.012 * clamp(forwardAccel, -9, 22) +
surf * (0.30 + 0.16 * speed01)`, eased at rate 7. The acceleration clamp
exists because surf entry and exit accelerations would otherwise throw
the torso twenty degrees. Roll is `lean * (0.16 + 0.34 * surf)` at
rate 8. Bob is a twice-per-stride pelvis drop, up to 0.028 m at full
run, suppressed by surf, eased at rate 18. Crouch lowers hip height
from 0.95 by `0.035 * run + surf * (0.13 + 0.05 * speed01)`, rate 9.
Sink settles from 0.045 m standing to 0.10 m surfing, rate 4; it stands
in for deformation depth on the CPU so no GPU readback is needed.
Root height is `groundY - sink + hipY + bob`.

Pelvis yaw counter-rotates against the shoulders by
`(1 - surf) * 0.13 * run * sin(2 * PI * gaitPhase)`; chest twists back
at -1.5 times that, pitches a little further, rolls at 1.15 times.
Spine sits 0.11 m up the pelvis axis, chest 0.31 m, neck 0.20 m past
chest, head 0.09 m past neck. Head pitch cancels 62 percent of chest
pitch for stabilisation, head yaw leans against carve at -0.22 times
lean. The hood bone is a lagged copy of head orientation, yaw rate 11
and pitch rate 9 against absolute targets, which reads as fabric where
exact tracking reads as a helmet. Note the hood yaw target is absolute
facing, so a fast turn wraps through the damp the long way only if
facing itself jumps; facing is continuous, so the lag stays small.

### Arms and legs

Legs: hip joint rides the pelvis frame at 0.10 m side offset and 0.05 m
below root. Ankle target is foot position plus 0.09 m. Knee pole points
forward and 0.22 outward. Foot bone rolls toe-down by
`(1 - footWeight) * 0.55` radians in swing, flat under load. The
comment promises ground-normal folding; the code as read does not sample
a foot normal, and `footNormal` is allocated but never written after
construction. Trust the code.

Arms: shoulder rides the chest frame at 0.185 m side and 0.14 m up.
Three hand targets blend in order. Walk: counter-swing against the legs,
amplitude `(0.20 + 0.42 * run) * (1 - surf)`, hand 0.43 m below shoulder
and 0.11 m out, plus a slow idle drift so a standing figure is never
perfectly still. Every offset stays inside the 0.54 m arm reach, since a
target at full extension locks the elbow into a pole. Cast: blended by
`ch.cast`, right hand leads along the aim direction (0.52 along, 0.26
lift, wide), left hand trails low and inboard; it composes with walk
swing rather than replacing it. Surf: blended by `surf`, hands 0.33 m
out and 0.24 m forward, trailing arm rising with carve at
`0.02 + carve * sgn * 0.22`. Elbow pole points back, out, and down.
Hand bone continues the forearm direction. `handPosition` exposes a
point 0.09 m along the hand bone for spell emitters.

Finally `skin = world * invBind` per bone and joint positions copy out
of the world matrices. That pair, `skin` and `joint`, is the entire
output contract to cloth and GPU upload.

## Cloth: cloth.js

### Panels

Four closed tubes from `makePanels()`: robe, mantle, sleeve0, sleeve1.
Each `ClothPanel` is `cols` around by `rows` down, ring wrapping from
last column to first. State is typed arrays: `bindPos`, `pos`, `prev`,
`target`, `bone`, `pinRate`, and rest lengths `restU` (around), `restV`
(down), `restB` (two rows apart, for bending), all measured from the
bind pose in `finalise()`. The authored shape is the rest shape, so
pleats baked into bind pose are preserved by constraints and travel
with the garment.

| Panel | Grid | Particles | Render grid | Bone anchor | Collision mask | Ground rows |
| --- | --- | --- | --- | --- | --- | --- |
| robe | 36 x 12 | 432 | 72 x 32 | root | torso, legs | 2 |
| mantle | 28 x 7 | 196 | 64 x 22 | chest | torso, both arms | 0 |
| sleeve x2 | 10 x 8 | 80 each | 26 x 20 | upper, fore, hand by row | own arm | 0 |

Total 788 simulated particles. Simulation grid and render grid are
decoupled: the cloth render mesh carries `(u, v, panelIndex)` as its
position and the vertex shader reconstructs a smooth surface from the
node grid with Catmull-Rom. Robe columns are set by fold count, nine
pleats at four samples each, not by smoothness.

Garment shaping worth stealing: robe flare grows as `v^1.25`, hem cut
high at front (`hemY = 0.300 + 0.200 * cos(a)` plus a fold term) so
boots read, long at back for the train. Pleats use three incommensurate
frequencies (7, 12, 19 around the ring) deepening toward the hem, and
hem height sits out of phase with pleat crest to avoid spikes. Mantle
radius and height come from piecewise-linear `curve()` tables, front
shorter than back, scalloped edge, stopping near the elbow so cuffs
stay visible. Sleeves pin hard along the arm and loosen only past the
wrist, flaring to radius 0.098 at the cuff row.

### Pin rate is the garment character

Each particle has one bone. Its kinematic target is bind position pushed
through that bone skinning matrix, exactly where a rigidly skinned
vertex would sit. `pinRate`, in units of 1/second, sets pull strength
toward the target:

- `Infinity`: welded. Robe waistband row, mantle collar row, sleeve
  shoulder row. Integrator and collision skip these; anchors snap them.
- 10 to 60: close follow with a frame or two of give.
- 1 to 5: loose follow. This band reads as cloth.
- 0.2 to 0.5: shape memory only. Stops a free hem collapsing into a rope.

Per-row tables encode the whole drape. Robe: Infinity, 30, 10, 4, 1.6,
0.9, 0.55, then 0.4 down to 0.3 at the hem. Mantle: Infinity, 40, 12, 4,
1.5, 0.8, 0.45. Sleeve: Infinity, 50, 26, 40, 18, 9, 5, 1.2, with a
deliberate re-tightening at the elbow row.

### Solver step

Apparent wind is field wind minus character velocity, with gusts:
`3.2 * windStrength * (1 + 0.35 sin(0.7 t) + 0.18 sin(2.3 t + 1.1))`
along wind direction, vertical component `0.35 sin(1.9 t)`. Per panel
step, in order:

1. Kinematic targets from `fig.skin`.
2. Verlet integrate free particles. Acceleration is gravity -9.81 plus
   quadratic wind drag: `drag = 0.085 * |wind|`, applied as
   `wind * drag`, plus per-particle turbulence hashed off particle index
   at quarter strength so the garment does not pulse in unison. Velocity
   is implicit, `pos - prev`, scaled by damping `pow(0.90, h * 60)`.
   Position advances by damped displacement plus `accel * h * h`.
3. Six constraint iterations. Each iteration runs anchors then distance
   constraints. Anchor weight is `(1 - exp(-rate * h)) / ITERATIONS`,
   divided so six iterations sum to roughly the table rate. Distance
   links run around the ring and down the panel at stiffness 1; bending
   links two rows apart join only the last three iterations at stiffness
   0.22, since hard bending fights distance constraints and stiffens the
   garment. `solveLink` is Gauss-Seidel with binary mass: welded
   particles take none of the correction, so a hem cannot drag the
   waistband off the hips.
4. Collision once, after iterations. Nine capsules rebuilt from joint
   positions: torso root to neck radius 0.175, thigh and shin capsules
   per leg (0.125, 0.098), upper and fore capsules per arm (0.078,
   0.068), each with a mask bit; panels collide only against masked
   capsules. Particles inside a capsule push out radially. Robe bottom
   two rows also clamp to `terrain.heightAt + 0.012`, so the hem rides
   on snow. Only bottom rows check, because `heightAt` is a filtered
   lookup and costs real time.

At surf speed the apparent wind term is about four times gravity, which
lays the robe flat behind the run with no special case anywhere. That
is the payoff of apparent wind plus quadratic drag.

## Glue: character.js, build.js, snowContact.js

### Transform texture

`TEX_W` 48 by `TEX_H` 64 float RGBA, nearest sampling, clamp wrap, one
pre-allocated staging array, one upload per frame. Rows 0 to 3 hold bone
matrices, one column per bone, one row per matrix column, transposed on
write because the texture is column-major in bones and row-major in
memory. Cloth panels stack from row 4: robe 12 rows, mantle 7, sleeves
8 and 8, ending at row 39 of 64. Widest panel is 36 columns against
width 48. `panelParams` holds `(rowBase, cols, rows, 0)` per panel,
sized for 6 panels though 4 exist. Capacity rules are enforced at
construction with thrown errors: panel cols must fit `TEX_W`, stacked
rows must fit `TEX_H`. A new panel has room for up to 25 more rows and
2 more `panelParams` slots before those constants need revisiting.
Unused texels keep stale or zero values and nothing reads them.

### Frame order inside Character

`update(dt)`: figure poses first, then one-time cloth settle, then
solver, then texture upload. Order matters because cloth targets come
from the posed skeleton and both must land before upload or garments
render one frame behind the body. Settle drops every panel onto its
kinematic target on the first update only, since panels are authored at
the world origin and would otherwise flap in from spawn. There is no
resettle API: a teleport later drags cloth through the world until
anchors pull it home. Any port with teleports needs to add one.

`sync(cameraPos)` is split from `update` on purpose. Garments must solve
before the contact system reads feet; uniforms must wait until the
camera moved and shadow cascades refitted. One call site for both makes
one of them a frame stale, visible as a shadow lagging during a fast
carve. Required frame order, inferred from these comments: controller
update, character update, snow contact, camera and cascade fit, then
character sync.

### Meshes, materials, pipelines

Three meshes, rendering group 1. Body and cloth share one fabric
fragment shader and differ only in vertex program; fur has its own.
Palette is eight slots uploaded as two vec4 arrays, albedo plus
roughness and sheen, anisotropy, transmission, weave depth, nothing
baked into shaders. Values run very saturated and very dark on purpose:
a low warm sun eats blue first, and AgX compression means an eighth of
snow albedo lands near mid grey. Transmission stays near zero on heavy
wool because warm sun through blue cloth returns grey.

Body and cloth register as shadow casters into 2 cascades each, with a
distinct depth material per cascade via defines, so each holds its own
light matrix. Fur casts nothing and joins no depth prepass: a 22-shell
alpha-tested pass for a fuzzier edge inside the hood own shadow is a
bad trade. Body and cloth do join the depth prepass. `warmUp()` compiles
every pipeline behind the loading screen. Shadow bias is 0.012, tighter
than terrain, because the boot contact shadow is what grounds the
figure. Weave density 210 threads per metre, fur density 250, fur colour
held in `_furCol` rather than palette slot 6. Fur droop combines wind,
velocity, and acceleration into metres of tip travel, recomputed in
`sync` from instantaneous state. `dispose()` frees meshes, surface
materials, and texture; depth and prepass materials are not disposed.
`setVisible` toggles the three meshes only.

### Build-time geometry

`build.js` runs once and allocates freely. Everything is lofted tubes,
swept rings, or a Bezier shell from bind-pose tables. `loft()` derives
each ring section plane from neighbour ring direction, so bent limbs
keep circular sections. Segment count around a limb is 14. UVs are
metres of surface, so weave scale is physical on every part. Vertex
`aux` carries material slot and baked occlusion. Bone binding is two
bones per vertex; `spineBones(y)` blends root, spine, chest, neck by
height, and `limbRings` ramps weight across the lower half of each
segment so joints bend instead of creasing. Normals come from one
area-weighted smooth pass; closed rings share the seam vertex, so seams
are smooth too. Fur supplies explicit normals instead.

Body detail budget follows visibility: hood silhouette, boots, and
forearms get the rings; torso under robe and mantle is coarse. Head is
a featureless lofted skull with heavy baked occlusion and a scarf ring
across the lower face. Hands are mitts. The cowl is a swept quadratic
Bezier from face-opening rim to shoulder ring, control direction stated
per rim parameter (up and back over crown, sideways at temples, down
and forward under chin) because a derived midpoint lands inside the
skull. `hoodRimPoint` is exported and reused verbatim by fur trim, so
hood and trim cannot drift apart. Fur is shell fur: a partial torus band
emitted per shell (22 hood, 18 cuffs), each shell pushed along its
direction, alpha-tested strand field tapering by shell parameter. Fur
binds to bones, hood rim to hood bone and cuffs to forearms, placed
where pinning is hard enough that bone-bound trim cannot separate from
simulated cloth. Skinned meshes freeze world matrix, skip bounding
sync, and always select as active, since the vertex shader places them
and their bounds are a lie.

### Snow contact as consumer

`snowContact.js` keeps deformation ignorant of feet and the controller
ignorant of deformation. Three writers: footfall splat per plant, shallow
walking scuff, deep surf groove with carve-weighted berms. When a figure
exists, footfall position and timing come from `fig.touchdown` and
`fig.plant`, gated by `ch.stepping`; the controller footfall event is
the fallback path only. Impact is recomputed from current speed rather
than read from the controller, so it cannot be a frame stale. Boot brush
is elongated (width radius 0.10, elong 1.7), depth 0.17 plus 0.14 times
impact, berm 0.10 plus 0.08 times impact, compression 0.9. Spray kicks
up and backward from the same branch that stamps the print, 6 to 24
grains, a fifth of them heavier clods. Continuous brushes scale by
distance moved, capped per frame (`min(moved, 0.35)` walk,
`min(moved, 0.6)` surf), so groove depth per metre holds across speed
and frame rate until the cap bites. Surf berm weights run against carve
sign: a right turn throws snow to the left. The wake mesh resolves sides
from the same sign.

## DT rules

The system has no fixed-step accumulator. Every subsystem clamps dt its
own way, and every time-based effect is written as a rate. These rules
are the contract a port must keep.

### Rule 1: clamp high, never catch up

Controller, figure, and cloth each compute `h = min(dt, 1/30)`. A frame
longer than 33 ms simulates 33 ms and drops the rest: slow motion under
hitch, no spiral of death, no catch-up burst. At a sustained 20 fps the
whole character runs at two-thirds real speed. `Character.update(dt)`
passes raw dt through and lets each subsystem clamp; `sync` takes no dt
at all.

### Rule 2: dt must be positive seconds

There is no lower clamp and no zero guard. Controller acceleration
divides by `h`, so dt of 0 produces infinite or NaN acceleration, which
then poisons lean. Negative dt runs exponentials backwards. Feed
positive seconds, always.

### Rule 3: rates, never per-frame blends

Anything that eases uses `expDamp` or the local `damp`:
`target + (cur - target) * exp(-rate * h)`. Rates in play: surf blend
2.6 in and 3.4 out, facing 11, ground snap 26, lean 6.5, carve 9, pitch
7, roll 8, bob 18, hip 9, sink 4, head pitch 9, head yaw 6, hood 11 and
9, foot weight 22, standing plant recovery 7. Cloth `pinRate` follows
the same law, and the cloth header gives the reason in one line: a 0.05
per-frame blend at 165 Hz is a 12 ms time constant, which is a weld.
Linear quantities scale by `h` instead: walk accel and decel, surf
thrust, drag speed loss, trauma rate. Grip is the hybrid: fraction
`min(1, 7.5 * h)`.

### Rule 4: cloth substeps at low frame rates

Cloth splits when `h > 1/55`: two substeps of `h/2`. So 60 fps runs one
step of 16.7 ms, 50 fps runs two steps of 10 ms, and the 33 ms cap runs
two steps of 16.7 ms. Step count jumps at the 55 fps boundary, and each
substep re-derives targets from the same posed skeleton, so cloth
catches up to a static pose during a hitch frame. Wind, gusts, and
turbulence phase are computed once per frame and shared by substeps.
Verlet specifics that make this necessary: implicit velocity is
displacement per step, damping is `pow(0.90, h * 60)` (frame-rate
corrected), and acceleration enters as `accel * h * h`. A long single
step lets the hem overshoot through the legs before collision sees it.

### Rule 5: clocks disagree, know which one you read

Figure `_t` advances by clamped `h`; cloth `_t` advances by raw `dt`.
After a hitch, cloth gust and turbulence phase jump by real elapsed
time while arm idle drift advances by at most 33 ms. Neither is a bug
in isolation. A port that unifies clocks changes gust behaviour under
hitch and should do so knowingly.

### Rule 6: distance drives gait and ground marks

Gait phase advances by ground distance over stride, so footfalls land
where feet are at any frame rate. Continuous snow brushes scale by
distance moved with per-frame caps; past the cap, very low frame rate
or very high speed thins the groove per metre. Footfall splats are
events, one per touchdown, frame-accurate with the visual plant because
both read the same state machine.

### Rule 7: events are one-frame flags, read same frame

`footfall`, `touchdown[f]` hold for exactly one update. Consumers must
read them in the same frame, after the producer ran. Frame order is
therefore fixed: controller, figure, cloth, upload, contact, camera,
sync. Reading contact before character update stamps last frame plant;
syncing before camera fit lags shadows one frame.

### Rule 8: allocation stays out of the frame

Controller, figure, cloth, and contact allocate nothing per frame:
module-scope scratch vectors, pre-sized typed arrays, brushes pushed
into a staging array. Build time allocates freely. Two small exceptions
in `character.js`: `_pushUniforms` builds a three-element material array
per sync, and material factory closures run at construction. Keep new
per-frame code in the same discipline.

### DT checklist for a port

1. Pass dt in seconds, positive, unclamped; let subsystems clamp.
2. Write every ease as a rate in 1/second with `exp(-rate * h)`.
3. Scale accelerations and linear decays by `h`; cap fractions at 1.
4. Keep cloth substep threshold and iteration count together; anchor
   weight divides by iteration count.
5. Drive gait phase and continuous ground marks by distance.
6. Respect the frame order; treat one-frame flags as perishable.
7. Expect slow motion below 30 fps, and design hitches around it.
8. Add a cloth resettle entry point before adding teleports.

## Traps and port notes

- Two footfall systems exist. Controller `footfall` and figure
  `touchdown` agree by shared phase, and contact prefers the figure.
  Keep one authority in a port; the fallback path is the drift risk.
- Controller `footPos` side offset is 0.17 m, figure plant side offset
  is 0.105 m. Prints from the fallback path land wider than boots.
- `stepping` is written by the controller and read by figure and
  contact. Re-deriving it in a consumer reopens the feet versus prints
  disagreement the flag exists to prevent.
- Cast easing lives outside this directory. The figure blends by
  `ch.cast` as given; whoever writes cast owns its dt behaviour.
- Palette slot 6 and slot 2 stamp no pristine geometry. Editing them
  changes zero pixels. Fur colour lives in `_furCol`.
- `footNormal` and `_prevGait` in figure, `_acc` in cloth solver, and
  `_sinceSplat` in contact are allocated and unused. Harmless, and a
  warning against trusting comments over code, as with foot roll.
- Panel texture headroom is real but finite: 25 spare rows, 12 spare
  columns, 2 spare panel slots. A scarf panel fits; a second robe
  needs new constants.
- Terrain is sampled at figure root, both plants, swing targets, surf
  feet, robe hem rows, and controller ground snap. `heightAt` cost
  multiplies fast; keep it filtered and cheap.
