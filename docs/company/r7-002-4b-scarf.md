# R7-002 Step 4b Scarf Streaming Panel, Diff Author

Scope: proposal only. Zero source files edited. Sources read: SNOWFLOW_NOTES.md,
PROGRESS.md, reference `src/character/cloth.js` in full, reference
`src/character/character.js` panel setup (constructor, settle, upload),
reference `build.js` material slots and static scarf loft, r4-18-cloth.md,
r5-09-scarf.md, r6-a-02.md. Clean tree check Dec 20: `src/character/cloth.js`
still matches the reference byte for byte. Step 4a palette already sits in the
clean tree `character.js`, slot 5 spice trim `[0.420, 0.130, 0.025, 0.72]`.
Gate context: Step 2b plus Step 3 PASSED in Anthony Chrome. Step 4a pushing
now. This 4b diff lands only after the 4a screenshot gate passes, as its own
commit with its own gate, per SNOWFLOW_NOTES.md safe diff rules.

## Teach-back: original code

Panels. `makePanels()` in cloth.js returns four closed-tube Verlet panels:
robe 36x12, mantle 28x7, sleeve0 10x8, sleeve1 10x8. No simulated scarf
exists. The visible scarf is a static three-ring loft in build.js lines
308-313, skinned rigidly to B_HEAD, wearing material slot M_TRIM (5). Slot 5
also paints a torso band, so one slot 5 colour sets face wrap, torso band,
and any future scarf panel together. Step 4a already spent that colour on
spice trim, which is exactly the colour a streaming scarf wants. Zero palette
work belongs in 4b.

Panel mechanics. Each ClothPanel is cols around by rows down, ring wrapping
from column cols-1 back to column 0. Every particle carries a bind position,
one bone index, and a pinRate in 1/second. `finalise()` measures rest lengths
from the bind pose: restU around the ring, restV one row down, restB two rows
down for bending. The authored shape is the rest shape, so shape baked into
the bind pose survives the solve. Pin rate bands from the cloth.js header:
Infinity welds (waistband, collar, sleeve shoulder), 10-60 follows the body
with a frame or two of give, 1-5 reads as cloth, 0.2-0.5 is shape memory
that stops a free hem collapsing into a rope. Robe hem rows sit at 0.3,
mantle hem at 0.45, sleeve cuff at 1.2. Those three numbers anchor the scarf
table below.

Solver. `ClothSolver.update(dt, fig, ch)` clamps h to min(dt, 1/30) and
splits into two substeps when h exceeds 1/55. Apparent wind equals gusted
field wind (3.2 times S.windStrength) minus character velocity in x and z.
Each substep per panel: kinematic targets from bind position through the bone
skinning matrix, Verlet integrate with damping 0.90^(60h), gravity 9.81,
quadratic drag 0.085 times |wind| times the wind vector, plus per-particle
turbulence hashed off the index. Then 6 constraint iterations, each running
`_anchors` (pull toward target, weight (1-exp(-rate*h))/6) then `_distance`
(ring and down links stiffness 1, bending links stiffness 0.22 on the last 3
iterations only). Welded particles take none of any correction in solveLink,
so a hem can never drag a collar off the neck. Collision runs once after the
iterations: push out of masked body capsules, then clamp ground rows to
terrain height plus 0.012. Only the robe sets groundRows.

Streaming is already paid for. Quadratic drag at 19 m/s apparent wind gives
roughly 0.085 times 361, about 31 m/s squared, over three times gravity. The
robe lays flat behind a surf run with zero special casing, and a scarf panel
inherits the same behaviour through the same code path. The r5-09 study
recorded a round 1 harness holding a 12x16 scarf shape stable to 45 m/s
apparent wind. Step 4b reuses that proven grid size.

