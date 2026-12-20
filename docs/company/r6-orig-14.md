# R6 orig-14: Step 6 spells rename and recolour

Verdict: approve one small diff. Display names and colour numbers change. Code ids, uniforms, logic, timing, geometry, brushes and spray counts stay frozen.

## Teach-back: original code

- Keys 1 to 5 map in `src/core/input.js`. Key 2 is held. Keys 1, 3, 4, 5 fire on press. `src/spells/spellSystem.js` `cast(key)` sends each key to Sweep, Ribbon, Bloom, Crystallise or Vortex. It also eases the cast pose with `expDamp(..., dt)` at line 178.
- Four spells share one water body in `src/spells/waterBody.js`: eight strands, swept spine mesh, vertex shader placement. Sweep is a sheet. Ribbon, Bloom and Vortex are tubes. Each spell sets profile, milk value, alpha and column count with `water.setParams(...)`.
- Crystallise uses a separate crystal pool in `src/spells/crystals.js`. Prisms grow, stand, then shrink. The spell object ends soon after planting. The prisms live on their own clock.
- Colour comes from absorption. `transmit = exp(-ABSORB * path)` in both fragment shaders. Old values kill red first, so bodies read teal and blue. Spice values kill blue first, then green, so thick parts read orange and thin parts stay pale gold.
- Milk value is the opaque load inside a body. Sweep 0.48, Ribbon 0.14, Bloom 0.42, Vortex 0.88. High milk means the albedo lines drive the look. Low milk means absorption and scatter drive the look. Keep every milk value as is.
- Pooled lights: four slots in `src/spells/spellLights.js`. Call shape is `lights.add(x, y, z, radius, r, g, b, intensity)`. Colour sits after radius. Ribbon has zero lights by design. Keep that design.
- Player facing spell names live almost nowhere. The hint in `index.html` line 178 names zero spells. Settings labels in `src/core/settings.js` lines 175 to 180 say Spells, Spell light, Spell spray, Water depth. README lines 143 to 157 name the five spells. Internal names such as `WATER_ABSORB`, `ICE_ABSORB`, `iceCrystal` and `_frost` stay for a later cleanup step. Renaming them now adds churn with zero player gain.
- Warm-up already covers this system. `main.js` line 181 awaits `spells.warmUp(...)`. That call warms the water body and the crystal pool, each through `whenReady`. Step 6 adds zero materials, so the warm-up list stays as is.

## Proposed names

| Key | Old name | New display name | Read |
|---|---|---|---|
| 1 | Sweep | Crescent Surge | Sand crescent runs along the ground |
| 2 | Ribbon | Spice Lash | Held stream, thrown on release |
| 3 | Bloom | Spice Blow | Eruption column with fallout |
| 4 | Crystallise | Spice Shards | Amber prisms rise from the sand |
| 5 | Vortex | Dust Devil | Three helices spin round the player |

## Exact small diff

Labels, display text only:

| File and line | Old value | New value |
|---|---|---|
| `index.html` 178 | `click to look · wasd to move · f1 for settings` | `click to look · wasd to move · 1 surge · 2 lash · 3 blow · 4 shards · 5 devil · f1 settings` |
| `src/core/settings.js` 175 | `group: "Spells"` | `group: "Abilities"` |
| `src/core/settings.js` 177 | `l: "Spells"` | `l: "Abilities"` |
| `src/core/settings.js` 178 | `l: "Spell light"` | `l: "Ability light"` |
| `src/core/settings.js` 179 | `l: "Spell spray"` | `l: "Ability spray"` |
| `src/core/settings.js` 180 | `l: "Water depth"` | `l: "Spice depth"` |
| `README.md` 143 to 157 | Sweep, Ribbon, Bloom, Crystallise, Vortex headings | Crescent Surge, Spice Lash, Spice Blow, Spice Shards, Dust Devil headings |

Settings keys `showSpells`, `spellLight`, `spellSpray`, `waterDepthTint` stay frozen. Saved settings keep working.

Water body colours, `src/shaders/water.fragment.wgsl`:

| Line | Old value | New value |
|---|---|---|
| 106 | `vec3f(3.40, 0.72, 0.34)` | `vec3f(0.30, 1.05, 3.30)` |
| 226 | `mix(vec3f(0.40, 0.80, 1.0), vec3f(0.72, 0.94, 1.0), ...)` | `mix(vec3f(1.0, 0.34, 0.05), vec3f(1.0, 0.70, 0.32), ...)` |
| 243 | `slushAlbedo = vec3f(0.86, 0.90, 0.96)` | `slushAlbedo = vec3f(0.80, 0.53, 0.26)` |
| 262 | `foamAlbedo = vec3f(0.93, 0.955, 0.99)` | `foamAlbedo = vec3f(1.0, 0.66, 0.28)` |
| 320 | `mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), input.vMilk)` | `mix(vec3f(0.88, 0.40, 0.10), vec3f(0.94, 0.68, 0.40), input.vMilk)` |

