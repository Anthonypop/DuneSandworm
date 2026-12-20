# Employee 3, Settings Defaults, Round 4

Scope: `src/core/settings.js` read line by line (269 lines), plus a consumer grep across `src/` for every colour candidate. No code edited. This report proposes the step 2 settings diff as text only.

## File map

- Lines 1 to 11: header. `S` is a flat plain object sampled directly every frame. `SCHEMA` is overlay widget metadata. `onChange` exists for edits needing rebuild work.
- Lines 12 to 110: `S`, 55 defaults in 10 groups (quality, sun, atmosphere, snow, deformation, snow-surf, spells, post, systems, debug).
- Lines 118 to 215: `SCHEMA`, 8 widget groups. Three defaults have no widget: `preset`, `fogStart`, `deformResolution`. The debug enum in SCHEMA lists 11 options while the `S` comment lists 7, a cosmetic mismatch to leave alone.
- Lines 218 to 226: `PRESETS`. `ultra` is empty, `high` and `balanced` touch only `deformResolution`, `resolutionScale`, `ssr`, `dof`. No preset touches any colour value, so a step 2 default change survives preset switching.
- Lines 228 to 269: listener map, `onChange`, `set` (writes plus notifies, overlay and presets only), `applyPreset`. Zero colour logic here. Frozen.

## Every default, with verdict

Verdicts: STEP2 means colour-bearing and safe to change in the palette step. FROZEN-COLOUR means it affects colour or light and stays untouched until the step 2 screenshot is green. FROZEN means no colour role.

| Group | Key | Default | Verdict | Reason |
|---|---|---|---|---|
| quality | preset | "ultra" | FROZEN | Quality tier name |
| quality | resolutionScale | 1.0 | FROZEN | Render resolution, performance lane |
| sun | sunAzimuth | 118 | FROZEN-COLOUR | Sun position, frozen per COMPANY step 2 |
| sun | sunElevation | 13.0 | FROZEN-COLOUR | Comment warns below 10 degrees the scene goes flat; drives air mass and warm tint in sky.js |
| sun | sunIntensity | 4.2 | FROZEN-COLOUR | Beam energy; changing it confounds the palette read |
| sun | sunTempWarm | 1.0 | FROZEN-COLOUR | Already at max warm; scales Rayleigh optical depth in sky.js line 185 |
| sun | ambientIntensity | 1.0 | FROZEN-COLOUR | Ambient light level shared by terrain, character, wake, spells, particles |
| sun | ambientBlue | 1.0 | FROZEN-COLOUR | Dead knob, see flag below |
| atmosphere | fogDensity | 0.0072 | FROZEN-COLOUR | Haze amount; fog colour itself lives in atmosphere shader, employee 12 |
| atmosphere | fogHeightFalloff | 0.045 | FROZEN-COLOUR | Haze shape with height |
| atmosphere | fogStart | 24 | FROZEN-COLOUR | Haze start distance, no widget |
| atmosphere | aerialStrength | 1.0 | FROZEN-COLOUR | Aerial perspective strength; its colour comes from the sky solve |
| atmosphere | windDirection | 42 | FROZEN | Dune and sastrugi orientation; comment ties the 70 to 80 degree offset from sunAzimuth to ridge readability |
| atmosphere | windStrength | 1.0 | FROZEN | Wind amount |
| atmosphere | showMountains | true | FROZEN | Far range visibility toggle |
| atmosphere | mountainHeight | 2150 | FROZEN | Far range height in metres; its colour is employee 12 |
| atmosphere | shaftStrength | 0.30 | FROZEN-COLOUR | Volumetric shaft brightness, post chain |
| snow | glintIntensity | 0.55 | STEP2 | Snow sparkle strength; sand glints far weaker than snow crystals |
| snow | glintGrazing | 0.72 | FROZEN-COLOUR | Grazing gate shape; keep while intensity moves, one variable at a time |
| snow | sssStrength | 1.0 | STEP2 | Subsurface scatter strength; snow is translucent, dry sand is mostly opaque |
| snow | sssRadius | 1.0 | FROZEN-COLOUR | Scatter radius; revisit only if the step 2 shot shows a halo problem |
| snow | detailNormalStrength | 1.0 | FROZEN | Surface detail relief |
| snow | macroHeightScale | 1.0 | FROZEN | Dune height scale, employee 7 lane |
| snow | sastrugiStrength | 1.0 | FROZEN | Wind ridge relief amount |
| deformation | deformDepth | 1.0 | FROZEN | Trench depth, step 3c lane |
| deformation | deformBerm | 1.0 | FROZEN | Berm mass, step 3c lane |
| deformation | refillRate | 1.0 | FROZEN | Trench refill speed |
| deformation | deformResolution | 2048 | FROZEN | Buffer size, preset controlled, no widget |
| snow-surf | wakeHeight | 1.0 | FROZEN | Wake wall height multiple, step 3c lane |
| snow-surf | wakeSpray | 1.0 | FROZEN | Wake plume density |
| snow-surf | windStreaks | true | FROZEN | Speed streak toggle |
| snow-surf | streakStrength | 1.0 | FROZEN-COLOUR | Streak brightness; UI feel, step 3 lane |
| spells | showSpells | true | FROZEN | Spell master toggle |
| spells | spellLight | 1.0 | FROZEN-COLOUR | Spell light brightness, step 3d lane |
| spells | spellSpray | 1.0 | FROZEN | Spell spray density |
| spells | waterDepthTint | 1.0 | FROZEN-COLOUR | Water absorption tint scale, step 3d lane |
| post | taa | true | FROZEN | Antialiasing toggle |
| post | ssr | true | FROZEN | Ice reflection toggle, preset controlled |
| post | dof | true | FROZEN | Depth of field toggle, preset controlled |
| post | bloom | true | FROZEN | Bloom toggle |
| post | grain | true | FROZEN | Film grain toggle |
| post | sharpen | true | FROZEN | Sharpen toggle |
| post | tonemap | "agx" | FROZEN-COLOUR | Curve choice, employee 15 lane |
| post | exposure | 0.105 | FROZEN-COLOUR | Measured against sunlit snow near 12 linear landing at AgX 0.79; sand albedo is lower, so this gets revisited after the step 2 shot, never in the same diff |
| post | contrast | 1.14 | FROZEN-COLOUR | Grade, employee 15 lane |
| post | bloomStrength | 0.22 | FROZEN-COLOUR | Bloom amount; snow glare tuning |
| post | grainStrength | 0.022 | FROZEN | Grain amount |
| post | sharpenStrength | 0.55 | FROZEN | Sharpen amount |
| systems | showTerrain | true | FROZEN | Visibility toggle |
| systems | showCharacter | true | FROZEN | Visibility toggle |
| systems | showWake | true | FROZEN | Visibility toggle |
| systems | showLightShafts | true | FROZEN | Shaft pass toggle |
| systems | wireframe | false | FROZEN | Debug render mode |
| systems | freezeTime | false | FROZEN | Animation freeze |
| debug | debugView | "beauty" | FROZEN | Debug view selector |

