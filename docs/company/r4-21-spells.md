# R4 Employee 21: Spells

Scope: `COMPANY.md`, every file in `src/spells/`, and the water and crystal shaders, read line by line in the Step 1 tree.
Owned diff: step 3d rename and recolour only, written below as exact text.
Code edits in this report: none.
Gate: step 3d screenshot in Anthony Chrome, casting keys 1 to 5.
Revert point: last green commit before step 3d.

Files read, with line counts: `bending.js` 168, `bloom.js` 312, `crystallize.js` 184, `crystals.js` 392, `ribbon.js` 741, `spellLights.js` 87, `spellSystem.js` 329, `sweep.js` 324, `vortex.js` 311, `waterBody.js` 423. Shaders: `water.vertex.wgsl` 116, `water.fragment.wgsl` 358, `lib/water.wgsl` 253, `crystal.vertex.wgsl` 50, `crystal.fragment.wgsl` 238, `crystalDepth.vertex.wgsl` 24, `crystalPrepass.vertex.wgsl` 31, `lib/crystal.wgsl` 78, `lib/spellLights.wgsl` 169, plus `registry.js` 146 for shader names. Cross checks only: `src/core/input.js`, `src/core/settings.js`, `src/ui/overlay.js`, `index.html`, `src/main.js`, `README.md`.

## Five spell map

| Key | Current name | Proposed display name | Cast rule | Body | Life | Terrain write | Spray | Light |
|---|---|---|---|---|---|---|---|---|
| 1 | Sweep | Crescent Surge | Tap. Flat camera aim, so sky aim still runs along the ground. Camera trauma 0.12. | One sheet strand, 48 spine columns, fixed curvature radius 5.5 m, peak crest 2.15 m. | 2.4 s. Speed starts near 12.7 m/s and decays toward 1.2 m/s. | Plough rank of 13 brushes every 0.25 m travelled: channel, berms, packing, light glaze. | Crest spray, 120 per metre travelled, capped at 150 per frame. | One warm candidate light at crest centre, radius 9.5 m, intensity 13 times envelope. |
| 2 | Ribbon | Spice Lash | Hold Digit2. Release throws the body along aim plus 0.18 up bias. | One tube strand. Spine is a 46 sample ring buffer of tip history, committed every 0.20 m. Tube radius 0.205 m, section aspect 1.55, twisting ellipse. | Held while key is down. Throw speed caps at 21 m/s, steering rate 5.5 per second, tail drains after release or splash. | Thin score brushes where the body runs within 0.34 m of ground, plus a splash mark on impact. | Shed droplets at 130 per second, 70 on release, 280 to 470 on splash. | None, by design. Lines 625 to 631 of `ribbon.js` record the reason: this spell reads as moved material lit by the sun. Keep it that way in step 3d. |
| 3 | Bloom | Spice Blow | Tap. Placed at the centre screen aim point, ray capped at 22 m, fallback 13 m ahead. | One tube strand, 34 columns, column height 5.6 m, girth 0.66 m, random lean and sway. | Column 1.75 s, fallout curtain 3.4 s after that. Burst fires at 0.10 s. | One crater brush plus four outer ring brushes at burst. Camera trauma 0.28. | 430 thrown at burst, then a fallout curtain at up to 360 per second. | Two lights: crater radius 11 m intensity 22 times envelope, head radius 7.5 m intensity 9 times envelope. |
| 4 | Crystallise | Spice Shards | Tap. Same aim rule as key 3. | Crystal pool geometry, 34 prisms per cast on a golden angle spiral, centre height near 1.75 m times random scale. | Planting takes 0.85 s. Prisms stand 34 s plus up to 8 s random, then shrink over 6 s in `crystals.js`. Spell object goes inactive at plant time plus 1.6 s. | Glaze brush lands at trigger, before prisms rise, plus three satellite brushes and small brushes under alternate prisms. | Frost spray at 60 per second during planting plus 0.4 s. | One light, radius 7.5 m, bright while forming, then a low ember while the spell object stays active. |
| 5 | Vortex | Dust Devil | Tap. Centred on the player and follows the player. Camera trauma 0.10. | Three tube strands as helices, 64 columns each, top 4.8 m, 1.35 turns, tube radius near 0.125 m. | Ramp 0.55 s, hold 3.0 s, fade 1.1 s. Spin keeps turning through the fade. | Strip ring grows from 0.9 m to 3.1 m while holding, then retreats and returns material while fading. Nine rotating brushes at 45 Hz. | Grains emitted along the helices at up to 2600 per second, capped at 260 per frame, short life, tangential velocity. | One light at player height plus 1.3 m, radius 9 m, intensity 9 times envelope. |

