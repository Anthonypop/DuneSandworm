# r7-065 Step 8 riding: warmUp and uniform auditor

Verdict: approve Step 8 as three tiny commits in order 8a, 8b, 8c below.
Each commit gets its own push and its own Anthony Chrome screenshot gate.
Zero source files edited by this note.

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-06, r6-f-06, plus live
tree code: src/character/controller.js (307 lines), src/core/input.js,
src/core/camera.js, src/core/gpuUtil.js, src/main.js, src/character/
character.js, src/character/figure.js, src/character/snowContact.js,
src/vfx/surfWake.js, src/spells/spellSystem.js, src/spells/spellLights.js,
src/render/depthPass.js. Gate state per task: Step 2b plus Step 3 PASSED,
Step 4a pushing, Step 5 and Step 6 pushing per PROGRESS.md round 7 lines.
Step 8 starts after Step 7 worm slices pass their gate.

## Teach-back: original controller surf physics, line by line

Constants, controller.js lines 27 to 35: WALK_SPEED 2.5, RUN_SPEED 5.4,
WALK_ACCEL 26, WALK_DECEL 30, SURF_MAX 19.5, SURF_THRUST 11.0,
SURF_DRAG 0.42, SURF_TURN 2.35 rad/s, SURF_GRIP 7.5, STRIDE_BASE 1.55.

State, lines 45 to 111: position, velocity, prevVelocity, acceleration as
Vector3. facing yaw, speed, speed01 against SURF_MAX. surf eased 0 to 1,
surfActive raw held flag. cast fields written by spells. lean and carve
signed -1 to 1. streak01. Gait fields stepping, footfall, footIndex,
footPos, footImpact. groundY and groundNormal. velocity.y stays zero for
the whole life of the object. Airborne state does not exist yet.

update(dt, rig), lines 117 to 161:
- Line 120: h = min(max(dt, 1/240), 1/30). This is NaN guard commit
  4ebf2bc from PROGRESS.md. dt 0 and negative dt land on h = 1/240, so the
  acceleration division at lines 144 to 145 stays finite. NaN dt still
  passes through: Math.max(NaN, x) returns NaN, Math.min(NaN, y) returns
  NaN, h becomes NaN, every damp and division after it turns NaN. See 8b.
- Line 122: prevVelocity copies velocity. Line 123: surfActive = input.surf,
  the right mouse held flag from input.js lines 70 to 74, cleared on pointer
  lock loss line 55 and blur line 111.
- Line 126: surf eases toward 1 at rate 2.6 while held, toward 0 at rate
  3.4 on release, through expDamp from camera.js line 234.
- Lines 128 to 131: rig flat forward and right, then _surfStep when surf
  passes 0.5, else _walkStep. Physics switches once at 0.5. Pose, contact
  and wake blend across the full 0 to 1 range.
- Lines 134 to 141: XZ integrates with h. heightAt and normalAt sample the
  new spot. position.y eases to groundY at rate 26. Y glues to terrain.
- Lines 144 to 156: speed from XZ hypot, speed01 clamped, acceleration is
  velocity delta over h, leanWant is lateral acceleration over 26 clamped
  -1 to 1 and scaled 0.35 plus 0.65 times surf, lean damps at 6.5, carve
  damps at 9, streak01 is surf times speed ramp from 7 to 18.
- Line 158: _gait(h). Lines 259 to 266: stepping needs surf at or below
  0.5 and speed at or below RUN_SPEED times 1.2, else gaitPhase resets 0
  and footfall stays false. Always-riding keeps stepping false forever,
  which kills footprints and footfall spray by design. Trail comes from
  snowContact surf branch and surfWake instead.

_walkStep, lines 164 to 191: camera-relative wish vector from moveX and
moveZ, scaled to walk or run speed, velocity approaches wish at WALK_ACCEL,
facing angleDamps toward travel at rate 11, idle decel at WALK_DECEL.
Always-riding leaves this code in file, unreachable, as the revert path.

_surfStep, lines 193 to 243:
- Lines 195 to 200: steer = clamp(moveX times 0.85 plus angleDelta(facing,
  rig.yaw) times 1.25, -1, 1). facing turns at steer times SURF_TURN times h.
  A/D and mouse yaw both steer. W has zero role in surf thrust.
