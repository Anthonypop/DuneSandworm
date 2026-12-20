# R7-030 Step 6 spells, plain words for Anthony

Verdict: ready to land as one small commit after the Step 4a and Step 5 gates.
Scope: five display names plus colour numbers. Zero new identifiers.
Zero logic change. Zero timing change. Zero geometry change.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r4-21-spells.md,
r5-14-abilities1.md, r5-15-abilities2.md, r5x-b07-spells-shader.md,
spellSystem.js, waterBody.js, water.fragment.wgsl, crystal.fragment.wgsl,
and the colour lines in sweep.js, ribbon.js, bloom.js, crystallize.js, vortex.js.
Source files edited by this note: none.

## Teach-back: what the original code does

Think of it as one shared paint pot with five brushes.

Keys 1, 2, 3 and 5 all draw into one shared body in waterBody.js.
That body holds 8 strands. A strand is one rope or one sheet in the air.
Each spell writes the spine of its rope every frame, then sets three dials:
shape (tube or sheet), milkiness, and fade.
Milkiness means how much opaque stuff sits inside the clear body.
Low milkiness looks like clear glass. High milkiness looks like solid slush.
Key 5 runs at 0.88, so it already looks like lifted solid material.
Key 2 runs at 0.14, so it looks like clear water today.

Key 4 uses a separate pot in crystals.js: a pool of 96 hard prisms.
It plants 34 prisms per cast and they stand for about 34 seconds.

Colour comes from four places, and Step 6 must touch all four:

1. Absorption. Light travels through the body and some colours die on the way.
   The shader line is transmit = exp(-ABSORB * path).
   Thick parts lose more colour than thin parts, for free.
   Original water absorbs red first, vec3f(3.40, 0.72, 0.34), so blue survives
   and the body reads teal. Flip the order and blue dies first, red survives,
   and the same body reads amber. This one line does most of the work.
2. Opaque layers. Slush, foam and frost sit inside the body with their own
   pale blue-white colours. Key 5 is mostly slush layer, so flipping
   absorption alone leaves a blue-white Dust Devil.
3. Scatter tint. Sunlight bouncing inside the body glows through it.
   That glow has its own blue tint today.
4. Spell lights. Four pooled lights paint the ground, the spray and the
   spell bodies. Each spell declares its light colour in its own JS file.
   Key 2 declares no light, by design, and Step 6 keeps it that way.
   The pool holds 4 lights and a full overlap declares 5, so the last
   spell in update order, Dust Devil, loses its light in that rare frame.
   That behaviour exists today and Step 6 leaves it alone.

The five spells in plain words:

| Key | Old name | New name | What you see |
|---|---|---|---|
| 1 | Sweep | Crescent Surge | A crescent sheet runs along the ground and ploughs a channel. |
| 2 | Ribbon | Spice Lash | Hold the key, a stream follows your aim in a figure eight. Release throws it. |
| 3 | Bloom | Spice Blow | A column erupts where you aim, leaves a crater, rains fallout. |
| 4 | Crystallise | Spice Shards | Amber prisms grow out of the ground where you aim. |
| 5 | Vortex | Dust Devil | Three helices spin around you and strip a ring of ground. |

Where do the names live? Today, spell names reach the screen nowhere.
The hint line in index.html shows movement keys only.
So Step 6 puts the new names in code comments, where the next reader sees them.
A HUD spell list is a later step with its own screenshot.
Class names, file names and uniform names keep their old spelling.
Renaming those buys zero visible gain and risks broken imports and shaders.

## Exact proposed diff

Part A, labels. Comment tokens only, rest of each line byte identical.
18 substitutions: sweep.js:2 Sweep to Crescent Surge; ribbon.js:2 Ribbon to
Spice Lash; bloom.js:2 Bloom to Spice Blow; bloom.js:70 Blooms to Spice Blows;
crystallize.js:2 and :16 Crystallise to Spice Shards; vortex.js:2 Vortex to
Dust Devil; spellSystem.js:116 and :196 Ribbon to Spice Lash;
spellSystem.js:240 Bloom to Spice Blow; waterBody.js:46 Vortex to Dust Devil;
ribbon.js:480 Bloom to Spice Blow; crystals.js:2 and :160 Crystallise to
Spice Shards; crystal.vertex.wgsl:1, crystal.fragment.wgsl:2 and
crystalPrepass.vertex.wgsl:7 Crystallise to Spice Shards;
water.fragment.wgsl:316 Bloom's to Spice Blow's.