Name logic, one line each: Crescent Surge keeps the crescent shape and the outward run. Spice Lash keeps the held stream and the throw. Spice Blow matches a targeted eruption with a crater. Spice Shards matches grown prisms. Dust Devil matches a rotating column around the player.

## Shared systems map

`spellSystem.js` owns dispatch and frame order. Lines 68 to 95 build the light pool, water body, crystal field, shared context, and the five spells in key order. Lines 156 to 193 run one frame: clear lights, dispatch input, update all five spells, ease the casting stance, push lights to outside materials, then upload water and crystals. Lines 195 to 202 poll the held key 2 cast and fire pressed keys. Lines 212 to 260 hold the per key cast rules in the table above. Lines 262 to 276 hold and release key 2 and cancel all spells. Lines 278 to 328 expose active count, crystal prepass registration, triangle count, warm up, and dispose. Order matters for brushes reaching terrain simulation in the same frame, so step 3d keeps every line of dispatch and update order frozen.

`bending.js` holds shared motion maths: clamp and smoothstep helpers at lines 11 to 43, parallel transport frame rotation at lines 45 to 98, ground ray march and bisection at lines 100 to 141, and aim point fallback at lines 143 to 168. Zero colour constants live here. Frozen in step 3d.

`waterBody.js` is the shared renderer for spells 1, 2, 3, and 5. Lines 39 to 89 set the pool shape: 8 strands, 64 spine samples per strand, 176 lattice columns, 24 ring vertices, tube profile 0, sheet profile 1. Lines 100 to 172 build one mesh and one material named `spellWater`, alpha blended, depth write off, rendering group 2. Lines 176 to 252 cover strand acquire, release, clear, per strand params, and spine column writes. Per strand params are profile, milkiness, alpha, and live column count. Lines 261 to 310 upload the strand texture and push sun, shadow, fog, glint, `waterDepthTint`, and spell light uniforms. Lines 312 to 378 cover live count, triangles, warm up with one tube strand and one sheet strand left standing through warm up frames, finish warm up, and dispose. Lines 386 to 423 build the static lattice. Strand use at full overlap: Sweep 1, Spice Lash 1, Spice Blow 1, Dust Devil 3, total 6 of 8.

`crystals.js` is the shared renderer for spell 4. Lines 32 to 40 set pool size 96, 13 vertices per prism, 6 ring vertices, 2 shadow cascades. Lines 51 to 95 build the data texture, CPU lifetime arrays, mesh, material, and shadow caster registration. Lines 97 to 179 build the beauty material named `iceCrystal`, depth materials, and the prepass material with specular mask 1.0. Lines 191 to 219 plant one prism into the pool, dropping the new prism when the pool is full. Lines 226 to 300 age growth, stand, and shrink, upload the texture, and push uniforms. Lines 302 to 392 cover triangles, warm up, finish warm up, dispose, and the static prism lattice. Two full formations fit in the pool, with room to spare.

`spellLights.js` holds a fixed pool of 4 lights. Lines 17 to 26 set the pool size and the three uniform names. Lines 28 to 87 clear the pool each frame, accept light declarations with position, radius, RGB, and intensity, drop declarations past the pool size, and push both arrays plus count into a material. The RGB values arrive from each spell file, so recolouring lights means editing the five declaration sites listed in the diff. The pool code itself stays frozen.

