# Employee 19, Cross-check of r5-26 Performance Settings

Scope: read-only cross-check of `docs/company/r5-26-performance.md` and
`docs/company/r5-19-overlay.md` against pristine settings in
`~/workspace/snowflow-reference/src/core/settings.js`, plus the current fork:
`src/core/settings.js`, `src/ui/overlay.js`, `src/main.js`, `index.html`,
`src/render/shadows.js`, `src/terrain/deformation.js`, and
`src/shaders/snow.fragment.wgsl`. This note is the only file written.

## Verdict

The r5-26 teach-back of pristine Snow Flow is accurate. Its section 5 safe
plan and the current fork disagree on purpose, and the CEO needs one clear
call before Step 2 palette work builds on either version.

The fork already fixes the worst pristine flaw. Presets restore cleanly,
boot applies the stored pick before systems build, and the overlay buttons
match the preset names. The fork also changes 23 pristine defaults, boots at
medium, and lets presets move 25 keys. Section 5 of r5-26 asks for pristine
defaults, an ultra boot, and cost keys only. Both shapes work as code. They
give different first frames, so mixing them halfway would hide which change
did what at the next screenshot gate.

## Confirmed, pristine claims in r5-26 and r5-19

A node import of both settings files confirms the shared facts:

- Pristine `S` has 55 keys, `SCHEMA` has 52 items in 8 groups, and the three
  keys without widgets are `preset`, `fogStart`, and `deformResolution`.
- Pristine boot is `preset: "ultra"` with `resolutionScale: 1.0`,
  `deformResolution: 2048`, `ssr: true`, and `dof: true`.
- Pristine presets are `ultra: {}`, `high` with the four default cost
  values, and `balanced` with 1024, 0.85, `ssr: false`, `dof: false`.
- The restore flaw is real in pristine. Balanced then ultra restores
  nothing, exactly as both notes say.
- Sun, exposure, and fog defaults match the r5-26 table: azimuth 118,
  elevation 13.0, intensity 4.2, exposure 0.105, contrast 1.14,
  fogDensity 0.0072, fogStart 24.
- `ambientBlue` stays a dead slider in the fork too. A grep across `src/`
  finds it in settings, the overlay label map, and the safe mode assignment
  in `src/main.js` line 74. No system reads it. Relabelling stays safe.
  Wiring it stays a sky lane job.

## Confirmed, current fork wiring

These parts agree with the r5-26 safe plan and with r5-19:

| Check | Result |
| --- | --- |
| Preset names | Overlay loop at `src/ui/overlay.js` line 226, title picker in `index.html`, and `PRESETS` keys all read low, medium, high |
| Restore fix | All three presets list the same 25 keys. Node test: low then high restores scale 1.0, deform 2048, ssr and dof true, taa and grain true, spray and glint at high values |
| Medium equals defaults | Zero mismatches between the medium preset and the `S` defaults |
| Unknown preset | `applyPreset("ultra")` and `applyPreset("balanced")` return false and leave the preset untouched. Case and spaces trim cleanly |
| Boot order | `src/main.js` line 67 applies the stored pick before the engine, shadows, terrain, and post chain build |
| Stored pick guard | `index.html` validates the localStorage value against low, medium, high and falls back to medium, healing bad values at the call site |
| Live scale | `src/main.js` lines 114 to 116 apply hardware scaling once at boot, then subscribe to `resolutionScale` changes |
| Widget sync | `toggle()` at overlay line 381 syncs preset buttons and widgets on open. The pristine stale highlight gap from r5-19 is fixed |
| Schema health | 59 `S` keys, 55 schema items in 9 groups, zero duplicate keys, zero schema keys missing from `S`, zero range or type changes on the 52 pristine items |

## Where the fork departs from the r5-26 safe plan

Each row is a CEO decision to keep or revert. None of them breaks the
overlay by itself.

1. Boot tier. Section 5 keeps ultra at scale 1.0. The fork defaults to
   medium at scale 0.85 with ssr and dof off, and the title picker defaults
   to medium. First load cost drops. First frame sharpness drops with it.
2. Edited defaults. The fork changes 23 pristine values, including sun
   elevation 13.0 to 17.0, sun intensity 4.2 to 4.6, exposure 0.105 to
   0.15, contrast 1.14 to 1.10, fogDensity 0.0072 to 0.0088, and
   deformResolution 2048 to 1024. It adds four keys: `shadowResolution`,
   `shadowFarResolution`, `shadowDistance`, and `vignetteStrength`. No
   pristine key was removed, so every old reader still finds its key.
