# R7-003 Step 4b scarf streaming panel: NaN guard audit

Scope: review plus exact diff text. Zero source files edited by this note.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r5-09-scarf.md, r6-c-02.md,
r6-b-09.md, original cloth.js, character.js, build.js, charSkin.wgsl in
~/workspace/snowflow-reference. Clean tree cloth.js and build.js match the
reference byte for byte today. Step 4a palette is pushing, gate pending.
Step 4b queues behind the Step 4a gate, own commit, own screenshot gate.

## Verdict

GO, with the guard lines in the same commit, listed first in the diff.
The panel fits every existing budget with zero character.js change, zero
new material, zero new uniform. The guard lines close four NaN entry
points that a long free panel would otherwise amplify. Split option for
the CEO: land guards as 4b-0 with a rest screenshot, then the panel as
4b-1. Either order keeps one system per commit.

## Teach-back: original code

- Panels: makePanels() returns robe 36x12, mantle 28x7, sleeve 10x8,
  sleeve 10x8. Each panel is a closed tube of particles, cols around,
  rows down, ring links wrap column cols-1 back to column 0. Rest
  lengths restU, restV, restB come from the bind pose in finalise(), so
  the authored shape is the rest shape.
- Pin rate per particle, units 1/second. Infinity welds. 10 to 60
  follows the body with slight give. 1 to 5 reads as cloth. 0.2 to 0.5
  is shape memory that stops a free hem collapsing into a rope. Anchor
  pull per iteration: w = (1 - exp(-rate * h)) / ITERATIONS, with
  ITERATIONS 6, so six passes deliver the table rate once.
- Solver step order: kinematic targets from skin matrices, Verlet
  integrate with damping 0.90^(60h) and quadratic drag 0.085 * |wind|
  against apparent wind (field wind 3.2 * S.windStrength, gusted, minus
  character velocity x and z), 6 constraint iterations of anchors then
  distance links (bending stiffness 0.22 on the last 3 iterations), then
  one capsule collision pass. Step size h = min(dt, 1/30), split in two
  above 1/55. Gravity 9.81. Drag acceleration at 19 m/s apparent wind is
  about 30.7 m/s squared, roughly 3.1 times gravity, so streaming at
  speed comes free with zero special case.
- Character setup: transform texture 48x64, rows 0 to 3 bone matrices,
  cloth rows from CLOTH_ROW0 4. Current stack: 4 + 12 + 7 + 8 + 8 = 39
  of 64 rows. panelParams is Float32Array(6 * 4) in JS and
  array<vec4f, 6> in all three cloth vertex shaders, holding
  (nodeRow, cols, rows, 0) per panel. Four slots used, two spare.
  Construction throws loud errors on cols past 48 or rows past 64.
- Render mesh stores position = (u, v, panelIndex), weave uv, aux =
  (matId, ao). buildClothMesh iterates panels in makePanels() order, so
  appending last keeps panel indices 0 to 3 stable in mesh, panelParams,
  and texture stack. sampleCloth in charSkin.wgsl rebuilds the surface
  with 16-tap Catmull-Rom, u wrapping, v clamping, normal =
  normalize(cross(pv, pu)), tangent = normalize(pu). Beauty, shadow
  depth, and prepass share sampleCloth, so every pass places the same
  surface.
- Settle: _settleCloth() runs once on first update, copies skinned bind
  positions into pos and prev for every panel. A new panel inherits
  settle automatically, with zero initial velocity.
- warmUp: Character.warmUp() gates body, cloth, fur, depth, and prepass
  materials with whenReady behind the loading screen. The scarf rides
  the existing clothMat, clothDepth, and clothPrepass pipelines. Panel
  count lives in mesh vertices and panelParams values, so pipeline shape
  stays identical and zero warmUp change is needed.
- Static face wrap already exists in build.js on B_HEAD, slot M_TRIM 5.
  Step 4a already recoloured slot 5 to spice orange (0.420, 0.130,
  0.025). A simulated tail in slot 5 reads as the same garment set.

## NaN audit: every hole, ranked

1. dt entry. ClothSolver.update computes h = min(dt, 1/30) with zero
   sanitising. dt NaN gives h NaN, _t NaN, gust sines NaN, damp NaN,
   pos and prev NaN in one step. Negative dt gives damp above 1 and
   negative anchor weight. dt 0 from S.freezeTime in main.js is safe
   today: h 0, damp 1, h squared 0, anchor weight 0, distance and
   collision passes still relax the garment. The controller clamp from
   commit 4ebf2bc protects controller acceleration. The solver still
   trusts raw dt, and figure.update(dt) also receives raw dt.
