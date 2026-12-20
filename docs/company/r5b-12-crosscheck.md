# R5B-12 Cross-check of R5-13 Wake study

Employee 12 (particles), reassigned to cross-check Employee 13.
Read only apart from this note. No source edited, no build run.
Checked `r5-13-wake.md` line by line against pristine
`~/workspace/snowflow-reference/` (`src/vfx/surfWake.js`,
`src/vfx/particles.js`, `src/shaders/wake.vertex.wgsl`,
`wake.fragment.wgsl`, `wakeDepth.*`, `wakePrepass.*`,
`lib/wake.wgsl`, `spray.fragment.wgsl`, `src/core/settings.js`),
plus prior maps `13-wake.md`, `r2-13-wake.md`, and my own
`r5-12-particles.md` for the pair contract.

## Verdict

Agree. The study is accurate in substance: spine design, constants,
black-scene exoneration, particles pair contract, and the Step 5
recolour values all check out against pristine source. Four
corrections and three small numeric fixes below. None blocks Step 5.
One item needs a CEO pick before the diff lands: which spray albedo
line ships, since R5-13 and R5-12 propose different values for the
same line.

## Confirmed against source

- Spine: gate `ch.surf > 0.06 && ch.speed > 1.6` (surfWake.js:281),
  live bow sample at `position + facing * BOW_LEAD` with
  `terrain.heightAt` ground height, commit at `SPINE_STEP`, restart
  guard drops count when head age passes 0.25 s (:313), retire past
  `LIFE`, CPU resolve of amplitude and curl per side. All as stated.
- Texture: 96 by 3 RGBA float, nearest, clamped both axes, rows
  exactly `(x, y, z, dist)`, `(rightX, rightZ, ampL, ampR)`,
  `(curlL, curlR, age01, 0)` (:131-138, :429-435). Upload and uniform
  push only when visible: enabled, count at least 2, maxAmp above
  0.01 (:294-298). Correct.
- Lattice: 128 by 18 by 2 sides, 4,608 vertices, 8,636 triangles
  (127 x 17 x 2 quads x 2 sides), `alwaysSelectAsActiveMesh`,
  picking off, frozen world matrix, bounding sync off, group 1
  (:144, :742-745). Correct.
- Section: `WAKE_STEPS` 20, `WAKE_NORM` 3.35, `WAKE_LATERAL` 0.70,
  tangent sweep -0.24 to `1.65 + curl * 3.30` rad, 1.65 exponent,
  thinning `1.0 - 0.40 * t` (lib/wake.wgsl:29-71). Lump field three
  octaves weighted 0.55/0.30/0.15, amplitude 0.085,
  `smoothstep(0.12, 0.72, q)` (:168-172). Shear `-q*q*0.34*amp`,
  sink 0.10 m, `l0` 0.24 to 0.68 m (:150, :174-185). Correct.
- Normals: three `wakePoint` evaluations, edge-flipped offsets,
  `cross(Pq, Pu) * side`, up fallback on degenerate tail
  (wake.vertex.wgsl:46-68). Correct.
- Fragment: erosion discard first, barrel floor 0.30, thickness
  0.92 to 0.32, albedo (0.895, 0.920, 0.965) at line 139,
  roughness 0.80, wrap 0.66, SSS factor 0.45 at both call sites
  (:205 and :237), cave tint (0.55, 0.72, 1.0) at :262, glint
  factor 0.5 at :270, alpha 1.0, debug modes 1 to 10. Correct.
- Depth and prepass call identical `wakePoint` and `wakeEroded`.
  Wake casts into 2 cascades (`WAKE_CASCADES`, surfWake.js:76).
  No ambient occlusion term. Correct.
- Constants table: every value verified, including settings ranges
  `wakeHeight` 0 to 2 and `wakeSpray` 0 to 2.5 (settings.js:167-168),
  strength `surf * clamp01((speed - 2.2) / 9)`, rise shape, fall
  envelope, side share 0.45 + 0.55 bias clamped 0.05 to 1.0, curl
  0.42 + 0.58 bias clamped 0.26 to 1.0. Prior map scaling values
  (MAX_HEIGHT 4.8, LIFE 2.6 then 3.0, SPINE_MAX 160, SPINE_STEP
  0.55, COLS 192, BOW_LEAD 2.2, WAKE_LATERAL 0.95) match maps 13
  and r2-13.
- Black scene: exoneration holds. Starts hidden, bounded geometry,
  opaque near-white output, erosion only discards. NaN carve keeps
  maxAmp at 0 through false comparisons, so the mesh stays off.
  Agree with the verdict and the reasoning.
