# R5X D05 Colour Palette: Desert UI and World

Scope: palette reference only. No code changed.

## How to read this note

- Hex values are sRGB display values. Use them in CSS, DOM UI, canvas UI, and design tools.
- Linear values are linear sRGB triplets, rounded to three decimals. Use them in WGSL material constants, uniform colours, and any renderer input that expects linear colour.
- Do not convert twice. A linear triplet copied into a shader stays as written. A hex value copied into CSS stays as written.
- World albedo values below match the desert values already proposed in the R5 sand and sky notes where those notes fixed a value. UI values are chosen to sit on top of that world without fighting it.
- Emissive and sky entries are colour direction swatches. Their final brightness still comes from intensity, exposure, and tonemapping in the renderer.

## World palette

| Swatch | Hex (sRGB) | Linear RGB | Use |
|---|---|---|---|
| Sand Base | `#CEB186` | `(0.620, 0.440, 0.240)` | Main dune albedo. The default sunlit sand colour before lighting. |
| Loose Berm | `#DDC299` | `(0.720, 0.540, 0.320)` | Thrown sand, berm crests, fresh trench edges. Always lighter than Sand Base. |
| Ground Bounce Sand | `#C4AC8E` | `(0.550, 0.410, 0.270)` | Ground bounce albedo and distant sand aprons. Keeps ambient fill warm and lower than direct sun sand. |
| Compressed Spice Sand | `#D49959` | `(0.660, 0.320, 0.100)` | Packed trench floor and compressed track. Reads orange against loose sand. |
| Fused Amber Sand | `#B38C59` | `(0.450, 0.260, 0.100)` | Glassy fused patches, spice baked ground, hard pan highlights. |
| Rock Light | `#816C59` | `(0.220, 0.150, 0.100)` | Sunlit sandstone and ridge faces. |
| Rock Dark | `#594B3F` | `(0.100, 0.070, 0.050)` | Shadowed rock, steep basalt faces, trench depth accents. |
| Shallow Glow | `#FFDFB1` | `(1.000, 0.740, 0.440)` | Thin edge subsurface tint, backlit crest glow, dust rim light. |
| Deep Spice Glow | `#F1B16F` | `(0.880, 0.440, 0.160)` | Deep subsurface tint, spice fleck glow, warm bounce in hollows. |
| Spice Bloom Emissive | `#FF8A2A` | `(1.000, 0.254, 0.023)` | Spice blooms, collectibles, ability cores. Pair with intensity above 1.0 in shader for bloom. |
| Zenith Blue | `#2E4A6B` | `(0.027, 0.068, 0.147)` | Sky zenith target and the one cool counterweight in the frame. Keep it high in frame and out of materials. |
| Horizon Tan | `#D9B380` | `(0.694, 0.451, 0.216)` | Horizon haze target, far dune dissolve colour, dust band. |
| Worm Hide | `#6B4A33` | `(0.147, 0.068, 0.033)` | Worm body base. Dark enough to silhouette against Sand Base at distance. |
| Worm Shadow | `#2A1D16` | `(0.023, 0.012, 0.008)` | Worm mouth interior, segment grooves, deepest contact shadow. |
| Stillsuit | `#3A3F3A` | `(0.042, 0.050, 0.042)` | Rider suit base. Near neutral so the rider reads against warm sand. |
| Scarf Spice Red | `#A63A22` | `(0.381, 0.042, 0.016)` | Rider scarf and small cloth accents. The only saturated red in the world. Use sparingly. |

## UI palette

| Swatch | Hex (sRGB) | Linear RGB | Use |
|---|---|---|---|
| Ink Panel | `#171310` | `(0.009, 0.007, 0.005)` | HUD panel fill, title backdrop, boot screen. Apply alpha in CSS where the world must show through. |
| Panel Raised | `#241C15` | `(0.018, 0.012, 0.007)` | Cards, settings rows, hover fill, compass strip. |
| Panel Border | `#5A4632` | `(0.102, 0.061, 0.032)` | Panel outlines, dividers, inactive ability slots. |
| Text Primary | `#F3E5CB` | `(0.897, 0.783, 0.598)` | Timer, speed, headings, primary labels. |
| Text Muted | `#C9B18C` | `(0.584, 0.440, 0.263)` | Secondary labels, units, hints, inactive text. |
| Accent Spice | `#E8862E` | `(0.808, 0.238, 0.027)` | Active ability, compass target, primary buttons, spice count. |
| Accent Bright | `#FFB347` | `(1.000, 0.451, 0.063)` | Hover state, collect pulse, focus ring, timer warning step one. |
| Danger Ember | `#D94F30` | `(0.694, 0.078, 0.030)` | Low timer, damage, failed state. Reserve it so it keeps its meaning. |
| Collected Sage | `#8FA653` | `(0.275, 0.381, 0.087)` | Collected bloom tick, success state, completed objective. |
| Compass Cool | `#7FA8B8` | `(0.212, 0.392, 0.479)` | North marker and navigation contrast only. Never use it for body text or panels. |

