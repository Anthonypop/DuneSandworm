# r7-066 Step 8 riding: performance cost estimate

Role: performance cost estimator. Proposal only. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/character/controller.js
(307 lines, current tree with NaN clamp), src/core/input.js,
src/core/camera.js, src/main.js frame loop and warmUp block,
src/terrain/heightfield.js, src/character/snowContact.js,
src/vfx/surfWake.js, src/terrain/deformation.js, src/core/perf.js,
r6-a-06, r6-e-06, r6-g-06 riding notes.
Gate state per PROGRESS.md: Step 2b plus Step 3 PASSED in Anthony Chrome
Dec 20 19:01 HKT. Step 4a commit c0f3038 and Step 5 commit eb53fd1
pushing, gates pending. Step 8 waits behind Steps 4a to 7 gates.

## Teach-back: original surf physics, line by line

Constants, controller.js lines 26 to 33: WALK_SPEED 2.5, RUN_SPEED 5.4,
SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42, SURF_TURN 2.35 rad/s,
SURF_GRIP 7.5. Scratch vectors _wish, _fwd, _right, _tmp, _n live at
module scope, so update allocates zero objects per frame.

State, lines 57 to 59: surf eased blend 0 to 1, surfActive raw flag.
Input, input.js lines 68 to 75: right mouse held sets input.surf.
Pointer lock loss and blur clear it. Space has zero binding today.
spellPressed lines 25, 98 to 102, 150 shows the one-frame key pattern:
set on keydown, cleared in endFrame, repeat already ignored line 94.

update(dt, rig), lines 114 to 156:
- Line 117, current tree: h = min(max(dt, 1/240), 1/30). This clamp
  landed as NaN guard commit 4ebf2bc per PROGRESS.md. Two holes remain,
  detailed in the dt section below.
- Line 120: prevVelocity copies velocity, for acceleration later.
- Line 123: surf eases toward 1 at rate 2.6 while held, toward 0 at
  rate 3.4 on release, via expDamp from camera.js line 234.
- Lines 125 to 128: camera flat forward and right fetched, then physics
  switches hard at surf over 0.5. Pose, wake, contact, streaks read the
  smooth blend. Physics reads the threshold.
- Lines 131 to 138: XZ integrates velocity times h. heightAt and
  normalAt sample the new spot. position.y eases to groundY at rate 26.
  velocity.y stays zero forever. Airborne state does not exist yet.
- Lines 141 to 153: speed, speed01 against SURF_MAX, acceleration as
  velocity delta over h, lateral acceleration projected on character
  right, leanWant clamped latAcc over 26 scaled by surf, lean eases at
  6.5, carve eases at 9 toward the same leanWant.
- Line 155: streak01 scales with surf and speed past 7.
- Line 157: _gait(h). Lines 262 to 268: stepping false while surf over
  0.5 or speed over RUN_SPEED times 1.2, gaitPhase resets, early return.
  Footfalls stop while riding. Contact footfall brushes stop with them.

_walkStep, lines 159 to 188: camera-relative wish velocity capped at
walk or run speed, accel 26, decel 30, facing eases via angleDamp
rate 11. This whole step goes dead under always-riding and stays in
tree as the revert path.

_surfStep(h, rig), lines 190 to 245, the riding physics already:
- Lines 192 to 196: steer = clamp(moveX times 0.85 plus angleDelta
  (facing, rig.yaw) times 1.25, -1, 1). A/D plus mouse yaw drift.
  facing advances steer times SURF_TURN times h.
- Lines 203 to 205: carve load over 0.25 adds camera trauma as a rate.
- Lines 207 to 215: forward from facing, terrain normalAt at current
  position, slopeAssist = -(n.x fx + n.z fz) times 26. Downhill adds
  thrust, uphill scrubs. thrust = SURF_THRUST plus slopeAssist, S key
  subtracts 14.
- Lines 217 to 218: velocity gains forward times thrust times h.
- Lines 222 to 228: lateral velocity projected on right, grip kills
  min(1, 7.5 h) of it each frame. Residual sideways velocity reads as
  drift in a hard carve.
- Lines 231 to 244: quadratic drag, drag = 0.42 s squared times 0.02
  plus 0.9, then hard cap at SURF_MAX 19.5.

