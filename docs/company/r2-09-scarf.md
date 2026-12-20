# Employee 9, Round 2: Scarf and Cloth

Files touched: `src/shaders/cloth.vertex.wgsl`,
`src/shaders/fur.fragment.wgsl`, `src/character/cloth.js`, this report.
Public API kept: `ClothPanel`, `ClothSolver`, `makePanels()`, same
signatures, same five panels in the same order.

## How the cloth shading path works

Garments share `char.fragment.wgsl` with the rider body. The vertex
stage hands over world position, normal, weave UV, and `vAux` carrying
(material slot, baked occlusion). The occlusion channel feeds the
fragment ambient and spell light terms. `sunDir` already sits in the
cloth material uniform list and gets set every frame in character.js,
so the vertex stage can measure backlight directly. That one fact
carries the whole translucency pass inside my owned files.

## What changed

### cloth.vertex.wgsl: backlit scarf, weave ribs, woven border

- Backlit transmission lift. `viewRay` dotted with `sunDir`, cubed,
  gives a backlit factor that peaks when the camera looks through the
  scarf toward the sun. The lift rides in the occlusion channel,
  strongest at the tip and at the thin ribbon edges, plus a grazing
  term for the bright edge a thin sheet shows side-on to the light.
  Capped at 2.1 so ambient stays under the sun term. The old tip
  darken softened from 0.68 to 0.84 so the gradient and the glow can
  coexist.
- Woven border. Two dark pinstripes just inside each ribbon edge and
  one band above the tip, dyed-thread style, in the same channel.
- Weave ribs. The normal tilts across fine ribs along the scarf
  length (phase from v, so ribs travel with the cloth), a 1.2 mm
  displacement keeps the edge silhouette alive, and the weave UV
  stretches so weft rows pack denser than warp columns
  (u times 0.85, v times 1.30).
- Cloak whisper. Slot 1 gets the same backlit lift at 0.30 strength
  scaled by v, so the cloak hem separates from the robe train against
  the sun. Heavier cloth, smaller term.
- Normal and tangent guards kept and extended. A collapsed ring still
  falls back to up.

### fur.fragment.wgsl: hood trim polish

- Tuft clumping. A coarse 3 by 3 cell hash biases strand length, so
  neighbours rise and fall together like matted trim fibre.
- Sun-worn grading. Deep warm brown roots, authored sandy tone
  through the middle, pale bleached tips with a hint of spice warmth,
  plus per-strand tone scatter. Root self-occlusion deepened from
  0.16 to 0.10.
- Forward scatter. Looking through the trim toward the sun lights
  every fibre along the view ray, strongest near the tips. Added on
  top of the existing back-scatter lobe. This is the hood halo at
  golden hour.
- Warm sand bounce into the ambient term, matching the character
  fragment treatment, so the trim underside picks up dune light.

### cloth.js: stable streaming at speed

- Adaptive constraint iterations: 7 at rest, 8 above 16 m/s apparent
  wind, 9 above 26 m/s. Panels are tiny, so the extra passes cost
  almost nothing and buy back scarf length under drag load.
- Extra substep tier above 34 m/s (target 1/150, cap 5 steps).
- Flutter amplitude saturates through tanh and flutter frequency caps
  at 36 m/s wind. Past full stream, extra speed reads as a tauter
  ribbon with faster ripples. Tip whip stays bounded.
- Scarf shape: gentle sail flare through the middle third
  (width times 1 plus 0.10 sin pi v), tip stays a point. Lift 1.0 to
  1.15, damping 0.94 to 0.945, hem occlusion 0.55 to 0.60.
- Scarf render rows 56 to 72 so the vertex weave ribs get about four
  vertices per rib. Weave U 0.50 to 0.44, matching the flattened ring
  perimeter, so thread scale stays physical across the ribbon face.
- Cloak lift 0.5 to 0.55.
- No per-frame allocation added. One scalar field on the solver.

## Checks run

- `node --check src/character/cloth.js`: pass.
- `npm run build`: pass, built in 18.99 s, only the pre-existing chunk
  size warning. WGSL ships as string assets, so shader compile happens
  at runtime on a WebGPU machine. The VM has no adapter, so ride POV
  verification of the glow still needs Anthony desktop Chrome.
- Headless harness (solver copied with import stubs, rider held at
  origin, apparent wind through velocity, sand at y minus 2):
  - Steady speeds 0, 8, 19.5, 30, 45, 60 m/s at 60 Hz, 4 s each.
    Zero NaN at every speed. Scarf tip: rest y 0.23 z minus 1.19;
    19.5 m/s y 0.76 z minus 1.65; 30 m/s y 0.98 z minus 1.76;
    45 m/s y 1.05 z minus 1.78; 60 m/s y 1.13 z minus 1.81.
  - Scarf arc holds 1.72 to 1.74 m across the whole speed range.
    Adaptive iterations show 7, 8, 9 at rest, 19.5, and 30 m/s.
  - 35 m/s at 30 Hz and 144 Hz: stable, tip within 0.03 m of the
    60 Hz family, arc 1.73 to 1.75 m.
  - Ten second speed and yaw swing, 10 to 42 m/s: zero NaN, arc
    1.74 m. Breach cycles at 26 m/s forward with vertical velocity
    swinging plus and minus 10 m/s for 9 s: zero NaN, arc 1.74 m.
- Grep on owned files: zero em dashes, zero banned contrast phrasing.

## Risks

- The backlit lift rides the occlusion channel, so it glows through
  the ambient and spell terms. True sun transmission through the
  fragment BRDF would land harder. The exact request sits below.
- `uniform sunDir` in the vertex stage relies on character.js keeping
  sunDir in the cloth material uniform list and setting it per frame.
  Both hold today. A future uniform cleanup there would zero the
  backlit term quietly. The scarf would simply lose its glow.
- Weave ribs at 110 radians per unit v assume render rows 72. Cutting
  render rows later reintroduces rib shimmer.
- Fur forward scatter strength 1.15 is an estimate from the existing
  back-scatter balance. Judge on the desktop POV gate and tune the
  one constant if the hood halo blooms.

## Requests for CEO

1. Fragment transmission for the scarf slot, coordinated with
   Employee 8 who owns `char.fragment.wgsl` this round. Two small
   edits:
   - In `src/character/character.js` PARAMS, slot 5 transmission
     0.12 to 0.30. Slot 5 also covers face wrap, bands, and cuffs,
     and a shared glow keeps the set reading as one garment.
   - In `char.fragment.wgsl`, the transmission block, saturate the
     tint so backlit spice orange stays orange through the sun:

     ```wgsl
     if (transmit > 0.001) {
         let back = backScatter(N, L, V, 0.4, 4.0, 1.0);
         let tint = albedo * albedo / max(albedo.r, max(albedo.g, albedo.b));
         color += sun * tint * back * transmit * uniforms.sssStrength
                * mix(0.35, 1.0, shadow);
     }
     ```

   With those two edits the vertex lift and the fragment lobe stack,
   and the scarf should read translucent against a low sun.
2. Keep `sunDir` in the cloth material uniform list in character.js.
   The vertex backlit term reads it.
3. POV gate on Anthony desktop Chrome: ride toward and away from the
   sun, check scarf glow, border stripes, hood halo, and rib shimmer
   at full speed. Tuning knobs: transmit coefficients and the 2.1 cap
   in cloth.vertex.wgsl, forward scatter 1.15 in fur.fragment.wgsl.
