# R8-003 Step 4b scarf gate

Scope: gate review plus exact next diff. Zero source files edited by this note.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r7-003-4b-scarf.md, current
src/character/cloth.js with the prepared scarf, src/character/character.js,
src/character/build.js, src/shaders/lib/charSkin.wgsl. Steps 4a, 5, 6 passed
the screenshot gate Dec 20 19:19 to 19:22 HKT. Step 4b is pushing now.
Gate still needs speed plus carve shots.

## Teach-back: original mechanism

- Original makePanels() returns four panels: robe 36x12, mantle 28x7,
  sleeve 10x8, sleeve 10x8. Each panel is a closed tube of particles, cols
  around and rows down. Ring links wrap the last column back to column 0.
  finalise() measures restU, restV, restB from the bind pose, so the authored
  shape is the rest shape.
- Each particle has one bone and one pinRate in units of 1/second. Infinity
  welds. 10 to 60 follows the body with slight give. 1 to 5 reads as cloth.
  0.2 to 0.5 is shape memory against rope collapse. Anchor pull per iteration
  is w = (1 - exp(-rate * h)) / 6, so six iterations deliver the table rate
  once per step.
- Solver order per substep: kinematic targets from bone skin matrices, Verlet
  integrate with damping 0.90^(60h), gravity 9.81, quadratic drag
  0.085 * |apparent wind|, then 6 iterations of anchors plus distance links,
  bending stiffness 0.22 on the last 3 iterations, then one capsule collision
  pass. Apparent wind is gusted field wind 3.2 * S.windStrength minus character
  velocity x and z. Step h = min(dt, 1/30), split in two above 1/55. At
  19 m/s apparent wind, drag acceleration is about 30.7 m/s squared, roughly
  3.1 times gravity, so streaming at speed comes from the existing solver with
  zero special case.
- character.js owns a 48x64 transform texture. Rows 0 to 3 hold bone matrices.
  Cloth rows start at row 4. Original stack is 4 + 12 + 7 + 8 + 8 = 39 of 64
  rows. panelParams holds 6 slots of (nodeRow, cols, rows, 0). Four slots were
  used, two spare. Construction throws on cols past 48 or rows past 64.
- buildClothMesh stores position = (u, v, panelIndex), weave uv, aux =
  (matId, ao). sampleCloth in charSkin.wgsl rebuilds the surface with 16-tap
  Catmull-Rom, u wrapping, v clamping, normal = normalize(cross(pv, pu)),
  tangent = normalize(pu). Beauty, shadow depth, and prepass share sampleCloth,
  so every pass places the same surface. Appending a panel last keeps panel
  indices 0 to 3 stable in mesh, panelParams, and texture stack.
- _settleCloth() runs once on first update and copies skinned bind positions
  into pos and prev for every panel. A new panel inherits settle with zero
  initial velocity. Existing clothMat, clothDepth, and clothPrepass pipelines
  already pass warmUp whenReady, so a fifth panel needs zero new material,
  zero new uniform, zero warmUp change.

## Prepared 4b panel audit

- makeScarf() adds cols 12, rows 14, renderCols 24, renderRows 42, matId
  M_TRIM slot 5, weaveU 0.46, weaveV 1.05, aoTop 0.70, aoBottom 0.55,
  collide C_TORSO, groundRows 0. Budget after: 5 of 6 panel slots, texture
  rows 39 + 14 = 53 of 64, widest panel still robe at 36 of 48 cols. Headroom:
  1 slot, 11 rows.
- Slot 5 already carries the Step 4a spice colour (0.420, 0.130, 0.025) in
  character.js PALETTE, gate passed. The tail reads as the same garment set as
  the static face wrap in build.js. PARAMS slot 5 transmission stays 0.12.
