# R8-088: Max shaders, first diff

Scope: plan only. Zero source files edited.
Gate state: Steps 4a, 5 and 6 passed the screenshot gate Dec 20
19:19 to 19:22 HKT. Step 4b gate pending. Worm slices, riding,
spice loop and audio still sit ahead of max shaders in the step
order. This diff waits for those gates. It lands alone, own commit,
own push, own player POV screenshot gate.
Sources read fresh: SNOWFLOW_NOTES.md, PROGRESS.md,
docs/company/r7-091 to r7-100 max-shaders notes, plus
src/core/settings.js, src/shaders/lib/shading.wgsl and the glint
call site in src/shaders/snow.fragment.wgsl lines 482 to 488.
Current values verified in tree: glintIntensity 0.55 at
settings.js line 47, glintGrazing 0.72 at line 48, exposure 0.105
at line 96. Exposure stays frozen until its own later gate.

## Teach-back: original mechanism

Glints live in src/shaders/lib/shading.wgsl, glintOctave lines
116 to 145 and snowGlints lines 156 to 201.
Each world-space cell holds at most one tiny tilted facet.
62 percent of cells hold a facet. Tilt runs 0.10 to 0.36 off the
surface normal. Disc radius is 0.17 cell.
Two octaves run together: cell 0.052 m at sharpness 780, and
cell 0.185 m at sharpness 1500 with weight 1.35.
Each octave fades out once the pixel footprint grows past its
cell size. That fade stops mid-distance shimmer.
World anchoring keeps each glint fixed to the ground, so TAA can
integrate it across frames.
The grazing gate is pow(1.0 - NdotV, mix(1.5, 5.0, grazeGate)).
At glintGrazing 0.72 the exponent is 4.02. Sparkle reads strong
looking across a slope and weak looking down at it.
The sun gate fades sparkle in from NdotL 0.02 to 0.35, then cuts
55 percent by NdotL 0.95.
A combined gate at or below 0.001 exits before either octave runs.
snowGlints returns sum times gate times intensity. Intensity is a
plain scalar multiplier on the whole term.
The terrain call site adds sunRadiance times g times shadow times
0.55, with ice damping, before occlusion and aerial perspective.
Sand albedo sits darker than snow albedo. Equal glint energy
reads louder against sand. Restraint is the right direction here.
One settings value feeds four materials: terrain
(src/terrain/terrain.js lines 309 to 310), wake
(src/vfx/surfWake.js lines 640 to 641), water body
(src/spells/waterBody.js lines 305 to 306) and crystals
(src/spells/crystals.js lines 296 to 297). All four already carry
the uniform list entry and the setFloat setter. A value tune
needs zero new uniforms, zero shader edits and zero warmUp work.

## Exact smallest next diff

One literal. One file.

File: src/core/settings.js, line 47.
Change: glintIntensity: 0.55 to glintIntensity: 0.40.

That is a 27 percent cut to glint energy on terrain, wake, water
and crystals at once. Every other value holds: glintGrazing 0.72,
exposure 0.105, sun azimuth 118, elevation 13.0, intensity 4.2.
R7 notes paired this with glintGrazing 0.72 to 0.80 in one gate.
Split them. One literal per gate keeps the screenshot readable as
evidence. Grazing 0.72 to 0.80 becomes the second max gate, and
only if the first gate shot still shows sparkle looking down.
Later max gates keep the r7 order: sky dust probe, scarf
transmission, sand subsurface restraint, fog, shafts, grain,
sharpen, contrast, exposure alone near the end, bloom recheck
last. Each one literal, each own gate.

## NaN guards

- The new value 0.40 is a finite literal inside the overlay slider
  range 0 to 2 at settings.js line 147. No division, no dt and no
  new maths enter the tree.
- snowGlints exits early at intensity at or below 0.0, line 166.
  The gate exit at line 185 skips both octaves when the combined
  gate sits at or below 0.001.
- Pow bases stay clamped: NdotV and NdotL clamp to 0.0 to 1.0 at
  lines 177 and 182, facet dot clamps at line 143. Pow exponents
  stay finite: 780, 1500 and the grazing mix 1.5 to 5.0.
- Microfacet denominators keep their max(1e-7, ...) floors at
  shading.wgsl lines 26 and 34. This diff touches none of them.
- dt rule from SNOWFLOW_NOTES.md stands: never feed dt 0 into
  damp or division. This diff adds zero dt paths. The controller
  clamp from commit 4ebf2bc stays untouched.
- Pre-push check: grep glintIntensity in src/core/settings.js and
  confirm exactly one default line reads 0.40, with the schema
  line 147 unchanged.

## Gate screenshot needed

Player POV in Anthony Chrome, ultra preset, live link, after
Steps 4b, 7, 8, 9 and 10 gates pass.
Shot 1: title, then click, then W downhill across a sunlit slope
at grazing view. Sparkle should read sparse and discrete across
the slope. Track stays readable behind the character.
Shot 2: same run, camera looking down at near sand. Surface
should read matte with near zero sparkle carpet.
Shot 3: cast Spice Shards and carve a wake in the same frame.
Crystal and wake glints get judged beside terrain glints, since
one value drives all four materials.
Pass calls: scene live with zero black canvas, golden ridges and
sand hue hold from the 4a/5/6 passed shots, no shimmer carpet at
mid distance, overlay GPU ms median and p99 recorded at the same
viewpoint. Cost should sit near zero change, since the same two
hash octaves run and the tighter energy only scales the result.

## Risks

- Shared value: a terrain win with dead crystal or wake sparkle
  still fails the gate. Shot 3 exists for this call. Fallback on
  a split result: revert this diff, then scale only the terrain
  call site factor 0.55 at snow.fragment.wgsl line 487 in a fresh
  gate, leaving spell surfaces at full energy.
- Too much restraint: sand reads flat and loses its grain life.
  The 0.40 step is a probe. A flat read sends the next probe to
  0.47, halfway back, in its own gate.
- Attribution drift: landing this beside any worm, riding or
  spice change muddies the evidence. Max shaders stay last.
- Reserved WGSL words: zero new identifiers enter, so compile
  risk sits near zero. Banned list from SNOWFLOW_NOTES.md stands
  for any later shader edit: patch, filter, pass, sample, type,
  match, move, final, common.
- WarmUp: the four materials already warm up behind the loading
  screen. Zero new materials, zero new warmUp entries.

## Revert point

Revert is one literal: settings.js line 47 back to 0.55, or a
plain revert of the single M1 commit. Nothing else moves.
Base green: Steps 4a commit c0f3038, Step 5 commit eb53fd1 and
Step 6 commit 5040c4a, gate passed Dec 20 19:19 to 19:22 HKT,
plus each later step gate as it passes. M1 stacks only on a
fully green tree.

Top recommendation: when max shaders start, open with the single
literal glintIntensity 0.55 to 0.40 at settings.js line 47, gate
it with terrain plus wake plus Shards in frame, and keep the
grazing change for its own second gate.