- Particles pair: `emit(x, y, z, vx, vy, vz, size, life, kind,
  drag)` signature matches particles.js:160 exactly. Plume gate
  count at least 3, surf at least 0.15, speed at least 3.0
  (surfWake.js:451). Rate 88 per metre times `S.wakeSpray`, cap
  150 per frame. Emission mirrors `l0` exactly: shader
  `0.24 + 0.44 * smoothstep(0.3, 2.6, dist)` equals plume
  `0.24 + 0.44 * smoothstep01((dist - 0.3) / 2.3)`. Lateral band,
  height band, three populations, sizes, lives, drags, pool 5,120,
  group 2 over group 1. All verified.
- Step 5 values match map 13 endpoints: albedo (0.50, 0.34, 0.19)
  to (0.80, 0.62, 0.38), roughness 0.94, thickness 0.98 to 0.62,
  SSS 0.22, wrap 0.30, barrel floor 0.38, cave tint
  (1.05, 0.82, 0.62). Map 13 also had a spice breath low on the
  wall, age paling, glint cut to 0.35, and grain perturbation
  0.10 to 0.14. R5-13 omits those on purpose for a colour-only
  step. That scoping is sound.

## Corrections

1. Spray albedo conflict, needs one pick. R5-13 proposes flat
   `vec3f(0.76, 0.58, 0.36)` for spray.fragment.wgsl:111. R5-12
   proposes `mix(vec3f(0.72, 0.53, 0.32), vec3f(0.60, 0.40, 0.21),
   kind)`, keeping the dust and grain split map 12 chose, both
   inside the wake albedo range. As Employee 12 I recommend the
   R5-12 line: same one-line cost, kind separation preserved,
   values already agreed with the wall palette. Either way, apply
   one line only. Stacking both edits on the same line is the only
   real failure mode here.
2. Diff size miscount. The Step 5 diff replaces eight source lines
   with nine (albedo becomes two lines), across six hunks. The
   study says seven edited lines. Cosmetic, still worth fixing so
   the reviewer counts the same diff the author counted.
3. Warm-up caveat understated. `_syntheticSpine()` sets
   `_count = 24` and writes only the texture; ring arrays stay
   zero. The study covers the idle case: first update resolves
   strength 0 and hides the mesh. The active case is sharper. If
   surfing starts within about 0.88 s of warm-up, before `_retire`
   drops the synthetic count and before the 0.25 s restart guard
   can fire on a fresh clock, `_writeHead` writes one real sample
   into a 24-sample spine whose other positions sit at the origin.
   The resolve then uploads that spine, and the plume drift stream
   can emit near the origin since drift skips the amplitude check
   the curtain stream has. In practice the title screen eats that
   window, so risk stays low. The guard fix, if wanted later, is
   one line: reset `_count` to 0 at the end of `warmUp()`. That
   belongs to a later step with a screenshot, outside Step 5.
4. Wake disable leaves spray running. `setEnabled(false)` hides
   the mesh, and `update()` still calls `_plume(dt)` whenever
   spray exists (surfWake.js:300), gated only by surf and speed.
   The `showWake` setting therefore hides walls while the plume
   keeps shedding. Relevant to debug toggles and the black-scene
   hunt: hiding the wake mesh alone leaves its spray on screen.
   R5-13 does not mention this. Flagging for the CEO; behaviour
   may be intended for the settings toggle.

## Small numeric fixes

- Wake length at top speed: `LIFE * speed` gives 0.88 x 19.5 =
  about 17.2 m. The study repeats the source comment figure of
  about 16 m. Either reads fine as an estimate; 17 m is the
  arithmetic.
- Plume sampling span: `span = min(n - 1, 15)` with fractional
  interpolation covers columns 0 to 15, sixteen sample points over
  fifteen steps, about 4.5 m. The study says first 15 columns.
  Distance figure is right, column count is off by one.
- Drift rate carries the same multiplier as the plume:
  `7 * S.wakeSpray` per metre (surfWake.js:576). The study lists
  7 per metre without the multiplier. Also, the gate-fail reset
  clears `_plumeOwed` only; `_driftOwed` survives a gate failure
  and pays out later, capped at 14 per frame. Harmless, and the
  study claim that owed emission resets needs that qualifier.

## Recommendation

Approve R5-13 for Step 5 with the spray line swapped to the R5-12
version. Keep geometry, gates, and constants frozen as proposed.
Screenshot gate checks 1 to 4 in R5-13 stand as written; add one
frame with `showWake` off at speed to record the plume-only state
from correction 4, so the behaviour is a known quantity before
anyone debugs with that toggle.
