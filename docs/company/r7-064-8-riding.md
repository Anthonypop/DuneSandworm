# r7-064 Step 8 riding mechanics, WGSL reserved-word audit

Role: WGSL reserved-word auditor. Proposal only. Zero source files edited.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-06, r6-f-06, current tree
src/character/controller.js (307 lines), src/core/input.js, src/main.js
run loop, src/core/camera.js helpers, src/character/figure.js grounding,
plus a declaration scan over all 58 files matching src/**/*.wgsl.
Gate state at writing: Step 2b plus Step 3 PASSED in Anthony Chrome.
Step 4a, Step 5, Step 6 pushing with gates pending. Step 8 waits behind
those gates, one system at a time per SNOWFLOW_NOTES safe diff rules.

## Teach-back: original surf physics, line by line

- Constants, controller.js lines 27 to 37: WALK_SPEED 2.5, RUN_SPEED 5.4,
  SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42, SURF_TURN 2.35 rad/s,
  SURF_GRIP 7.5, STRIDE_BASE 1.55.
- State, lines 48 to 59: position, velocity, prevVelocity, acceleration,
  facing, speed, speed01, surf eased 0 to 1, surfActive raw held flag.
  Lines 69 to 90 add cast, lean, carve, streak01, gait fields, groundY,
  groundNormal. Velocity y gets written nowhere. Airborne state is absent.
- Input, input.js line 21 and lines 68 to 75: input.surf is true while
  right mouse is held under pointer lock. Pointer lock loss line 55 and
  window blur line 111 clear it. Space has zero binding today. Keys 1 to 5
  set spellPressed on keydown, endFrame lines 146 to 151 clear it. That
  one-frame edge pattern is the template for a breach press. The e.repeat
  guard at line 94 already blocks held-key repeats.
- Update entry, controller.js lines 114 to 127: h clamps dt into
  [1/240, 1/30]. This floor is the NaN guard commit 4ebf2bc from
  PROGRESS.md. surfActive copies input.surf. surf eases toward 1 at rate
  2.6 and toward 0 at rate 3.4 via expDamp. Physics picks _surfStep when
  surf passes 0.5, else _walkStep. Pose and contact blend across the full
  surf range. Physics switches once at 0.5.
- _surfStep, lines 190 to 242, fixed order: steer, trauma, slope, thrust,
  lateral grip, drag, hard cap. Steer clamps A/D at 0.85 plus camera yaw
  lead at 1.25 into [-1, 1]. Facing turns at SURF_TURN before thrust, so
  thrust always pushes along the new facing. Hard carve at speed adds
  camera trauma past load 0.25. Slope assist reads terrain normal dot
  facing times 26, downhill gains, uphill scrubs. S held subtracts 14
  from thrust. Lateral grip kills sideways velocity at rate 7.5, residual
  drift survives an overcooked turn. Quadratic drag sets terminal speed.
  Hard cap holds speed at SURF_MAX 19.5.
- Integrate and ground, lines 130 to 136: XZ integrates velocity times h.
  heightAt and normalAt sample the new spot. position.y eases to groundY
  at rate 26. The rider glues to terrain every frame.
- Bookkeeping, lines 139 to 155: speed and speed01 derive from XZ
  velocity. Acceleration divides velocity delta by h, lines 145 to 146,
  the only dt division in the tree. Lateral acceleration over 26 clamps
  into leanWant, scaled by surf. lean damps at 6.5, carve at 9.
  streak01 scales surf times speed past 7.
- Gait, lines 162 to 188: stepping requires surf at or below 0.5 and
  speed at or below RUN_SPEED times 1.2. Full surf freezes gaitPhase at
  0 and footfall stays false.
- Consumers keep the field name surf load-bearing. figure.js lines 236,
  365, 518 pose from surf, line 261 rolls from lean, line 575 reads carve.
  snowContact.js line 77 stamps the surf trail past surf 0.02, line 78
  stamps walk prints below surf 0.98. surfWake.js line 281 needs surf
  past 0.06 and speed past 1.6, line 335 scales strength by surf.
  main.js line 232 feeds lean and speed01 to the rig, line 238 feeds
  streak01 to post. Holding surf at 1 keeps every consumer correct with
  zero edits in those files.
