# r7-029 Step 6 spells cross-check against r6 notes

Role: cross-checker. Source files edited by this note: none.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md. Gate state at read time:
Step 2b plus Step 3 passed in Anthony Chrome. Step 4a stillsuit palette
pushing, commit c0f3038 per PROGRESS.md. Step 5 wake recolour pushing.
Step 6 values were already landing in the working tree during this read,
so the table below records the live diff against HEAD plus the one label
addition still missing.

Verdict: ship the live Step 6 diff as one commit after Step 4a and Step 5
gates pass, plus five header comment swaps. Hold every milkiness value at
its original number for this gate. Labels and numeric literals only.
Zero new identifiers. Zero logic change.

## Teach-back: original code

- spellSystem.js lines 89 to 95 build five spells in key order: Sweep,
  Ribbon, Bloom, Crystallize, Vortex. Update order each frame: clear the
  light pool, dispatch keys, update spells in key order, push lights to
  outside materials, upload strand and crystal data last. Brushes land
  before terrain simulation, so frame order stays frozen.
- Key 1 Sweep: tap, one sheet strand, 48 columns, plough brushes, crest
  spray, one crest light. Key 2 Ribbon: hold and release, one tube strand
  from tip history, zero lights by design (ribbon.js lines 625 to 632).
  Key 3 Bloom: tap at aim point, tube column, crater brushes, fallout
  curtain, two lights. Key 4 Crystallise: tap at aim point, 34 prisms
  from a 96 prism pool in crystals.js, glaze brush, one light. Key 5
  Vortex: tap centred on the player, three helix tube strands, strip and
  return ring brushes, one light.
- Spells 1, 2, 3, 5 share waterBody.js: one mesh, one custom WGSL
  material, 8 strands, 64 spine samples each. Full overlap uses 6 strands.
  Spell 4 uses crystals.js with its own crystal material. The light pool
  holds 4 slots. Full overlap declares 5 lights, Vortex declares last and
  loses its light first. Step 6 adds zero lights and zero strands.
- Colour lives in few places. water.fragment.wgsl colours spells 1, 2, 3,
  5: WATER_ABSORB line 106, scatterTint line 226, slushAlbedo line 243,
  foamAlbedo line 262, spell light albedo line 320. crystal.fragment.wgsl
  colours spell 4: ICE_ABSORB line 90, deepTint line 164, fa line 175,
  spell light albedo line 207. JS holds five light RGB triples and the
  milkiness values sweep 0.48, ribbon 0.14, bloom 0.42, vortex 0.88.
  lib/water.wgsl and lib/crystal.wgsl hold geometry only, zero colour
  constants. lib/spellLights.wgsl holds attenuation and response, zero
  colour constants, and terrain includes it too, so it stays byte
  identical.
- Absorption does the heavy lifting: transmit equals exp(-ABSORB * path).
  Path grows with radius and grazing view (water line 179, crystal line
  132), so thick parts carry deep colour and thin edges stay pale.
  Original water absorbs red first at (3.40, 0.72, 0.34) and reads teal.
  Spice values absorb blue first and read amber through the same maths.
- Player facing names reach the screen in zero places in the original.
  Names live in header comments and README. Settings lines 175 to 180
  show group Spells with labels Spells, Spell light, Spell spray, Water
  depth. Post rows bloom and bloomStrength at settings lines 88 and 98
  belong to post processing and stay untouched, labels included.
- warmUp: main.js line 181 awaits spells.warmUp behind the loading
  screen. spellSystem.js lines 311 to 313 await water.warmUp and
  crystals.warmUp. waterBody.js line 362 and crystals.js lines 322 to 327
  call whenReady on every spell material. finishWarmUp clears the warm
  geometry after warm frames.

## Cross-check: where the ten r6 notes split

Notes checked: r6-a-04, r6-b-04, r6-c-04, r6-d-04, r6-e-04, r6-f-04,
r6-g-04, r6-orig-04, r6-orig-14, r6-orig-24. All ten agree on the shape:
labels plus numeric literals, frozen identifiers, frozen radii,
intensities, alpha, timings, brushes, Ribbon keeps zero lights, spray
and glaze and sky reflection are the leftover blue suspects.

