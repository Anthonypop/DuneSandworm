# Employee 16: Character Skeleton and Surf State Map

Round 4, SANDWORM. Scope per COMPANY.md: read `src/character/figure.js` (619 lines) and `src/character/controller.js` (305 lines) line by line, map the skeleton and the surf state, and list riding proposal hooks for step 3f. Employee 24 owns the step 3f diff. This report proposes hooks only. No code was edited. Gate: step 1 screenshot. Revert point: 25e6800.

## 1. figure.js section map

| Lines | Section | What it does |
|---|---|---|
| 1 to 17 | Header and import | States the design: no rig file, no animation data, all posing solved from controller motion state, feet plant in world space during stance. Imports `setFrameFromDir`, `invertRigid`, `mul`, `xformPoint` from `src/core/mat4.js`. |
| 19 to 37 | Bone indices | 18 bones, exported constants `B_ROOT` 0 through `B_FOOT_R` 17, plus `BONE_COUNT`. |
| 39 to 62 | `BIND` table | Bind pose, 9 floats per bone: joint position, bone direction, front reference. |
| 64 to 71 | Segment lengths | `THIGH_LEN` 0.44, `SHIN_LEN` 0.37, `UPPER_LEN` 0.28, `FORE_LEN` 0.26, `HIP_HEIGHT` 0.95. |
| 73 to 78 | Scratch | Module scope flat arrays `_axes`, `_p`, `_knee`, `_hip`, `_sh`. Zero allocation per frame. |
| 80 to 112 | `composeBasis(yaw, pitch, roll)` | Builds an orthonormal basis into `_axes`: yaw first, pitch about the right axis, roll about the forward axis. Positive pitch leans forward, positive roll tips toward the character right, matching the sign of controller `lean`. |
| 114 to 157 | `solveTwoBone(...)` | Two bone IK. Cosine rule places the middle joint, pole vector orthogonalised against the root to target axis picks the bend direction. Reach capped at 0.995 of full extension to avoid knee lock. |
| 159 to 165 | `damp`, `clamp` | Framerate independent exponential approach, plain clamp. |
| 167 to 230 | `Figure` constructor | Builds `bind`, `invBind`, `world`, `skin` matrices and `joint` positions, all flat arrays. Initialises gait state (`plant`, `footPos`, `footNormal`, `footWeight`, `_wasStance`, `touchdown`) and smoothed pose state (`hipY`, `pitch`, `roll`, `bob`, head and hood angles, `armPhase`, `sink`). Takes a `terrain` object with `heightAt` and `normalAt`. |
| 233 to 349 | `update(dt, ch)` | Poses the whole skeleton for one frame from controller state `ch`. Order: feet, body attitude, spine chain, head, hood, arms, legs, skin matrices. `dt` clamped to 1/30. |
| 351 to 355 | `_setBone` | Writes one bone world matrix from position, bone axis, front reference. |
| 364 to 461 | `_updateFeet(h, ch)` | Stance and swing state machine, plant positions, surf foot blend. Detail in section 4. |
| 469 to 510 | `_poseLeg(f, ...)` | Hip from pelvis frame, knee from `solveTwoBone`, foot roll from `footWeight`. |
| 518 to 610 | `_poseArms(h, ch, ...)` | Hand targets for walk, cast, surf, blended in that order. Elbow from `solveTwoBone`, hand continues the forearm direction. |
| 612 to 617 | `handPosition(which, out, od)` | World position of a hand, 0.09 along the hand bone. Spell emitters read this. |
| 619 | Export | `HIP_HEIGHT` re-exported. |

## 2. Skeleton

Bone convention: local +Y runs from a bone joint toward its child, so a hanging arm has +Y pointing at the floor. Geometry is authored in bind pose world space and skinned by `world * inverseBind`, computed for all 18 bones at the end of `update`. `joint` holds world joint positions, read by cloth collision per the constructor comment.