Water shaders: `water.vertex.wgsl` places lattice vertices from the strand texture, differences normals out of `waterPoint`, orients tube normals outward, and emits world position, normal, section and spine parameters, radius, foam, milkiness, alpha, and view distance. `lib/water.wgsl` holds texel fetch, Catmull-Rom row and spine interpolation, analytic spine tangent, relief noise for tube and sheet, and `waterPoint` for both profiles. Zero colour constants live in the vertex shader or the lib. `water.fragment.wgsl` holds all water colour: absorption at line 106, path length and transmission at lines 179 to 183, refraction with dispersion at lines 190 to 208, internal scatter tint at line 226, slush albedo at line 243, foam albedo at line 262, Fresnel reflection at lines 288 to 301, glints at lines 306 to 313, spell light surface albedo at line 320, and opacity at lines 345 to 348. Fresnel base 0.02 is neutral and stays. Sky reflection samples the sky LUT, so step 2 desert sky colours flow into spell bodies with zero extra work here.

Crystal shaders: `lib/crystal.wgsl` builds one six sided tapered prism with apex, seed broken hexagon, height leading growth, and world placement from the data texture. `crystal.vertex.wgsl` emits world position, base, height fraction, seed, growth, and view distance, with flat facet normals left to fragment derivatives. `crystalDepth.vertex.wgsl` and `crystalPrepass.vertex.wgsl` reuse the same placement for shadow and prepass. Zero colour constants live in those four files. `crystal.fragment.wgsl` holds all crystal colour: absorption at line 90, frost gradient at lines 121 to 125, path and transmission at lines 132 to 136, refraction at lines 142 to 155, internal transport tint at line 164, frosted skin albedo at line 175, surface Fresnel at lines 184 to 195, glints at lines 197 to 203, spell light surface albedo at line 207, and opacity at lines 233 to 236. Fresnel base 0.021 is neutral and stays.

`lib/spellLights.wgsl` holds attenuation plus three lighting responses for terrain, hard surfaces, and particles. Zero colour constants live there. Colour arrives through the light pool. Frozen in step 3d.

`registry.js` lines 23 to 25, 55 to 59, 67, 80 to 82, 117 to 121, and 131 register the include names `snowSpellLights`, `snowWater`, `snowCrystal` and shader names `water`, `crystal`, `crystalDepth`, `crystalPrepass`. Step 3d keeps every registry name, file name, class name, uniform name, and material name frozen. Renaming internals buys zero player visible gain and adds import and shader store risk to a colour step.

## Where the names actually live today

Checked across the tree: spell display names appear in code comments and `README.md` lines 149 to 163. The HUD in `index.html` shows one hint line with movement and settings keys. The overlay shows settings labels from `src/core/settings.js`, including group `Spells` and labels `Spell light`, `Spell spray`, and `Water depth` at lines 175 to 180. Zero spell names reach the player screen today.

Consequence for step 3d: the rename half lands as comment text in owned files plus the name table above for Employee 22 to use in step 3a HUD text. The screenshot gate proves the recolour half. If step 3a adds a spell list to the HUD, it should read the five proposed names from this report and keep key numbers 1 to 5 beside them.

Two name traps, recorded so the diff stays clean. First, settings keys `bloom` and `bloomStrength` at `src/core/settings.js` lines 88 and 98 belong to post processing. Labels `Bloom` and `Bloom amt` at lines 189 and 195 stay untouched. Second, `README.md` describes the original Snow Flow spells and carries the credit. Step 3d leaves README text alone. A later docs step can add the SANDWORM names beside the original description.

## Colour inventory, complete for owned files

Every colour bearing constant in `src/spells/` and the water and crystal fragment shaders, with the proposed value. Light intensities, radii, alpha values, foam values, brush values, and timings stay at original values in every row.

