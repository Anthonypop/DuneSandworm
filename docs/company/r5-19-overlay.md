# Employee 19, Settings Overlay, Round 5 Study

Scope: pristine `src/ui/overlay.js` and `src/core/settings.js` in
`~/workspace/snowflow-reference`, read against prior maps `19-overlay.md`
(round 1) and `r2-19-overlay.md` (round 2). Read only. Nothing in the
reference tree was edited. Line references below are to the pristine files.

## Teach-back: how SCHEMA, S, set, and onChange fit together

There are three separate pieces, and keeping them separate is the whole
design.

1. `S` (settings.js:12) is the live state. It is a flat plain object with
   55 keys holding numbers, booleans, and strings. Systems read `S.<key>`
   directly every frame. There are no getters, proxies, or allocation, and
   there is no persistence: every page load starts from the defaults
   written in the file.
2. `SCHEMA` (settings.js:118) is widget metadata only. It describes how to
   draw controls for 52 of the 55 keys: 8 groups (Sun & Sky 6, Atmosphere 9,
   Snow 7, Deformation 3, Snow-surf 5, Spells 4, Post 12, Systems 6), made
   of 35 float sliders (`t: "f"` with `min`, `max`, `step`), 15 boolean
   toggles (`t: "b"`), and 2 enums (`t: "e"` with `opts`). Each item carries
   `k` (the key in `S`) and `l` (the display label). The three keys with no
   widget are `preset`, `fogStart`, and `deformResolution`.
3. `set(k, v)` and `onChange(keys, fn)` (settings.js:235 and 256) are the
   write path and the notification path. `set` writes `S[k] = v`, then
   synchronously calls every listener registered for that key with
   `(v, k)`. `onChange` accepts one key or an array of keys, stores the
   function in a per-key `Set` inside a `Map`, and returns an unsubscribe
   function.

The overlay is a pure consumer of this. Its constructor walks `SCHEMA` once
(overlay.js:213) and `_mkGroup` builds one row per item: a range input for
`f`, a clickable switch div for `b`, a select for `e`. Every handler calls
`set(it.k, value)` with the schema key and a correctly typed value
(`parseFloat` for sliders, a flipped boolean for switches, the option
string for enums). The overlay never subscribes with `onChange` itself.
Each widget instead keeps a `sync()` closure that re-reads `S[it.k]` and
repaints the control. Sync runs when the panel opens (`toggle()`) and after
a preset click (`_syncWidgets()`), and at no other time.

Most settings need no listener because consumers poll `S` per frame and
push values into shader uniforms themselves. Only four keys have
`onChange` subscribers in the pristine tree, all in `src/main.js`:
`resolutionScale` (re-apply hardware scaling), `showTerrain` (mesh
visibility), `showCharacter` (figure visibility), and `showWake` (wake
enable). These are the edits that need work done once, rather than a value
sampled next frame.

Sharp edges worth knowing before touching anything:

- `set` does no validation. No clamping, no type check, no key check. An
  unknown key silently creates a new entry in `S` that nothing reads. The
  only range guard in the system is the slider element itself, so
  programmatic writes bypass `min` and `max` entirely.
- `set` early-returns when `S[k] === v`, so writing the current value
  fires no listeners. At boot this is harmless because systems are
  constructed after the preset is applied and read `S` directly.
- Listeners run synchronously in registration order with no try/catch. A
  throwing listener blocks the listeners after it and propagates into the
  overlay click handler, with `S` already mutated.
- `onChange` never replays the current value. A subscriber that needs the
  starting state must read `S` itself at registration time.
- External writes while the panel is open leave widgets stale until the
  panel is closed and reopened, because sync is tied to `toggle()` and
  preset clicks. Preset button highlighting has the same shape: it syncs
  on construction and on preset click, and `toggle()` does not refresh it.
  Round 2 already fixed that gap in the fork; pristine still has it.