There is no parent hierarchy array. Every bone world matrix is written directly from explicit positions each frame, so the hierarchy lives only in the order of `update`: root from controller position, spine and chest lifted along the pelvis up axis, neck and head along the chest up axis, shoulders on the chest frame, hips on the pelvis frame, feet from `footPos`. Consequence for riding: moving the root alone moves nothing else. Feet, arms, and terrain samples each need their own redirect. Section 6 lists each one.

Bind pose joints, metres, figure height 1.79, pelvis at 0.95:

| Bone | Index | Joint | Direction |
|---|---|---|---|
| ROOT | 0 | 0, 0.95, 0 | up |
| SPINE | 1 | 0, 1.06, 0 | up |
| CHEST | 2 | 0, 1.26, 0 | up |
| NECK | 3 | 0, 1.46, 0 | up |
| HEAD | 4 | 0, 1.55, 0 | up |
| HOOD | 5 | 0, 1.55, 0 | up, same joint as HEAD, lagged copy in pose |
| UPPER_L / R | 6 / 9 | -/+0.185, 1.400, 0 | down and slightly out |
| FORE_L / R | 7 / 10 | -/+0.230, 1.123, 0 | down, slight forward |
| HAND_L / R | 8 / 11 | -/+0.243, 0.866, 0.016 | down, slight forward |
| THIGH_L / R | 12 / 15 | -/+0.100, 0.900, 0 | straight down |
| SHIN_L / R | 13 / 16 | -/+0.100, 0.460, 0 | straight down |
| FOOT_L / R | 14 / 17 | -/+0.100, 0.090, 0 | forward (+Z), front reference up. The only bones with a forward axis. |

Pose chain offsets in `update`: spine 0.11 above root, chest 0.31 above root, neck 0.20 above chest, head 0.09 above neck, shoulders 0.185 to each side and 0.14 up from chest centre, hips 0.10 to each side and 0.05 down from root. Ankle sits 0.09 above the sole point in `footPos`.

Attitude smoothing, all `damp` rates per second: `pitch` 7, `roll` 8, `bob` 18, `hipY` 9, `sink` 4, head pitch 9, head yaw 6, hood yaw 11, hood pitch 9. Pelvis twist during stride is 0.13 times run factor, chest twist is -1.5 times pelvis twist, chest roll is 1.15 times body roll, head roll 0.5 times. Head pitch cancels 0.62 of chest pitch, so the head stays near level. Hood yaw and pitch chase the head angles with lag, reading as fabric.

Traps found while reading:

- `footNormal` is initialised in the constructor and never written or read again in this file. The `_poseLeg` comment mentions folding in the ground normal; the code uses the body up axis. Feet do not align to slope.
- `armPhase` is initialised and never used. Arm swing derives from `ch.gaitPhase` directly.
- In `_poseArms`, the cast block declares local `cx`, `cy`, `cz`, shadowing the chest centre parameters of the same names. It works because the shoulder position is already computed, and it will bite anyone editing that block.
- `hoodYaw` damps toward an absolute yaw angle with a linear damp. Crossing the -PI to PI wrap can swing the hood the long way around. Surf turns are gentle; a worm turning full circles will expose this.
- Figure reads these controller fields: `surf`, `speed`, `speed01`, `acceleration`, `facing`, `lean`, `carve`, `gaitPhase`, `stepping`, `position`, `cast`, `castAimX/Y/Z`. Figure ignores `velocity`, `groundY`, `groundNormal`, and `footfall`. Figure samples `terrain.heightAt` itself for root height and foot height.

## 3. controller.js section map