- Ring geometry: x = cx + sin(a) * hw, y = cy + cos(a) * ht, z = cz per row.
  Half width hw runs 0.085 to 0.102 down to 0.040 at the tip. Half thickness
  ht runs 0.022 to 0.025 down to 0.010. Cross section is a flat ellipse, wide
  in x, thin in y, constant z within a row. Broad face points up and down, so
  the chase camera behind and above sees the wide face. Rows run y 1.520,
  z -0.100 at the root to y 0.580, z -0.280 at the tip, hanging behind the
  back. At mantle hem height y about 1.045, scarf z is about -0.298, clear
  behind the mantle back near z -0.226 by about 0.07 m. Tip y 0.580 stays
  clear of ground and robe hem, so groundRows 0 is sound.
- RATE table: Infinity, 40, 14, 6, 3, 1.8, 1.3, 1.0, 0.85, 0.75, 0.65, 0.6,
  0.55, 0.5. Tip 0.5 sits at the top of the 0.2 to 0.5 shape memory band.
  Expect strong rope resistance and a slightly stiff stream. Bones: B_NECK
  rows 0 and 1, B_CHEST after, so head turns leave the tail alone.
- dt guard is present: update() opens with if (!(dt > 0)) return. That line
  catches dt 0, negative dt, and NaN dt in one check. Cost: freeze frames skip
  constraint relaxation. Visual cost is nil at rest.
- Open holes from r7-003 remain: raw ch.velocity in apparent wind, solveLink
  guard fails open on NaN, capsule guard fails open on NaN, no pos plus prev
  rescue, shader normalize with zero guard. The scarf tip sits about 1.0 m
  from its root, the longest free lever in the garment set, so poison shows
  there first and largest.

## Exact smallest next diff

Land the guard hardening before the gate shots. Every line below changes zero
behaviour on finite inputs, so gate attribution stays clean and one poisoned
frame can no longer smear the gate itself. Two files, zero uniform change,
zero material change.

### File 1: src/character/cloth.js

Velocity entry, in update() where apparent wind is built:

```diff
+        const cvx = Number.isFinite(ch.velocity.x) ? ch.velocity.x : 0;
+        const cvz = Number.isFinite(ch.velocity.z) ? ch.velocity.z : 0;
-        this._wind[0] = Math.sin(a) * ws * gust - ch.velocity.x;
+        this._wind[0] = Math.sin(a) * ws * gust - cvx;
         this._wind[1] = 0.35 * Math.sin(this._t * 1.9);
-        this._wind[2] = Math.cos(a) * ws * gust - ch.velocity.z;
+        this._wind[2] = Math.cos(a) * ws * gust - cvz;
```

Rescue scan at the end of _step(), after this._collide(p, fig). Writes pos and
prev together, since Verlet velocity is pos minus prev and a pos-only reset
re-poisons on the next step. Variables n, pos, prev, target are already in
scope in _step().

```diff
         this._collide(p, fig);
+        for (let k = 0; k < n; k++) {
+            const o = k * 3;
+            if (Number.isFinite(pos[o]) && Number.isFinite(pos[o + 1]) &&
+                Number.isFinite(pos[o + 2])) continue;
+            pos[o] = target[o]; pos[o + 1] = target[o + 1];
+            pos[o + 2] = target[o + 2];
+            prev[o] = target[o]; prev[o + 1] = target[o + 1];
+            prev[o + 2] = target[o + 2];
+        }
```

Guard flips, one line each, so NaN takes the safe branch. Capsule pass in
_collide():

```diff
-                if (d >= r || d < 1e-6) continue;
+                if (!(d >= 1e-6 && d < r)) continue;
```

solveLink():

```diff
-    if (d < 1e-7) return;
+    if (!(d >= 1e-7)) return;
```

### File 2: src/shaders/lib/charSkin.wgsl

Normalize guard at the end of sampleCloth(). A twisted-flat ring can give
cross(pv, pu) near zero from finite positions, and normalize of a zero vector
gives NaN normal and tangent, which can smear through bloom and TAA.

```diff
-    out.nrm = normalize(cross(pv, pu));
-    out.tanU = normalize(pu);
+    let cr = cross(pv, pu);
+    let cl = length(cr);
+    out.nrm = select(vec3f(0.0, 1.0, 0.0), cr / max(cl, 1e-6), cl > 1e-6);
+    let pl = length(pu);
+    out.tanU = select(vec3f(1.0, 0.0, 0.0), pu / max(pl, 1e-6), pl > 1e-6);
```

