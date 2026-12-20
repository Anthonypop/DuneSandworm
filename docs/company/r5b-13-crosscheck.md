# R5B-13 Cross-check: particles (r5-12) from the wake seat

Employee 13, reassigned to cross-check Employee 12. Read only apart from
this note. No source file was edited, no build was run, and no screenshot
was taken for this check.

Sources checked line by line: `docs/company/r5-12-particles.md`,
`docs/company/r5-13-wake.md`, `docs/company/r5x-b06-particles-shader.md`,
and the pristine source in `~/workspace/DuneSandworm-clean/src/`
(`vfx/particles.js`, `vfx/surfWake.js`, `shaders/spray.vertex.wgsl`,
`shaders/spray.fragment.wgsl`, `shaders/wake.fragment.wgsl`). The clean
tree spray and wake files match `~/workspace/snowflow-reference` exactly
by `diff -q`. Line numbers below refer to the clean tree. The older
`~/workspace/DuneSandworm/src/` tree already carries a converted spray
and wake, so Step 5 line numbers must never be applied there blindly.

## Verdict

r5-12 holds up. Every load-bearing count, format, and contract claim
verified against source. Three small corrections and one conflict
resolution are recorded below. With those folded in, the particles half
of Step 5 is ready to land as a single line, paired with the wake diff
from r5-13 in the same step.

## Verified agreements

| r5-12 claim | Source check | Status |
| --- | --- | --- |
| `CAPACITY` 5120, single source | `particles.js:50`, arrays, texture, mesh, and `SPRAY_CAPACITY` export at line 341 all derive from it | Confirmed |
| Data texture 5120 x 2 RGBA float, nearest, clamp, no mipmaps | `particles.js:96` to `105`; row 0 `(x, y, z, size)`, row 1 `(age01, seed, kind, alpha)` | Confirmed |
| 40960 floats, 160 KB re-uploaded per frame | `CAPACITY * 2 * 4` floats; `dataTex.update(d)` every `update()` | Confirmed |
| Quad mesh 20480 verts, 10240 tris, `Uint32Array` indices | `particles.js:311` to `337`; `position` encodes `(particleIndex, cornerX, cornerY)` | Confirmed |
| CPU arrays total 61440 floats | `pos` and `vel` at 3 per slot plus six scalars: age, life, size, seed, kind, drag | Confirmed |
| Group 2, alpha combine, depth write off, backface culling off | `particles.js:110`, `135` to `137` | Confirmed |
| `alwaysSelectAsActiveMesh`, frozen matrix, bounding sync off, not pickable | `particles.js:333` to `336` | Confirmed |
| 21 uniforms, 5 samplers | 18 material uniforms plus 3 spell light uniforms from `SPELL_LIGHT_UNIFORMS`; samplers `sprayTex`, `skyLUT`, `cascade0` to `cascade2` | Confirmed |
| Five shader includes with snow prefix | `spray.fragment.wgsl:22` to `25` and `65` | Confirmed |
| Alpha caps 0.36 powder, 0.55 clod | `spray.fragment.wgsl:91`, `mix(0.36, 0.55, kind)` | Confirmed |
| Powder grows to 2.3x radius, clods hold size | `particles.js` grow term `1.0 + a01 * 1.3`, clod branch 1.0 | Confirmed |
| Age fade in over first eighth, out squared | `min(1, a01 * 8) * (1 - a01) * (1 - a01)` | Confirmed |
| Dead slot writes size 0 and alpha 0, quad collapses | `particles.js` dead branch; vertex shader radius comment matches | Confirmed |
| Default drag 5.2 powder, 1.1 clod, explicit drag wins | `particles.js` emit, drag assignment line | Confirmed |
| Terminal fall 1.9 m/s, wind drag horizontal | `TERMINAL = 1.9` at `particles.js:53`, update integration | Confirmed |
| Spray albedo line 111, `kind` already in scope | `spray.fragment.wgsl:111`; `kind` bound at line 73 | Confirmed |
| Every colour term multiplies albedo | Wrap diffuse line 113, forward scatter line 125, sky fill line 128, spell lighting lines 134 to 137, aerial perspective after at line 141 | Confirmed |

