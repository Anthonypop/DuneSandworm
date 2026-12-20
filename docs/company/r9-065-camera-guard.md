# r9-065 camera-guard: spring arm versus worm and scarf

## Verdict

The rig guards against terrain alone. Worm and scarf have zero representation
in the camera solve, so any transient that puts the eye inside either mesh
renders a full-screen interior, helped by double-sided worm material and a
0.12 m near plane. Fix in the same single commit as the surf gate: add a worm
top-height probe into the existing arm sampling loop, add an eye-to-neck
capsule push-out for the character and scarf, raise DIST_MIN, raise minZ.
Four small edits across camera.js, worm.js, wormGeometry.js, main.js. No new
system, no raycast, no physics engine.

## Evidence

Camera rig, src/core/camera.js:

- Lines 9-10 state the design plainly: open field, no obstacle collision
  solve, ground alone pushes the arm up. That assumption died when a 63 m
  worm body joined the scene.
- Line 41: cam.minZ = 0.12, line 42: cam.maxZ = 4200. Ratio 35000. Geometry
  closer than 0.12 m clips away, everything past it fills the frame, so an
  eye inside the worm shows interior wall across the whole screen.
- Line 31: DIST_MIN = 2.6, line 54: default distance 6.2, line 62: shoulder
  0.85, line 63: pivotHeight 1.62.
- Line 110: update receives surf01 as a bare scalar. No worm data, no cloth
  data, no character capsule reaches the rig. src/main.js line 241 confirms
  the call: rig.update(dt, character.position, _vel, character.lean,
  character.speed01, character.surf).
- Line 139: pivot spring freq 7.5, damping 1.0. Steady lag on a ramp input
  equals 2 * v / freq. At surf top speed 19.5 m/s (controller.js line 32,
  SURF_MAX) lag reaches 5.2 m. Lead offset lines 130-132 returns
  19.5 * 1.35 * 0.09 = 2.37 m. Net pivot lag 2.83 m behind the rider.
- Line 171: surf arm length equals distance * 1.38. Minimum surf arm equals
  2.6 * 1.38 = 3.59 m. Rider looking back at full speed: eye-to-rider
  separation along travel equals 3.59 - 2.83 = 0.76 m, plus 0.85 m shoulder.
  That places the eye inside scarf streaming range and inside the worm body
  radius. Nominal framing stays safe; the lag transient creates the clip.
- Lines 179-200: ground clamp samples ARM_SAMPLES = 5 (line 27), six probes
  across an arm up to 11.0 * 1.38 = 15.18 m, spacing 3.04 m. Lift eases up at
  rate 26 (line 197), so a 2 m correction takes several frames at 60 fps,
  frames spent inside geometry. Shake lines 202-207 applies after the clamp
  and can push the eye down a further 0.16 m.

Worm, src/worm/worm.js and src/worm/wormGeometry.js:

- wormGeometry.js line 6: WORM_LENGTH = 63. Lines 10-13: radius profile
  peaks 2.75 m at arc 1.2, holds 2.30 m at arc 12. Diameter near the rider
  exceeds 4.6 m.
- worm.js lines 62, 77, 90: backFaceCulling = false on beauty, depth, and
  prepass materials. An interior eye sees walls on every side. That matches
  the flat black slab gate report.
- worm.js line 151: head target sits 13 m ahead of facing. Body history
  trails through and behind the rider, exactly where the spring arm orbits.
- worm.js lines 190-193: centre height sets body top 0.22 m over ground at
  arc 13, head top 1.15 m at arc 0. Surf ground clearance at the eye equals
  1.35 + 0.9 = 2.25 m (camera.js lines 91 and 191), so level ground keeps the
  eye clear. Slope breaks it: worm top height references terrain at the
  spine, camera clearance references terrain at the eye. A downhill eye
  beside an uphill worm flank loses the margin. Emerge transition adds risk:
  surf01 eases at rate 2.6 (controller.js line 123 area, surf blend) while
  worm emerge eases at rate 2.0 (worm.js line 225), so clearance and body
  height ramp on different clocks.
- worm.js lines 224-235: surf gate already present in this tree. _emerge
  follows controller.surfActive, mesh hides at _emerge <= 0.015 with surf
  released. Camera guard must respect the same gate and stay inert while the
  worm hides.
- src/main.js line 264: worm.update runs after rig.update at line 241. A
  guard reading spine data reads last frame values. At 19.5 m/s one frame
  equals 0.33 m of travel. Margin must cover that, or update order flips.

Scarf, src/character/cloth.js:

- Lines 323-357: makeScarf builds 12 cols by 14 rows. Bind rows span y 1.520
  down to 0.580, z -0.100 to -0.300 behind the neck, half width up to
  0.102 m. Tail length near 0.94 m.
- Lines 411-418 and 449-451: apparent wind subtracts character velocity,
  quadratic drag lays cloth flat behind at surf speed. Scarf streams toward
  a trailing camera with reach near 1.0 m behind the neck.
- Lines 371-381: cloth collides against body capsules. Camera appears in no
  capsule table anywhere. Cloth solve knows nothing about the eye.

## Exact proposed change

1. Worm top probe, worm.js plus wormGeometry.js plus main.js wiring.
   - Export radiusAt from wormGeometry.js (currently file-local, line 14).
   - Add Sandworm.topAt(x, z): return -Infinity when _emerge <= 0.015.
     Otherwise scan stations i = 0, 2, 4, ... 94 (48 probes, spacing 1.33 m
     along spine). Read centre from _texData row 0, arc from w component.
     r = radiusAt(arc) + 0.10. d2 = horizontal distance squared to centre.
     Skip when d2 >= r * r. Candidate top = centreY + sqrt(r*r - d2).
     Return the maximum candidate, else -Infinity. Sway and undulation
     already live in _texData (worm.js lines 198-207), emerge sink already
     applied line 196, so hidden and half-emerged states need no special
     case past the gate check.
   - main.js beside line 166: rig.obstacleTopAt = (x, z) => worm.topAt(x, z).
     Worm construction at main.js line 157 area precedes that line, verify
     order at edit time and place wiring after both objects exist.