- Lines 207 to 209: hard carve at speed adds camera trauma as a rate.
- Lines 211 to 221: forward from facing, slopeAssist = -(normal dot
  forward) times 26, thrust = SURF_THRUST plus slopeAssist, S key
  (moveZ below 0) subtracts 14, velocity gains forward times thrust times h.
  Thrust runs every surf frame with zero key input. This single fact gives
  always-riding for free: surf held at 1 means the worm accelerates from
  spawn, coasts at drag equilibrium, brakes on S, steers on A/D and mouse.
- Lines 225 to 231: lateral grip kills sideways velocity at rate
  min(1, SURF_GRIP times h). Residual sideways velocity reads as drift.
- Lines 234 to 242: quadratic drag, then hard cap at SURF_MAX 19.5.

Consumers of surf, verified by grep across src: figure.js lines 236, 365,
518 pose crouch, roll, sink, feet and arms from surf. snowContact.js lines
77 to 78 stamp surf trail above 0.02 and walk prints below 0.98, lines 174
and 213 blend weights. surfWake.js line 281 needs surf above 0.06 and speed
above 1.6, line 335 strength scales with surf, line 451 plume gate. overlay
line 416 prints surf. Keeping the field name surf pinned at 1 keeps every
consumer working with zero edits in those files. This is the core of the
smallest diff.

dt source, main.js lines 206 to 212: dtMs is now minus prev, capped at 100
above only, dt is 0 under S.freezeTime else dtMs over 1000. One dt feeds
character, figure, contact, rig, post, spells, terrain, wake, spray at
lines 222 to 255. freezeTime dt 0 reaches controller as h = 1/240, so the
character still steps at 1/240 per frame during freeze: thrust 11 times
1/240 per frame at 60 fps adds near 2.75 m/s per frozen second. Freeze is
a debug overlay toggle today. A title or started gate feeding dt 0 would
creep the rider forward the same way, plus wake and contact would stamp.
Rule from SNOWFLOW_NOTES.md stands: pre-start frames skip update calls and
still render, or pass real dt. Feeding dt 0 into updates stays banned.

Figure grounding trap, figure.js lines 283 to 285: rootY comes from
terrain.heightAt at controller XZ, minus sink, plus hipY and bob. Figure
ignores controller.position.y. Lifting controller Y alone lifts the camera
pivot (camera.js lines 125 to 127 read targetPos) and any worm body reading
controller position. Rider feet stay glued to sand. Breach and worm-back
mount each need a figure root offset in the same commit as the Y lift.

## warmUp audit (auditor role, main finding)

Boot order, main.js lines 170 to 203: shadows.update, sky.render(rig, 0),
terrain.warmUp, terrain.update with dt 0, figure.update(0), figure.sync,
figure.warmUp, spray.update(0), spray.warmUp, wake.warmUp,
spells.warmUp at offset +3, +0, +3, sky material whenReady,
depthPass.warmUp, post.update(0, 0, rig.distance), whenReady per post pass,
three real scene.render frames, spells.finishWarmUp, then run loop and
loading.done. whenReady in gpuUtil.js lines 20 to 48 polls isReady with
mesh args and rejects after 25 s with a WGSL compile hint in the message.

Coverage check for systems Step 8 touches:
- Character: character.js warmUp lines 493 to 511 covers bodyMat, clothMat,
  furMat, every _depthMats entry, every _prepassMats entry, each with its
  mesh. Complete.
- Wake: surfWake.js warmUp lines 660 to 675 lays a synthetic spine, uploads
  dataTex, forces mesh visible, pushes uniforms, then whenReady on material,
  depth mats, prepass mat. Complete, and the synthetic spine means warm-up
  frames rasterise real triangles.
- Depth prepass: depthPass.js warmUp lines 118 to 126 covers every
  registered caster material with its render list mesh. Terrain, figure,
  wake and spells register casters before warm-up in main.js. Complete.
- Spells: spellSystem.js warmUp lines 311 to 314 covers water and crystals
  with synthetic geometry, finishWarmUp after the three frames. Complete.
- Sky, terrain, spray, post: each gated in main.js lines 173 to 191.