| Site | Current | Proposed | Role |
|---|---|---|---|
| `sweep.js:184` milkiness | 0.48 | 0.60 | Sheet body opacity mix toward sand albedo. |
| `sweep.js:190` light RGB | 0.42, 0.74, 1.0 | 1.0, 0.62, 0.28 | Crest light. |
| `ribbon.js:622` milkiness | 0.14 | 0.34 | Stream opacity mix toward sand albedo. Clearest body today, so it needs the largest lift to read as sand and spice. |
| `bloom.js:179` milkiness | 0.42 | 0.54 | Column opacity mix toward sand albedo. |
| `bloom.js:187` light RGB | 0.44, 0.78, 1.0 | 1.0, 0.55, 0.20 | Crater light, deepest spice orange. |
| `bloom.js:191` light RGB | 0.55, 0.82, 1.0 | 1.0, 0.72, 0.38 | Column head light, paler than crater light, matching the original relationship. |
| `crystallize.js:97` light RGB | 0.52, 0.80, 1.0 | 1.0, 0.64, 0.26 | Formation light. |
| `vortex.js:105` light RGB | 0.46, 0.74, 1.0 | 1.0, 0.66, 0.32 | Column light. |
| `vortex.js:191` milkiness | 0.88 | 0.88, unchanged | Already near opaque lifted material. |
| `water.fragment.wgsl:106` absorption | 3.40, 0.72, 0.34 | 0.34, 0.85, 2.60 | Channel order flips: blue absorbs fastest, red slowest, so thick bodies go amber and burnt orange. |
| `water.fragment.wgsl:226` scatter tint | 0.40, 0.80, 1.0 to 0.72, 0.94, 1.0 | 1.0, 0.62, 0.28 to 1.0, 0.85, 0.58 | Internal scatter, deep spice to pale sand. |
| `water.fragment.wgsl:243` slush albedo | 0.86, 0.90, 0.96 | 0.78, 0.55, 0.30 | Opaque body fraction. Brighter and warmer than terrain sand needs to be, so spells separate from the ground after step 2. |
| `water.fragment.wgsl:262` foam albedo | 0.93, 0.955, 0.99 | 0.96, 0.80, 0.55 | Crest and tearing edge fraction, palest sand in the palette. |
| `water.fragment.wgsl:320` light surface albedo | 0.35, 0.62, 0.78 to 0.9 grey | 0.85, 0.50, 0.22 to 0.92, 0.74, 0.48 | How spell bodies answer spell lights, clear end to milky end. |
| `crystal.fragment.wgsl:90` absorption | 2.35, 0.60, 0.24 | 0.28, 0.75, 2.20 | Amber crystal: blue absorbs fastest, red slowest. |
| `crystal.fragment.wgsl:164` deep tint | 0.42, 0.74, 1.0 to 0.86, 0.95, 1.0 | 1.0, 0.58, 0.20 to 1.0, 0.84, 0.52 | Internal transport and sky fill tint. |
| `crystal.fragment.wgsl:175` frost albedo | 0.88, 0.915, 0.965 | 0.80, 0.60, 0.36 | Sandy base skin where prisms leave the ground. |
| `crystal.fragment.wgsl:207` light surface albedo | 0.3, 0.6, 0.85 to 0.88 grey | 0.90, 0.52, 0.20 to 0.88, 0.68, 0.42 | How prisms answer spell lights, clear end to sandy base end. |

Milkiness rows are the only non RGB changes in the diff. Milkiness is the per spell dial between clear body and opaque material, so it is colour bearing in the same sense as step 2 colour bearing settings. Values move by 0.12 to 0.20, alpha arguments stay frozen, and these three numbers are the first revert knob if the gate screenshot reads muddy.

Settings value `waterDepthTint` stays at default 1.0. It scales absorption path length, and the new absorption coefficients were chosen around the original path lengths. Label text `Water depth` belongs to Employee 3 and Employee 22 territory. Suggested label for their step: `Spice depth`, key unchanged.

## Exact step 3d diff, as text

Rename substitutions first. Each row gives file, line, old token, new token. Apply token for token, keeping the rest of each line byte identical. Internal class names, file names, and identifiers stay as they are.

