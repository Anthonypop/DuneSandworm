# E10 Accessibility: Quality, Motion, Contrast Options

Scope: player facing options only. This note proposes settings and defaults. It changes no code.

## Current state, checked in source

- Quality lives on the title screen in `index.html` as Low, Medium, High buttons with `aria-pressed`, `role="group"`, and visible focus styles. The pick saves to localStorage under `sandworm-quality` and reaches boot as `window.__SANDWORM_QUALITY`. `src/main.js` calls `applyPreset(...)` before building the scene, so `deformResolution` sizes correctly.
- Presets in `src/core/settings.js` already scale `resolutionScale` (0.65 / 0.85 / 1.0), shadow sizes, TAA, SSR, DOF, bloom, grain, spray density, glint, detail normals, light shafts, and streak strength. Exposure (0.15) and contrast (1.10) stay equal across presets by design.
- `prefers-reduced-motion` is honoured on the title and loading screens in `index.html`: backdrop animation stops, entrance animation stops, quality button transitions stop, and the hint glow stops. Nothing in the 3D scene reads the media query yet.
- Motion load in game comes from `src/core/camera.js` and `src/post/postChain.js`: speed FOV widening up to about +26 percent at full boost, arm stretch up to +20 percent, banking roll up to about 0.13 rad, breach FOV and arm pulses, a 0.5 m touchdown dip, trauma shake on launch (suggested 0.35) and landing (0.55), plus speed streaks, vignette deepening, and film grain in post.
- Contrast load comes from a bright warm desert under AgX tonemapping, bloom at 0.26, grain at 0.02, vignette at 0.32, and HUD text in pale sand tones (`#f2e3c2`, labels at `rgba(232, 213, 176, 0.72)`, 10 to 11 px) over translucent dark panels. Timer warning states shift through orange to red, so colour alone carries urgency.

## Design rules for all three groups

1. One Accessibility section beside Quality on the title screen, plus the same controls in the in game overlay. Title access matters because motion and contrast choices should apply before the first ride.
2. Persist picks in localStorage under one key, `sandworm-access`, as a small JSON object. Quality keeps its existing key so the boot path and the failure screen Low button stay untouched.
3. Seed first visit defaults from the operating system: `prefers-reduced-motion` seeds Motion to Reduced, `prefers-contrast: more` seeds Contrast to High. A saved pick always wins over the media query after that.
4. Every option applies live where the plumbing allows it. Keys sampled per frame through `S` in `settings.js` already behave this way. `deformResolution` stays a next load value, and the UI should say so beside Quality, as the current note already does.
5. Accessibility values sit after preset application and survive preset switches. `applyPreset` rewrites shared keys such as `grain`, `bloomStrength`, and `streakStrength`, so the access layer reapplies its overrides after any preset change. Store overrides separately from `S` and merge at apply time.
6. Labels say what changes in plain words, with the current value readable as text. Colour, position, and icon shape never carry state alone. Buttons keep `aria-pressed`, sliders keep a text readout, and focus stays visible at every contrast level.

## Quality options

Keep Low, Medium, High as the headline pick. Add three player controls under it for people whose hardware or eyes need a different trade than the preset makes.

| Option | Values | Default | Hook |
| --- | --- | --- | --- |
| Quality | Low, Medium, High | Medium, saved pick wins | Existing title buttons, `sandworm-quality`, `applyPreset` at boot |
| Resolution scale | 0.5 to 1.25 slider, 0.05 steps, percent readout | Preset value | `S.resolutionScale`, live `onChange` listener already in `main.js` |
| Frame rate cap | 30, 60, Uncapped | 60 | New `S.fpsCap`, read by the render loop in `main.js` |
| Effects density | Low, Medium, High | Follows preset | Scales `wakeSpray`, `spellSpray`, `glintIntensity` together |

Notes:

- A 30 fps cap is a comfort option as much as a performance one. A steady 30 reads calmer than a swinging 40 to 70, and it cuts heat and battery drain on laptops. Cap through frame pacing in the loop, with delta time clamped so physics and camera springs stay stable.
- Resolution scale needs a plain hint: lower is faster and softer, higher is sharper and slower. Show the percent as text so the value survives without reading slider position.
- Effects density gives spray and glint relief without dropping shadow quality or resolution. Dense spray near the camera is also a visual noise problem, so this control earns its place in Accessibility as well as performance.
- Auto degrade stays out of scope for this round. Silent quality changes mid ride surprise players and complicate testing. The failure screen already offers Low with reload, which covers the hard case.
- Changing Quality in game should state which parts apply now and which apply on next load. Resolution, post toggles, spray, and glint apply now through `set`. Deformation resolution applies on next load.

## Motion options

One master control first, then the pieces for players who want partial relief. Values: Full, Reduced, Minimal. Reduced is the seeded default when the system asks for reduced motion.