| Lines | Section | What it does |
|---|---|---|
| 1 to 13 | Header | Motion only. Walk and surf share one integrator. Visual rig, cloth, fur read the state produced here. |
| 15 to 18 | Imports | Babylon `Vector3` and `Scalar`, the `input` singleton, `expDamp` from camera. |
| 20 to 24 | Scratch | Module scope `Vector3` temps. |
| 26 to 38 | Constants | Walk 2.5 m/s, run 5.4, walk accel 26, decel 30. Surf max 19.5, thrust 11.0, drag 0.42, turn 2.35 rad/s, grip 7.5. Stride base 1.55 m. |
| 40 to 107 | `CharacterController` constructor | All public state, listed in section 5. |
| 114 to 155 | `update(dt, rig)` | Surf blend easing, physics branch, integrate, terrain snap, bookkeeping, lean and carve, streaks, gait. `dt` clamped to 1/30. |
| 157 to 188 | `_walkStep(h)` | Camera relative wish velocity, accel clamp toward wish, facing eased toward travel direction at rate 11, decel 30 with no input. |
| 190 to 242 | `_surfStep(h, rig)` | Steering, thrust, slope assist, lateral grip, drag, speed cap. Detail in section 4. |
| 248 to 292 | `_gait(h)` | Distance driven gait phase, `stepping` gate, footfall events. |
| 294 to 305 | Helpers | `angleDelta`, `angleDamp`, shortest arc handling. |

Frame order in `update`: save `prevVelocity`, read `input.surf` into `surfActive`, ease `surf`, get camera flat forward and right, run one physics step, integrate XZ position, sample terrain height and normal, ease `position.y` toward `groundY` at rate 26, derive `speed`, `speed01`, `acceleration`, `lean`, `carve`, `streak01`, then `_gait`.

There is no vertical velocity and no gravity anywhere in the file. `position.y` is a terrain snap with smoothing. Airborne states do not exist yet.

## 4. Surf state map

One eased scalar carries the whole mode: `surf`, 0 walking, 1 fully surfing. `surfActive` mirrors `input.surf` each frame. `surf` eases toward 1 at rate 2.6 per second and toward 0 at rate 3.4, so entry takes roughly 0.4 s to reach 0.65 and exit is faster. Pose blending uses `surf` as a continuous weight everywhere. Physics switches on a hard threshold: `surf > 0.5` runs `_surfStep`, otherwise `_walkStep`. The `stepping` gate uses the same 0.5 threshold.

Derived states:

| State | Condition | Physics | Pose |
|---|---|---|---|
| Walk / run | `surf` near 0, speed up to 5.4 | `_walkStep`, camera relative | Gait, arm counter swing, pelvis twist, bob |
| Entry blend | `input.surf` held, `surf` 0 to 0.5 | Still `_walkStep` | Crouch, pitch, feet, arms blend toward surf pose while walk physics still drives |
| Surf | `surf > 0.5` | `_surfStep` | Full surf pose, `stepping` false, gait phase reset to 0 |
| Exit blend | `input.surf` released, `surf` 1 to 0.5 | Still `_surfStep` | Pose blends back while surf physics still drives |
| Run-out glide | `surf <= 0.5`, speed above 6.48 (RUN_SPEED x 1.2) | `_walkStep` decel and steering | `stepping` false, legs hold surf stance, no gait. Exists so 19.5 m/s momentum never drives a 12 Hz stride. |
| Walk resumes | speed at or below 6.48 | `_walkStep` | `stepping` true, gait restarts from phase 0 |

Surf physics in `_surfStep`:

- Steer: `input.moveX * 0.85` plus facing to camera yaw delta times 1.25, clamped -1 to 1. Facing turns at up to 2.35 rad/s. Mouse yaw drift steers even with no A/D input.
- Camera trauma: edge load above 0.25 adds rig trauma as a rate. Hard carve at top speed settles near 0.4.
- Thrust: 11.0 along facing, plus slope assist `-26 * (normal dot facing)`, so downhill adds and uphill scrubs. `input.moveZ < 0` subtracts 14, the brake.
- Lateral grip: sideways velocity killed at rate 7.5 per second, capped per frame. The residual reads as drift in a hard carve.
- Drag: quadratic term `0.42 * s * s * 0.02 + 0.9`, then a hard cap at 19.5. The cap test reads speed from before the drag step, a minor one frame lag.
- Bookkeeping after the step: `lean` from lateral acceleration over 26, clamped -1 to 1, scaled 0.35 walking to 1.0 surfing, damped at 6.5. `carve` chases the same target at rate 9, so carve leads lean. `streak01` is `surf` times speed above 7 over 11, clamped.

