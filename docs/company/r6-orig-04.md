# R6 orig-04: Step 6 spells rename and recolour to sand and spice

Scope: proposal only. Zero source edits in this note.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r4-21-spells.md, r5-14, r5-15.
Code read: clean tree src/spells/, water and crystal shaders, settings.js, index.html.
Reference check: src/spells/ and water.fragment.wgsl match ~/workspace/snowflow-reference byte for byte by diff. Spells still carry full snow and water colours today.

## Teach-back: original code

- spellSystem.js owns five spells. Keys 1 to 5 fire them. Key 2 is hold and release. Keys 1, 3, 4, 5 are taps.
- Key 1 Sweep: one sheet strand, a crest wave that ploughs a channel with berms.
- Key 2 Ribbon: one tube strand held from the hand, thrown on release. It has zero lights by design, ribbon.js lines 625 to 631 in r4-21. Sun light alone sells it.
- Key 3 Bloom: one tall tube column at the aim point, crater plus fallout curtain, two lights.
- Key 4 Crystallize: crystal pool geometry, 34 prisms per cast, long lived, one light.
- Key 5 Vortex: three helix tube strands round the player, one light, grains on the helices.
- Four spells share one water body, eight strands total. Colour lives in water.fragment.wgsl, shared by keys 1, 2, 3, 5. One palette edit recolours all four at once. Per-spell colour split needs new uniforms, so Step 6 skips it.
- Crystals have their own shader, crystal.fragment.wgsl. Key 4 recolours there.
- Milkiness, vMilk, mixes clear body toward opaque slush. Foam, vFoam, mixes toward white froth. Sand read comes from warm values in those same slots. Logic stays frozen.
- Spell lights pool at four. Each spell declares colour plus strength per frame in its own file. Ribbon declares none.
- Spray is one shared system, spray.fragment.wgsl. Spell spray and wake spray share its albedo.
- warmUp: spellSystem.js lines 310 to 313 await water.warmUp and crystals.warmUp. main.js line 181 awaits spells.warmUp behind the loading screen. Real geometry exercises both water profiles and the crystal material.
- Display labels today: settings.js lines 175 to 180, group Spells with Spells, Spell light, Spell spray, Water depth. index.html line 178 hint lists click, WASD, F1. Ability names show nowhere on screen yet.

## Proposed diff: labels and numeric literals only

Rule: zero new identifiers. Zero logic change. Class names, file names, uniform names, settings keys k, DOM ids all stay frozen. Rename is display text only.

### Five display names

| Key | Old name | New display name | Read |
|---|---|---|---|
| 1 | Sweep | Crescent Surge | sand wave |
| 2 | Ribbon | Spice Lash | spice stream |
| 3 | Bloom | Spice Blow | spice eruption |
| 4 | Crystallise | Spice Shards | amber crystal |
| 5 | Vortex | Dust Devil | sand helix |

Names live in hint text and settings labels this step. A name plate per cast is later UI work with its own gate.

### Label edits

| File, line area | Old value | New value |
|---|---|---|
| src/core/settings.js:175 | group: "Spells" | group: "Abilities" |
| src/core/settings.js:177 | l: "Spells" | l: "Abilities" |
| src/core/settings.js:178 | l: "Spell light" | l: "Ability light" |
| src/core/settings.js:179 | l: "Spell spray" | l: "Sand spray" |
| src/core/settings.js:180 | l: "Water depth" | l: "Sand depth" |
| index.html:178 | click to look · wasd to move · f1 for settings | click to look · wasd to move · 1-5 sand and spice · f1 for settings |

Settings keys showSpells, spellLight, spellSpray, waterDepthTint stay as is. Uniform waterDepthTint stays as is.

### Water body colours, keys 1, 2, 3, 5

File: src/shaders/water.fragment.wgsl

| Line | Old value | New value | Why |
|---|---|---|---|
| 106 | WATER_ABSORB vec3f(3.40, 0.72, 0.34) | vec3f(0.30, 0.85, 2.80) | absorb blue most, body transmits amber |
| 226 | scatterTint mix vec3f(0.40, 0.80, 1.0), vec3f(0.72, 0.94, 1.0) | vec3f(1.0, 0.55, 0.18), vec3f(1.0, 0.82, 0.45) | deep spice orange, pale spice edge |
| 243 | slushAlbedo vec3f(0.86, 0.90, 0.96) | vec3f(0.85, 0.68, 0.42) | opaque sand mass |
| 262 | foamAlbedo vec3f(0.93, 0.955, 0.99) | vec3f(0.96, 0.84, 0.58) | pale dust crest |
| 320 | mix vec3f(0.35, 0.62, 0.78), vec3f(0.9) | mix vec3f(1.0, 0.62, 0.25), vec3f(0.95, 0.80, 0.55) | own-light tint goes warm |

### Crystal colours, key 4

File: src/shaders/crystal.fragment.wgsl

