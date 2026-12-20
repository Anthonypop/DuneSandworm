# 19 Settings and Perf Overlay

## What changed

File touched: `src/ui/overlay.js` only, plus this report.

Palette:
- Blue snow tones replaced across the whole stylesheet. Panel is warm ink `rgba(22, 15, 9, 0.88)`, text is sand `#e9d8ba`, muted labels are bronze `#b08d5f` and `#c9ab7d`, rules and tracks use `rgba(222,164,92,...)`.
- Spice orange `#e8762d` marks the slider thumb, the bad fps state uses `#e85d2d`, active switches and preset buttons glow pale sand `#ffd9a8`.
- Header and section headings now use Georgia serif with wide letter spacing. Numbers and rows keep the monospace stack for tabular readouts.
- Keyboard focus ring added in spice orange for buttons, selects, and sliders.

Visible labels:
- Header reads SANDWORM.
- Camera readout rows read rider, and the motion line says ride.
- A `displayLabel()` map renames SCHEMA group and row text at render time: Snow to Sand, Snow-surf to Sand ride, Spells to Abilities, Spell light to Ability light, Spell spray to Ability spray, Water depth to Spice depth, SSR (ice) to SSR (sheen), Sastrugi to Sand ripples, Ambient blue to Ambient cool, Character to Rider, Wake height to Trench height, Wake mesh to Trench mesh, Glint to Sand glint. A word level fallback covers Snow, Spells, and Spell in any future label.
- Setting keys, enum values, and preset names pass through untouched, so `set()`, `applyPreset()`, and saved values keep working. Labels that Employee 26 renames inside settings.js pass through unchanged, so the map stays safe either way.
- Em dashes removed from comments and placeholder readouts. Placeholders now show a plain hyphen.

API kept stable: `constructor({rig, character})`, `attach(refs)`, `toggle()`, `update(dtMs, engine)`, `resetSpikes()`. No logic changed outside display strings and styles.

## Checks run

- `node --check src/ui/overlay.js` passed.
- Grep for the em dash character in overlay.js: zero hits.
- Grep for snow and spell in overlay.js: hits only inside the label map keys, the fallback replacements, and the pose script global name noted below.
- API signatures confirmed by grep: constructor, attach, toggle, update, resetSpikes all present with the same shapes.
- Build and browser toggle test left to CEO integration, per wave plan.

## Risks and requests for CEO

- Frame graph bar colours live in `src/core/perf.js`, outside my files. The good frame colour is still blue `#6fb2e0`, with blue grid fills. Suggest sand `#d8a45c` for good frames to match the panel.
- The copy pose script still emits `const s=SNOWFLOW;` because main.js publishes that global name. Renaming the global in main.js and the pose string together keeps the paste working.
- Preset buttons hardcode ultra, high, balanced to match current `applyPreset` names. If Employee 26 lands Low, Medium, High preset names, the button list in overlay.js needs the same names in the same change.