2. Velocity entry. Apparent wind subtracts ch.velocity.x and .z raw.
   One NaN velocity frame poisons wind, drag, turbulence phase via _t,
   then every free particle in every panel. The scarf tip sits about
   1.35 m from its root, the longest lever in the garment set, so it
   shows poison first and largest.
3. solveLink guard fails open on NaN. Current guard: if (d < 1e-7)
   return. NaN comparison is false, so diff goes NaN and writes NaN
   into both endpoints. One poisoned particle spreads ring by ring and
   row by row across six iterations per substep.
4. Capsule guard fails open on NaN. Current guard: if (d >= r || d <
   1e-6) continue. NaN makes both sides false, push goes NaN, particle
   goes NaN. The elen2 fallback (|| 1e-6) covers a zero-length capsule
   and also catches NaN segment length, since NaN is falsy. The t clamp
   ternary passes NaN t through unchanged.
5. Prev memory re-poisons. Verlet velocity is pos minus prev. Resetting
   pos alone leaves NaN in prev, and the next integrate step writes NaN
   straight back into pos. Any rescue must write pos and prev together,
   exactly as _settleCloth does.
6. Shader normalize on a collapsed ring. Finite pos values can still
   give cross(pv, pu) near zero when the flattened tube twists flat or
   folds at the tip. normalize of a zero vector gives NaN normal and
   tangent in charSkin.wgsl, with zero guard today. NaN fragment output
   can smear through bloom and TAA, so this hole matters beyond one
   panel vanishing.
7. Anchor target entry. NaN skin matrices give NaN targets. Welded
   particles snap to NaN, free particles pull toward NaN. Skin NaN also
   kills the body mesh, so this stays an upstream failure with the same
   root cause family as the black scene in SNOWFLOW_NOTES.md. The
   finite reset below copies target, so it heals only once targets are
   finite again. That limit is acceptable and stated plainly.
8. Construction maths. curve() guards a zero span. makeSleeve divides
   by a constant nonzero length. Scarf construction below uses literals
   and sin and cos only, with minimum restU about 0.008 m at the tube
   edges and restV about 0.088 m. Zero coincident particles, zero zero
   rest lengths, zero division in construction.

## Exact proposed diff

Two files. cloth.js gains guards plus one panel maker. charSkin.wgsl
gains a normalize guard. Zero character.js change, zero build.js
change, zero new uniform, zero new material, zero stock material.

### Part A: guards, src/character/cloth.js

```diff
     update(dt, fig, ch) {
+        if (!Number.isFinite(dt) || dt < 0) dt = 0;
         let h = Math.min(dt, 1 / 30);
```

```diff
+        const cvx = Number.isFinite(ch.velocity.x) ? ch.velocity.x : 0;
+        const cvz = Number.isFinite(ch.velocity.z) ? ch.velocity.z : 0;
-        this._wind[0] = Math.sin(a) * ws * gust - ch.velocity.x;
+        this._wind[0] = Math.sin(a) * ws * gust - cvx;
         this._wind[1] = 0.35 * Math.sin(this._t * 1.9);
-        this._wind[2] = Math.cos(a) * ws * gust - ch.velocity.z;
+        this._wind[2] = Math.cos(a) * ws * gust - cvz;
```

End of _step, after this._collide(p, fig). Rescue writes pos and prev
together, per particle, only on a non-finite component. Cost: one scan
of 3 * count floats per substep, 576 checks for the scarf, trivial
beside 6 constraint iterations.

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

Guard flips so NaN takes the safe branch, one line each:

```diff
-                if (d >= r || d < 1e-6) continue;
+                if (!(d >= 1e-6 && d < r)) continue;
```

```diff
-    if (d < 1e-7) return;
+    if (!(d >= 1e-7)) return;
```

Behaviour on finite inputs is identical in every guard above. dt 0
freeze behaviour is preserved exactly. The rescue scan triggers only
on poison that today would be permanent.

### Part B: normalize guard, src/shaders/lib/charSkin.wgsl

```diff
-    out.nrm = normalize(cross(pv, pu));
-    out.tanU = normalize(pu);
+    let cr = cross(pv, pu);
+    let cl = length(cr);
+    out.nrm = select(vec3f(0.0, 1.0, 0.0), cr / max(cl, 1e-6), cl > 1e-6);
+    let pl = length(pu);
+    out.tanU = select(vec3f(1.0, 0.0, 0.0), pu / max(pl, 1e-6), pl > 1e-6);
```