Black-scene verdict also confirmed from the wake seat. Spray draws in
group 2 after the opaque wake wall in group 1, blends with capped alpha,
and writes no depth. Dead grains collapse to points. The pool starts
fully dead because age and life both start at 0. Nothing in the spray
path can paint a fullscreen black frame from finite inputs. The
falsification test in r5-12 stands: hide `spray.mesh` on a black frame
and the prediction is the frame stays black.

## Corrections and nuances

1. Throw stream ranges in r5-12 merge two populations. The combined
   size 0.020 to 0.100 m and life 0.7 to 2.2 s ranges are arithmetically
   right, and the split matters for tuning: clods are size 0.020 to
   0.042 m with life 0.7 to 1.2 s, powder throw is size 0.045 to
   0.100 m with life 0.9 to 2.2 s (`surfWake.js:560` to `575`).
   Curtain and drift rows in r5-12 match source exactly.
2. The header comment in `particles.js` is stale. It speaks of 75
   grains per metre landing near 3500 live. The code emits 88 per metre
   (`surfWake.js:472`). Trust the code. Mean-life arithmetic at
   19.5 m/s and `wakeSpray` 1.0 reproduces the r5-12 estimate: about
   1360 plume plus 314 drift, roughly 1670 live, one third of the pool.
3. That estimate is a ceiling. Emission skips samples with total
   amplitude under 0.12 or side amplitude under 0.10, and grounded
   grains burn remaining life at 3.5x rate through the extra
   `age += h * 2.5` term. Real live counts sit below the estimate.
4. Headroom at maximum `wakeSpray` is thinner than r5-12 implies. At
   the settings ceiling of 2.5, wake alone wants roughly 4185 live
   slots, about 82 percent of the pool, before footfalls and spells.
   Drop-on-full stays silent and safe, and the Step 5 gate screenshot
   should run at the default `wakeSpray` 1.0 so colour is judged at
   the tuned density.
5. r5-13 counts its own wake diff as seven edited lines. Recount gives
   eight edited statements: albedo, roughness, thickness, barrel floor,
   wrap, subsurface sun factor, subsurface spell factor, cave tint.
   The diff itself is correct; only the count in the prose is off.

## Conflict resolved: spray albedo form

Two proposals exist for the same line. r5-13 offered a flat optional
value, `vec3f(0.76, 0.58, 0.36)`. r5-12 and r5x-b06 propose a kind mix,
dust `(0.72, 0.53, 0.32)` to grain `(0.60, 0.40, 0.21)`.

Adopt the r5-12 kind mix. It supersedes the r5-13 flat line. Reasons:

- Every caller passes kind as exactly 0 or 1. Checked all twelve emit
  sites: wake curtain, throw, and drift, footfall contact, and the
  five spells (bloom, crystallize, ribbon, sweep, vortex). The mix
  therefore lands on one of its two endpoints, with no extrapolation
  risk.
- Dust at `(0.72, 0.53, 0.32)` sits inside the wake wall gradient from
  r5-13, dark base `(0.50, 0.34, 0.19)` to pale crest
  `(0.80, 0.62, 0.38)`, so plume and crest agree in the same frame.
- Clods read deeper than dust, matching the harder edge and higher
  alpha cap kind already drives. The flat value is brighter than both
  mix endpoints and would make thrown clods the palest thing in the
  plume.
- `kind` is already bound in scope, so the mix costs zero new plumbing.

## Wake pair contract, rechecked

- `SurfWake` calls only `spray.emit(x, y, z, vx, vy, vz, size, life,
  kind, drag)`, three sites in `_plume`. Signature matches
  `particles.js:160` exactly. All three wake streams pass explicit
  drag, so default drag values never touch the wake.
- Plume gate is stricter than the mesh gate: count at least 3, surf at
  least 0.15, speed at least 3.0. Owed emission resets on gate
  failure, so no burst debt accumulates.
- Emission mirrors the mesh: same `l0` formula (0.24 to 0.68 m),
  lateral band `l0 + (0.35 to 0.90) * amp`, height biased toward the
  lip. Step 5 touches none of these numbers, so plume and crest stay
  in register by construction.
- Draw order is correct for the recolour screenshot: opaque wall in
  group 1 writes depth, spray in group 2 depth-tests against it and
  blends over. A tan plume against a tan wall will read through
  alpha overlap and shadow, exactly as the snow pair reads today.