Three splits matter:

1. Names. Seven notes use Crescent Surge, Spice Lash, Spice Blow, Spice
   Shards, Dust Devil. Three notes (b, e, g) use Sand Sweep, Spice
   Ribbon, Spice Bloom, Spice Shards, Sand Vortex. The Step 6 brief fixes
   the first set. The live hint line already carries its short forms:
   1 surge, 2 lash, 3 blow, 4 shards, 5 devil. Header comments still
   carry the old names, hence the five swaps proposed below.
2. Palette strength. Mild set (a, c, orig-24): WATER_ABSORB
   (0.34, 0.85, 2.60), scatter green 0.62 to 0.85, milkiness lifts of
   0.12 to 0.20. Strong set (b, d, e, g, orig-14): WATER_ABSORB
   (0.30, 1.05, 3.30), scatter green 0.34 to 0.70, deeper light RGB.
   Mirror set (f) and middle set (orig-04) sit between. The live diff
   carries the strong shader and light rows with milkiness held at
   original values, which matches orig-14 exactly. That pairing is the
   safest first gate: strong hue separation, lowest added brightness.
   Adding the b/e/g milkiness lifts (sweep 0.48 to 0.80, ribbon 0.14 to
   0.52) in the same commit would raise the scatter factor
   (0.55 + 1.3 * milk) by 35 percent on sweep and 67 percent on ribbon,
   on top of the hue shift into the sun red channel. Keep milkiness as
   the first follow-up dial if bodies read glassy or dark in shots.
3. Spray row. Six notes put spray.fragment.wgsl line 111 in the Step 6
   commit with values near (0.94, 0.72, 0.42) to (0.96, 0.80, 0.55).
   Step 5 already landed spray albedo (0.70, 0.49, 0.29) in the working
   tree, darker and browner than every r6 proposal. Step 6 must leave
   that line alone. The gate instead checks spray against the brighter
   foam albedo (1.0, 0.66, 0.28): grains reading as dark dirt beside a
   bright crest send one spray literal back to the Step 5 owner.

## Exact diff table

Live in the working tree at read time, old value to new value. Radius,
intensity, alpha, timing, brush and count values stay frozen on every
line. Settings keys showSpells, spellLight, spellSpray, waterDepthTint
stay byte identical.

| File, line | Old | New |
|---|---|---|
| index.html:178 hint | click to look, wasd to move, f1 for settings | click to look, wasd to move, 1 surge, 2 lash, 3 blow, 4 shards, 5 devil, f1 settings |
| settings.js:175 group | Spells | Abilities |
| settings.js:177 label | Spells | Abilities |
| settings.js:178 label | Spell light | Ability light |
| settings.js:179 label | Spell spray | Ability spray |
| settings.js:180 label | Water depth | Spice depth |
| sweep.js:190 light RGB | 9.5, 0.42, 0.74, 1.0, 13.0 env | 9.5, 1.0, 0.55, 0.22, 13.0 env |
| bloom.js:187 light RGB | 11.0, 0.44, 0.78, 1.0, 22.0 env | 11.0, 1.0, 0.42, 0.10, 22.0 env |
| bloom.js:191 light RGB | 7.5, 0.55, 0.82, 1.0, 9.0 env | 7.5, 1.0, 0.58, 0.18, 9.0 env |
| crystallize.js:97 light RGB | 7.5, 0.52, 0.80, 1.0 | 7.5, 1.0, 0.50, 0.12 |
| vortex.js:105 light RGB | 9.0, 0.46, 0.74, 1.0, 9.0 env | 9.0, 1.0, 0.55, 0.16, 9.0 env |
| water.fragment.wgsl:106 WATER_ABSORB | vec3f(3.40, 0.72, 0.34) | vec3f(0.30, 1.05, 3.30) |
| water.fragment.wgsl:226 scatterTint | vec3f(0.40, 0.80, 1.0) to vec3f(0.72, 0.94, 1.0) | vec3f(1.0, 0.34, 0.05) to vec3f(1.0, 0.70, 0.32) |
| water.fragment.wgsl:243 slushAlbedo | vec3f(0.86, 0.90, 0.96) | vec3f(0.80, 0.53, 0.26) |
| water.fragment.wgsl:262 foamAlbedo | vec3f(0.93, 0.955, 0.99) | vec3f(1.0, 0.66, 0.28) |
| water.fragment.wgsl:320 light albedo | mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), vMilk) | mix(vec3f(0.88, 0.40, 0.10), vec3f(0.94, 0.68, 0.40), vMilk) |
| crystal.fragment.wgsl:90 ICE_ABSORB | vec3f(2.35, 0.60, 0.24) | vec3f(0.18, 0.85, 3.10) |
| crystal.fragment.wgsl:164 deepTint | vec3f(0.42, 0.74, 1.0) to vec3f(0.86, 0.95, 1.0) | vec3f(1.0, 0.36, 0.05) to vec3f(1.0, 0.72, 0.28) |
| crystal.fragment.wgsl:175 fa | vec3f(0.88, 0.915, 0.965) | vec3f(0.82, 0.57, 0.30) |
| crystal.fragment.wgsl:207 light albedo | mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost) | mix(vec3f(0.92, 0.44, 0.10), vec3f(0.88, 0.62, 0.36), frost) |