Consumers of surf, all keep working with surf held at 1, zero edits:
figure.js lines 236, 365, 518 pose blend; snowContact.js lines 77 to 78
surf trail stamps when surf over 0.02, walk scuff when surf under 0.98;
surfWake.js line 281 active when surf over 0.06 and speed over 1.6,
line 451 plume when surf over 0.15 and speed over 3.0; controller
line 155 streaks. Keeping the field name surf is the cheapest move in
the whole step. A rename touches four files for zero player gain.

## Performance cost estimate

All figures are estimates from code inspection. Zero measured numbers
exist yet for riding. The overlay in perf.js already reports cpu
character, cpu wake+spray, median, p95, p99, gpuMs, drawCalls,
triangles. Gate measurement plan sits at the end of this section.

### Controller CPU: near zero delta

heightAt, heightfield.js lines 169 to 200: bicubic B-spline, 16 taps
from the CPU mirror, two weight solves, zero allocation.
normalAt, lines 206 to 213: four heightAt calls, 64 taps, one normalize.
Surf frame terrain sampling: _surfStep normalAt 64 taps at the pre-move
position, plus grounding heightAt 16 taps, plus grounding normalAt
64 taps. Total 144 taps, nine heightAt equivalents.
Walk frame: grounding only, 80 taps. Always-riding delta: plus 64 taps
per frame, 3,840 taps per second at 60 fps. Each tap is one Float32
read and one multiply-add. Estimate: under 0.01 ms per frame. Noise.
Trig per surf frame: sin and cos of facing twice, hypot twice, exp in
four expDamp calls. Walk frame pays atan2 and angleDamp exp instead.
Delta stays in the noise band either way.
One redundancy worth naming: _surfStep samples normalAt before the move
and grounding samples normalAt after the move, same frame, positions
one step apart. Reusing last frame groundNormal for slopeAssist saves
64 taps. Saving is too small to justify touching feel code in Step 8.
Log it as a later cleanup candidate only if cpu character row ever
shows pressure. It will not.
Camera arm already pays six heightAt calls per frame, 96 taps,
camera.js lines 182 to 199, in every mode. Riding changes zero there.

### Always-on wake, contact, spray: the real delta

Today surf systems run only while right mouse is held and speed is up.
Always-riding holds them on for the whole session. This duty cycle
change is the entire performance story of Step 8. Per-frame peak cost
stays identical to a surf frame today. Average cost rises toward the
surf peak and stays there.

- Wake resolve, surfWake.js _resolve lines 386 to 438: loop over spine
  count, cap SPINE_MAX 96 columns, LIFE 0.88 s, SPINE_STEP 0.30 m.
  At 19.5 m/s the spine fills by distance in about 1.5 s and retires
  by age, so count sits near 57 columns at top speed, fewer at cruise.
  Each column writes 12 floats into _texData. Upload when visible:
  96 times 3 times 4 floats = 4,608 bytes per frame, 276 KB/s at
  60 fps. Trivial bandwidth, one texture update call per frame.
- Wake mesh draw: one existing draw, lattice columns along spine, rows
  across the section, depth and prepass variants already warm. Zero new
  draws, zero new materials, zero new pipelines. Draw call count stays
  flat against a surf frame today. Against a walk frame it adds the
  wake beauty plus depth plus prepass draws, already counted in
  stats.triangles when visible, main.js stats block.
- Contact brushes, snowContact.js _surf lines 210 to 287: three brush
  calls per frame while speedK over 0.05, groove plus two berms. Walk
  mode pays one scuff brush plus footfall brushes. Brush staging caps
  at MAX_BRUSHES 96, deformation.js line 42, upload rewrites the brush
  texture when dirty. Three brushes per frame is 180 per second, far
  under cap, upload size fixed by the staging array either way.
  Deformation sim pass renders every frame regardless, two 2048
  ping-pong targets per SNOWFLOW_NOTES.md. Brush count feeds a uniform
  loop bound in the sim shader. Three extra brushes add three loop
  iterations per sim texel. Sim cost is fixed-resolution GPU work and
  already paid in walk mode. Delta estimate: small, GPU side, verify
  via gpuMs row at gate.
- Spray plume, surfWake.js lines 451 to 620: curtain plus throw emit
  rate 88 per metre travelled times S.wakeSpray, cap 150 per frame,
  plus drift stream 7 per metre, cap 14 per frame. At 19.5 m/s and
  60 fps: about 29 curtain or throw grains plus about 2 drift grains
  per frame, about 1,860 emits per second sustained. Each emit writes
  into the pooled particle buffer, zero allocation. Live particle count
  rises to steady state and stays there. Spray draw already exists and
  already runs during surf today. GPU vertex cost scales with live
  count, capped by pool size. This is the largest sustained GPU delta
  against walk mode and it is already proven in surf mode today.