Rendering and budgets. character.js assigns each panel a nodeRow in one
48x64 RGBA32F transform texture, rows 0-3 for bones, cloth from row 4, and
throws a named error at construction if a panel exceeds 48 cols or the stack
passes row 64. `panelParams` is a uniform array of 6 vec4 slots declared
`array<vec4f, 6>` in all three cloth vertex shaders (beauty, depth, prepass),
indexed by panel index baked into the render mesh as position.z.
buildClothMesh emits position (u, v, panelIndex), weave UV in metres, and
aux (matId, baked AO). The vertex shader reconstructs the surface with
Catmull-Rom over the node grid, u wrapping around the tube, so a scarf must
be a flattened closed tube, wide across and thin through. An open ribbon
would sew its long edges together across the wrap. Current usage: 4 panels
of 6 slots, 35 panel rows plus 4 bone rows equals 39 of 64. Headroom: 2
panel slots, 25 texture rows. First update settles every panel onto its
kinematic target, so a new panel spawns draped with zero fall-from-origin
flapping.

## Exact proposed diff

One file: `src/character/cloth.js`. Four hunks. Zero shader edits, zero
character.js edits, zero build.js edits, zero new materials, zero new
uniforms, zero solver constant changes. The single logic addition is the dt
guard in hunk 4, justified under Risks.

Hunk 1, import M_TRIM beside the existing material ids. B_NECK and B_CHEST
already arrive from figure.js, so the bone import line stays untouched.

```diff
-import { M_ROBE, M_MANTLE } from "./build.js";
+import { M_ROBE, M_MANTLE, M_TRIM } from "./build.js";
```

Hunk 2, add makeScarf() after makeSleeve, before makePanels. Grid 12x16 per
r5-09. Flattened tube 0.21 m across, 0.032 m through at the root, tapering
to a soft point. Bind drape runs back and down: root centre (0, 1.52,
-0.185) sits just behind the mantle collar back surface (z about -0.16 at
y 1.442) and clear of the torso capsule radius 0.175, tip centre lands near
(0.01, 0.36, -0.605), behind the knees and well clear of the robe hem back
surface (z about -0.318). Arc length about 1.25 m over 15 links gives
roughly 0.083 m spacing, inside the range the solver already handles on the
robe. A small plan-view sway (0.018 sin) and a pleat seed (0.007 sin) break
left-right symmetry in the rest shape, which fights rope twist. Thickness
floor stays above 0.010 half-thickness at the tip, so ring rest lengths stay
healthy and the reconstructed normal keeps a real cross product. Rows 0-1
ride B_NECK, tail rows ride B_CHEST, so head turns leave the streaming tail
alone. Pin table decays Infinity to 0.30, matching the robe hem shape-memory
floor. Collide C_TORSO only, groundRows omitted (defaults 0): the tip hangs
at y 0.36 in bind pose and a terrain clamp would fight the drape on dune
crests. Weave 0.48 by 1.25 m matches perimeter and arc length. AO 0.70 to
0.55 follows the robe convention, lighter at the root where it leaves the
wrap.

```diff
+/**
+ * The scarf tail: a flattened closed tube streaming from behind the neck
+ * wrap. Wide across, thin through, tapering to a soft point. The wrap
+ * itself stays rigid geometry on the head; this panel is the part the
+ * apparent wind owns. Shape memory at the tip matches the robe hem rate,
+ * which is the proven floor against rope collapse.
+ */
+function makeScarf() {
+    const p = new ClothPanel({
+        name: "scarf", cols: 12, rows: 16, matId: M_TRIM,
+        renderCols: 28, renderRows: 56,
+        weaveU: 0.48, weaveV: 1.25,
+        aoTop: 0.70, aoBottom: 0.55,
+        collide: C_TORSO,
+    });
+
+    const RATE = [Infinity, 40, 16, 7, 3.5, 2.0, 1.2, 0.8,
+        0.6, 0.5, 0.45, 0.4, 0.38, 0.35, 0.32, 0.3];
+
+    for (let j = 0; j < p.rows; j++) {
+        const v = j / (p.rows - 1);
+        // Drape centreline: back and down in a shallow S, tip behind the
+        // knees and clear of the robe train. The sway breaks symmetry so
+        // the tail has a preferred side to stream toward.
+        const cx = 0.018 * Math.sin(v * 2.4);
+        const cy = 1.520 - 1.160 * v;
+        const cz = -0.185 - 0.420 * v - 0.080 * Math.sin(v * Math.PI);
+        const hw = 0.105 * (1 - 0.75 * v * v * v);
+        const ht = 0.016 * (1 - 0.35 * v);
+        for (let i = 0; i < p.cols; i++) {
+            const a = (i / p.cols) * Math.PI * 2;
+            const o = (j * p.cols + i) * 3;
+            p.bindPos[o] = cx + hw * Math.sin(a);
+            p.bindPos[o + 1] = cy;
+            p.bindPos[o + 2] = cz + ht * Math.cos(a)
+                + 0.007 * v * Math.sin(a * 3 + 0.7);
+            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
+            p.pinRate[j * p.cols + i] = RATE[j];
+        }
+    }
+    p.finalise();
+    return p;
+}
+
```

