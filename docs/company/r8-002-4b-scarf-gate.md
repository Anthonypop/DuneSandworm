# R8-002 Step 4b Scarf Gate

Scope: gate review plus smallest next diff. Zero source files edited.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-001 and r7-002 scarf notes,
original cloth.js in snowflow-reference, current cloth.js diff,
character.js panel setup, lib/charSkin.wgsl sampleCloth.
State: steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to 19:22
HKT. Step 4b panel sits in src/character/cloth.js, pushing now. Gate
shots still owed: speed plus carve.

## Teach-back: original mechanism

Original Snow Flow ships four cloth panels: robe 36 by 12, mantle 28 by
7, two sleeves 10 by 8. Each panel is a closed tube of Verlet particles,
cols around, rows down. The ring wraps from the last column back to
column 0 in finalise() and in _distance(). finalise() measures rest
lengths from the bind pose: restU around the ring, restV one row down,
restB two rows down for bending. The authored shape is the rest shape.

Every particle carries one bone and one pinRate in units of 1 per
second. Infinity welds a row. Rates 10 to 60 follow the body with small
give. Rates 1 to 5 read as cloth. Rates 0.2 to 0.5 give shape memory
only. Robe hem sits at 0.3, mantle hem at 0.45, sleeve cuff at 1.2.

Solver: ClothSolver.update clamps h to min(dt, 1/30), splits into two
substeps past 1/55. Apparent wind equals gusted field wind minus
character velocity in x and z. Each substep sets kinematic targets from
bind position through the bone skinning matrix, integrates Verlet with
damping 0.90 to the power 60h, gravity 9.81, quadratic drag 0.085 times
wind speed times the wind vector, plus per particle turbulence. Then 6
constraint iterations run _anchors then _distance. Ring and down links
solve at stiffness 1. Bending links solve at 0.22 on the last 3
iterations. Welded particles take zero correction in solveLink.
Collision runs once after: masked capsule push out, then ground clamp
for groundRows panels. Only the robe sets groundRows.

Drag does the streaming work. At surf speed near 19.5 m/s, drag
acceleration reaches about 0.085 times 19.5 squared, near 32 m/s
squared, over three times gravity. A scarf panel inherits streaming
through the same code path with zero special casing.

Rendering: character.js stacks panels into one 48 by 64 transform
texture, bone rows 0 to 3, cloth from row 4. panelParams holds 6 vec4
slots. All three cloth vertex shaders declare array of 6 vec4. The
scarf takes slot 4, nodeRow 39, rows 39 to 52. Stack ends at row 53 of
64. sampleCloth rebuilds the surface with Catmull-Rom, u wrapping
around the tube, v clamping at the edges, normal from
normalize(cross(pv, pu)) at charSkin.wgsl line 134. Beauty, shadow and
prepass share that surface. The rigid face wrap stays in build.js,
lofted on B_HEAD, slot M_TRIM (5). The panel wears M_TRIM too, so tail
and wrap share the 4a spice colour.

Current 4b diff, verified against the reference: one file, cloth.js.
M_TRIM import, makeScarf() 12 by 14 appended last in makePanels(), dt
guard first line of update(). Grid, RATE table Infinity down to 0.5,
centreline z minus 0.100 to minus 0.300, bones B_NECK rows 0 to 1 then
B_CHEST, collide C_TORSO, groundRows 0. All match r7-001.

## One geometry flaw found on reread

Current bind pose puts half thickness ht on the y axis and holds z
flat per row:

```js
p.bindPos[o + 1] = cy + Math.cos(a) * ht;
p.bindPos[o + 2] = cz;
```

Every ring point in a row shares one z value. Front face and back face
of the tube sit in one plane. The ring tangent pu runs in the xy plane.
pv runs down the tail. cross(pv, pu) then points along z with size
proportional to cos(a), hitting zero at both side edges where sin(a)
equals plus or minus 1. normalize() of a near zero vector at the edges
gives an unstable normal, black edge shading, or a NaN normal on edge
vertices. Catmull-Rom smoothing softens the exact zero. The risk stays
real at speed, where solver motion can push edge tangents closer to pv.

Original panels avoid this shape. Robe, mantle and sleeve rings lie in
the xz plane with y set per row, giving each ring real depth. The scarf
needs the same treatment rotated for a hanging ribbon: width on x,
thickness on z, broad face toward the chase camera.

## Exact smallest next diff

File: src/character/cloth.js, makeScarf() bind loop, two lines.
Apply before the gate shots if the push can still take it. Apply as
first fix if shots show black edges, a flat sheet read, or edge flicker.