- Figure grounding, figure.js lines 283 to 285: rootY derives from
  terrain heightAt at the figure XZ, minus sink, plus hipY and bob.
  Controller position.y plays zero part. Lifting controller y alone
  lifts the camera pivot and any future worm body. Rider feet stay
  planted on sand until figure rootY gains a lift offset.
- dt source, main.js lines 210 to 214: dtMs is now minus prev, capped at
  100, dt is dtMs over 1000, freezeTime forces dt 0. One dt feeds
  character, figure, contact, rig, post, spells, terrain, wake, spray.

## Reserved-word audit, current tree

Method: stripped comments from all 58 WGSL files, then scanned every
declaration site (let, var, const, uniform, varying, fn, struct names,
plus typed field and parameter names) against the banned list from
SNOWFLOW_NOTES plus the wider WGSL keyword and future-reserved set.

Result: zero hits. No declared identifier in the tree equals a reserved
word. Riding-adjacent files checked by name: lib/terrain.wgsl,
lib/wake.wgsl, wake.vertex.wgsl, char.vertex.wgsl, lib/charSkin.wgsl,
snow.fragment.wgsl.

Near misses, all safe, keep them as the naming precedent:

- lib/terrain.wgsl line 162 and line 220 declare `let scour`. Line 219
  carries the original warning in a comment: scour, with patch named as
  the reserved keyword to avoid. Comments may hold reserved words freely.
  Declarations may not.
- lib/wake.wgsl and wake.vertex.wgsl mention sample, samples, patch in
  comments only. Spine code declares compound names, and compound names
  pass because WGSL reserves whole identifiers only.
- lib/charSkin.wgsl declares struct ClothSample and fn sampleCloth.
  Both pass. A bare `sample` declaration fails compile.
- Every texture sampler declares as a compound: wakeTexSampler,
  charTexSampler, skyLUTSampler, cascade0Sampler. The type name sampler
  is legal WGSL. A variable named sample is the trap.
- varying, uniform, var, fn, struct appear as Babylon dialect
  declaration keywords throughout the tree. Those keywords are legal in
  declaration position. Reusing any of them as an identifier name fails.

Plausible Step 8 names that would break a shader, banned in advance:
patch (sand patch), sample (spine sample), filter (smoothing filter),
pass (breach pass), type (worm type), move, match, final, common,
target (steer target), smooth, shared, static, ref, set, get, use,
resource, layout, attribute, inout, inline, namespace, module,
readonly, writeonly, snorm, unorm, precision, super, where, from, as,
is, new, delete, export, import. Several read like natural riding code.
target and filter are the likeliest accidents.

Safe names for Step 8 and later worm shaders, compound style:
breachPressed, airborne, breachVy, breachHeight, rideHeight, sandMask,
steerTarget, spinePoint, wormLift, trenchDepth. JS-only names in the
Step 8 diff never reach WGSL at all. Any future uniform carrying one of
these names still owes the JS uniform list entry plus onApply setter,
per SNOWFLOW_NOTES uniform rule.

## Exact proposed diff, three commits, gate after each

### 8a dt finite guard, land first, alone, 3 lines, 3 files

The 4ebf2bc floor covers dt 0. One hole remains: NaN dt.
Math.max(NaN, 1/240) returns NaN, Math.min(NaN, 1/30) returns NaN, so
h is NaN, acceleration divides by NaN, lean and carve go NaN, camera
roll inherits NaN at camera.js lines 147 to 148, view matrix goes NaN,
canvas goes black with live DOM HUD. SNOWFLOW_NOTES root cause 1,
through a narrower door.

File src/character/controller.js line 116.
Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
New: const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 1 / 240;
Behaviour for every finite dt, dt 0 included, stays byte-identical.