| File and line | Old token | New token |
|---|---|---|
| `src/spells/sweep.js:2` | Sweep | Crescent Surge |
| `src/spells/ribbon.js:2` | Ribbon | Spice Lash |
| `src/spells/bloom.js:2` | Bloom | Spice Blow |
| `src/spells/bloom.js:70` | Blooms | Spice Blows |
| `src/spells/crystallize.js:2` | Crystallise | Spice Shards |
| `src/spells/crystallize.js:16` | Crystallise | Spice Shards |
| `src/spells/vortex.js:2` | Vortex | Dust Devil |
| `src/spells/spellSystem.js:116` | Ribbon | Spice Lash |
| `src/spells/spellSystem.js:196` | Ribbon | Spice Lash |
| `src/spells/spellSystem.js:240` | Bloom | Spice Blow |
| `src/spells/waterBody.js:46` | Vortex | Dust Devil |
| `src/spells/ribbon.js:480` | Bloom | Spice Blow |
| `src/spells/crystals.js:2` | Crystallise | Spice Shards |
| `src/spells/crystals.js:160` | Crystallise | Spice Shards |
| `src/shaders/crystal.vertex.wgsl:1` | Crystallise | Spice Shards |
| `src/shaders/crystal.fragment.wgsl:2` | Crystallise | Spice Shards |
| `src/shaders/crystalPrepass.vertex.wgsl:7` | Crystallise | Spice Shards |
| `src/shaders/water.fragment.wgsl:316` | Bloom's | Spice Blow's |

Recolour diff second, unified format, changed lines only with file and line anchors in the hunk headers.

```diff
--- a/src/spells/sweep.js
+++ b/src/spells/sweep.js
@@ line 184 @@
-        water.setParams(s, PROFILE_SHEET, 0.48, clamp01(env * 1.4), COLS);
+        water.setParams(s, PROFILE_SHEET, 0.60, clamp01(env * 1.4), COLS);
@@ line 190 @@
-            9.5, 0.42, 0.74, 1.0, 13.0 * env
+            9.5, 1.0, 0.62, 0.28, 13.0 * env
--- a/src/spells/ribbon.js
+++ b/src/spells/ribbon.js
@@ line 622 @@
-        water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);
+        water.setParams(s, PROFILE_TUBE, 0.34, clamp01(this.blend * 1.3), n);
--- a/src/spells/bloom.js
+++ b/src/spells/bloom.js
@@ line 179 @@
-        water.setParams(s, PROFILE_TUBE, 0.42, clamp01(env * 1.5), COLS);
+        water.setParams(s, PROFILE_TUBE, 0.54, clamp01(env * 1.5), COLS);
@@ line 187 @@
-            11.0, 0.44, 0.78, 1.0, 22.0 * env
+            11.0, 1.0, 0.55, 0.20, 22.0 * env
@@ line 191 @@
-            7.5, 0.55, 0.82, 1.0, 9.0 * env
+            7.5, 1.0, 0.72, 0.38, 9.0 * env
--- a/src/spells/crystallize.js
+++ b/src/spells/crystallize.js
@@ line 97 @@
-        ctx.lights.add(this.x, this.y + 0.55, this.z, 7.5, 0.52, 0.80, 1.0, k * (1 + ember));
+        ctx.lights.add(this.x, this.y + 0.55, this.z, 7.5, 1.0, 0.64, 0.26, k * (1 + ember));
--- a/src/spells/vortex.js
+++ b/src/spells/vortex.js
@@ line 105 @@
-            9.0, 0.46, 0.74, 1.0, 9.0 * env
+            9.0, 1.0, 0.66, 0.32, 9.0 * env
--- a/src/shaders/water.fragment.wgsl
+++ b/src/shaders/water.fragment.wgsl
@@ line 106 @@
-const WATER_ABSORB: vec3f = vec3f(3.40, 0.72, 0.34);
+const WATER_ABSORB: vec3f = vec3f(0.34, 0.85, 2.60);
@@ line 226 @@
-    let scatterTint = mix(vec3f(0.40, 0.80, 1.0), vec3f(0.72, 0.94, 1.0), exp(-path * 1.6));
+    let scatterTint = mix(vec3f(1.0, 0.62, 0.28), vec3f(1.0, 0.85, 0.58), exp(-path * 1.6));
@@ line 243 @@
-        let slushAlbedo = vec3f(0.86, 0.90, 0.96);
+        let slushAlbedo = vec3f(0.78, 0.55, 0.30);
@@ line 262 @@
-        let foamAlbedo = vec3f(0.93, 0.955, 0.99);
+        let foamAlbedo = vec3f(0.96, 0.80, 0.55);
@@ line 320 @@
-            world, N, V, mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), input.vMilk),
+            world, N, V, mix(vec3f(0.85, 0.50, 0.22), vec3f(0.92, 0.74, 0.48), input.vMilk),
--- a/src/shaders/crystal.fragment.wgsl
+++ b/src/shaders/crystal.fragment.wgsl
@@ line 90 @@
-const ICE_ABSORB: vec3f = vec3f(2.35, 0.60, 0.24);
+const ICE_ABSORB: vec3f = vec3f(0.28, 0.75, 2.20);
@@ line 164 @@
-    let deepTint = mix(vec3f(0.42, 0.74, 1.0), vec3f(0.86, 0.95, 1.0), exp(-path * 2.5));
+    let deepTint = mix(vec3f(1.0, 0.58, 0.20), vec3f(1.0, 0.84, 0.52), exp(-path * 2.5));
@@ line 175 @@
-        let fa = vec3f(0.88, 0.915, 0.965);
+        let fa = vec3f(0.80, 0.60, 0.36);
@@ line 207 @@
-            world, N, V, mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost),
+            world, N, V, mix(vec3f(0.90, 0.52, 0.20), vec3f(0.88, 0.68, 0.42), frost),
```