```diff
             p.bindPos[o] = cx + Math.sin(a) * hw;
-            p.bindPos[o + 1] = cy + Math.cos(a) * ht;
-            p.bindPos[o + 2] = cz;
+            p.bindPos[o + 1] = cy;
+            p.bindPos[o + 2] = cz + Math.cos(a) * ht;
```

Values held: hw max 0.102, ht 0.025 tapering to 0.010, centreline,
RATE table, grid, bones, collide mask. Ring cross section becomes
0.204 wide by 0.050 through, aspect near 4 to 1, matching r7-001 intent
with thickness on the axis the camera reads. cross(pv, pu) keeps real
size at every ring point. Rest lengths recompute in finalise() from the
new bind pose, zero other edits. Root row z span becomes minus 0.078 to
minus 0.122, still tucked under the rigid wrap. Row 1 front face z
minus 0.161 stays clear of the torso capsule surface near minus 0.175
at chest height, with capsule push out as backstop.

Zero shader edits. Zero new materials, uniforms, identifiers. warmUp
path unchanged: panel rides clothMat, clothDepth, clothPrepass, all
already gated by whenReady.

## NaN guards

- Landed in 4b: if (!(dt > 0)) return; as first line of
  ClothSolver.update. One test catches dt 0, negative dt and NaN dt.
  Cloth holds its last finite pose. This closes the door where h NaN
  makes damping NaN and Verlet carries NaN positions forever.
- Held from original: solveLink returns under d 1e-7. Capsule push
  skips d under 1e-6. Capsule length squared falls back to 1e-6.
- Axis swap above removes the near zero cross product at ribbon edges,
  the one shader side NaN path this panel adds.
- Velocity NaN from the controller would poison apparent wind for all
  panels. That path belongs to the controller dt guard, commit 4ebf2bc.
  4b adds zero second guard there.
- Budget overflow throws a named error at construction, loud behind
  the loading screen. 4b lands at row 53 of 64, slot 4 of 6.

## Gate screenshots needed

Player POV in Anthony Chrome, title click path included, live link.

1. Standing back three-quarter, close: spice tail drapes from the neck
   wrap down the back, ribbon width readable, tip near hip height,
   clear of the mantle hem, wrap and tail read as one garment, edges
   lit clean with zero black rim.
2. Standing front: tail hidden behind the body, at most a spice edge
   at one shoulder, zero cloth through chest or arms.
3. Speed shot, W held downhill to surf speed, chase view: tail streams
   back toward horizontal, holds ribbon width to the tip, zero cord
   narrowing, zero corkscrew twist, zero whip through the body, robe
   and mantle stream as in the 4a gate shot, track forms.
4. Carve shot, hard left then hard right at speed: tail swings across
   behind the back, settles near centre within about a second, zero
   lasting twist, zero sustained mantle clip.
5. Stop after the surf run: tail falls back to the authored drape
   within a few seconds, shape recovered, tip clear of the robe.
6. Backlit or side light shot if reachable: warm edge glow from slot 5,
   red channel holds detail, zero white blowout, zero black ribbon.
7. Scene health in every shot: rendered dunes, HUD live, zero black
   frame, zero vanished panel.

Fail signs: black frame, vanished panel, cord collapse, locked twist,
cloth explosion, black edge rim. Revert first, diagnose after. Tuning
ladder for collapse or twist, one literal family per retry with a fresh
shot: tip rates 0.5 toward 0.8, then ht 0.025 toward 0.030, then
shorten rows.

## Risks

- Collapse and twist at speed stay top risk. Ring cross section has
  distance links only. Twist around the tail axis meets shape memory
  only. Mitigations in place: aspect 4 to 1, tip rate 0.5, lateral rest
  wave 0.014 sin, tail length near 1.0 m.
- Mantle clip on hard carves. Cloth on cloth collision stays out of
  this engine. Brief clip passes at 4b. Sustained clip goes to the
  tuning ladder.
- Root gap from side view. Row 0 tucks under the rigid wrap by design.
  Shot 1 judges it. One literal fix if daylight shows: row 0 cz minus
  0.100 toward minus 0.115, watching capsule push.
- Slot 5 sharing: tail, face wrap and torso band share one spice
  colour. Gate judges the set together. A tail only colour needs spare
  slot 7, a separate CEO call.
- Reserved WGSL words: zero WGSL edits, zero new shader identifiers.
  Stock materials: zero added.

## Revert point

Last green base: steps 4a, 5, 6 gate passed Dec 20 19:19 to 19:22 HKT,
Step 6 commit 5040c4a per PROGRESS.md. Revert 4b by reverting its own
commit, or by restoring src/character/cloth.js from the Step 6 state.
One file restore returns the exact four panel figure. Texture rows,
panelParams, mesh and materials all derive from makePanels() at
construction, so zero other file carries 4b state. The axis swap rides
inside the same file and reverts with it.