- `applyPreset` (settings.js:264) writes `S.preset = name` directly, with
  no notification, then calls `set` for each key in the preset. An unknown
  preset name returns silently and changes nothing.
- The `ultra` preset is an empty object. Clicking ultra after balanced
  changes the highlighted button and `S.preset`, and restores nothing:
  `deformResolution` stays 1024, `resolutionScale` stays 0.85, `ssr` and
  `dof` stay off. Only a reload, or dragging the Resolution slider and
  flipping the two toggles by hand, gets back to ultra values. `high` and
  `ultra` are also effectively identical, since high lists exactly the
  default values.
- `ambientBlue` is a dead slider in pristine. It exists in `S` and
  `SCHEMA`, and no other file reads it. Dragging it changes nothing on
  screen. Relabelling it is safe; wiring it up is a sky-lane job.
- An unknown `t` value in SCHEMA renders a label with no control and no
  error. A missing `opts` array on an enum throws inside the overlay
  constructor, which runs before the render loop starts, so a malformed
  schema can stop the whole scene. That is the one way this lane can
  produce a black screen, and it needs a structural edit, never a label
  edit.

## Load-bearing setting names and defaults

Every key name below is referenced by string somewhere outside settings.js:
as `S.<key>` reads, as `onChange` subscriptions, as uniform names, or as
preset entries. Renaming any of them in one place only breaks the link
silently, because `set` accepts unknown keys and missing reads yield
`undefined` into uniforms. Defaults are the pristine values.

Quality and hidden keys (no widget except resolutionScale):

- `preset: "ultra"`, `resolutionScale: 1.0`, `fogStart: 24`,
  `deformResolution: 2048`
- Presets: ultra is empty; high is `deformResolution 2048`,
  `resolutionScale 1.0`, `ssr true`, `dof true`; balanced is
  `deformResolution 1024`, `resolutionScale 0.85`, `ssr false`,
  `dof false`. Preset names `ultra`, `high`, `balanced` are hardcoded in
  the overlay button loop (overlay.js:197) and must match `PRESETS` keys.

Sun and sky: `sunAzimuth: 118`, `sunElevation: 13.0`, `sunIntensity: 4.2`,
`sunTempWarm: 1.0`, `ambientIntensity: 1.0`, `ambientBlue: 1.0` (dead, see
above).

Atmosphere: `fogDensity: 0.0072`, `fogHeightFalloff: 0.045`,
`aerialStrength: 1.0`, `windDirection: 42`, `windStrength: 1.0`,
`showMountains: true`, `mountainHeight: 2150`, `showLightShafts: true`,
`shaftStrength: 0.30`. Note `windDirection` is held 70 to 80 degrees away
from `sunAzimuth` on purpose, so sastrugi ridges rake correctly; the pair
moves together or not at all.

Snow: `glintIntensity: 0.55`, `glintGrazing: 0.72`, `sssStrength: 1.0`,
`sssRadius: 1.0`, `detailNormalStrength: 1.0`, `macroHeightScale: 1.0`,
`sastrugiStrength: 1.0`.

Deformation: `deformDepth: 1.0`, `deformBerm: 1.0`, `refillRate: 1.0`.

Snow-surf: `wakeHeight: 1.0`, `wakeSpray: 1.0`, `windStreaks: true`,
`streakStrength: 1.0`, `showWake: true`.

Spells: `showSpells: true`, `spellLight: 1.0`, `spellSpray: 1.0`,
`waterDepthTint: 1.0`.

Post: `taa: true`, `ssr: true`, `dof: true`, `bloom: true`,
`grain: true`, `sharpen: true`, `tonemap: "agx"` (opts `agx`, `aces`,
`none`), `exposure: 0.105`, `contrast: 1.14`, `bloomStrength: 0.22`,
`grainStrength: 0.022`, `sharpenStrength: 0.55`. Exposure is measured
against sunlit snow near 12 in linear; raising it pushes lit slopes into
the AgX shoulder where they flatten to one white.