- Stacking hazard from prior rounds stays avoided. Step 5 changes no
  size, life, rate, or capacity value in either system. The old double
  scaling (wake curtain enlarged in `surfWake.js`, then scaled again
  inside `emit`) cannot recur from a colour-only diff.

## Step 5 ready diff: wake plus spray

Nine edited statements across two files. Zero geometry, uniform,
varying, API, rate, or capacity change. Depth and prepass shaders need
no edit because they carry no colour. Apply both files in one step so
wall and plume change together; landing either half alone leaves a
snow-white partner shedding off a sand surface, or the reverse.

```diff
--- a/src/shaders/wake.fragment.wgsl
+++ b/src/shaders/wake.fragment.wgsl
@@ line 139
-    let albedo = vec3f(0.895, 0.920, 0.965);
-    let roughness = 0.80;
+    let albedo = mix(vec3f(0.50, 0.34, 0.19), vec3f(0.80, 0.62, 0.38),
+                     smoothstep(0.05, 0.85, q));
+    let roughness = 0.94;
@@ line 152
-    let thickness = mix(0.92, 0.32, smoothstep(0.15, 0.95, q));
+    let thickness = mix(0.98, 0.62, smoothstep(0.15, 0.95, q));
@@ line 190
-    let occ = mix(1.0, 0.30, barrel);
+    let occ = mix(1.0, 0.38, barrel);
@@ line 192
-    let diff = wrapDiffuse(NdotL, 0.66);
+    let diff = wrapDiffuse(NdotL, 0.30);
@@ line 205
-    let sss = snowSubsurface(N, L, V, sun, thickness, uniforms.sssStrength * 0.45, 1.5);
+    let sss = snowSubsurface(N, L, V, sun, thickness, uniforms.sssStrength * 0.22, 1.5);
@@ line 237
-            uniforms.sssStrength * 0.45, 1.5,
+            uniforms.sssStrength * 0.22, 1.5,
@@ line 262
-    let caveTint = mix(vec3f(1.0), vec3f(0.55, 0.72, 1.0), (1.0 - occ) * 0.95);
+    let caveTint = mix(vec3f(1.0), vec3f(1.05, 0.82, 0.62), (1.0 - occ) * 0.95);
--- a/src/shaders/spray.fragment.wgsl
+++ b/src/shaders/spray.fragment.wgsl
@@ line 111
-    let albedo = vec3f(0.92, 0.94, 0.98);
+    let albedo = mix(vec3f(0.72, 0.53, 0.32), vec3f(0.60, 0.40, 0.21), kind);
```

Scope guards for whoever lands it:

- `q` is bound at `wake.fragment.wgsl:77` and `kind` at
  `spray.fragment.wgsl:73`. Both mixes compile with no new varying.
- Glint factor stays untouched in both shaders. Sand sparkle is a
  later screenshot decision.
- Spray wrap diffuse stays 0.75 for Step 5. The move toward 0.45 in
  r5-12 is a follow-up diff after the gate screenshot, so one variable
  changes at a time.
- Comment rewrites wait for a later step. Snow wording in comments is
  cosmetic and would inflate the review surface of a colour diff.
- Rollback is reverting these nine statements. No state, save format,
  or settings value depends on them.

## Gate checks for Step 5

1. Build passes on the clean tree after the diff.
2. Ride POV at cruise, `wakeSpray` at default 1.0: both walls sand
   coloured base to crest, curtain and drift tan against sky and
   trench, no blue anywhere on wall or plume.
3. Hard carve with sun behind the outside wall: crest rim warm and
   thin, shaded face golden, backlit plume amber through forward
   scatter.
4. Thrown clods read deeper than curtain dust in the same frame. This
   is the visible proof the kind mix landed.
5. Stop: wall erodes away inside about a second, drift dust settles
   and fades, shadow and prepass track the eroded crest.
6. Spawn frame before input: no wall, no spray, scene renders. This
   re-tests both black-scene verdicts after the recolour.
7. `liveCount` behaviour at speed matches pre-diff behaviour, since
   no rate or life value moved.

Pass condition: checks 1 to 7 hold in real player POV screenshots,
viewed, with shape held at pristine values. Any palette miss after
that is a value tweak inside the same nine statements, still colour
only, before scale work begins.