Total live: 20 lines across 8 files. Milkiness rows held: sweep 0.48,
ribbon 0.14, bloom 0.42, vortex 0.88, all original.

Proposed addition, comment text only, rest of line byte identical:
sweep.js:2 Sweep to Crescent Surge. ribbon.js:2 Ribbon to Spice Lash.
bloom.js:2 Bloom to Spice Blow. crystallize.js:2 Crystallise to Spice
Shards. vortex.js:2 Vortex to Dust Devil. Class names, file names,
uniform names, material names, registry names stay frozen.

## Amber clipping risk at frozen exposure

Sun azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105, contrast
1.14 all stay frozen. The hue shift moves spell energy into the sun red
channel, the strongest channel in the beam. sky.js sunScale equals
4.2 * 5.5, and air mass at 13 degrees leaves transmittance near
(0.73, 0.56, 0.28), so sunRadiance sits near (16.9, 12.9, 6.5) linear.
Old blue scatter peaked in the 6.5 channel. New amber scatter peaks in
the 16.9 channel with tint red pinned at 1.0 in both mix endpoints.
Peak red scatter before other terms, exposed units at 0.105:

- Crescent Surge, milk 0.48: factor 1.174, red near 0.66 exposed.
- Spice Lash, milk 0.14: factor 0.732, red near 0.41 exposed. Safe.
- Spice Blow, milk 0.42: factor 1.096, red near 0.62 exposed.
- Dust Devil, milk 0.88: factor 1.694, red near 0.96 exposed.
- Spice Shards through-scatter, gain 1.6 at crystal line 165: red near
  0.90 exposed.

Behind-body refraction, slush, foam, sky reflection, glints and spell
light add on top. Contrast 1.14 about 0.18 lifts 0.96 to near 1.09
before AgX, and the bloom knee sits at 1.0 exposed. Expect backlit Dust
Devil helices and Spice Shards cores to bloom and roll toward pale gold
at the centre. That passes while edges keep an amber gradient and the
silhouette stays readable. A whole body flattened to white or flat
yellow fails. Spice Blow crater light intensity 22.0 with red 1.0 over
warm sand albedo can clip the pool centre the same way, since the old
blue pool landed on low blue albedo and the new red pool lands on high
red albedo. Gate shots check pool centre detail.

First tuning lever on a clipping fail: scatterTint and deepTint red
endpoints 1.0 to 0.85, one literal family per retry, screenshot each.
First lever on a saturation fail: WATER_ABSORB green 1.05 toward 0.85.
Milkiness lifts stay parked until one of those shots exists.

## Risks

- NaN dt: this diff touches zero dt code, zero division, zero damp calls.
  SNOWFLOW_NOTES root cause 1 stands: dt 0 fed the controller, NaN rode
  camera roll, canvas went black with live HUD. The NaN guard commit
  4ebf2bc already landed. Gate casts run through the real click start,
  since shot mode hid that bug once. A black frame with live HUD points
  at dt and camera first, spell colours second.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. This diff adds zero WGSL
  identifiers. Live grep finds pass, sample, filter, move inside comment
  prose only in the spell shaders and libs, which compiles fine. New
  display names live in HTML text, JS strings and JS comments, clear of
  WGSL. Names WATER_ABSORB, ICE_ABSORB, scatterTint, slushAlbedo,
  foamAlbedo, deepTint, fa stay spelled as they are, so uniform lists
  and onApply setters keep matching.