Part B, colour numbers. 17 changed lines across 7 files.
Light radius and intensity stay frozen on every light row.
Alpha, timing and brush values stay frozen on every row.

| Site | Current | Proposed | Plain meaning |
|---|---|---|---|
| sweep.js:184 milkiness | 0.48 | 0.60 | Crescent body carries more opaque sand. |
| sweep.js:190 light RGB | 0.42, 0.74, 1.0 | 1.0, 0.62, 0.28 | Crest light turns amber. |
| ribbon.js:622 milkiness | 0.14 | 0.34 | Clearest body gains sand load, biggest lift. |
| bloom.js:179 milkiness | 0.42 | 0.54 | Eruption column carries more opaque sand. |
| bloom.js:187 light RGB | 0.44, 0.78, 1.0 | 1.0, 0.55, 0.20 | Crater light, deepest spice orange. |
| bloom.js:191 light RGB | 0.55, 0.82, 1.0 | 1.0, 0.72, 0.38 | Column head light, paler, same family. |
| crystallize.js:97 light RGB | 0.52, 0.80, 1.0 | 1.0, 0.64, 0.26 | Shard formation light turns amber. |
| vortex.js:105 light RGB | 0.46, 0.74, 1.0 | 1.0, 0.66, 0.32 | Dust Devil light turns amber. |
| vortex.js:191 milkiness | 0.88 | 0.88 held | Already near opaque. |
| water.fragment.wgsl:106 absorption | 3.40, 0.72, 0.34 | 0.34, 0.85, 2.60 | Blue dies first. Thick body goes amber. |
| water.fragment.wgsl:226 scatter tint | 0.40, 0.80, 1.0 to 0.72, 0.94, 1.0 | 1.0, 0.62, 0.28 to 1.0, 0.85, 0.58 | Inner glow, deep spice to pale sand. |
| water.fragment.wgsl:243 slush albedo | 0.86, 0.90, 0.96 | 0.78, 0.55, 0.30 | Opaque fraction reads as sand. |
| water.fragment.wgsl:262 foam albedo | 0.93, 0.955, 0.99 | 0.96, 0.80, 0.55 | Crest edges read as palest sand. |
| water.fragment.wgsl:320 light surface albedo | 0.35, 0.62, 0.78 to 0.9 grey | 0.85, 0.50, 0.22 to 0.92, 0.74, 0.48 | Bodies answer spell lights warmly. |
| crystal.fragment.wgsl:90 absorption | 2.35, 0.60, 0.24 | 0.28, 0.75, 2.20 | Shard bases go deep amber, tips stay pale. |
| crystal.fragment.wgsl:164 deep tint | 0.42, 0.74, 1.0 to 0.86, 0.95, 1.0 | 1.0, 0.58, 0.20 to 1.0, 0.84, 0.52 | Backlit shards glow orange. |
| crystal.fragment.wgsl:175 frost albedo | 0.88, 0.915, 0.965 | 0.80, 0.60, 0.36 | Sandy crust where shards leave the ground. |
| crystal.fragment.wgsl:207 light surface albedo | 0.3, 0.6, 0.85 to 0.88 grey | 0.90, 0.52, 0.20 to 0.88, 0.68, 0.42 | Prisms answer spell lights warmly. |

Why these values over the stronger r5x set: r5x proposed deeper orange
everywhere, for example scatter deep 1.0, 0.34, 0.05 and crater light
1.0, 0.42, 0.10. That set stacks red on red. The table above keeps more
green in every warm colour, which protects detail at the frozen exposure.
Spray already reads warm after Step 5, albedo 0.70, 0.49, 0.29 in
spray.fragment.wgsl, so grains and bodies should match in the gate shot.
Settings key waterDepthTint stays at 1.0. Its label can become Spice depth
in a labels step, key spelling held.

## Amber clipping risk at frozen exposure

Exposure stays 0.105 and sun intensity stays 4.2. Both are frozen.
The risk: red runs out of headroom first.