3. Wide presets. Section 5 allows cost keys only. The fork presets also
   move bloom, grain, and sharpen strengths, spray density, glint, detail
   normals, ripple strength, shaft strength, streak strength, and ability
   light. Exposure and contrast hold equal at 0.15 and 1.10 across tiers,
   so the light level stays put while glow, grain, and sparkle change.
   Tier screenshots will differ in look beyond sharpness.
4. Shadow sizes in presets. Section 5 keeps shadow size out until per
   cascade texel plumbing exists. The plumbing now exists. `shadows.js`
   writes texel size into `cascadeParams.z`, `shadowLookup.wgsl` prefers
   it, and an `onChange` subscription at line 162 resizes cascade targets
   in place on preset switches. Medium runs 2048 near with 1024 far
   cascades. This part of the fork is ahead of the plan and looks sound.
5. Split distances. Section 5 holds splits at 26, 95, 330 for every tier.
   The fork uses 30, 105, 330 at `shadows.js` line 41, scaled by
   `shadowDistance`: 0.7 low, 1.0 medium, 1.1 high. The 0.88 slice overlap
   survives, so the cross-fade band keeps its data. Reach changes per tier,
   with low fading shadows out near 231 m and high reaching near 363 m.

One diagnostic caveat rides with item 4. The `shadowMapDelta` helper in
`snow.fragment.wgsl` line 122 still offsets receivers with the single
`shadowTexel` uniform, which carries cascade 0 size. At medium the far
cascades run half size, so the debug view offset reads half the true texel
there. The beauty path uses `cascadeParams.z` and stays correct. Treat the
shadowMap debug view as approximate at medium and low until that helper
reads `params.z`.

## Overlay gaps found while cross-checking

Small items, all inside employee 19 territory, listed for the CEO queue:

1. Label coverage is 52 of 55. `KEY_LABELS` in overlay.js line 536 covers
   the pristine set. The three shadow sliders fall back to schema labels:
   Near cascade, Far cascades, Shadow reach. `GROUP_LABELS` and
   `GROUP_HINTS` have no Shadows entry, so that group shows a plain
   Shadows header with no hint line. Cosmetic, quick to close.
2. `vignetteStrength` has no widget. It joins `preset`, `fogStart`, and
   `deformResolution` as the four hidden keys. `postChain.js` line 346
   reads it with a 0.32 fallback. Either add a Post slider or record the
   hidden choice, so a future reader skips the hunt.
3. Mid-game preset switches apply in part. Scale, shadow sizes, post
   toggles, spray, and glint follow at once. `deformResolution` reads once
   at construction (`deformation.js` line 54), so the trench buffer keeps
   its boot size until reload. The overlay hint says one tap sets many
   sliders at once, with no reload note. The title screen carries that note
   for loading time changes. One short line in the overlay hint would set
   the same expectation in game.
4. The lit preset button means last preset tapped. Dragging a slider after
   a preset leaves the button lit while values drift from the preset. The
   hint invites fine tuning, so the behaviour reads as intended. A custom
   state would need a CEO call.
5. Direct writes bypass sync while the panel stays open. Safe mode assigns
   values with `Object.assign(S, ...)` at `main.js` line 72 before the
   overlay builds, so first open reads true values while the preset button
   still names the stored tier. Debug panel toggles write `S` directly
   during play, and open widgets refresh on the next close and open cycle.
   Debug only, worth knowing during black-scene hunts.

## Recommendation for the CEO

Pick one canonical settings shape before Step 2:

- Option A, r5-26 literal: restore pristine defaults and ultra boot, keep
  the restore fix and boot order, then land the desert palette as its own
  reviewed change with a screenshot gate. Cleanest cause and effect.
- Option B, fork as shipped: keep medium boot and the desert defaults,
  amend the section 5 plan to match, and gate each tier with screenshots
  so the look differences in item 3 get seen once, on purpose.

Either way, close the three overlay items first since they stay valid under
both options: shadow labels plus group hint, a vignette slider decision,
and a reload note for trench resolution. Keep `deformResolution` boot only
until the deformation owner offers a live rebuild.

## Checks run

- Node import diff of pristine and fork settings: key counts, added keys,
  changed defaults, schema range comparison, preset table readback.
- Node preset exercise: unknown names rejected, low then high restore,
  medium equals defaults, trim and case handling.
- `node --check` passes on `src/core/settings.js` and `src/ui/overlay.js`.
- Grep sweeps for `ambientBlue`, `vignetteStrength`, `deformResolution`,
  `shadowTexel`, and preset names across overlay, main, and index.
- No em dashes in this note. Game code untouched.

## Files touched

- `docs/company/r5b-19-crosscheck.md` (this note) only.