Hunk 3, append last so panel indices 0-3 keep their meaning in the mesh,
panelParams, and texture stack. The scarf takes slot 4 of 6, nodeRow 39,
rows 39-54. Totals after the diff: 5 panels, 51 panel rows plus 4 bone rows
equals 55 of 64, widest panel still robe at 36 of 48 cols. Headroom left:
1 panel slot, 9 texture rows. Added cost: 192 particles, about 540 distance
links per iteration, render grid 29x57 equals 1,653 verts and 3,136
triangles across beauty, depth, and prepass. Solver and vertex budgets stay
in the same class as today.

```diff
 export function makePanels() {
-    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1)];
+    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1), makeScarf()];
 }
```

Hunk 4, NaN guard at the solver door. One line, first statement in update.
The comparison form catches NaN, zero, and negative dt in a single test,
since every comparison against NaN returns false. Rationale under Risks.

```diff
     update(dt, fig, ch) {
+        if (!(dt > 0)) return;
         // Two sub-steps at 30 Hz and below. Verlet with hard pins is stable but
```

Deliberately excluded from 4b, each a later step with its own screenshot:
per-panel drag or damping fields, diagonal shear links, vertical apparent
wind, shader tip gradient or woven border, cloth-on-cloth collision against
the mantle, any change to ITERATIONS, drag 0.085, or damping 0.90.

## Risks

Top risk: collapse or twist at speed. A flattened tube has a preferred
failure mode. Under strong apparent wind plus turbulence, the ring can
flatten fully, the two faces touch, and the tail reads as a twisting rope
instead of a ribbon. Mitigations already inside the diff: shape-memory floor
0.30 at the tip pulling toward a wide flat bind shape every iteration,
bending links at stiffness 0.22 holding row spacing, pleat seed and sway
breaking the symmetry a clean twist needs, thickness floor keeping ring rest
lengths real. Anchor targets also sit behind the body, so the pull assists
streaming direction instead of fighting it. If the gate shot still shows
rope twist, the tuning ladder is one literal at a time, each with a fresh
screenshot: tip rates 0.30 up to 0.45, then taper 0.75 down to 0.60 (wider
tip), then ht 0.016 up to 0.022. Solver constants stay frozen through the
ladder.

NaN. The black-scene root cause was dt 0 feeding a division, per
SNOWFLOW_NOTES.md, and the controller guard landed in commit 4ebf2bc. Cloth
still has one open door: update() with dt NaN gives h NaN, damp NaN, and
every free particle position goes NaN permanently, since Verlet carries
pos minus prev forward forever. Hunk 4 closes that door for one line. dt 0
alone is harmless here (h 0, anchor weight 0, constraints still solve), and
the guard skips that frame too, which costs nothing. Existing guards cover
the rest: solveLink returns under d 1e-7, capsule collide skips under
d 1e-6, capsule length squared falls back to 1e-6. Velocity NaN from the
controller would still poison apparent wind, and that failure belongs to the
controller guard already landed; a NaN panel clips away and vanishes, it
cannot black the frame, per r5-09 verdict. Shader side, a fully collapsed
ring yields a zero or NaN normal from cross(pv, pu) in sampleCloth, damaging
one panel's shading. The thickness floor plus shape memory make full
collapse unlikely, and a normal fallback in charSkin.wgsl stays a later
shader step if the gate ever shows it.