New identifiers cr, cl, pl clear the reserved WGSL word ban list in
SNOWFLOW_NOTES.md. JS adds cvx and cvz only. Zero panel literal changes in
this diff. Panel tuning waits for gate evidence, one change per gate.

## NaN guards summary

- dt: present and sound, if (!(dt > 0)) return.
- Velocity: cvx and cvz finite checks above.
- Link and capsule: flipped guards above, NaN skips the correction.
- Prev memory: rescue scan writes pos and prev together from target.
- Shader: select fallback vectors above. NaN length picks the fallback.
- Skin matrix NaN stays upstream. It kills body and cloth together, same root
  cause family as the black scene in SNOWFLOW_NOTES.md. Rescue heals cloth
  once targets are finite again. That limit is acceptable and stated plainly.
- Construction: scarf maker uses literals plus sin and cos only. Minimum
  restU about 0.007 m at tip ring edges, restV about 0.07 m. Zero coincident
  particles, zero division in construction.

## Gate screenshots needed

Parent shots in Anthony Chrome, player POV, on the live build after the guard
diff. Every item must hold:

1. Speed shot downhill at full surf speed: tail streams flat behind the rider,
   ribbon width read holds, tip trails with zero whip snap, tail shadow tracks
   the figure on the sand.
2. Hard carve shot, left and right: tail swings wide, zero full twist, zero
   fold flat to a line, zero pass through the torso. Brief mantle contact at
   carve peak is acceptable. Sustained clipping fails.
3. Rest chase shot after 5 seconds standing: tail draped behind the neck to
   about knee height, spice colour reads, robe, mantle, and sleeves all
   present, zero rope collapse, zero black canvas, zero vanished panel.
4. Stop and settle shot, 2 seconds after stopping from speed: tail settles to
   rest drape, zero tangled loop, zero jitter.

Fix order if a shot fails, one change per gate: twist or fold means raise tip
rates toward 0.6 first, then widen ht by 0.004 per row, then shorten to 12
rows. Stiff stream with clean shape means lower tip rates toward 0.36. Mantle
clipping means move cz back by 0.02 on rows 4 to 9.

## Risks

- Twist at speed is the top risk. Solver links run around the ring, down the
  panel, and two rows apart for bending. Diagonal shear links are absent, so a
  flat tube can twist around its long axis. Mitigations already in literals:
  width to thickness ratio about 4 at root, tip pin 0.5, gravity aligned bind
  drape, torso capsule clearing the root. Carve shots judge this directly.
- Stretch and whip. Drag grows with wind squared: about 8.5 m/s squared at
  10 m/s, 30.7 at 19 m/s, 76.5 at 30 m/s. Substep h caps near 1/60 after the
  split, so free acceleration at 30 m/s moves a particle about 0.021 m per
  substep against restV about 0.07 m. Six iterations should hold length. Tip
  whip on a hard stop is the visible failure mode.
- Cloth on cloth intersection. Panel to panel collision is absent in the
  solver. Tail versus mantle and robe contact can show in a hard carve. Bind
  clearance is about 0.07 m at mantle hem height. Gate judges frequency.
- Arm and leg pass-through. Collide mask is C_TORSO only, matching the tail
  streaming behind the back. A wild arm swing can cross the tail visually.
- Cost. Solver gains 168 particles. Render gains 25 x 43 = 1075 vertices and
  2016 triangles across beauty, depth, and prepass at 16 texture taps each.
  Rescue scan adds 504 finite checks per substep for the scarf. All inside
  noise beside 6 constraint iterations.

## Revert point

Floor is Step 6 commit 5040c4a, with Step 4a c0f3038 and Step 5 eb53fd1 under
it, gate passed Dec 20 19:19 to 19:22 HKT. Step 4b lands as one commit on
that floor. Any gate failure reverts the 4b commit whole, panel plus guards,
and the step gets redone smaller per SNOWFLOW_NOTES.md safe diff rules. If the
CEO splits guards into their own commit first, that guard commit becomes the
revert floor for the panel commit, since guards alone change zero finite-input
behaviour.
