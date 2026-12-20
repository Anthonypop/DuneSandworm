# R5B-26 Cross-check: overlay note r5-19, defaults frozen

Scope: read-only cross-check of `r5-19-overlay.md` against the pristine
reference (`~/workspace/snowflow-reference/src/core/settings.js` and
`src/ui/overlay.js`) and the current tree (`src/core/settings.js`,
`src/ui/overlay.js`, plus the boot wiring in `src/main.js` and
`index.html`). Only this note was written. No code edited. No default
changed. Defaults stay frozen at the values recorded below until the CEO
orders a palette step that moves them on purpose.

## Verdict

`r5-19-overlay.md` is accurate for the pristine tree. Its counts, its
default table, its sharp edges, and its black-scene verdict all check out
against the reference files.

The current tree has already moved away from that baseline. Anyone
judging a screenshot from the current tree against the r5-19 table will
misread the result. The r5-19 table is the frozen pristine baseline. The
current values below are the live baseline. Keep the two apart in every
gate report.

## Pristine claims verified

- `S` holds 55 keys in pristine. `SCHEMA` covers 52 of them in 8 groups:
  Sun & Sky 6, Atmosphere 9, Snow 7, Deformation 3, Snow-surf 5,
  Spells 4, Post 12, Systems 6. Widget mix is 35 float sliders, 15
  boolean toggles, 2 enums. The three keys with no widget are `preset`,
  `fogStart`, and `deformResolution`. All match r5-19.
- Every default in the r5-19 load-bearing list matches pristine
  `settings.js` value for value, including `preset: "ultra"`,
  `resolutionScale: 1.0`, `fogStart: 24`, `deformResolution: 2048`,
  `sunElevation: 13.0`, `sunIntensity: 4.2`, `exposure: 0.105`,
  `contrast: 1.14`, `tonemap: "agx"`, and `debugView: "beauty"`.
- Pristine presets match the note: `ultra` is an empty object, `high`
  lists the default values, `balanced` lowers `deformResolution` to
  1024 and `resolutionScale` to 0.85 and turns `ssr` and `dof` off.
  The ultra restore trap described in r5-19 is real in pristine.
- `ambientBlue` has no reader outside `settings.js` in pristine. The
  dead slider claim holds.
- The panel starts hidden at 336px wide, `update()` returns while
  hidden, and lighting defaults are firmly lit. The black-scene verdict
  holds for pristine.

## Current tree against the frozen baseline

Current `S` holds 59 keys. All 55 pristine keys survive with the same
names. Four keys are new: `shadowResolution: 2048`,
`shadowFarResolution: 1024`, `shadowDistance: 1.0`, and
`vignetteStrength: 0.32`.

Of the 55 pristine keys, 32 keep their pristine default and 23 moved:

| Key | Frozen pristine | Current |
|---|---|---|
| `preset` | `"ultra"` | `"medium"` |
| `resolutionScale` | 1.0 | 0.85 |
| `deformResolution` | 2048 | 1024 |
| `fogStart` | 24 | 32 |
| `sunElevation` | 13.0 | 17.0 |
| `sunIntensity` | 4.2 | 4.6 |
| `sunTempWarm` | 1.0 | 0.95 |
| `ambientIntensity` | 1.0 | 1.05 |
| `ambientBlue` | 1.0 | 0.55 |
| `fogDensity` | 0.0072 | 0.0088 |
| `fogHeightFalloff` | 0.045 | 0.04 |
| `aerialStrength` | 1.0 | 1.1 |
| `glintIntensity` | 0.55 | 0.42 |
| `sssStrength` | 1.0 | 0.9 |
| `wakeSpray` | 1.0 | 0.8 |
| `spellSpray` | 1.0 | 0.8 |
| `ssr` | true | false |
| `dof` | true | false |
| `exposure` | 0.105 | 0.15 |
| `contrast` | 1.14 | 1.10 |
| `bloomStrength` | 0.22 | 0.26 |
| `grainStrength` | 0.022 | 0.02 |
| `sharpenStrength` | 0.55 | 0.6 |

The 32 unchanged keys include the load-bearing pair `sunAzimuth: 118`
and `windDirection: 42`, plus `tonemap: "agx"`, `debugView: "beauty"`,
`showTerrain: true`, `showCharacter: true`, `showWake: true`,
`wireframe: false`, and `freezeTime: false`.

Current `SCHEMA` covers 55 keys in 9 groups. The new Shadows group adds
3 float sliders. Widget mix is now 38 float, 15 boolean, 2 enum. Every
pristine item keeps its `k`, `t`, `min`, `max`, and `step` exactly. The
label-only reskin rule from r5-19 held through the rename pass. Keys
with no widget are now `preset`, `fogStart`, `deformResolution`, and
`vignetteStrength`. The last one is live: `postChain.js` reads
`S.vignetteStrength` every frame, and the player has no slider for it.