- Figure: surf pose branches at lines 443 and 574 run every frame,
  two extra heightAt calls for surf feet, 32 taps. Gait terms multiply
  by (1 - surf) and still compute, a handful of flops. Cloth and fur
  read speed01 and lean, unchanged cost shape.
- Post: streak01 sits high at cruise speed, streak pass already in the
  chain every frame. FOV widens 19 percent at speed01 1, camera.js
  line 141, same pass cost, slightly more terrain on screen. Clipmap
  is one draw with nested rings, vertex count fixed. Terrain fragment
  cost is the fixed price of the scene in every mode.

Net estimate: CPU delta against walk mode lands in cpu wake+spray row,
dominated by plume emits and wake resolve, estimate under 0.1 ms per
frame on a desktop CPU. GPU delta is wake draws plus spray live count
plus three brush iterations in the deform sim. Every item already runs
during a held surf today, so Step 8 introduces zero unproven cost. The
risk is thermal and battery duty cycle on long sessions, plus p99
frame time if spray pool churn interacts with GC. Pool design already
avoids per-frame allocation, perf.js header states the same policy.

### Breach cost

Breach arc maths: about ten flops per frame while airborne, zero
allocation, zero draws, zero uploads. Cost rounds to zero.
Hidden cost choice: wake, contact, and plume keep stamping during the
arc under the smallest diff, since they read surf and speed only.
Trench stamps mid-air cost the same as grounded stamps and read wrong
in screenshots. Gating contact and plume on airborne saves three
brushes and about 31 emits per frame for roughly 0.8 s per breach.
Saving is negligible. Reason to gate is visual truth, and gating gets
its own commit after the breach gate shots, per one-system rule.

### dt guard cost

Number.isFinite checks: one in main.js, one in controller, one per
expDamp call. expDamp calls run dozens per frame across camera,
controller, spells. Each check is a single branch on a predictable
path. Estimate: unmeasurable, well under 0.001 ms per frame.

### Measurement plan for the gate

1. Baseline before Step 8: overlay open, surf held, straight run plus
   hard carves, 60 s. Record cpu character, cpu wake+spray, median,
   p99, gpuMs, drawCalls, triangles.
2. After 8b: same route, no mouse button, 60 s. Same rows recorded.
3. Pass bars: cpu character delta under 0.05 ms, cpu wake+spray delta
   under 0.1 ms against surf baseline, p99 inside 16.7 ms, drawCalls
   unchanged against surf baseline, zero spike growth in perf.js
   checkSpike terms.
4. Breach spam test: Space every landing for 30 s. p99 holds, zero
   hitch on launch or landing frames. A hitch here points at a compile
   or allocation, and Step 8 adds neither, so any hitch is a stop sign.

## dt NaN discipline

Current state, verified in tree today:
- main.js lines 209 to 212: dtMs capped at 100, dt = freezeTime ? 0 :
  dtMs / 1000. NaN dtMs passes the cap test, since NaN over 100 is
  false. Negative dtMs passes through as negative dt.
- controller.js line 117: h = min(max(dt, 1/240), 1/30). dt 0 becomes
  h = 1/240. Acceleration division lines 144 to 145 stays finite. The
  black scene path from SNOWFLOW_NOTES.md root cause 1 stays closed
  for dt 0. Side effect: freezeTime and any title gate still step the
  controller at 4.17 ms per frame. Rider creeps during freeze. Thrust
  runs during freeze. Always-riding makes this creep visible, since
  surf holds 1 and thrust never waits for a button.
- NaN dt: Math.max(NaN, 1/240) returns NaN, Math.min(NaN, 1/30)
  returns NaN. h goes NaN, every expDamp in controller returns NaN,
  lean and carve go NaN, camera roll inherits NaN. Same black scene,
  new door. Guard commit 4ebf2bc closed dt 0 and left NaN open.
- camera.js expDamp line 234 and bending.js line 41 twin: dt 0 returns
  cur, safe. NaN dt returns NaN and NaN sticks through every later
  damp. Camera update receives raw dt, main.js line 232, so camera
  expDamp calls at lines 122, 144, 148, 196 sit outside the controller
  clamp entirely.