2. Arm loop integration, camera.js lines 179-200.
   - Add this.obstacleTopAt = null beside groundAt, line 89 area.
   - ARM_SAMPLES 5 becomes 12. Thirteen probes, spacing 1.27 m at maximum
     surf arm, worm diameter 4.6 m plus always catches a probe. Cost: 13
     terrain lookups plus 13 * 48 station checks per frame, trivial.
   - Inside the probe loop compute obstacle need separately:
     ot = this.obstacleTopAt ? this.obstacleTopAt(x, z) : -Infinity;
     obstacleGh = ot + 0.55 * (0.35 + 0.65 * t);
     obstacleNeed = max over probes of obstacleGh - y, floored at 0.
     Clearance 0.55 m at the eye covers one stale frame of travel (0.33 m)
     plus shake (0.16 m) with room spare. Keep main.js update order as is.
   - Apply obstacle lift hard on the way up, eased on the way down:
     this.obstacleLift = obstacleNeed > this.obstacleLift
       ? obstacleNeed
       : expDamp(this.obstacleLift, obstacleNeed, 4.5, dt);
     _desired.y += max(this.groundLift, this.obstacleLift) in place of the
     current groundLift addition, with groundLift eased exactly as today.
     Hard rise kills the multi-frame interior dwell. Eased fall keeps crest
     exit smooth, same reasoning as the existing comment lines 176-178.
   - reset() line 219 area also zeroes obstacleLift.

3. Neck capsule push-out, camera.js after ground clamp, before shake.
   - Neck point N = targetPos + (0, 1.25, 0), covering scarf bind span
     y 0.58 to 1.52 and streamed tail.
   - Radius R = 1.25 m. Scarf reach 1.0 m plus near plane 0.30 m overlaps
     slightly; push-out triggers rarely and only during lag transients.
   - d = _desired - N. When |d| < R: _desired = N + d * (R / max(|d|, 1e-4)).
     Degenerate |d| near 0 falls back to direction -_fwd + 0.35 * _up,
     normalised. Push-out runs on actual targetPos, so pivot lag cannot
     defeat it. Shake after push-out moves the eye at most 0.16 m, still
     outside scarf reach plus near plane.

4. Distance and near plane values, camera.js.
   - DIST_MIN 2.6 becomes 3.4 (line 31). Minimum surf arm becomes
     3.4 * 1.38 = 4.69 m. Looking back at top speed, separation equals
     4.69 - 2.83 = 1.86 m, clear of capsule radius 1.25 m in steady state.
     Capsule then handles transients alone. Default distance 6.2 untouched,
     DIST_MAX 11.0 untouched, surf multiplier 0.38 untouched.
   - cam.minZ 0.12 becomes 0.30 (line 41). maxZ stays 4200. Depth ratio
     drops 35000 to 14000, a free precision gain for terrain and worm
     sorting. Capsule radius and worm clearance guarantee no legitimate
     surface sits within 0.30 m of the eye. Spray particles at the eye clip,
     acceptable and arguably cleaner.
   - Pitch limits stay: PITCH_MIN -0.62, PITCH_MAX 1.05 (lines 29-30).
     Low pitch drives the eye toward ground and worm flank; obstacle lift
     plus ground clamp now cover that arc.

Rejected options, one line each: hiding scarf or figure at close range needs
shader fade work across cloth and body materials, scope creep for this
commit. Enabling backFaceCulling on worm beauty material would let an
interior eye see through the far wall, masking guard failure and breaking
mouth interior readability. Raycast arm shortening against Babylon picking
ignores the GPU-displaced spine, mesh bounds stay frozen (wormGeometry.js
freezeWorldMatrix and doNotSyncBoundingInfo), results would lie.

## Top risk

Hard obstacle lift pops the camera vertically when a fast yaw flick sweeps
the arm across the head, top 1.15 m plus 0.55 m clearance, during surf.
Pop reads as a jolt and could feel worse than a one-frame clip. Mitigation
built into the values: lift triggers only on actual penetration need,
clearance eases in along the arm via the 0.35 + 0.65 * t factor, fall eases
at rate 4.5. Residual risk stays real on steep dune faces where spine terrain
and eye terrain diverge hard; the probe uses true spine centre height, so
lift magnitude stays honest there. Watch this first in playtest. Secondary
risk: topAt radius uses geometry profile while spine centre height uses the
rad formula at worm.js line 190, a mismatch near 0.2 m at arc 13. Probe
radius runs larger, error direction favours clearance.

## Test

Player POV screenshots at every stage, per standing game rule. Sequence:
spawn idle, confirm worm absent and camera framing unchanged. Hold
right-click, surf straight, zoom to minimum, pitch sweep -0.62, 0, 1.05.
Yaw flick 360 degrees both directions at top speed, hard carve left and
right, look back while surfing, release right-click mid-carve. Repeat on a
steep dune face crossing the worm flank downhill. Pass criteria: zero frames
of black interior fill, scarf never fills frame, head visible ahead during
surf, lift pop absent or single small step. Instrument one debug counter
behind the overlay: frames where eye distance to nearest spine station falls
under radiusAt(arc), plus minimum eye-to-neck distance per run. Both read
zero violations and at least 1.09 m (capsule 1.25 minus shake 0.16) after
the change. Capture the same sequence before the change for a failing
baseline, same seed position and inputs.
