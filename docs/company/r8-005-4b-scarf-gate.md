# R8-005 Step 4b scarf gate

Scope: gate review plus smallest next diff. Zero source files edited.
Sources read this round: SNOWFLOW_NOTES.md, PROGRESS.md, r7-001-4b-scarf.md,
r7-005-4b-scarf.md, src/character/cloth.js in full, panel capacity lines in
src/character/character.js, M_TRIM lines in src/character/build.js.
State: Steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to 19:22 HKT.
Step 4b scarf panel is pushing now. Gate shots still owed: speed plus carve.

## Teach-back of the original mechanism

Each garment is a closed tube of Verlet particles, cols around by rows down.
finalise() measures rest lengths from the bind pose, so the authored shape
holds through the solve. Ring links wrap: column cols minus 1 links back to
column 0 in finalise() and in _distance(). The shader wraps u the same way.
An open ribbon would sew its long edges together. The scarf therefore ships
as a flattened closed tube, wide across and thin through, rows along the tail.

Original panels: robe 36 by 12, mantle 28 by 7, sleeves 10 by 8 each.
pinRate sets pull toward the skinned bind target, in 1/second. Infinity welds
a row. 10 to 60 follows the body. 1 to 5 reads as cloth. 0.2 to 0.5 is shape
memory only. _anchors applies w equals (1 minus exp(-rate times h)) divided
by ITERATIONS 6. _distance runs ring and down links at stiffness 1, bending
links two rows apart at 0.22 on the last 3 iterations. Welded particles take
zero correction in solveLink, so a hem can never drag a waistband.

Wind is apparent wind: field wind 3.2 times S.windStrength with gust sines,
minus character velocity in x and z. Drag is quadratic, 0.085 times wind
speed times the wind vector. At surf speed near 19.5 m/s, drag acceleration
lands near 32 m/s squared, about 3.3 times gravity 9.81. Streaming comes
free from the solver. Walk and run speeds give drag near 0.5 and 2.5, so the
tail drapes at rest and lifts through a run. Turbulence is hashed off the
particle index at 0.25 of drag, so rows flutter out of unison.

Capacity check from character.js: TEX_W 48, TEX_H 64, CLOTH_ROW0 4,
_panelParams holds 6 vec4 slots. Robe, mantle, sleeve, sleeve consume rows
4 to 38. Scarf starts at row 39, adds 14 rows, stack ends at row 53 of 64.
Panel slots used: 5 of 6. Widest panel stays the robe at 36 of 48 cols.
The constructor throws a named error past either limit, loud at boot.
buildClothMesh, _settleCloth, _uploadTransforms, clothMat, clothDepth and
clothPrepass all iterate panels generically. A fifth panel rides the warmUp
whenReady gates already in place. Zero new materials, zero new uniforms,
zero WGSL edits.

The rigid face wrap stays in build.js on slot M_TRIM 5. Step 4a recoloured
slot 5 to spice 0.420, 0.130, 0.025. The tail panel uses M_TRIM too, so wrap
and tail share one colour by construction.

## The pushing 4b diff, verified against cloth.js today

One file: src/character/cloth.js. Three hunks.

1. Import: M_TRIM joins the build.js import.
2. makeScarf(): cols 12, rows 14, matId M_TRIM, renderCols 24, renderRows 42,
   weaveU 0.46, weaveV 1.05, aoTop 0.70, aoBottom 0.55, collide C_TORSO,
   groundRows 0. RATE runs Infinity, 40, 14, 6, 3, 1.8, 1.3, 1.0, 0.85,
   0.75, 0.65, 0.6, 0.55, 0.5. Centreline y runs 1.520 down to 0.580, z runs
   -0.100 out to -0.300, half width peaks 0.102 and tapers to 0.040, half
   thickness peaks 0.025 and tapers to 0.010. Rows 0 to 1 ride B_NECK, rows
   2 to 13 ride B_CHEST. Lateral rest wave cx equals 0.014 sin(v times 7).
   Appended last in makePanels(), so panel indices 0 to 3 keep meaning.
3. NaN guard, first line of ClothSolver.update(): if (!(dt > 0)) return;

Design reads sound. Aspect near 4 to 1 at the root resists rope collapse.
Tip rate 0.5 sits at the top of the shape memory band, above robe hem 0.3
and mantle hem 0.45. Tail length near 1.0 m streams past the mantle hem.
Row 1 at z -0.185 clears the torso capsule radius 0.175 with 0.010 margin.
Lower rows sit behind the mantle hem and robe back with margin near 0.05 m.

## Smallest next diff

If the speed plus carve shots pass: zero diff. Close 4b, move to worm 7a.

If a shot fails, change one literal family per retry, own commit, own gate.
File for every option: src/character/cloth.js, makeScarf() only.

Option A, tail narrows into a cord or corkscrews at speed. Raise the last
five RATE values:
from 0.75, 0.65, 0.6, 0.55, 0.5
to   0.95, 0.90, 0.85, 0.80, 0.75
Drag near 32 m/s squared still overwhelms a 0.75 per second anchor pull,
so streaming survives the stronger hold.

