# Employee 26, Performance and Shadows, Round 2

## What changed

Quality presets now scale the shadow system. Before this pass every preset
ran three 2048 cascades, so Low paid full shadow cost and Medium carried
shadow work sized for High.

### src/core/settings.js

- New keys in `S`, `SCHEMA` (new Shadows group) and every preset:
  `shadowResolution` (cascade 0 size), `shadowFarResolution` (cascades 1
  and 2 size), `shadowDistance` (scale on the split distances).
- Low: 1024 / 512 / 0.7 reach. Medium: 2048 / 1024 / 1.0 reach.
  High: 2048 / 2048 / 1.1 reach.
- `S` defaults still match the medium preset value for value, verified by
  script. Exports stay `S`, `SCHEMA`, `onChange`, `applyPreset`, plus the
  pre-existing `PRESETS` and `set`.

### src/render/shadows.js

- Cascade sizes come from settings, rounded to a power of two and clamped
  to 256..4096, so slider values stay safe.
- Splits moved from 26 / 95 / 330 m to 30 / 105 / 330 m at reach 1.0. The
  worm is 42 m long and the camera rides about 16 m from the rider, so at
  a 26 m split most of the body received cascade 1 shadows. Cascade 0 now
  covers the head, the rider and the near trench walls, and cascade 1
  holds the tail and the trench behind it.
- `cascadeParams.z` now carries each cascade texel size in UV. The slot
  was unused before.
- Preset switches after boot resize the cascade targets in place through
  `onChange`. Babylon `resize` recreates the internal target and keeps
  the texture object, so materials that bound cascade0, 1 or 2 at
  construction keep sampling the right map. `dispose` unsubscribes.
- `shadowDistance` applies live in `update`, since splits refit every
  frame anyway.
- `texelSize` and `resolution` still report cascade 0, keeping the debug
  helpers in other materials correct.

### src/shaders/lib/shadowLookup.wgsl

- The lookup reads the per cascade texel size from `cascadeParams.z` and
  falls back to the `shadowTexel` uniform when the slot is zero. Normal
  offset and PCSS kernel sizing now match the real map size in every
  cascade. With one shared texel value, halving the far maps would have
  halved their normal offset and invited acne on trench walls.
- Early exit past 0.99 of the last split. The far fade already reaches
  about 99 percent lit there, so the PCSS taps bought about 1 percent of
  shadow term under full dust haze.
- Em dashes removed from both owned code files touched here and in
  shadows.js.

## Honest frame cost notes

The VM has no WebGPU adapter. Every number below is arithmetic from map
sizes, pixel counts and tap counts. Frame times need Anthony desktop
Chrome with the F1 overlay GPU row.

Shadow texels per frame, all three cascades:

| Preset | Sizes | Texels | R32F colour memory |
| --- | --- | --- | --- |
| Before, all presets | 2048 x3 | 12.6 M | 50 MB |
| Low | 1024 / 512 / 512 | 1.6 M | 6 MB |
| Medium | 2048 / 1024 / 1024 | 6.3 M | 25 MB |
| High | 2048 x3 | 12.6 M | 50 MB |

Depth buffers add a similar order of memory on top. Raster cost scales
with covered texels, so Medium shadow raster work roughly halves against
v1 while cascade 0 quality stays identical. Terrain vertex work in the
depth pass stays the same at every preset, since the clipmap draws the
same lattice into each cascade. That vertex cost is the floor the map
sizes cannot cut.

Ground texel estimates at Medium, from the fitted ortho widths: cascade 0
about 2 to 3 cm, cascade 1 about 13 cm, cascade 2 about 44 cm. The worm
body radius is 2.65 m and the trench wall stands about 1.45 m tall, so
both read cleanly at cascade 0 and 1 sizes. Cascade 2 edges go soft in
the haze zone, which matches the aerial perspective already there.

PCSS tap cost lives in `pcssShadow` in shading.wgsl, owned by employee 3.
Current shape: 8 blocker taps for every receiver pixel, plus 12 filter
taps where a blocker exists, doubled inside the 12 percent cascade blend
bands. Terrain covers much of the screen, so at Medium 1080p (1632 x 918
after the 0.85 resolution scale, 1.50 M pixels) the shadow lookup alone
runs roughly 8 to 20 texture taps on a large share of those pixels. That
is the single biggest per pixel cost I can see in the receiver path, and
it grows with every round 2 fragment addition stacked on the same pixels:
glint octaves, ripple normals, spice flecks. My estimate for a mid GPU
(RTX 3060 class) at Medium 1080p stays playable, with the shadow lookup
and terrain fragment work as the top two costs. At 1440p Medium renders
2.66 M pixels and the same estimate turns marginal. Low at 1080p renders
0.88 M pixels with one eighth of the old shadow texels and should hold
60 fps on modest hardware.

Medium keeps SSR and depth of field off, light shafts on, TAA and bloom
on. Those choices from round 1 still look right for the new shader load.
The shafts pass and bloom chain are full screen costs at the scaled
resolution; employee 4 and 5 reports should carry their tap counts.

## Checks run

- `node --check src/core/settings.js` and `node --check
  src/render/shadows.js`: pass.
- Node script against settings.js: defaults match medium, all three
  presets apply, unknown names return false and leave settings alone,
  `onChange` fires for the shadow keys and `preset`, SCHEMA carries the
  three new keys, every preset holds the same 25 keys.
- `npm run build`: exit 0, built in 22.91 s, one chunk size warning that
  predates this pass. The tree had concurrent round 2 edits from other
  employees during the build, so the pass covers their work as it stood
  at that moment.
- Grep confirms zero em dashes in the three owned files, and
  `shadowFarResolution` is present in the built bundle.
- Live cascade resize and all shadow visuals stay unverified on GPU. The
  resize path rests on the Babylon source read in node_modules, where
  `resize` disposes and recreates the internal render target on the same
  texture object.

## Risks

- Cascade 1 at 1024 on Medium: worm tail self-shadow and far trench
  walls get softer edges than v1. The 105 m split keeps them in cascade 1
  longer, which trades texel size for coverage. POV check on desktop
  Chrome decides whether Medium far size should rise to 2048 with the
  cost taken elsewhere.
- Live resize mid ride could hitch for a frame while targets reallocate.
  Preset picks happen on the title screen in the normal flow, so the
  risk sits with overlay experimentation.
- Split widening coarsens cascade 0 texels by roughly 15 percent against
  v1. Contact shadow attachment near the rider is the thing to eyeball.

## Requests for CEO

1. Desktop Chrome POV set at Medium: worm tail self-shadow, trench wall
   shadow edge, cascade blend band crossing, plus the overlay GPU ms at
   1080p and 1440p. Those numbers replace every estimate above.
2. Consider a dynamic resolution step in main.js: drop
   `resolutionScale` one notch when GPU frame time holds above budget.
   Settings already exposes the key and main already listens to it.
3. Ask employee 3 whether `pcssShadow` can take a tap budget uniform, so
   Low can run fewer blocker and filter taps. That is the largest
   remaining per pixel lever and it lives outside my files.
4. Overlay preset buttons (employee 19) should reflect the Shadows group
   values after a preset switch, same as the other groups.