| Option | Full | Reduced | Minimal | Hook |
| --- | --- | --- | --- | --- |
| Camera shake | Trauma as authored | Shake amplitude x 0.35 | Shake off, trauma ignored | Scale `shake` and rotation noise in `camera.js` |
| Speed FOV | +26 percent at full boost | +8 percent cap | Locked at base FOV 1.04 | Scale the `curve * 0.26` term and breach pulses |
| Banking roll | Up to about 0.13 rad | x 0.4 | Roll locked at 0 | Scale `rollTarget` |
| Arm stretch and dip | +20 percent stretch, 0.5 m dip | x 0.4 | Off | Scale `speedStretch` targets and `_landPulse` dip |
| Speed streaks | `streakStrength` as preset | x 0.35 | Off | `S.windStreaks` and `S.streakStrength` already exist |
| Post motion | Grain on, vignette deepens with speed | Grain off, vignette fixed at 0.32 | Grain off, vignette 0.15 | `S.grain`, vignette uniform in `postChain.js` |
| HUD animation | Fades, rises, pulses as authored | Fades only, no rise or pulse | Instant state changes | CSS classes in `hud.js`, compass fade in `compass.js` |

Notes:

- FOV change and roll are the strongest motion sickness drivers in a chase camera, ahead of shake. Reduced therefore caps FOV hard and cuts roll, while keeping a little shake so landings still read through the camera.
- Keep the spring arm smoothing at every level. The damped pivot filters dune ripples, and removing it would add jitter. Minimal still rides the spring, with the speed driven extras removed.
- Mouse look sensitivity and invert Y belong in this group too, even though they sit outside the camera rig today. Add Sensitivity slider (0.5x to 2.0x, readout as percent) and Invert Y toggle, read where input drains into yaw and pitch. Slow, predictable look control is a core comfort feature.
- Zoom range stays 6 m to 44 m at every level. A longer arm already calms the frame, so mention in the hint text that zooming out helps.
- Title and loading screens already respect `prefers-reduced-motion`. Extend the same rule to the hint glow, HUD, and compass so the whole surface agrees with the system setting on first visit.

## Contrast options

Two layers: scene grade for the desert itself, and HUD legibility for text and state. Keep them separate, since a player may want a softer scene with stronger text, or the reverse.

| Option | Values | Default | Hook |
| --- | --- | --- | --- |
| Scene contrast | Soft, Standard, High | Standard, High when system asks for more contrast | `S.contrast` 0.95 / 1.10 / 1.30, `S.exposure` 0.13 / 0.15 / 0.16 |
| Brightness | Slider, 0.08 to 0.30 | 0.15 | `S.exposure`, percent style readout |
| Bloom and glare | Full, Reduced, Off | Full | `S.bloomStrength` 0.26 / 0.12 / 0, plus `glintIntensity` x 0.5 on Reduced |
| HUD text size | Standard, Large, Extra large | Standard | Scale HUD font sizes x 1.0 / 1.25 / 1.5 in `hud.js` |
| HUD panel strength | Standard, Strong | Standard | Panel background alpha up, label alpha 0.72 to 0.95 |
| Objective marker | Standard, High visibility | Standard | Brighter bloom marker plus a vertical light pillar and HUD edge arrow |

Notes:

- Standard keeps the authored look exactly: contrast 1.10, exposure 0.15, bloom 0.26. Soft lowers contrast and exposure for glare sensitive players on bright screens. High raises contrast and deepens shadow separation so dune crests, the trench, and the worm silhouette split cleanly from lit sand.
- `S.contrast` and `S.exposure` already exist in `SCHEMA` as debug sliders. Promote them into the player facing group with the three named stops plus the brightness slider, and keep the debug overlay reading the same keys.
- HUD labels at 10 to 11 px and 0.72 alpha are the weakest text in the game. Large text plus Strong panels should bring label contrast over bright sand to at least 4.5 to 1. Verify against a screenshot of the brightest dune face, with the panel over sand rather than sky.
- Timer urgency needs a second channel beyond colour. Add a text label change (Time, Low, Critical) and a border weight change alongside the orange to red shift, so the state reads for colour blind players and in greyscale.
- Spice blooms and ability states lean on orange glow. High visibility adds shape cues: a light pillar over the next bloom, an edge arrow when it sits off screen, and a distinct icon or letter on ability chips beside the colour fill. Shape plus position survives every colour vision type.
- Respect `forced-colors` on the title screen and HUD where practical: let system colours take panels, text, and focus outlines, and keep button borders visible without background fills.

## Priority order

1. Motion master control with shake, FOV, roll, and streak scaling, seeded from `prefers-reduced-motion`. Highest comfort gain, small surface: a few scale factors in `camera.js` plus existing post keys.
2. HUD text size, panel strength, and timer text labels. Pure CSS and text changes in `hud.js`, immediate legibility gain.
3. Scene contrast stops, brightness slider, and bloom and glare control through existing `S` keys.
4. Frame rate cap and effects density under Quality.
5. Objective marker high visibility, sensitivity and invert Y, `forced-colors` pass.

## Checks before calling it done

- First visit with system reduced motion on: title still, Motion shows Reduced, first ride has capped FOV and soft shake without touching any setting.
- Switch Quality Low to High with Reduced motion and High contrast set: motion and contrast values hold after the preset applies.
- Reload: quality, motion, and contrast picks all return from localStorage. Blocked storage still boots at Medium, Standard, Full.
- Screenshot set at each contrast stop from the same dune crest, plus HUD over bright sand at Large text with Strong panels. Read every label at arm length.
- Greyscale screenshot: timer state, selected quality button, and next objective all readable without colour.
- Keyboard only pass on the title screen: reach every control, see focus at all times, read state from text and `aria-pressed`.
- 30 fps cap on a 60 Hz and a 120 Hz display: steady pacing, no camera spring judder, breach arc still lands cleanly.