Option B, cord persists after Option A. Raise half thickness ht by 0.005 on
rows 2 to 9: 0.025, 0.025, 0.024, 0.024, 0.023, 0.022, 0.021, 0.020 become
0.030, 0.030, 0.029, 0.029, 0.028, 0.027, 0.026, 0.025. Aspect moves from
4 to 1 toward 3.4 to 1.

Option C, tail clips the mantle or robe at rest. Shift cz by -0.020 on rows
4 to 13: -0.283, -0.292, -0.296, -0.298, -0.300, -0.298, -0.295, -0.290,
-0.285, -0.280 become -0.303, -0.312, -0.316, -0.318, -0.320, -0.318,
-0.315, -0.310, -0.305, -0.300. Cloth on cloth collision stays out, matching
every existing panel. Clearance does the work.

Option D, tail hangs stiff and fails to stream. Lower the last five RATE
values to 0.55, 0.50, 0.45, 0.42, 0.40. Keep tip at 0.40 or above so shape
memory still guards the cross-section.

Order: A first, then B. C and D only on their named failure. Never stack
two options in one commit.

## NaN guards

New guard: if (!(dt > 0)) return; as the first line of update(). dt 0,
negative dt and NaN dt all return early. Cloth holds its last finite pose.
Without it, NaN dt makes h NaN, damp NaN, anchor w NaN, and Verlet carries
pos minus prev, so NaN would persist forever in every panel.

Existing guards stay load-bearing and untouched: solveLink returns under
d 1e-7, capsule push skips d under 1e-6, capsule length falls back to 1e-6,
h clamps to 1/30, welded rows skip the integrator via isFinite pinRate.

Scarf literals are all finite. The one division, v equals j / (rows minus 1),
has rows fixed at 14. Rest lengths from finalise() stay well clear of 1e-7:
ring spacing near 0.03 m, row spacing near 0.07 m.

Residual paths, owned elsewhere: NaN character velocity would poison
apparent wind for all panels. Camera and figure break first on that path,
and the controller dt guard from commit 4ebf2bc owns it. A fully collapsed
ring could feed a near-zero cross product into the shader normal and turn
the ribbon black while the rest of the frame stays intact. Prevention in 4b
is thickness plus pin rates. Detection is the gate shots below. A shader
guard belongs to a later slice with its own gate.

## Gate screenshots needed

Anthony Chrome, player view, title click path, live link after 4b push.

1. Standing, back three-quarter: spice tail drapes from the neck wrap down
   the back, ribbon width holds, tip near hip height, clear of mantle hem,
   wrap and tail read as one garment.
2. Downhill surf at speed, chase view: tail streams flat behind the rider,
   tip width at least half the root width in frame, zero corkscrew, zero
   whip through the body, robe and mantle stream as in the 4a/5/6 gate.
3. Hard carve left at speed, then hard carve right: tail swings across,
   settles after straightening, zero locked twist, zero neck wrap.
4. Stop after the surf run: tail falls back to the authored drape within a
   few seconds, tip clear of the robe.
5. Sixty second mixed run: zero black frames, zero frozen cloth, tail still
   attached at the neck at the end.

Fail signs: missing tail, cord collapse, spiral twist, mantle clip at rest,
black ribbon, black frame, robe or mantle behaviour changed from the
4a/5/6 gate. Any fail means revert first, diagnose after, then one option
from the ladder above.

## Risks

- Twist and collapse at speed, top risk. Ring cross-section has distance
  links only. Twist around the tail axis has shape memory only. Turbulence
  at 0.25 of drag works the tip hard at surf speed.
- Capsule fight at row 1. Margin over the 0.175 torso capsule is 0.010 m.
  A deep lean could push row 1 into the capsule and jitter against the
  rate 40 anchor. Watch shot 1 and shot 3 for root shiver.
- Mantle clip in a carve. Collide mask is C_TORSO only. Arms, legs and
  other cloth stay outside the solve. A hard carve swings the tail across
  the mantle with clearance as the sole guard.
- Ground clip on a crest. groundRows 0 and tip at y 0.580. A dune crest
  rising behind the rider could swallow the tip for a frame. Low severity,
  visible in shot 2 if present.
- Slot 5 sharing. Tail, face wrap and torso band share the 4a spice colour.
  A tail-only colour needs spare slot 7 and a matId change, a separate
  CEO call with its own gate.
- Reserved WGSL words: zero WGSL edits, zero new shader identifiers. Risk
  stays at zero. New JS identifiers: makeScarf, RATE, ROWS, cx, cy, cz,
  hw, ht, all scoped inside cloth.js.

## Revert point

Last green: Steps 4a, 5, 6 gate passed Dec 20 19:19 to 19:22 HKT, commits
c0f3038, eb53fd1, 5040c4a. Revert 4b by reverting its own commit, or by
restoring src/character/cloth.js from the Step 6 commit. One file restore
returns the exact four-panel figure, since 4b touches cloth.js only.