Verdict on warmUp: Step 8 as proposed below adds zero materials, zero
meshes, zero pipelines. The warmUp list in main.js stays byte-identical.
Any breach dust or landing burst reuses SprayField and SurfWake, already
warmed. Step 7 worm body is the step that owes new warmUp entries, and its
checklist is: custom ShaderMaterial with WGSL, depth mats per cascade,
prepass mat plus registerPrepass call, warmUp method with synthetic visible
geometry plus _pushUniforms before whenReady, one await line in main.js
before the three render frames, spells.addConsumers entry if spell light
should hit the worm skin. A worm material first compiling inside a render
frame repeats root cause 3 from SNOWFLOW_NOTES.md.

## Uniform audit (auditor role, main finding)

Pattern in this codebase: ShaderMaterial constructor carries attributes,
uniforms and samplers lists. Setters live in _pushUniforms or sync, called
every frame, plus constructor setTexture and setFloat for static values.
onApply exists only in postChain.js lines 243 to 339. viewProjection and
lightViewProjection appear in uniforms lists with zero JS setters because
Babylon binds them. SPELL_LIGHT_UNIFORMS (spellLights.js lines 24 to 26:
spellLightPos, spellLightCol, spellLightCount) spreads into consumer
material lists, and SpellLights.push writes them per consumer registered
through spells.addConsumers in main.js lines 154 to 157.

Spot checks for riding-adjacent materials:
- Character body and cloth, character.js lines 198 to 212 list, setters in
  _pushUniforms lines 431 to 492: cameraPos, sunDir, sunRadiance, shR,
  cascadeMatrices via bindMatrixArray, cascadeSplits, cascadeParams,
  shadowTexel, shadowSoftness, shadowBias, fog set, ambientIntensity,
  matAlbedo, matParams, sssStrength, screenSize, weaveDensity, panelParams
  on cloth. Fur list lines 269 to 277, setters lines 489 to 491 plus the
  shared loop. Depth and prepass lists lines 266 and 304: panelParams set
  at construction. Matched.
- Wake, surfWake.js lines 167 to 178 list, setters in _pushUniforms lines
  612 to 652 plus wakeCols and wakeRows setFloat at construction lines 190
  to 191 and equivalents in depth and prepass makers. Depth and prepass
  wakeCount and wakeTime setters lines 644 to 652. Matched.
- bindMatrixArray in gpuUtil.js lines 69 to 76 writes the matrix array slot
  directly. New matrix uniforms must use it or setMatrices, with the name
  present in the uniforms list first, else _checkUniform throws.

Verdict on uniforms: Step 8 adds zero uniforms. surf, lean, carve, speed01
and breach height travel as plain JS fields read by figure, wake, contact
and camera. Zero WGSL files change. Zero uniform list entries change. Zero
setter changes. If a later polish wants breach height inside a shader, that
commit owes all four: WGSL declaration, uniforms list entry, setter in
_pushUniforms, and a warmUp re-check, since a renamed or missing uniform
surfaces as a material that never becomes ready and a 25 s boot stall.

## Exact proposed diff, three commits

### 8a Always-riding, three lines, one file

File src/character/controller.js.
Line 58: this.surf = 0 becomes this.surf = 1.
Line 59: this.surfActive = false becomes this.surfActive = true.
Line 123: this.surfActive = input.surf becomes
this.surfActive = true; // worm riding is the default state
Line 126 ease stays: surf holds 1, rate branch reads 2.6, expDamp(1, 1)
returns 1 exactly. _surfStep runs from frame one. _walkStep stays in file.
Constants stay frozen: SURF_MAX 19.5, SURF_THRUST 11.0, SURF_TURN 2.35,
SURF_GRIP 7.5, slope scale 26, S scrub 14. Speed feel tuning gets a later
values-only commit with its own gate. input.js right mouse surf binding
stays, harmless, removal waits for cleanup. Spawn behaviour: thrust starts
at click-free load, rider accelerates toward drag equilibrium near
19.5 cap, wake starts once speed passes 1.6, trail stamps from surf branch.
W key does nothing in surf. Hint text update belongs to the UI step, and
the gate shot should confirm the hint still reads sensibly.

### 8b dt NaN discipline, hardening the landed guard