Reserved WGSL words. Zero shader files change. Zero new WGSL identifiers
enter the tree. The new JS names (makeScarf, RATE, cx, cy, cz, hw, ht) live
in cloth.js only and collide with nothing on the banned list (patch, filter,
pass, sample, type, match, move, final, common). Uniform names and layouts
stay exactly as the green build has them.

warmUp. No new material enters the scene. The scarf rides the existing
clothMesh and clothMat ShaderMaterial, already gated by whenReady in
character.js warmUp, and the existing clothDepth and clothPrepass materials
pick the new panel up through the same mesh. panelParams already declares 6
slots in JS and WGSL; slot 4 fills automatically from the panels loop, and
slots 0-3 keep their values. Shadow casting follows automatically through
the registered clothMesh caster. Boot failure mode stays loud: any budget
overflow throws a named error at construction, and this diff lands at 55 of
64 rows.

Stock materials. None added. The scarf uses the custom WGSL cloth pipeline
end to end, honouring the rule that replaced the StandardMaterial pattern.

Secondary visual risks. Root gap: the panel root floats about 0.07 m behind
the mantle collar surface, so a side shot may show daylight between wrap and
tail. The gate checks this; the one-literal fix is cz root -0.185 toward
-0.165, watching the torso capsule push at radius 0.175. Mantle clip: cloth
has no cloth-on-cloth collision in this engine, so hard carves may swing the
tail through the mantle edge. Acceptable at 4b if brief; persistent clipping
raises collide mask or root position as a tuning step. Colour: slot 5 spice
[0.420, 0.130, 0.025] is the brightest garment value on the figure, so the
streaming tail will pull the eye. That is the intended silhouette read, and
4a gate judges the colour before 4b adds motion to it.

## Screenshot gate criteria

Parent screenshots in Anthony Chrome, player POV, after 4a passes and 4b
pushes as its own commit. All five must hold:

1. Rest shot: scarf drapes behind the shoulders in a shallow S, tip behind
   the knees, ribbon width readable, root visually attached behind the neck
   wrap with no daylight gap from the chase camera.
2. Speed shot, W held downhill to surf speed: tail streams back and lifts
   toward horizontal, stays a flat ribbon with visible width, zero rope
   twist, zero tip whip wrapping around the body, clear of the mantle and
   robe train.
3. Turn shot, carve left then right at speed: tail swings across behind the
   back, recovers to centre within about a second, no sustained mantle
   clipping, no panel vanishing at any point in the sequence.
4. Ten-second run: no stretch growth, no jitter buzz at the tip, shadow of
   the tail present on the sand and tracking the panel, robe, mantle, and
   sleeves unchanged from the 4a gate shot.
5. Scene health: boot reaches gameplay with no throw, no black frame, HUD
   live over rendered dunes, spice colour on tail matching the face wrap.

Any failure on 2 or 3 sends tuning down the one-literal ladder above. Any
failure on 5 reverts immediately.

## Revert point

Single commit touching src/character/cloth.js only. Revert that one commit
and the tree returns to the Step 4a green state, cloth.js byte-identical to
the Snow Flow reference again. No other file carries 4b state: texture rows,
panelParams, mesh, and materials all derive from makePanels() at
construction. Parent records the 4a commit hash at push time; that hash is
the revert target.

## Verdict

GO, sequenced after the 4a gate. The panel system was built with this
headroom, the drag model streams cloth for free, and the diff stays inside
one file with one guard line of logic.