New identifiers cr, cl, pl. Reserved WGSL word check against the
SNOWFLOW_NOTES.md ban list (patch, filter, pass, sample, type, match,
move, final, common, varying): all three names clear. select evaluates
both branches and picks by condition, so a NaN length picks the
fallback vector. Depth and prepass passes ignore nrm and tanU and pay
two length calls per cloth vertex, negligible.

### Part C: scarf panel, src/character/cloth.js

Import line: add M_TRIM beside M_ROBE and M_MANTLE. B_NECK and B_CHEST
are already imported. New maker, appended last in makePanels().

```js
function makeScarf() {
    const p = new ClothPanel({
        name: "scarf", cols: 12, rows: 16, matId: M_TRIM,
        renderCols: 28, renderRows: 56,
        weaveU: 0.46, weaveV: 1.45,
        aoTop: 0.80, aoBottom: 0.55,
        collide: C_TORSO, groundRows: 0,
    });
    const RATE = [Infinity, 24, 10, 5, 2.6, 1.6, 1.1, 0.8,
        0.65, 0.55, 0.5, 0.45, 0.42, 0.4, 0.38, 0.36];
    for (let j = 0; j < p.rows; j++) {
        const v = j / (p.rows - 1);
        const yc = 1.500 - 1.080 * Math.pow(v, 1.15);
        const zc = -0.130 - 0.380 * v - 0.080 * Math.sin(v * Math.PI);
        const hw = 0.105 * (1 - 0.45 * v * v);
        const ht = 0.016 * (1 - 0.35 * v);
        for (let i = 0; i < p.cols; i++) {
            const a = (i / p.cols) * Math.PI * 2;
            const o = (j * p.cols + i) * 3;
            p.bindPos[o] = hw * Math.sin(a);
            p.bindPos[o + 1] = yc;
            p.bindPos[o + 2] = zc + ht * Math.cos(a);
            p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
            p.pinRate[j * p.cols + i] = RATE[j];
        }
    }
    p.finalise();
    return p;
}

export function makePanels() {
    return [makeRobe(), makeMantle(), makeSleeve(0), makeSleeve(1),
        makeScarf()];
}
```

Literal rationale, each tied to a proven value:

- Grid 12x16 and render 28x56 come from r5-09, sized from the round 1
  harness stable to 45 m/s apparent wind. Six samples per flat face hold
  the ribbon read through Catmull-Rom. Budget after diff: 5 of 6 panel
  slots, texture rows 39 + 16 = 55 of 64, widest panel still robe 36
  of 48 cols. Headroom left: 1 slot, 9 rows.
- Flattened closed tube, half width 0.105 m, half thickness 0.016 m.
  The shader wraps u, so a flattened tube is the only ribbon shape the
  existing sampleCloth can render. Tip half width 0.058 m and half
  thickness 0.010 m keep pu finite at the tip, feeding the Part B guard
  a healthy input in normal play.
- Bind drape hangs down and back, root y 1.500 z -0.130 behind the
  neck, tip y 0.420 z -0.510 behind the knees, shallow S through the
  sine term. At mantle hem height y about 1.045, scarf centre z is
  about -0.367, clear behind the mantle back near z -0.226. Gravity
  aligned drape means rest shape and hanging shape agree, so rest
  collapse pressure stays low.
- Pin table decays Infinity to 0.36. Tip 0.36 sits inside the 0.2 to
  0.5 shape memory band, above robe hem 0.3, trading a little stream
  freedom for rope resistance on a longer panel. Rows 2 to 4 at 10, 5,
  2.6 keep the root leaving the neck cleanly. Bones B_NECK for rows 0
  and 1, B_CHEST after, so head turns leave the tail alone.
- collide C_TORSO only. Torso capsule radius 0.175 pushes early free
  rows out over the back. Rows from v about 0.2 sit outside the capsule
  in bind pose. Arm and leg capsules stay off, matching the mantle
  masking logic in reverse: the tail streams behind, clear of limbs.
  groundRows 0 keeps terrain heightAt out of the tail, per r5-09.
- matId M_TRIM, weave in physical metres, ao 0.80 to 0.55 matching
  robe convention. Slot 5 spice orange from Step 4a does the colour
  work. PARAMS slot 5 transmission stays 0.12 for this step. The 0.30
  backlit lift from r6-b-09 waits for its own gate.

## Risks