Surf pose in figure, all weighted by `surf`:

- Pitch target gains `surf * (0.30 + 0.16 * speed01)` on top of run lean and acceleration lean, with forward acceleration clamped -9 to 22 before scaling.
- Roll target is `lean * (0.16 + 0.34 * surf)`. Chest adds `surf * 0.10` pitch. Head pitch adds `surf * 0.10` against its stabilisation.
- Bob fades out with `(1 - surf)`. Pelvis twist fades out the same way. Arm counter swing fades out the same way.
- Crouch: `hipY` drops by `0.035 * run + surf * (0.13 + 0.05 * speed01)`, so up to 0.18 m at full surf speed.
- Sink: 0.045 walking to 0.10 surfing. Root height is `terrain.heightAt - sink + hipY + bob`.
- Feet: stance and swing logic runs first, then a surf blend pulls both feet to board positions: lateral -0.17 and +0.17 across travel, stagger +0.11 left ahead and -0.11 right, height `terrain.heightAt - sink`. Blend weight is `surf` itself, applied as a lerp from the gait foot position each frame. `footWeight` floors at `surf`, so feet stay flat, toe down angle near 0.
- Arms: hand target blends to lateral 0.33 out, 0.24 forward, rise `0.02 + carve * side * 0.22`, so the trailing arm rises and the leading arm drops through a carve. Cast blending runs before the surf blend, so surf wins as `surf` approaches 1 and casting while surfing fades the cast pose out.

Gait coupling worth protecting: controller `_gait` and figure `_updateFeet` share `gaitPhase` and the `stepping` flag, so the visual plant and the footfall event land on the same frame. Two footfall signals exist: controller `footfall` with `footIndex`, `footPos`, `footImpact` for contact and spray, and figure `touchdown[2]` for its own consumers. Controller `footPos` side offset is 0.17, figure plant side offset is 0.105. The splat lands wider than the visual foot. Flagged for employee 11, unchanged here.

## 5. Public state surface

Controller fields other systems read, with writers:

| Field | Written by | Read by figure |
|---|---|---|
| `position`, `velocity`, `prevVelocity`, `acceleration` | controller `update` | `position`, `acceleration` |
| `facing`, `speed`, `speed01` | controller | yes |
| `surf`, `surfActive` | controller, from `input.surf` | `surf` |
| `cast`, `castAimX/Y/Z` | spell system, per constructor comment | yes |
| `lean`, `carve`, `streak01` | controller bookkeeping | `lean`, `carve` |
| `gaitPhase`, `stepping`, `footfall`, `footIndex`, `footPos`, `footImpact` | controller `_gait` | `gaitPhase`, `stepping` |
| `groundY`, `groundNormal` | controller terrain sample | no, figure samples terrain itself |

The `cast` fields show the house pattern for cross system state: the writer system stores its blend and aim on the controller, figure reads one object. Riding should follow the same pattern.

## 6. Riding proposal hooks for step 3f

Worm body is step 3e, employee 23. Riding is step 3f, employee 24, small diff on surf state. Hooks below are ordered smallest first. Each hook is sized for its own commit plus screenshot gate.

### Hook A: pose constants only, surf state reused

First diff touches numbers in figure only, while still surfing on sand: feet lateral and stagger in `_updateFeet` surf blend, crouch and sink weights in `update`, arm lateral, forward, and rise in `_poseArms`. Current stance reads snowboard: wide across travel, slight stagger. A rider standing on a worm spine wants feet closer to the centre line, larger stagger along travel, deeper crouch. This proves the riding silhouette in a screenshot before any mount logic exists, and it reverts cleanly. Decide the target stance from the screenshot, then freeze the constants for hook C.

