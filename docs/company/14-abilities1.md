# Employee 14: Abilities I (Sand Sweep, Spice Ribbon)

## Files touched

- `src/spells/sweep.js`
- `src/spells/ribbon.js`
- This report.

No other files edited. `spellSystem.js` read only, via grep.

## What changed

### Ability 1: Sand Sweep (`src/spells/sweep.js`)

- Header and comments renamed: crescent of loose sand, trench wake spine,
  rider, spice crust where the old text said slush, snow, board, refreeze.
- New export `SPELL_LABEL = "Sand Sweep"` for HUD and ability lists.
- Crest light colour changed from blue `(0.42, 0.74, 1.0)` to warm sand and
  spice orange `SAND_LIGHT = [1.0, 0.55, 0.22]`, linear RGB. Radius and
  intensity unchanged.
- Sand density passed to `setParams` raised from `0.48` to
  `SAND_DENSITY = 0.8`, so the sheet reads as opaque thrown sand with spice
  tint showing at the thinning horns.
- Local `foam` renamed to `dust`. Values unchanged.
- All em dashes removed from comments.

### Ability 2: Spice Ribbon (`src/spells/ribbon.js`)

- Header and comments renamed: stream of glowing spice, sand scoring, spice
  grains, spice crust where the old text said water, snow, droplets, glaze.
- New export `SPELL_LABEL = "Spice Ribbon"`.
- Spice density passed to `setParams` raised from `0.14` to
  `SPICE_DENSITY = 0.52` (both call sites), so the stream reads as dense
  glowing spice with some translucency left for through-scatter.
- New glow light at the tip: `SPICE_LIGHT = [1.0, 0.42, 0.10]`, radius 6.5,
  intensity `7.0 * blend`. Spice glows, so the ribbon now throws orange
  light onto the sand under the figure-eight and fades with the tail. This
  replaces the old deliberate no-light choice, which rested on the stream
  being plain water.
- Local `foam` renamed to `dust`. Private `_splash` and `_splashed` renamed
  to `_impact` and `_impacted`. Values unchanged.
- All em dashes removed from comments.

### API stability

Class names `Sweep` and `Ribbon` kept. Constructor, `trigger`, `release`,
`update`, `cancel`, `active`, `held` all unchanged, matching every call site
in `spellSystem.js`. `ctx.water` and the `waterBody.js` imports kept as
shared internal names. Mechanics, timings, brush values, spray counts all
unchanged. The two `SPELL_LABEL` exports are additive.

## Shared shader coordination (Employee 15)

The body colour of both abilities comes from the shared strand shader,
`src/shaders/water.fragment.wgsl`, plus `src/shaders/lib/water.wgsl`.
Employee 15 has already landed the recolour. Values verified by grep, and
they line up with the densities above:

- `SPICE_ABSORB = vec3f(0.30, 1.05, 3.30)`: blue absorbed hardest, so the
  transmitted body reads orange.
- `sandAlbedo = vec3f(0.80, 0.53, 0.26)`: the milkiness blend target. Sand
  Sweep at density 0.8 lands mostly on this. Spice Ribbon at 0.52 sits
  halfway between spice transmission and this albedo.
- `foamAlbedo = vec3f(1.0, 0.66, 0.28)`: pale spice dust at crest and head,
  matching the renamed `dust` channel in both files.
- `scatterTint` from `vec3f(1.0, 0.34, 0.05)` to `vec3f(1.0, 0.70, 0.32)`:
  deep spice orange through to warm sand.
- Glint tint mixes `vec3f(0.88, 0.40, 0.10)` toward
  `vec3f(0.94, 0.68, 0.40)` with milkiness.
- `waterDepthTint` setting already relabelled "Spice depth" in
  `src/core/settings.js`, default 1.0. Fine as is.

Remaining requests for shared files: none. If the ribbon reads too pale in
the visual pass, the first dial is `SPICE_DENSITY` in my file, and the
second is `SPICE_ABSORB` blue channel in Employee 15's shader.

## Checks run

- `node --check src/spells/sweep.js`: pass.
- `node --check src/spells/ribbon.js`: pass.
- Grep for em dashes in both files: zero hits.
- Grep for snow, slush, foam, ice, blue, liquid, droplet, splash, glaze,
  freeze as whole words in both files: zero hits. Remaining `water` hits are
  the shared API (`ctx.water`, `waterBody.js`) and the shader path in the
  header colour notes.
- Grep for the banned negative-parallel pattern: zero hits.
- `git diff` reviewed line by line. One script side effect caught and fixed:
  the header shader path in `ribbon.js` briefly read
  `spice.fragment.wgsl`, restored to `water.fragment.wgsl`.
- Build left to CEO integration, per company plan.

## Risks

- Density values 0.8 and 0.52 are reasoned from the shader blend, awaiting
  the visual pass. Sweep could read heavy if the sheet goes fully opaque;
  ribbon could read milky if the sand albedo wins over transmission.
- The ribbon tip light takes one spell light slot while held. Pool size
  lives in `spellLights.js`; CEO to confirm headroom when all five
  abilities run together.

## Requests for CEO

1. Wire `SPELL_LABEL` exports into the HUD ability list if useful, or leave
   them as documentation. Either way works.
2. Optional tidy in `spellSystem.js` comments: "Ribbon is a hold" and
   `debugRibbon` still carry the old name. Cosmetic only, API untouched.
3. Visual pass on both densities after integration, then tell me the dial
   direction if either reads off.