- Collapse or twist at speed, top risk. The solver has ring links,
  down links, and bending links two rows apart. Diagonal shear links
  are absent, so a flattened tube can twist around its long axis and
  the ring can fold flat. Mitigations in the literals: width to
  thickness ratio about 6.5 at root, tip pin 0.36, gravity aligned
  bind drape, torso capsule clearing the root. Residual risk stands.
  The gate carve shot judges twist directly. Fix order if twist shows:
  raise tip rates toward 0.5 first, then widen ht to 0.020, then
  shorten rows to 14. One change per gate.
- Stretch and whip. Drag acceleration grows with wind squared: 8.5 at
  10 m/s, 30.7 at 19 m/s, 76.5 at 30 m/s. Substep h caps at 1/60 after
  the split, so one step of free acceleration at 30 m/s moves a
  particle about 0.021 m against restV 0.088 m. Six iterations should
  hold length. Tip whip on a hard stop is the visible failure mode.
- Cloth on cloth intersection. Zero panel to panel collision exists in
  the solver. Tail versus mantle and robe intersection can show in a
  hard carve or a backward gust. Bind clearance is about 0.14 m at
  mantle hem height. Gate judges frequency, fix is drape literals.
- NaN, covered in the audit. Guards close dt, velocity, solveLink,
  capsule, prev memory, and shader normalize. Skin matrix NaN remains
  upstream and kills body and cloth together. The rescue scan turns
  permanent poison into a one frame snap to target, visible as a pop
  at worst, recoverable always.
- Reserved WGSL words. Part B adds cr, cl, pl, all clear of the ban
  list. JS adds makeScarf, RATE, cvx, cvz, hw, ht, yc, zc, all outside
  WGSL scope. Zero shader uniform or attribute change.
- warmUp. Zero new material, zero pipeline shape change, existing
  whenReady gates cover cloth beauty, depth, and prepass. A boot hang
  after this diff points at construction throws first: panel wider
  than texture, texture too short. Both stay inside budget with margin.
- Stock materials. Zero StandardMaterial enters. Custom WGSL cloth
  material carries the new panel through existing uniforms. panelParams
  setters already exist in _makeDepthMaterial, registerPrepass, and
  _pushUniforms, and the array already holds 6 slots.
- Cost. Solver gains 192 particles and about 540 links, near a quarter
  more cloth work on a system inside 1 to 3 percent of frame. Render
  gains 29 x 57 = 1653 vertices and 3136 triangles across three passes
  at 16 texture taps each. Rescue scan adds under 600 finite checks per
  substep. All inside noise.

## Screenshot gate criteria

Parent screenshots in Anthony Chrome, player POV, after build and push.
Every item must hold:

1. Boot and rest chase shot: sand, sky, shadows, figure, spice scarf
   tail draped behind the neck to about knee height, robe, mantle, and
   sleeves all present. No black canvas, no vanished panel, no rope
   collapse at rest after 5 seconds standing.
2. Rest side shot: tail hangs in a shallow S clear behind the mantle,
   visible gap between tail and cloak, tip clear of the ground and
   clear of the robe hem.
3. Speed shot downhill at full surf speed: tail streams flat behind
   the rider, width read holds as a ribbon, tip trails without whip
   snap, cloth shadow tracks the figure with the tail shadow visible.
4. Hard carve shot, both directions: tail swings wide, zero full twist,
   zero fold flat to a line, zero pass through the torso. Brief mantle
   contact in the carve peak is acceptable, sustained clipping fails.
5. Stop and settle shot, 2 seconds after stopping from speed: tail
   settles back to the rest drape, zero tangled loop, zero jitter.
6. Sun behind and sun in front shots: spice orange holds in both,
   backlit lift stays quiet at transmission 0.12, zero glowing panel
   inside cast shadow.
7. Title and freeze frames: scarf present and finite on the first
   gameplay frame after click, zero one frame pop from the settle or
   rescue path.

Optional pre-gate numeric check for the integrator: run the solver
headless 600 steps at apparent wind 0, 10, 20, 30 m/s plus one NaN dt
frame and one NaN velocity frame, assert every pos and prev component
finite after each step and tip distance from root inside 0.9 to 1.6 m.
Screenshots still decide the gate.

## Revert point

Parent is the Step 4a stillsuit palette commit once its gate passes.
Proven floor below it: Step 2b commit cbfb94a plus Step 3 commit
86ed9a8, gate passed Dec 20 2026, with NaN guard commit 4ebf2bc in the
tree. Step 4b lands as one commit on the gated 4a base. Any gate
failure reverts that one commit whole, guards included, and the step
gets redone smaller per SNOWFLOW_NOTES.md safe diff rules. If the CEO
splits guards into 4b-0, the guard commit becomes the revert floor for
the panel commit, since guards alone change zero finite-input
behaviour.