File src/main.js, inside the run loop after prev = now; line 212 area.
Add: if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 16.7;
This sanitises the one dt feeding every system, freezeTime included.

File src/core/camera.js expDamp, lines 234 to 236. Add one guard line
before the return:
  if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(dt) || dt <= 0) return cur;
dt 0 already returns cur through exp(0) equals 1, so finite behaviour
holds. A NaN cur now recovers to target in one frame, ending the
poison-forever property. Copies of this helper in figure.js and
spells/bending.js get the same two lines in the same commit if the
integrator prefers depth, each copy verified by grep before the push.

Title and started gates, present or future, skip character and camera
update calls on pre-start frames and still render. Feeding dt 0 into
update calls stays banned even with the floor in place, because the
floor turns a frozen frame into a 1/240 step and acceleration divides
by that small h, amplifying lean toward its clamp.

### 8b always-riding, second commit, 3 lines, 1 file

File src/character/controller.js lines 58 to 59.
Old: this.surf = 0;  this.surfActive = false;
New: this.surf = 1;  this.surfActive = true;
Line 121 area. Old: this.surfActive = input.surf;
New: this.surfActive = true; // worm riding is the default state

surf holds 1 from frame one. _surfStep runs every frame. _walkStep
stays in the file, unreachable, ready for a clean revert. Constants
stay frozen: SURF_MAX 19.5, SURF_THRUST 11.0, SURF_TURN 2.35,
SURF_GRIP 7.5, SURF_DRAG 0.42. A/D steer, mouse yaw steer, S brake,
slope assist, carve lean, wake, contact trail, streaks, surf pose all
carry over unchanged. Right mouse binding in input.js stays, harmless,
removal waits for a cleanup commit. Zero WGSL edits, zero new shader
identifiers, zero new materials.

Known consequence, gate decides: thrust applies from spawn with zero
keys held, so the worm accelerates toward terminal speed on its own.
Idle stillness would need thrust gating on input, a feel change with
its own commit and gate. Bundling it here breaks the smallest-diff rule.

### 8c breach on Space, third commit

File src/core/input.js. Add after line 21:
  breachPressed: false, // Space edge, set on keydown, cleared each frame
Keydown handler, after the e.repeat guard at line 94:
  if (e.code === "Space") { e.preventDefault(); input.breachPressed = true; }
endFrame adds input.breachPressed = false; beside spellPressed.
Blur handler and pointerlockchange handler add the same clear beside
the input.surf clears, lines 55 and 111 area. preventDefault stops
page scroll. Space clashes with zero existing bindings; overlay keys
are F1 and Backquote.

File src/character/controller.js constructor after line 59:
  this.vy = 0; this.airborne = false; this.landed = false;
Update, after the surf ease:
  this.landed = false;
  if (input.breachPressed && !this.airborne && this.speed > 3) {
      this.airborne = true; this.vy = 8.5;
  }
Grounding lines 134 to 136. Old single expDamp line becomes:
  if (this.airborne) {
      this.vy -= 22 * h;
      this.position.y += this.vy * h;
      if (this.position.y <= this.groundY) {
          this.position.y = this.groundY;
          this.vy = 0; this.airborne = false; this.landed = true;
          rig.addTrauma(0.25);
      }
  } else {
      this.position.y = expDamp(this.position.y, this.groundY, 26, h);
  }
Arc maths: vy 8.5 against gravity 22 gives apex near 1.6 m and air
time near 0.77 s. Small first hop on purpose. XZ surf physics keeps
running in air, steering and thrust stay live. Speed gate 3 keeps a
standing Space press inert, which reads right for a huge worm. Every
new term multiplies by h or compares state. Zero new division by h.

File src/character/figure.js line 285, one line, same commit:
Old: const rootY = groundY - this.sink + this.hipY + this.bob;
New: const rootY = groundY - this.sink + this.hipY + this.bob
       + Math.max(0, ch.position.y - ch.groundY);