## Presets and persistence in the current tree

- Preset names are now `low`, `medium`, `high`. The overlay button loop
  lists the same three names, so buttons and `PRESETS` keys agree.
- Each preset lists the same 25 keys, so switching back up restores
  values a lower preset turned down. The pristine ultra trap is fixed.
- The `S` defaults match the `medium` preset value for value on all 25
  preset keys. Boot calls `applyPreset(window.__SANDWORM_QUALITY ||
  "medium")` before anything builds, so a stored pick wins over the
  file defaults.
- Persistence exists now, for the quality pick only. `index.html`
  stores it in localStorage under `sandworm-quality` and defaults to
  `medium`. Slider edits still die on reload. The r5-19 line about no
  persistence describes pristine, and gate reports should say which
  tree they mean.
- `applyPreset` now routes every value through `set`, including
  `preset` itself, trims and lowercases the name, and returns false for
  an unknown name. The pristine silent direct write is gone.
- `set` still does no validation, still early-returns on an unchanged
  value, and listeners still run synchronously with no try/catch. Those
  sharp edges from r5-19 carry over unchanged.

## Overlay behaviour in the current tree

- `toggle()` now syncs preset buttons and widgets together on open. The
  pristine stale highlight gap is fixed.
- Enum display text is split from the value. `op.value` still receives
  the raw option string, and `OPTION_LABELS` supplies friendly text.
  This follows the two-line rule in r5-19 exactly.
- Labels resolve by setting key first through `KEY_LABELS`, then by old
  label text, then by word replacement. `KEY_LABELS` covers 52 keys.
  The 3 shadow keys have no entry, so their `SCHEMA` labels show:
  Near cascade, Far cascades, Shadow reach. The Shadows group also has
  no `GROUP_LABELS` or `GROUP_HINTS` entry, so the heading falls back
  to the raw group name with no hint line. Cosmetic only. Worth one
  small label pass by the overlay owner, with defaults untouched.
- The pose script now starts `const s=SANDWORM;`. The header reads
  SANDWORM. The label column is 116px. All three match the round 2
  state r5-19 describes.
- `ambientBlue` is still dead in the current tree. The only mentions
  outside `settings.js` are the safe mode assignment in `main.js` and
  the overlay label. Dragging Cool shade still changes nothing on
  screen. Wiring it up remains a sky lane job, and its default stays
  frozen at 0.55 until then.
- `onChange` subscribers grew past the pristine four. `main.js` now
  subscribes to `resolutionScale`, `showTerrain`, `showCharacter`
  twice (figure and worm), and `showWake`. `shadows.js` subscribes to
  `shadowResolution` and `shadowFarResolution` together and resizes
  cascade targets in place. The overlay itself still never subscribes.

## Safe mode against the frozen baseline

`?safe=1` in `main.js` assigns 23 keys back toward pristine values
after the preset runs: sun, ambient, fog, exposure, contrast, bloom,
grain, sharpen, and shaft values all return to the frozen table. Two
values differ from pristine on purpose: `ssr` and `dof` stay false in
safe mode, where pristine had both true. Keys safe mode leaves alone
include `glintIntensity`, `sssStrength`, `wakeSpray`, `spellSpray`,
`resolutionScale`, and `deformResolution`, so a safe mode frame still
carries current spray, glint, and resolution values. Safe mode is a
close cousin of the frozen baseline. It is a useful isolation tool,
and it should never be reported as an exact pristine frame.

## Black-scene verdict, current tree

The verdict still holds. The panel starts hidden at 336px, and current
defaults are firmly lit: `sunIntensity 4.6` at `sunElevation 17`,
`ambientIntensity 1.05`, `exposure 0.15`, `contrast 1.10`,
`tonemap "agx"`, `debugView "beauty"`, `showTerrain true`,
`wireframe false`. A fully black frame on a fresh load clears this
lane and points at sky, post, or main. The discriminating tests in
r5-19 still apply, with one addition: check the stored quality pick,
since a stored `low` survives reload and softens the frame by design.

## Frozen defaults rule going forward

1. The r5-19 table is the frozen pristine baseline. Quote it as such.
2. The current table above is the live baseline. Gate screenshots get
   judged against the tree that produced them, named in the report.
3. Label edits stay free under the r5-19 rules: display strings only,
   every `k`, `t`, `min`, `max`, `step`, and `opts` entry unchanged.
4. Any default move belongs to a named palette step with its own gate,
   applied through the settings owner or the CEO. This lane proposes
   no default change.
5. Open cosmetic items for the overlay owner: shadow key labels, the
   Shadows group heading and hint, and a decision on whether
   `vignetteStrength` earns a slider. Each is a label or schema
   addition question, and none touches a default.
