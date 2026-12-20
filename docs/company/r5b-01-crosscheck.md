# R5b Employee 1: cross-check of r5-03 deformation note vs pristine code

Scope: `docs/company/r5-03-deformation.md` checked claim by claim against
pristine `~/workspace/snowflow-reference` and the current tree in
`~/workspace/DuneSandworm`. Read-only except this note. Method: direct diff
of the four owned files, plus grep checks of every number the note cites.

## Verdict in one line

r5-03 is substantially correct and its black-scene verdict stands:
deformation is cleared. Four numeric claims need correction, none of which
changes the verdict. One correction does weaken the Step 5 colour argument
at low speed, detailed below.

## Confirmed claims

- `src/shaders/lib/deform.wgsl` is byte-identical between pristine and the
  current tree (diff length 0). Toroidal addressing `fract(worldXZ / size)`,
  falloff `1 - smoothstep(0.80, 0.96, max(d.x, d.y))`, and the 3x3 binomial
  `[1,2,1] x [1,2,1] / 16` filter with taps one clipmap spacing apart all
  match the note exactly.
- `src/terrain/deformation.js` diff is only the retune the note lists:
  `COVERAGE` 80 to 112, clamps `0.55 / 0.34` to `1.65 / 0.95` (times
  `S.deformDepth` / `S.deformBerm`), warm-up clamps likewise, comments.
  No new uniforms, samplers, or bindings.
- `src/shaders/deformSim.fragment.wgsl` diff is only constants and one added
  term: diffusion `0.004 / 0.012` to `0.020 / 0.090`, wind advection
  `0.002` to `0.006` with mix `0.6` to `0.8`, slump `0.002` to `0.012`,
  added angle-of-repose term (excess over 0.38 m, rate 0.030), decay
  constants `400 / 250 / 300 / 900` s to `170 / 95 / 150 / 500` s, splat
  profile core `smoothstep(0.42, 1.0)` to `smoothstep(0.55, 1.0)`, berm ring
  centre `1.04` to `1.08` with width `3.4` to `2.6`, grain `0.72 + 0.56n`
  to `0.62 + 0.76n`, rim wobble `0.22` to `0.20`. Every added term is
  bounded and the final clamp block is unchanged.
- Buffer formats match: state targets RGBA16F, bilinear, wrap both axes, no
  mipmaps, `autoClear` false; brush texture 96 by 3, float32, nearest,
  clamp. `MAX_BRUSHES = 96`, `BRUSH_ROWS = 3`, resolution floor 512 read
  once from `S.deformResolution`, `RELAX_STEP = 0.4` s banking. All as
  stated.
- Brush API and guards match: dropped past 96 per frame, at radius at or
  below zero, or outside window plus two radii. Row layout in
  `deformation.js` matches the note. Pristine brush call sites count to
  exactly 15: five in `snowContact.js`, ten across spells (bloom 2,
  crystallize 3, ribbon 3, sweep 1, vortex 1).
- Coverage maths: 112 m gives 5.5 cm texels at 2048, 10.9 cm at 1024,
  21.9 cm at 512. Falloff fractions give full authority to 44.8 m and zero
  at 53.8 m at 112 m; 32 m and 38.4 m at pristine 80 m. Correct.
- `S.deformDepth` compounding is real: it scales `maxDepth` in
  `deformation.js` and rides as `deformDepthScale` into all three terrain
  pipelines in `terrain.js` (beauty, depth, prepass). Slider at 2 deepens
  stored depth and doubles drawn displacement. Pristine has the same
  structure.
- Warm-up gate is real and stronger than the note states: `main.js` awaits
  `terrain.warmUp()` before the run loop, `whenReady` rejects after 25 s,
  and `boot().catch` shows a loading failure. A `deformSim` compile failure
  therefore presents as a stuck or failed loading screen, never as a live
  HUD over a black scene.
- The reserved-word fix has landed: current `snow.fragment.wgsl` reads
  `let patchMask` at line 480 and no `let patch` remains in the tree. The
  three pristine albedo lines the Step 5 diff targets exist verbatim in
  pristine at lines 326, 331, and 371, so the proposed diff applies cleanly
  to a pristine-based tree.
- Debug view mode 1 exists in `snow.fragment.wgsl` and shows depth, berm,
  and compression as RGB, as the note's acceptance test assumes.