| Line | Old value | New value | Why |
|---|---|---|---|
| 164 | deepTint mix vec3f(0.42, 0.74, 1.0), vec3f(0.86, 0.95, 1.0) | vec3f(1.0, 0.48, 0.10), vec3f(1.0, 0.78, 0.38) | spice amber core, honey edge |
| 175 | fa vec3f(0.88, 0.915, 0.965) | vec3f(0.92, 0.72, 0.42) | sandy frost skin |
| 207 | mix vec3f(0.3, 0.6, 0.85), vec3f(0.88) | mix vec3f(1.0, 0.55, 0.18), vec3f(0.95, 0.78, 0.50) | own-light tint goes warm |

### Spray colour, shared

| File, line | Old value | New value |
|---|---|---|
| src/shaders/spray.fragment.wgsl:111 | albedo vec3f(0.92, 0.94, 0.98) | vec3f(0.88, 0.70, 0.45) |

Wake spray shifts warm too. Gate shot must check wake spray against sand. Split spray palettes later if wake reads dirty.

### Light colours, strength and radius frozen

| File, line area | Old RGB | New RGB |
|---|---|---|
| src/spells/sweep.js:188-191 | 0.42, 0.74, 1.0 | 1.0, 0.70, 0.38 |
| src/spells/bloom.js:185-188 crater | 0.44, 0.78, 1.0 | 1.0, 0.55, 0.16 |
| src/spells/bloom.js:189-192 head | 0.55, 0.82, 1.0 | 1.0, 0.72, 0.32 |
| src/spells/crystallize.js:97 | 0.52, 0.80, 1.0 | 1.0, 0.60, 0.20 |
| src/spells/vortex.js:103-106 | 0.46, 0.74, 1.0 | 1.0, 0.68, 0.34 |
| src/spells/ribbon.js | zero lights | zero lights, keep |

Verdict: apply as one Step 6 commit after Steps 2 to 5 gates pass. Palette plus labels only, per SNOWFLOW_NOTES safe diff rules.

## Risks

- NaN dt: Step 6 touches zero dt code. Cast timing, envelopes, spin, drain all keep original dt flow. Title gate dt 0 bug stays owned by the game-loop step. Gate shots still start from a clicked, running game, so a black canvas points at dt or compile, with palette values cleared by inspection.
- Reserved WGSL words: banned as identifiers: patch, filter, pass, sample, type, match, move, final, common. This diff adds zero identifiers, so risk stays near zero. Words patch, filter, pass, sample already sit inside shader comments today and compile fine. Keep them in comments only. New names Crescent Surge, Spice Lash, Spice Blow, Spice Shards, Dust Devil stay in JS strings and HTML text, clear of WGSL.
- Stock materials: zero new materials. Water, crystal, spray keep custom WGSL materials. Zero Babylon StandardMaterial enters this step.
- warmUp: zero new materials and zero new uniforms, so existing warmUp coverage still holds. water.warmUp plus crystals.warmUp compile the exact shaders this diff recolours. A WGSL typo still fails warmUp behind the loading screen, loud and early. Spray warmUp at main.js line 179 covers spray.fragment.wgsl.
- Shared body: keys 1, 2, 3, 5 share one palette. Spice Lash reads same amber as Dust Devil. Accept for Step 6, split later with uniforms plus setters plus warmUp checks.
- Exposure frozen at 0.105, sun frozen. Amber values near 1.0 in red may clip toward white at crest. Gate shot judges. First fix lever: lower scatterTint red to 0.85, one literal, own follow-up commit.
- Absorption flip is the boldest value. Path length scaling stays original, so thin edges stay pale and thick cores go deep amber. Glassy read means WATER_ABSORB blue 2.80 came in low. Raise blue first.

## Screenshot gate criteria

Player POV in Anthony Chrome, clicked in, running game. One shot per key, five shots minimum, plus one idle shot.

1. Key 1: amber crest wave, sand channel and berms behind it, warm light pool at crest.
2. Key 2 hold plus release: amber lash in hand, thrown arc reads spice, zero light pool under it.
3. Key 3: orange column at aim point, crater rim lit warm, fallout curtain sandy.
4. Key 4: amber shards standing in sand, warm ember light, zero blue or white ice read.
5. Key 5: sand helices round player, warm light at body, grains sandy.
6. Idle: terrain, sky, character unchanged from prior green shot. Wake spray warm and clean against sand.
7. Hint line shows 1-5 sand and spice. F1 panel shows Abilities group with new labels.
8. Zero black canvas, zero blue spell body, zero white foam crest, zero console shader errors. First cast of each key runs smooth, warmUp held.

Fail on any blue body, black frame, or missing label. Fix one literal at a time or revert.

## Revert point

Revert to the last green commit before Step 6, recorded by hash at apply time. Fallback green on record: Step 2 commit 538e17a703ab8973c19e855560089c2146c9404b per PROGRESS.md, gate pending at last log. Step 6 starts only after Steps 2 to 5 gates pass, each with own commit. Revert is one git revert of the Step 6 commit, labels and literals together.