- warmUp: both fragment shaders recompile behind the loading screen
  through the existing whenReady gates. A mistyped literal surfaces as
  stuck loading or warmUp rejection before play. Build success proves
  bundling only. Casts stay out of the warm-up window, since a cast can
  overwrite synthetic strand 0. First cast of each key runs smooth or
  warmUp coverage broke.
- Stock materials: grep finds zero StandardMaterial in src/spells and in
  both fragment shaders. This diff adds zero materials. The scene holds
  zero stock lights, so any future label prop or marker uses custom WGSL
  with a whenReady gate, per SNOWFLOW_NOTES root cause 3.
- Light pool cap: 5 declarations against 4 slots at full overlap, Dust
  Devil loses its light last. Known, accepted, unchanged. The overlap
  gate shot confirms the loss stays local.
- Leftover blue: terrain glaze channel under Spice Shards renders through
  the terrain shader, outside this diff. Grazing Fresnel reflection reads
  the Step 2b desert sky LUT. Blue in either place routes to its owner
  step with a named file, ahead of any spell literal change.
- Shared include blast radius: lib/spellLights.wgsl feeds terrain.
  Includes, uniforms, varyings and samplers stay byte identical here.

## Screenshot gate criteria

Player POV in Anthony Chrome, Step 2b desert palette live, Step 4a and
Step 5 gates passed first. Fresh load, click start, one shot per key
plus overlap, settings and idle shots. Sun behind the body for one set,
sun behind the camera for a second set on keys 1, 4, 5.

1. Loading completes, scene lit, character and dunes match the Step 2b
   plus Step 3 green shot. Hint line fully visible with all five short
   names, zero clipping at gate width.
2. Key 1 Crescent Surge: amber crescent, pale crest, channel and berms
   visible, warm light pool with centre detail held.
3. Key 2 Spice Lash hold then release: spice stream in air, figure eight
   legible, throw and splash land clean, score lines visible, zero light
   pool under it.
4. Key 3 Spice Blow on open ground: burnt orange column and crater, warm
   fallout curtain, rim separates from terrain, pool centre holds detail.
5. Key 4 Spice Shards on open ground: amber prisms, pale tips, sandy
   bases, glaze patch checked for ice blue, backlit core keeps gradient.
6. Key 5 Dust Devil: lifted sand helices and grains round the player,
   strip ring and return ring visible across the fade, backlit core
   keeps gradient.
7. Spray grains match body warmth in every shot. Dark dirt grains beside
   bright foam send the spray literal to the Step 5 owner.
8. Zero blue in bodies, lights and ground pools. Sky colour at grazing
   rims gets judged against the Step 2b sky.
9. Overlap cast of all five: frame stays readable, Dust Devil light loss
   is the only expected casualty, first cast of each key hitch free.
10. F1 panel shows Abilities group with Ability light, Ability spray,
    Spice depth. Post Bloom and Bloom amt labels unchanged. Console
    shows zero shader errors and zero warmUp rejection.

Fail handling: revert Step 6 alone, redo smaller. First redo drops the
strong scatter and deep tint rows toward the mild set values. Second
redo splits water rows and crystal rows into two commits, one screenshot
each. Clipping and saturation levers above apply one literal at a time.

## Revert point

Last green before Step 6: the Step 5 gate passed commit, recorded by
hash in the Step 6 commit message at push time. Known chain at read
time: Step 2b plus Step 3 gate passed, Step 4a commit c0f3038, Step 5
pushing. r6 revert hashes such as 538e17a are stale and superseded.
Local HEAD is the Init commit with all steps in the working tree, so
revert scope is the 20 table lines plus the 5 header swaps, file by
file, ahead of any whole tree revert. Step 6 lands as its own commit and
push, staged spell, shader, settings and hint files only.