Systems: `showTerrain: true`, `showCharacter: true`, `wireframe: false`,
`freezeTime: false`, `resolutionScale` (above), `debugView: "beauty"`
(opts `beauty`, `deform`, `normals`, `depth`, `cascades`, `footprint`,
`fineNormals`, `shadow`, `ndotl`, `shadowMap`, `albedo`).

Enum option strings are values, not labels. They are compared in the post
chain and terrain shading, so `agx` and `beauty` and friends must keep
their exact spelling even when their display text changes.

## Black-scene verdict

Verdict: this lane is innocent at pristine defaults, and the overlay
cannot blacken a fresh load.

Evidence:

- The panel starts hidden. `#ov` is `display: none` at 336px wide on the
  right edge, and only the `show` class from `toggle()` displays it
  (overlay.js:17 to 25). Even open, it covers a right-hand strip, and the
  scene stays visible beside it. `update()` returns immediately while
  hidden, so a hidden overlay costs nothing per frame.
- Lighting defaults are firmly lit: `sunIntensity 4.2` at
  `sunElevation 13`, `ambientIntensity 1.0`, `exposure 0.105`,
  `contrast 1.14`, `tonemap "agx"`, `debugView "beauty"`,
  `showTerrain true`, `wireframe false`. Nothing in any preset touches
  sun, ambient, exposure, or fog. Presets only move
  `deformResolution`, `resolutionScale`, `ssr`, and `dof`, and none of
  those can paint black; balanced at worst renders softer with two post
  effects off.
- There is no persistence, so any blackening done by dragging sliders
  dies on reload. A black scene on a fresh load therefore cannot be
  blamed on a previous overlay session.

Ways this lane could still be involved, each with its tell:

1. A structural SCHEMA edit that throws in the overlay constructor (enum
   without `opts`, for example) halts startup before the first frame.
   Tell: console error naming overlay.js, and the header, HUD, and
   everything else missing together. A label-only edit cannot do this.
2. A reskin that changes `#ov` geometry or default display, for example
   full-width or `display: block` by default with an opaque background.
   Tell: pressing F1 or backtick changes the black area, and the panel
   text is readable inside it.
3. Deliberate slider states: `sunIntensity 0` with `ambientIntensity 0`,
   `exposure` at its 0.01 floor, `fogDensity` at its 0.03 ceiling, or
   `debugView` left on `depth` or `shadow`. Tell: sky and terrain react
   differently per control, and a reload restores the lit defaults.
4. `showTerrain: false` removes the ground only. The sky, character, and
   spells remain, so a fully black frame including sky clears this lane
   and points at sky, post, or main.

Fastest discriminating tests: fresh reload with the panel never opened;
then F1 and read `debugView`, `exposure`, and the sun rows; then set
`debugView` to `shadow` and `depth` to see whether those buffers carry
content while beauty is black.

## Safe label-only reskin diff

Rules that keep a reskin safe, consistent with what rounds 1 and 2 shipped:

- Change display strings only: SCHEMA `group` and `l` text, the header
  word, readout row labels, button text, and CSS colours and fonts.
- Keep every `k`, `t`, `min`, `max`, `step`, and `opts` entry byte
  identical. Keep preset names in the button loop identical to `PRESETS`
  keys, even when button text says something friendlier.
- Enum display text may differ from the value only if `op.value` still
  receives the raw option string. In pristine, value and text are the
  same assignment (overlay.js:303 to 304), so splitting them is a
  two-line change that must keep `op.value = it.opts[o]` untouched.
- Keep the pose script global `const s=SNOWFLOW;` as is until main.js
  renames the published global in the same change. The header word is
  free to change; the pose string is code.
- Keep DOM ids and class names (`#ov`, `.row`, `.sw`, `.presets`) paired
  with their CSS, or change both sides together. Keep the panel hidden by
  default and strip-width.