Grounded frames add exactly 0, walk and ride poses hold. Breach lifts
rider root with controller y. Foot plant sites near lines 399 to 451
still read terrain heightAt, so IK legs may stretch mid-hop. Gate shot
decides whether plant offsets join a follow-up commit.

Breach values tune later, one value per commit, screenshots first.
Contact and wake read surf and speed only, so trail stamps keep firing
mid-hop. Accept for 8c. An airborne check in snowContact.js is a later
small commit if the gate shot shows a floating trail reading wrong.

## Risks

- NaN dt: top risk. Current floor handles dt 0 and leaves NaN open.
  8a closes source, division site, and damp helper. Any future title
  gate, pause, or started flag skips updates or passes a real dt.
  Shot mode bypassed the title gate last time and hid the black scene,
  so gate shots include the real title and click path.
- Reserved WGSL words: audit result zero hits across 58 files today.
  Step 8 adds zero WGSL and zero shader identifiers, so risk holds at
  zero while scope holds. Danger arrives with the Step 7 worm shader
  and any breach uniform. Banned-name list and safe compound names
  above go into that diff review. Grep pattern for the integrator:
  declaration keyword followed by a banned word, comments excluded.
- warmUp: Step 8 adds zero materials, warmUp list in main.js lines 173
  to 200 stays untouched. A later worm material joins warmUp with a
  whenReady gate before loading.done, plus uniform list entry and
  onApply setter per uniform. Compile failure inside warmUp rejects
  behind the loading screen, the patch incident shape. Compile failure
  in a render frame blackens the scene mid-play, the worse shape.
- Stock materials: zero new materials in Step 8. Babylon
  StandardMaterial stays banned for new systems per SNOWFLOW_NOTES
  root cause 3, zero stock lights in scene, first compile inside
  render frames. Worm body uses custom WGSL like every surface here.
- Always-riding spawn: auto-thrust from frame one may carry the rider
  into a dune face or past the play area clamp in main.js before the
  first screenshot. Gate shot 2 checks spawn behaviour directly.
- Breach read: 1.6 m apex under a camera arm that lifts over terrain,
  camera.js ground lift near lines 182 to 199, may read small. Tune vy
  after the gate, one value at a time.
- Landing on a rising dune: ballistic y against a fresh groundY sample
  each frame lands early into the upslope. Clean behaviour, keep it.

## Screenshot gate criteria, Anthony Chrome, player POV

Each sub-step gates alone. Build success and HUD state count for zero.

8a: load, wait 5 s on title, click in. Terrain, rider, sky drawn, zero
black canvas. W and right mouse move the rider, track forms. Overlay
freezeTime on for 3 s, then off: scene holds, motion resumes clean,
zero jump, zero black frame. Console clean, zero shader errors.
8b: no keys for 3 s from spawn. Rider holds full surf pose from frame
one, worm accelerates, wake trail forms past speed 1.6, footprint
prints absent. A then D at speed: lean and camera bank visible, trail
curves, horizon levels after release. S scrubs speed. Right mouse
release changes nothing. Horizon tilt stuck after release fails the
gate, roll NaN shows there first.
8c: Space at speed, three shots: launch, apex with clear air under
rider and shadow on sand below, landing with trail resuming and feet
on the worm line. Space at standstill: zero hop. Held Space: one hop.
Rider root rises with the hop, legs free of visible IK stretch.

## Revert point

Step 8 starts only after Step 4a, Step 5, Step 6 gates pass. Revert
point for 8a is the last gated commit before it, recorded in
PROGRESS.md at push time. Current gated base: Step 2b cbfb94a plus
Step 3 86ed9a8, with Step 4a c0f3038 and Step 5 eb53fd1 pushing.
Each of 8a, 8b, 8c is its own commit and push. A gate failure reverts
that one commit and keeps earlier green sub-steps. 8b revert restores
surf 0, surfActive false, and the input.surf copy, three lines.
_walkStep stays in tree through all of Step 8 for exactly this revert.