Crystal colours, `src/shaders/crystal.fragment.wgsl`:

| Line | Old value | New value |
|---|---|---|
| 90 | `vec3f(2.35, 0.60, 0.24)` | `vec3f(0.18, 0.85, 3.10)` |
| 164 | `mix(vec3f(0.42, 0.74, 1.0), vec3f(0.86, 0.95, 1.0), ...)` | `mix(vec3f(1.0, 0.36, 0.05), vec3f(1.0, 0.72, 0.28), ...)` |
| 175 | `fa = vec3f(0.88, 0.915, 0.965)` | `fa = vec3f(0.82, 0.57, 0.30)` |
| 207 | `mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost)` | `mix(vec3f(0.92, 0.44, 0.10), vec3f(0.88, 0.62, 0.36), frost)` |

Light colours, radius and intensity frozen:

| File and line | Old rgb | New rgb |
|---|---|---|
| `src/spells/sweep.js` 190 | `0.42, 0.74, 1.0` | `1.0, 0.55, 0.22` |
| `src/spells/bloom.js` 187 | `0.44, 0.78, 1.0` | `1.0, 0.42, 0.10` |
| `src/spells/bloom.js` 191 | `0.55, 0.82, 1.0` | `1.0, 0.58, 0.18` |
| `src/spells/crystallize.js` 97 | `0.52, 0.80, 1.0` | `1.0, 0.50, 0.12` |
| `src/spells/vortex.js` 105 | `0.46, 0.74, 1.0` | `1.0, 0.55, 0.16` |

Total: 7 label lines, 9 shader colour lines, 5 light colour lines. Zero new identifiers. Zero uniform changes. Zero logic changes.

## Risks

- NaN dt: Step 6 touches zero dt code. The known trap stays live elsewhere. `spellSystem.js` line 178 feeds dt into `expDamp`, and every spell update divides or damps with dt in places. A title gate feeding dt 0 can poison cast blend and spell state. Guard dt at the main loop step. Keep that fix in its own commit.
- Reserved WGSL words: banned as identifiers are patch, filter, pass, sample, type, match, move, final, common, varying outside Babylon dialect. This diff adds zero identifiers, so the trap stays shut. Any later rename of `frost`, `slushAlbedo` or `foamAlbedo` must check the banned list first. Words inside comments and display strings are safe. Words as variable names can kill compile and reject warmUp, as the old patch variable did.
- Stock materials: Step 6 adds zero materials. Keep it that way. New Babylon StandardMaterial pieces would compile inside render frames in a scene with zero stock lights. Custom WGSL plus warmUp stays the rule.
- warmUp: water and crystal materials already warm behind the loading screen through `spells.warmUp(...)`. A shader compile error still rejects warmUp and stalls boot. Build success proves little about WGSL. The browser gate decides.
- Light colour order: radius comes before rgb in `lights.add(...)`. A swapped edit turns radius into a colour channel and breaks range plus hue at once. Diff review checks each of the 5 lines against the table above.
- Saturation: Ribbon milk is low at 0.14, so absorption dominates and Spice Lash can read too orange. First fix is one number: green channel of line 106 from 1.05 toward 0.85. Judge from the screenshot, then tune.
- Leftover cold reads: terrain glaze channel, sky LUT hue and spray grain albedo sit outside this diff. Crystallise writes glaze at full strength. Cold glaze under amber shards can still read icy until the terrain step lands. Sky reflection at grazing angles can still flash blue until the sky step lands.
- Hint length: the new hint line is long. Small screens may wrap or clip it. The gate screenshot checks fit at desktop width first. A wrap fix belongs to the UI step.

## Screenshot gate criteria

Player POV in Anthony Chrome, after click, on sand terrain:

1. Cast 1: crescent reads sand orange, crest light warms the channel, trench and berms still form.
2. Hold 2, then release: lash reads spice orange, thin edges pale gold, throw still steers and splashes.
3. Cast 3: column and fallout read orange, crater rim glows warm, camera shake still lands.
4. Cast 4: shards read amber, thick bases deep orange, tips pale, base crust reads sandy.
5. Cast 5: helices read dusty orange round the player, grains fly, ring strip still forms.
6. Hint line shows all five key labels with zero clipping at gate width.
7. Zero blue or teal body colour in any cast. Zero black canvas. Zero stuck loading screen. Frame rate feels like the prior green build.
8. Settings panel shows Abilities group with Ability light, Ability spray, Spice depth labels.

Fail on any item: revert, fix one thing, shoot again.

## Revert point

Last green commit before Step 6 lands. Step 1 green is 25e6800. Step 2 palette commit is 538e17a, gate pending at note time. Step 6 starts only after the Step 2 gate passes, and its revert point is the last gate passed commit at that moment. Revert the whole Step 6 commit as one unit. Colour lines and label lines travel together.