## Pairing rules

1. Text Primary on Ink Panel is the default HUD pair. Text Muted on Ink Panel is for labels that can recede.
2. Accent Spice on Ink Panel marks the one thing the player should look at. If everything is Accent Spice, nothing is.
3. Never put Text Muted directly on bright sand without a panel or text shadow. Sunlit dunes will wash it out.
4. Danger Ember and Accent Bright are close in hue. Separate them by motion and placement as well as colour: low timer pulses, hover does not.
5. Collected Sage is the only green. Keep it small so the desert stays warm.
6. Compass Cool echoes Zenith Blue. That link is deliberate: cool means sky and direction, warm means sand and spice.

## Balance

- World frame target: about 70 percent sand tones, 20 percent sky and haze, 10 percent dark accents such as worm, rock shadow, and rider.
- Saturated colour budget: Spice Bloom Emissive and Scarf Spice Red carry saturation. Everything else stays dusty.
- Shadow floor: shadows should land near Rock Dark warmed by Deep Spice Glow, never near pure black and never blue. Zenith Blue influence belongs in sky reflection, not in trench floors.
- Highlight ceiling: Loose Berm plus Shallow Glow is the brightest sand read. Reserve anything brighter for sun disc, glints, and emissive spice.

## Copy ready blocks

CSS custom properties for UI:

```css
:root {
  --ink-panel: #171310;
  --panel-raised: #241C15;
  --panel-border: #5A4632;
  --text-primary: #F3E5CB;
  --text-muted: #C9B18C;
  --accent-spice: #E8862E;
  --accent-bright: #FFB347;
  --danger-ember: #D94F30;
  --collected-sage: #8FA653;
  --compass-cool: #7FA8B8;
}
```

WGSL linear constants for world materials:

```wgsl
const SAND_BASE: vec3f = vec3f(0.620, 0.440, 0.240);
const LOOSE_BERM: vec3f = vec3f(0.720, 0.540, 0.320);
const GROUND_BOUNCE_SAND: vec3f = vec3f(0.550, 0.410, 0.270);
const COMPRESSED_SPICE_SAND: vec3f = vec3f(0.660, 0.320, 0.100);
const FUSED_AMBER_SAND: vec3f = vec3f(0.450, 0.260, 0.100);
const ROCK_LIGHT: vec3f = vec3f(0.220, 0.150, 0.100);
const ROCK_DARK: vec3f = vec3f(0.100, 0.070, 0.050);
const SHALLOW_GLOW: vec3f = vec3f(1.000, 0.740, 0.440);
const DEEP_SPICE_GLOW: vec3f = vec3f(0.880, 0.440, 0.160);
const SPICE_BLOOM_EMISSIVE: vec3f = vec3f(1.000, 0.254, 0.023);
const WORM_HIDE: vec3f = vec3f(0.147, 0.068, 0.033);
const WORM_SHADOW: vec3f = vec3f(0.023, 0.012, 0.008);
const STILLSUIT: vec3f = vec3f(0.042, 0.050, 0.042);
const SCARF_SPICE_RED: vec3f = vec3f(0.381, 0.042, 0.016);
```

## Checks before shipping a palette change

1. Screenshot toward the sun and away from the sun. Horizon Tan must meet the far dunes with no visible seam line.
2. Screenshot the HUD over bright sand and over shadowed trench. Text Primary stays readable in both.
3. Greyscale the screenshot. Worm, rider, spice bloom, and compass target must still separate by value alone.
4. Scan new material constants for channel order. Warm world colours keep red ahead of green ahead of blue. Zenith Blue and Compass Cool are the named exceptions.