Total step 3d change size: 18 comment token substitutions, 17 changed code lines across 7 files. Zero structural change, zero timing change, zero geometry change, zero brush value change.

Comment wording inside the two fragment shaders still describes blue water and ice in prose. Step 3d leaves that prose alone to keep the diff small. A later comment pass can update the prose once the palette survives a screenshot.

## Boundaries and dependencies

Spray particle colour lives in `src/shaders/spray.fragment.wgsl` line 111, albedo 0.92, 0.94, 0.98, owned by Employee 20 for the same step 3d gate. Land Employee 20 and Employee 21 diffs in the same step 3d commit, or the gate screenshot will show amber spell bodies throwing pale blue spray.

Ground marks keep their brush values. Channel, berm, packing, and glaze channel values in all five spells stay frozen. How packed and glazed ground shades belongs to terrain palette work in step 2 and Employee 9 and Employee 10 territory. Spell 4 glaze patch colour especially needs a look in the gate screenshot, since a reflective slick can still read as ice after the prisms turn amber.

Sky reflection and refraction sample the sky LUT. After step 2, spell bodies will reflect desert sky at grazing angles with zero change here. The gate screenshot should check grazing edges for leftover blue. Any blue there points at sky palette values, owned by Employee 12.

HUD spell names belong to Employee 22 in step 3a. Settings labels belong to Employee 3 and Employee 22. Input comment naming Ribbon at `src/core/input.js` line 26 belongs to Employee 4 label work. Post bloom names stay untouched everywhere.

## Gate checklist for the step 3d screenshot

Cast each spell once in Anthony Chrome on the step 2 desert palette, same camera framing where possible.

1. Key 1: crescent reads amber with pale crest, channel and berms visible behind it, warm light pool on the ground.
2. Key 2 hold, then release: stream reads as sand and spice in the air, figure eight still legible, throw and splash still land cleanly, ground score lines visible.
3. Key 3 aimed at open ground: column and crater read burnt orange, fallout curtain catches warm light, crater rim separates from terrain.
4. Key 4 aimed at open ground: prisms read amber crystal with sandy bases, formation separates from terrain, glaze patch checked for ice blue leftovers.
5. Key 5: helices and grains read as lifted sand around the player, stripped ring and returned ring both visible across the fade.
6. Spray colour matches spell bodies in every shot. Pale blue spray means Employee 20 diff is missing from the commit.
7. Zero blue remains in spell bodies, lights, or ground light pools. Sky reflection at grazing angles may carry sky colour from step 2.

Fail handling per `COMPANY.md`: revert to last green commit and redo smaller. First smaller redo keeps RGB rows and drops the three milkiness rows. Second smaller redo splits water fragment rows and crystal fragment rows into two commits with a screenshot each.