- springDamp camera.js line 248: h = min(dt, 1/45). NaN passes through,
  pivot and pivotVel go NaN. figure.js line 233, cloth.js line 369,
  particles.js line 193, ribbon.js lines 248 and 345 share the shape.

Discipline for Step 8, agreed across r6-a-06, r6-e-06, r6-g-06:
guard at source in main.js, guard at division and damp sites, bad dt
freezes state, zero system ever divides by raw dt, title or started
gates skip update calls or pass a real dt, feeding dt 0 into updates
stays banned. Guard stops NaN creation. State already NaN needs a
reload. Shot mode bypass hid this bug once, so gate shots include the
real title and click path.

## Exact proposed diff, three commits, gate after each

### 8a dt guard completion, land first, alone

src/main.js lines 209 to 212:
Old: if (dtMs > 100) dtMs = 100;
New: if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0;
     if (dtMs > 100) dtMs = 100;
dt line unchanged. freezeTime still yields dt 0 on purpose.

src/character/controller.js line 117:
Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
New: const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 30) : 0;
     if (h <= 0) { this.footfall = false; return; }
Early return freezes the rider during freezeTime and title frames,
kills the 1/240 creep, and keeps acceleration finite by construction.
footfall clears so contact stamps zero stale prints. landed flag from
8c clears at the same site when 8c lands.

src/core/camera.js line 234 expDamp, src/spells/bending.js line 41
twin, controller.js angleDamp line 303: add first line
if (!Number.isFinite(dt) || dt <= 0) return cur;
src/core/camera.js line 248 springDamp:
Old: const h = Math.min(dt, 1 / 45);
New: const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 45) : 0;
Same ternary shape at figure.js line 233, cloth.js line 369,
particles.js line 193, ribbon.js lines 248 and 345, caps unchanged.
Behaviour at healthy dt stays identical, bit for bit. Cost estimate
sits in the dt guard cost section above: unmeasurable.

### 8b always-riding, smallest diff, three lines

src/character/controller.js lines 57 to 59:
Old: this.surf = 0; this.surfActive = false;
New: this.surf = 1; this.surfActive = true;
Line 120:
Old: this.surfActive = input.surf;
New: this.surfActive = true; // worm riding is the default state
Everything else holds: constants frozen, _walkStep stays dead in tree,
right mouse binding stays harmless in input.js, field name surf stays.
Spawn frame already thrusts at 11.0 plus slope assist. A/D steer, mouse
yaw steer, S brake, slope assist, grip drift, lean, carve, wake,
contact trench, plume, streaks, surf pose all carry over unchanged.
Speed tuning for worm scale gets its own later commit with its own
gate and its own perf read, since SURF_MAX feeds spray rate, wake
spine fill, and streak strength.
Spawn heading check: facing starts 0, camera yaw starts 2.4, steer term
angleDelta(0, 2.4) times 1.25 clamps to 1, so the rider carves hard
toward camera yaw on frame one. Gate shot one must confirm spawn turn
reads as intentional. Fix, if needed, is one line setting facing near
rig yaw at construction, own commit, own gate.

### 8c breach on Space

src/core/input.js: add breachPressed: false to the input struct.
Keydown after the repeat guard: Space sets breachPressed true and calls
preventDefault, stopping page scroll. endFrame clears it beside
spellPressed. Blur and pointer lock loss clear it beside input.surf.
src/character/controller.js constructor: this.vy = 0;
this.airborne = false; this.landed = false;
Update, after surf ease: landed clears each frame, Space press while
grounded and speed over 3 sets airborne true and vy 8.5.
Grounding lines 134 to 138: airborne branch integrates vy minus
22 h, position.y plus vy h, landing at groundY clears airborne, sets
landed true, rig.addTrauma(0.25). Grounded branch keeps the rate 26
ease untouched. XZ surf physics keeps running in air, steering and
thrust stay live. Arc: apex near 1.6 m, air time near 0.77 s. Small
first hop on purpose. Worm body mesh from Step 7 reads airborne, vy,
landed later. Breach height tuning waits for gate shots, one value at
a time. Speed gate 3 m/s keeps standing Space presses inert, which
reads clean for a huge worm and matches r6-a-06.

## Risks