Light red channel more than doubles on four of five lights.
Crescent light red goes 0.42 to 1.0, a 2.38 times rise, intensity held.
Spice Blow crater light red goes 0.44 to 1.0, a 2.27 times rise,
at the strongest intensity in the system, 22 times envelope.
Scatter tint red goes 0.40 to 1.0 at the deep end, a 2.5 times rise,
and the milkiness lifts raise the scatter scale further,
since that term multiplies by 0.55 plus 1.3 times milkiness.
Slush albedo red drops 0.86 to 0.78 and foam red rises only 0.93 to 0.96.
Those two rows protect the opaque layers. The glow terms carry the risk.

What clipping looks like: the tonemap rolls red off first, orange cores
wash toward pale yellow and white, crest detail flattens, bloom picks up
the hot core and spreads it. Worst case is Spice Blow backlit, crater
light plus scatter plus foam in one frame. Second worst is Crescent Surge
crest against bright sand.

First fix if the gate shot clips, one number only: bloom.js:187 crater
light red 1.0 to 0.85. Second fix, separate shot: water scatter deep red
1.0 to 0.88. Exposure and sun stay frozen through both fixes.

## Risks

NaN: every proposed value is a finite literal. No dt enters the diff.
No division enters the diff. Path length clamps before exp in both shaders
today, and those clamps stay untouched. NaN risk from this diff: near zero.
The known NaN route stays the controller dt guard from commit 4ebf2bc.

Reserved WGSL words: zero new identifiers means zero new reserved word risk.
Names WATER_ABSORB, ICE_ABSORB, slushAlbedo, foamAlbedo, scatterTint and
deepTint keep their spelling. Uniform names, varyings, samplers and include
names stay byte identical. The patch trap from SNOWFLOW_NOTES.md stays shut.

warmUp: materials, pipelines and warmUp calls stay untouched.
waterBody warmUp still lays one tube strand and one sheet strand.
crystals warmUp still plants one prism. Colour constants compile inside
the same shaders, so the loading screen still covers every pipeline.
A WGSL syntax slip still shows up as a stuck loading screen, which is
exactly why the diff changes digits inside existing vec3f calls only.

Stock materials: none added. Every spell surface keeps its custom WGSL
material with a whenReady gate. The zero stock lights scene stays safe.

Other risks: spell bodies may blend into golden sand and lose separation,
since sand and spice share a hue family now. Milkiness lifts plus deeper
amber bellies carry the separation. The glaze patch under Spice Shards
belongs to terrain shading, so a cold slick there points at terrain values.
Sky reflection at grazing angles comes from the sky LUT, so leftover blue
on rims points at sky values from Step 2b territory.

## Screenshot gate criteria

Anthony Chrome, player point of view, one cast per key, sun ahead once
and sun behind once for keys 1 and 3.

1. Key 1 Crescent Surge: amber crescent, pale crest with visible detail,
   channel and berms behind it, warm light pool on the ground.
2. Key 2 Spice Lash: hold, then release. Stream reads as sand and spice
   in the air, figure eight legible, splash lands clean, score lines show.
3. Key 3 Spice Blow: burnt orange column and crater, fallout catches warm
   light, crater rim separates from terrain, core holds colour with zero
   white blowout at peak envelope.
4. Key 4 Spice Shards: amber prisms, sandy bases, pale tips, formation
   separates from terrain, ground patch checked for cold leftovers.
5. Key 5 Dust Devil: helices and grains read as lifted sand, stripped ring
   and returned ring both visible across the fade.
6. Every shot: spray colour matches spell bodies, zero blue in bodies,
   lights and ground pools, character and dunes unchanged from the
   Step 2b plus Step 3 gate frame, no black scene, no stuck loading.

Fail handling: revert first, then redo smaller. First smaller redo keeps
RGB rows and drops the three milkiness rows. Second smaller redo splits
water fragment rows and crystal fragment rows into two commits.

## Revert point

Revert to the last green commit before Step 6 lands, meaning the commit
that passed the Step 4a and Step 5 screenshot gates. Step 6 gets its own
commit and its own push, per SNOWFLOW_NOTES.md safe diff rules.
One revert restores blue spells on golden sand, a known working state.