Land 8b before 8a if the parent prefers guard-first order. Either order
works since 8a touches zero dt code. My pick: 8b first, alone, because
always-riding makes every frame a thrust frame and a poisoned lean shows
faster.

File src/character/controller.js line 120.
Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
New: const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 1 / 240;
Behaviour at finite dt stays identical. NaN dt becomes one tiny step.

File src/core/camera.js expDamp lines 234 to 236.
New first lines inside:
if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
if (!Number.isFinite(target) || !Number.isFinite(dt) || dt <= 0) return cur;
Old return line stays after. Same guard shape in figure.js damp line 159
and spells/bending.js expDamp line 41. Three copies, one shape.

File src/core/camera.js springDamp line 250 area.
Old: const h = Math.min(dt, 1 / 45);
New: const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 45) : 0;
File src/character/figure.js line 236 area, update h:
Old: const h = Math.min(dt, 1 / 30);
New: const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 30) : 0;
File src/character/controller.js angleDamp lines 304 to 306: add
if (!Number.isFinite(dt) || dt <= 0) return cur; as first line.
File src/main.js lines 209 to 212: add one line after prev assignment:
if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 16.7;
freezeTime dt 0 stays legal for visuals. Controller h floor keeps division
safe, and the creep note above stays a documented debug-toggle quirk.
QA grep for the commit message: division by dt and by h across src. Current
hits are controller lines 144 to 145 only, plus postChain width over height
false positives. Every hit shows a guard or a floored denominator.

### 8c Breach on Space, plan with exact shape

File src/core/input.js: add breachPressed: false beside spellPressed line
24. Keydown handler after the e.repeat guard line 94:
if (e.code === "Space") { e.preventDefault(); input.breachPressed = true; }
Clear in endFrame beside spellPressed, in pointerlockchange beside
input.surf line 55, in blur beside input.surf line 111. preventDefault
stops page scroll. Space clashes with zero existing bindings: overlay F1
and Backquote, spells Digit1 to Digit5, movement WASD and arrows.

File src/character/controller.js constructor after line 59:
this.vy = 0; this.airborne = false; this.landed = false; this.rideLift = 0;
Update after line 126 surf ease:
this.landed = false;
if (input.breachPressed && !this.airborne && this.speed > 3) {
    this.airborne = true; this.vy = 9 + 7 * this.speed01;
}
Grounding lines 138 to 141 replace the single expDamp line:
if (this.airborne) {
    this.vy -= 22 * h;
    this.rideLift += this.vy * h;
    if (this.rideLift <= 0) {
        this.rideLift = 0; this.vy = 0;
        this.airborne = false; this.landed = true;
        rig.addTrauma(0.25);
    }
    this.position.y = this.groundY + this.rideLift;
} else {
    this.position.y = expDamp(this.position.y, this.groundY, 26, h);
}
Arc maths: vy 9 at low speed gives apex near 1.8 m, vy 16 at SURF_MAX
gives apex near 5.8 m, air time 0.8 to 1.45 s. Gravity 22 keeps the arc
snappy. Values tune later, one at a time, after gate shots. XZ surf
physics keeps running in air: steering, thrust, grip and drag stay live,
which reads as worm momentum. Ballistic lift against fresh groundY each
frame lands early into an upslope and late over a downslope, matching
terrain. rideLift is the single number figure and worm body read.

Figure wiring, same commit: figure.js rootY line 285 becomes
const rootY = groundY - this.sink + this.hipY + this.bob + ch.rideLift;
Feet targets lines 443 to 456 surf branch add ch.rideLift to sy. Arm surf
targets lines 573 to 584 add ch.rideLift to ty. Default rideLift 0 keeps
grounded pose exact. Worm body from Step 7 reads controller position.y or
groundY plus rideLift, whichever its mount math already uses, verified in
its own gate. Contact and wake keep stamping during air in 8c: surf and
speed gates stay true mid-hop, trail continues under the arc. Accept for
8c, gate shot decides. An airborne check in snowContact line 77 and
surfWake line 281 is a later small commit if the trail reads wrong.
landed gives spray burst and shake one clean frame to read later, zero new
uniforms, zero new materials.

## Risks