- NaN dt: top risk. Current clamp handles dt 0 and passes NaN straight
  through. One NaN frame poisons lean, carve, camera roll, pivot, and
  every expDamp value it touches, permanently until reload. 8a guards
  source plus every damp and division site. Freeze creep under the
  1/240 floor also ends with 8a early return.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers, per SNOWFLOW_NOTES.md.
  Step 8 touches zero WGSL files and adds zero shader identifiers.
  breachPressed, airborne, landed, vy are JS names only. Risk stays
  zero while scope holds. Any later breach spray shader work inherits
  the banned list plus uniform list and setter together.
- warmUp: zero new materials in Step 8, zero new whenReady gates owed.
  Boot warmUp block main.js lines 173 to 200 stays untouched. Wake,
  spray, contact systems already warm behind the loading screen.
  Step 7 worm mesh owes its own warmUp entry before its gate, and
  breach visuals reusing wake and spray inherit that coverage.
- Stock materials: zero added. Babylon StandardMaterial stays banned
  for new systems, scene holds zero stock lights, SNOWFLOW_NOTES.md
  root cause 3. Breach dust reuses spray pool if it ever lands.
- Duty cycle: wake, plume, trench, streaks run full session. Peak
  frame cost equals surf peak today. Sustained GPU load rises against
  walk mode. Thermal throttling on weaker laptops is the watch item,
  p99 row at gate plus a five minute soak shot set covers it.
- Spawn carve: facing 0 against camera yaw 2.4 gives full steer on
  frame one. Watch gate shot one. One line fix exists, own commit.
- Contact and wake in air: trench stamps and plume keep firing during
  breach arc under 8c smallest diff. Visual truth issue, cost neutral.
  Airborne gating in contact and wake is a later small commit.
- Camera ground lift during breach: rig arm follows position.y, lift
  logic camera.js lines 182 to 199 still probes terrain. Watch landing
  shots for arm clipping into dune crests.
- Play area clamp main.js line 223 touches XZ only. Breach near the
  edge stays safe. Always thrust pushes the rider into the clamp more
  often. Clamp slides position along the radius, velocity keeps its
  heading, rider grinds along the boundary. Accept for Step 8, gate
  shots near edge decide if a steer assist ever earns a commit.

## Screenshot gate criteria, Anthony Chrome, player POV

8a gate:
1. Load, wait 5 s on title, click in. Sand dunes, golden ridges, hooded
   character, footprint track, zero black canvas. Real title path, zero
   shot mode shortcuts.
2. Freeze time on 3 s, rider holds still, scene holds. Freeze off,
   motion resumes clean, zero jump, zero black frame.
3. Overlay rows recorded: cpu character, cpu wake+spray, median, p99,
   gpuMs, drawCalls. Console zero errors.

8b gate:
1. Spawn shot, zero buttons held: rider in full surf pose, speed
   building, wake groove forming behind once speed passes 1.6. Spawn
   carve direction reads intentional.
2. Carve left, carve right at speed: lean visible, camera bank
   visible, groove curves, horizon returns level after release.
3. S held: speed scrubs, rider slows, pose holds. Release: thrust
   resumes. Right mouse press and release changes zero behaviour.
4. Sixty second run, overlay rows against surf baseline: cpu character
   delta under 0.05 ms, cpu wake+spray delta under 0.1 ms, p99 inside
   16.7 ms, drawCalls unchanged against surf baseline.
5. Five minutes mixed riding: zero black frames, zero console errors,
   p99 holds through the soak.

8c gate:
1. Space at speed, three shots: launch, apex with clear air under
   rider, landing with groove resuming and small trauma settle.
2. Space at standstill: zero hop. Held Space: one breach only.
3. Breach spam 30 s with overlay open: p99 holds, zero launch or
   landing hitch.
4. Trench behaviour mid-arc recorded in shots, airborne gating commit
   decided from evidence.

## Revert point

Last green before Step 8, named in the 8a commit message. Confirmed
green today: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8, gate
PASSED Dec 20 19:01 HKT per PROGRESS.md. Step 4a c0f3038 and Step 5
eb53fd1 gates pending, Step 6 and Step 7 ahead of Step 8 in queue.
Each of 8a, 8b, 8c is its own commit, push, and screenshot gate. Gate
failure reverts that single commit and keeps earlier green sub-steps.
8a is safe to keep even if 8b or 8c revert, since healthy-dt behaviour
stays identical. _walkStep and the right mouse binding stay in tree
through Step 8, so 8b revert restores walk plus held surf exactly.