- Mind the 108px label column (overlay.js:55). Long desert labels wrap
  and push row height around; round 2 widened it to 116px. Either keep
  labels short or widen the column in the same diff.

Minimal example against pristine settings.js, labels only:

```diff
-        group: "Snow",
+        group: "Sand",
-            { k: "glintIntensity", l: "Glint", t: "f", min: 0, max: 2, step: 0.01 },
+            { k: "glintIntensity", l: "Sand glint", t: "f", min: 0, max: 2, step: 0.01 },
-            { k: "sastrugiStrength", l: "Sastrugi", t: "f", min: 0, max: 2, step: 0.01 },
+            { k: "sastrugiStrength", l: "Sand ripples", t: "f", min: 0, max: 2, step: 0.01 },
-        group: "Snow-surf",
+        group: "Sand ride",
-            { k: "wakeHeight", l: "Wake height", t: "f", min: 0, max: 2, step: 0.01 },
-            { k: "showWake", l: "Wake mesh", t: "b" },
+            { k: "wakeHeight", l: "Trench height", t: "f", min: 0, max: 2, step: 0.01 },
+            { k: "showWake", l: "Trench mesh", t: "b" },
-        group: "Spells",
+        group: "Abilities",
-            { k: "showSpells", l: "Spells", t: "b" },
-            { k: "spellLight", l: "Spell light", t: "f", min: 0, max: 3, step: 0.01 },
-            { k: "spellSpray", l: "Spell spray", t: "f", min: 0, max: 2.5, step: 0.01 },
-            { k: "waterDepthTint", l: "Water depth", t: "f", min: 0, max: 3, step: 0.01 },
+            { k: "showSpells", l: "Abilities", t: "b" },
+            { k: "spellLight", l: "Ability light", t: "f", min: 0, max: 3, step: 0.01 },
+            { k: "spellSpray", l: "Ability spray", t: "f", min: 0, max: 2.5, step: 0.01 },
+            { k: "waterDepthTint", l: "Spice depth", t: "f", min: 0, max: 3, step: 0.01 },
-            { k: "ssr", l: "SSR (ice)", t: "b" },
+            { k: "ssr", l: "SSR (sheen)", t: "b" },
-            { k: "ambientBlue", l: "Ambient blue", t: "f", min: 0, max: 2, step: 0.01 },
+            { k: "ambientBlue", l: "Ambient cool", t: "f", min: 0, max: 2, step: 0.01 },
-            { k: "showCharacter", l: "Character", t: "b" },
+            { k: "showCharacter", l: "Rider", t: "b" },
```

And in overlay.js, the matching display strings:

```diff
-        hdr.innerHTML = "<b>SNOWFLOW</b><i>F1 to close</i>";
+        hdr.innerHTML = "<b>SANDWORM</b><i>F1 to close</i>";
-        this._mkNum(cam, "chrPos", "player");
-        this._mkNum(cam, "chrMot", "speed / facing");
+        this._mkNum(cam, "chrPos", "rider");
+        this._mkNum(cam, "chrMot", "speed / facing");
```

Two equivalent placements exist for the label map, and the prior rounds
show both work. Round 1 mapped strings at render time inside overlay.js,
which keeps settings.js untouched and survives either file changing.
Round 2 keyed labels by setting key inside overlay.js, which survives
label edits in settings.js. Editing `l` text directly in settings.js, as
in the diff above, is the third option and the simplest to review, since
the diff shows keys and ranges unchanged on every line. Any of the three
is safe under the rules above. Mixing two placements invites drift, so
pick one owner for labels and keep it there.

Verification for any reskin diff: `node --check` on both files, a label
coverage count against SCHEMA keys (52 labelled, 0 missing, 0 extra, as
round 2 ran), a grep showing no `k:` value changed, and one F1 screenshot
on a real GPU session to confirm the panel still opens over a lit scene.