## Corrections to r5-03

1. Compression rate is the pristine value, not the current one. The note
   justifies Step 5 with "the surf brush writes compression at 4.0 times
   distance travelled". That is pristine `snowContact.js`. The current
   worm cut brush writes `0.30 * k`. Saturation still roughly holds at full
   surf speed, because the stamp is far bigger: `WORM_WIDTH = 1.35` m
   radius, elongation 2.2, effective accumulation integral near 5 m, so
   compression lands near 1.5 before the clamp at 1. But the margin is
   thin and speed-dependent: `k` carries `speedK = min(1, speed / 7)` and
   the surf blend, so a slow or partial-surf trench writes compression
   well below 1 and the Step 5 orange will read weak there. Pristine had
   roughly an order of magnitude more headroom. Step 5 acceptance should
   be shot at full surf speed, and a weak slow-speed mark is expected
   behaviour, not a Step 5 failure.
2. Trench floor width is overstated. The note calls 2.7 m the trench floor
   spanning about 25 texels at Medium. 2.7 m is the full depression
   diameter (2 x 1.35 m radius). The flat floor is the core region out to
   0.55 of radius, about 1.49 m across: roughly 14 texels at 1024 and 7 at
   512. Still resolved, but the Low preset margin is half what the note
   claims.
3. Brush texture upload is 4.5 KB per frame, not 3 KB: 96 x 3 texels x 4
   channels x 4 bytes = 4608 bytes. Immaterial, listed for accuracy.
4. Falloff distances are square, not radial. `deformFalloff` uses
   `max(d.x, d.y)`, so full authority extends 44.8 m along the axes and
   about 63 m toward the corners. The "fade starts near 45 m behind the
   rider" claim holds for travel along an axis and understates corner
   reach. No visual consequence, since the seam stays outside authority
   either way.
5. Debug mode 1 saturates at worm scale: it renders
   `vec3f(deformDepth * 2.5, deformBerm * 5.0, compression * 0.6)`, tuned
   for snow depths. A healthy trench will clip red and green hard. The
   three-band ribbon test still works for shape, but band intensity cannot
   be used to judge depth until the scales drop to about 0.6 and 1.0.

## Root cause ranking for the black scene

Ranked by fit to the reported symptom (HUD live, timer and speed running,
scene uniformly black from the title backdrop):

1. Outside deformation: a camera or transform NaN, or a post or sky pass
   failure. Only a fault upstream of every 3D system blacks sky, far
   terrain, worm, and HUD-adjacent scene at once while DOM HUD stays
   alive. The r3-08 camera NaN lead remains the best fit. Not verified
   here; this cross-check only clears the deformation lane.
2. A compile or binding fault in a non-deformation material that is not
   gated by a warm-up await, or that compiles but outputs black. The one
   certain breaker found so far (`let patch`) is already fixed in the
   current tree, so any remaining fault of this class is a different line.
3. NaN poisoning of the deform buffer via brush input. Possible in
   principle: brush guards use comparisons, so a NaN position or amount
   passes every guard, and WGSL `clamp` does not sanitise NaN. But this
   needs a NaN source upstream (rank 1), and even a fully poisoned buffer
   only corrupts vertices and albedo inside the 112 m window. Sky and far
   terrain never read it. It cannot produce a uniform black frame, so it
   ranks as a possible secondary symptom, never the root cause.
4. Deformation retune constants (coverage, clamps, relax rates, repose
   term, splat profile). Ruled out. All values are bounded, clamped at
   the end of the pass, and a zero or corrupt buffer reads as neutral
   state: flat, unmarked, fully lit terrain. The reader include is
   byte-identical to pristine.
5. Deformation compile failure. Ruled out by the boot sequence: it would
   stall or fail at the loading screen via the warm-up await, which
   contradicts the live HUD.

## Recommendation

Spend no further debug time in the deformation lane for the black scene.
Keep r5-03 as the reference with the five corrections above applied
mentally, shoot Step 5 acceptance at full surf speed, and direct the
black-scene hunt at camera and post first. If a future frame is lit but
the trench is missing or weak at speed, then deformation becomes the
suspect and debug mode 1 plus the compression margin in correction 1 are
the first checks.