Count check: 55 defaults, 2 STEP2, 20 FROZEN-COLOUR, 33 FROZEN.

## Flag: ambientBlue is a dead knob

`ambientBlue` appears only at settings.js line 26 (default) and line 127 (widget). A grep across `src/` finds zero consumers. The cool shadow shift it claims to control actually comes from the sky and atmosphere solve (employee 12). Changing it in step 2 would be a placebo diff that looks like palette work and does nothing. Diff guard should reject any step 2 change to it. Wiring it up or deleting it is a later explicit step, with its own screenshot.

## Why only two values move

The sand palette itself lives in shader albedo and tint constants (employees 9 and 12). Settings holds no RGB value anywhere; every colour-bearing entry is a scalar multiplier on light or on a snow optical effect. Of those, sun, ambient, fog, aerial, shafts, exposure, contrast, bloom and tonemap all change overall light level or grade, so moving any of them in the same commit as the albedo swap makes the screenshot unreadable: a dull frame could be palette, exposure, or both. They stay frozen until green, then move one at a time.

`glintIntensity` and `sssStrength` are different. They encode snow material behaviour: crystal sparkle and translucent scatter. Keeping snow values on sand albedo is the single most likely reason a palette swap still reads as tinted snow, bright sparkle plus glowing backlit crests over a tan base. Both are plain scalars sampled per frame, inside existing SCHEMA ranges (glint 0 to 2, sss 0 to 3), untouched by presets, and revert by restoring two numbers.

Known side effect, accepted and gated: both uniforms are shared. `glintIntensity` also feeds crystal, water and wake shaders; `sssStrength` also feeds character, crystal, water and wake shaders (terrain.js lines 309 to 312, surfWake.js lines 639 to 641, crystals.js lines 295 to 297, waterBody.js lines 304 to 306, character.js line 478). Spells and wake will look duller in the step 2 shot. That is expected until step 3c and 3d recolour them, and it is the price of one global material knob. If the character reads flat in the gate shot, the fallback is restoring `sssStrength` alone and letting employee 9 scale scatter inside the terrain shader instead.

## Exact proposed step 2 diff (text only, not applied)

```diff
--- a/src/core/settings.js
+++ b/src/core/settings.js
@@
     // ------------------------------------------------------------------- snow
-    glintIntensity: 0.55,
+    glintIntensity: 0.25,
     glintGrazing: 0.72, // how hard the grazing-angle gate bites
-    sssStrength: 1.0,
+    sssStrength: 0.4,
     sssRadius: 1.0,
```

Nothing else in the file changes: no SCHEMA edit (ranges already cover both values, and the "Snow" group label rename belongs to step 3a UI), no PRESETS edit, no comment edit.

Value rationale: glint 0.25 keeps a faint mineral sparkle at grazing angles while dropping the snowfield glitter by more than half. SSS 0.4 keeps a soft crest glow so dune edges still separate from shadow, at well under snow translucency. Both are first guesses for the screenshot gate, tuned by eye after green, one at a time.

## Gate and revert

Gate: step 2 parent screenshot in Anthony Chrome, same commit as employees 9 and 12 palette constants. Pass looks like tan dunes with weak sparkle, crests lit without a white glow, character and wake still readable. Fail handling per COMPANY: revert to the last green commit (step 1, 25e6800) and redo smaller, first retry being albedo only with these two values restored.

Local tree note at audit time: HEAD is 5450397 "Init" with step 1 edits uncommitted in the working tree (README.md, index.html, package.json, package-lock.json) and COMPANY.md untracked. The 25e6800 revert point is the pushed commit named in COMPANY.md; it is not the local HEAD.