### Hook B: support height seam

Figure root height and surf foot height sample `terrain.heightAt` directly. A rider stands on the worm, so those samples need a support height supplied by the controller. Small diff: controller publishes `supportY` each frame, equal to `groundY` today. Figure reads `ch.supportY` for root height and surf foot height in place of its own terrain sample at the body position. Behaviour stays identical while `supportY` equals `groundY`, which makes this a safe seam commit with a screenshot gate proving zero visual change. Foot plant height in `_updateFeet` keeps the terrain sample; plants only happen while stepping, and stepping stays off while mounted.

### Hook C: mount branch in controller

Add riding fields on the controller following the `cast` pattern: `ride` eased 0 to 1 like `surf`, plus mount data written by the worm module each frame, mount position, heading, and speed. In `update`, add a third branch beside the `surf > 0.5` test: while `ride > 0.5`, position and facing come from the mount, velocity derives from mount movement so `speed`, `speed01`, `acceleration`, `lean`, and `carve` keep working with no changes downstream. Terrain snap is skipped while mounted and `supportY` takes the mount height. `stepping` stays false while mounted, reusing the existing gate shape: add `ride <= 0.5` to the `_gait` condition. Dismount hands velocity back to `_surfStep`, and existing drag bleeds the speed in the run-out glide state. First version mounts and dismounts at ground contact only, since no gravity or airborne state exists.

### Hook D: steering handoff

Surf steering turns `facing` from A/D plus camera yaw drift. Riding should send that steer value to the worm as a turn command and take `facing` from worm heading, with a small rider yaw offset from `lean` for life. The steer computation at the top of `_surfStep` is the extraction point. Camera yaw drift steering needs a decision from employee 5: keep it as worm steering, or drop it while mounted so looking around stays free.

### Hook E: maker hook arms

Surf arm target holds both hands wide for balance. Riding wants hands forward and down on maker hooks. Add a ride arm target after the surf target in `_poseArms`, blended by `ride`, same shape as the existing cast and surf blocks. `handPosition` already exports hand world positions, so hook lines or straps can anchor to the hands with no new figure API. Keep cast suppressed while riding: cast blending runs before surf today, and ride blending last gives the same priority result.

### Hook F: hood wrap fix, only if the screenshot shows it

If worm turns cross the yaw wrap and the hood swings, damp `hoodYaw` along the shortest arc using `angleDelta` logic from controller helpers. One line area, own commit, only with screenshot evidence.

### Open questions for employees 23, 24, 5, 11, 19

- Worm module interface: who writes mount position, heading, speed, and at what point in the frame order relative to controller `update`.
- Consumers of `surf`, `stepping`, and `footfall` outside these two files: wake, contact brushes, spells, camera, and HUD may key off `surf`. Check each consumer before deciding whether `ride` stays separate from `surf` or drives it. Keeping `ride` separate is the safer first diff.
- Wake and trench while mounted: surf wake and contact stamps should stop writing sand deformation under a rider. Employees 19 and 11 own those switches; the `ride` field gives them the signal.
- Camera framing at worm scale and worm speed: employee 5. `speed01` normalises against `SURF_MAX` 19.5, so FOV and wind effects saturate if the worm runs faster. Renormalising is a constants decision for employee 24 with employee 5.
- Mount trigger and input: which input sets `ride` target, and what proximity or speed condition gates it. Input labels belong to employee 4 and step 3a text.

## 7. Summary for the CEO

Skeleton: 18 bones, world space posing, two bone IK for arms and legs, planted feet, no allocation per frame, no hierarchy array. Surf: one eased scalar, continuous pose blend, binary physics switch at 0.5, run-out glide protects the gait on exit. Riding fits the existing shape well: reuse the surf pose with new constants first, add a support height seam second, add a mount branch third. The three terrain samples in figure and the terrain snap in controller are the whole structural surface. Everything else riding needs, lean, carve, crouch, arm targets, hand positions, stepping gate, already exists.