- NaN dt, top risk. Current h floor covers dt 0 and negative dt. NaN dt
  still poisons h, acceleration, lean, carve, camera roll at camera.js
  line 148, view matrix, canvas black, HUD live. expDamp, figure damp and
  bending expDamp pass NaN cur, target or dt straight through and NaN
  sticks forever. 8b guards source, division site and all three damp
  copies plus springDamp and angleDamp. Shot mode bypass hid this class
  before, so gate shots include the real load, wait, click path.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers per SNOWFLOW_NOTES.md. Step 8
  touches zero WGSL files and adds zero shader identifiers. breachPressed,
  airborne, landed, vy, rideLift are JS names only. Risk stays zero while
  scope holds. Any Step 7 worm shader gets the banned-word grep before
  build, with names in rideLift and sandMask style.
- warmUp: zero new material means zero new whenReady entry. Main.js warmUp
  order lines 170 to 203 stays untouched. Danger shape to refuse: a breach
  dust material or worm material added without warmUp, compiling inside a
  render frame, hitch or black frame on first Space press. Reuse spray.
- Stock materials: zero new materials in Step 8. Babylon StandardMaterial
  stays banned for new systems in a scene with zero stock lights, root
  cause 3 in SNOWFLOW_NOTES.md.
- Uniform drift: zero new uniforms in Step 8. Danger shape to refuse: a
  shader-side breach uniform added in WGSL alone, missing from the JS
  uniforms list or missing its setter, stalling boot at whenReady or
  reading zero forever. Four-part rule in the uniform audit above.
- Rider split from worm: controller Y lift without figure rideLift wiring
  leaves feet on sand while camera and worm rise. 8c wires figure in the
  same commit and the gate checks feet on worm back at apex.
- Spawn runaway: always-riding thrust starts at load, before pointer lock.
  Rider travels during title wait and loading tail. Play area clamp in
  main.js line 223 keeps XZ inside bounds. Gate shot after a 10 s wait
  decides whether a started flag must gate thrust. Fix shape if needed:
  surfActive true only after first click, one line, own commit.
- S brake strength: thrust 11 plus slope assist minus 14 can still net
  positive downhill, so S slows rather than stops. Original surf behaviour,
  kept frozen for 8a. Tune in the values commit if the gate reads wrong.
- Camera ground lift, camera.js lines 182 to 199, may swallow a small hop
  visually. Apex 1.8 m minimum should clear it. Tune vy after gate shots.

## Screenshot gate criteria, Anthony Chrome, player POV

8b gate: load, wait 10 s, click in, ride downhill, carve A then D.
Terrain, rider, sky, trail all visible, horizon recovers level after
carve release, zero black frame, console clean. Freeze toggle on 3 s then
off: scene holds, motion resumes, zero jump, zero black frame.
8a gate: fresh load, zero keys for 3 s: rider in full surf pose from frame
one, moving with zero input, wake trail behind once speed passes 1.6,
footprint track absent, surf trail present. A then D carve: lean and
camera bank visible, trail curves. S held: speed scrubs. Right mouse
release changes nothing. 10 s idle wait shot: rider position sane, scene
live. HUD surf readout pinned 1.00, speed sane.
8c gate: Space at speed, three shots: launch, apex with clear air and
shadow under rider plus worm, landing with trail resuming and small shake.
Feet stay on worm back at apex. Space at standstill: zero hop. Held Space:
one launch only. Space during air: zero double launch. Console clean in
every shot, zero shader compile errors. Build success and HUD state count
for zero. Screenshot decides, per SNOWFLOW_NOTES.md.

## Revert point

Last green before Step 8 is the Step 7 gate-passed commit, per safe diff
rules in SNOWFLOW_NOTES.md: one system, own commit, own push, own gate,
revert to last green on any break. Known green anchors: Step 1 25e6800,
Step 2b plus Step 3 gate passed Dec 20 19:01 HKT, Step 4a c0f3038, Step 5
eb53fd1 per PROGRESS.md. Each of 8a, 8b, 8c reverts alone: 8a restores
surf 0, surfActive false, input.surf line. 8b restores original dt lines.
8c fields default inert at rideLift 0, so revert restores grounded pose
exact. Earlier green sub-steps stay in place on any single gate failure.
