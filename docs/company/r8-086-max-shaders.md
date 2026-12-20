# R8-086 Max shaders: worm hide transmission via dead uniform

Scope: note only. Zero source files edited. Read first: SNOWFLOW_NOTES.md,
PROGRESS.md, r7-091 to r7-100 max-shader notes, r8-081 to r8-085 peer notes,
then original source line by line: src/shaders/lib/shading.wgsl,
src/shaders/snow.fragment.wgsl glint call, src/shaders/sky.fragment.wgsl,
src/shaders/post/tonemap.fragment.wgsl, src/shaders/char.fragment.wgsl,
src/core/settings.js. Current tree also read: src/shaders/worm.fragment.wgsl,
src/shaders/lib/worm.wgsl, src/worm/worm.js.

Gate state: Steps 4a, 5, 6 PASSED Dec 20 19:19 to 19:22 HKT. Step 4b scarf
commit eda2679 pushed, gate pending. Steps 7a, 7b, 7c, 8 pushing, gates
pending. Max shaders stay last, after Steps 8, 9, 10 pass. Sun azimuth 118,
elevation 13.0, intensity 4.2 and exposure 0.105 stay frozen here.

## Teach-back of original mechanism

### Glints, shading.wgsl lines 108 to 201

- glintOctave hashes a world-space cell. 62 percent of cells hold one
  jittered facet, disc radius 0.17 cell, tilt 0.10 to 0.36 off the normal.
  World anchoring nails each glint to the ground, so TAA can integrate it.
- snowGlints runs two octaves: cell 0.052 m sharpness 780, cell 0.185 m
  sharpness 1500 scaled 1.35. Each octave fades once pixel footprint grows
  past its cell. Grazing gate: pow(1 minus NdotV, mix(1.5, 5.0, grazeGate)).
  Sun gate fades in from NdotL 0.02, cuts 55 percent by NdotL 0.95.
  Early-outs at intensity zero and gate at or under 0.001.
- Call site snow.fragment.wgsl lines 481 to 488 adds raw sun radiance times
  shadow, scaled 0.55, gated rockExposed under 0.5, damped by iceAmount.
- Settings glintIntensity 0.55 line 47 and glintGrazing 0.72 line 48 feed
  four systems: terrain.js lines 309 to 310, waterBody.js lines 305 to 306,
  crystals.js lines 296 to 297, surfWake.js lines 640 to 641. A settings
  edit moves spells and wake too, and Step 6 spells just passed their gate.
  Peer r8-085 has the clean form: scale terrain only. This note queues
  behind that gate and adds the next slice peers have yet to cover.

### Back-scatter transmission, shading.wgsl lines 63 to 74

- backScatter(N, L, V, distortion, power, thickness) builds H from L plus
  N times distortion, measures V against negative H, clamps the dot to
  0 to 1, raises to power, scales by thickness. L points toward the sun.
  The lobe peaks looking into the light through a thin edge.
- Character use, char.fragment.wgsl lines 233 to 237: when transmit passes
  0.001, color gains sun times albedo times back times transmit times
  sssStrength times mix(0.35, 1.0, shadow), with distortion 0.4, power 4.0,
  thickness 1.0. Scarf slot transmit sits at 0.12, character.js line 85.
- snowSubsurface wraps the same lobe with warm tints shallow (1.0, 0.90,
  0.76) to deep (1.0, 0.62, 0.36). Sand already leans warm. Hold it.

### Sky and post, held values

- Cirrus sky.fragment.wgsl lines 179 to 199: high-plane projection, wind
  stretch cp.x times 0.28, 4-octave fbmd, cloud times cloudAmount 0.35 set
  sky.js line 357, warm mix cloud times 0.62 line 198. Queue stays
  cloudAmount 0.35 to 0.28 as its own gate, per r7-091.
- Tonemap lines 148 to 240: exposure multiply, bloom add near 0.35 plus
  far 0.65 times bloomAmount, contrast about 0.18 pivot with max floor
  1e-5, AgX look saturation 1.14, vignette, sRGB, grain last. Exposure
  0.105, contrast 1.14, bloomStrength 0.22, grainStrength 0.022,
  sharpenStrength 0.55 all hold through this slice.

### Worm fragment today, and the dead uniform

- worm.fragment.wgsl lines 52 to 97: slot from vAux.x clamped 0 to 3,
  albedo slots in worm.js lines 19 to 24 (hide 0.055/0.038/0.026 rough
  0.86, flank 0.085/0.052/0.034 rough 0.72, throat 0.030/0.012/0.010 rough
  0.95, teeth 0.320/0.290/0.240 rough 0.55), ring grooves keyed on arc,
  dust mix on up-facing hide, wrapDiffuse(NdotL, 0.22), ad hoc spec pow
  mix(90, 8, roughness), SH ambient plus up bounce, throat ember glow
  slot 2, spell lights, applyAerial last. Solid skeleton. Hide reads flat
  looking into the sun because transmission is missing.
- sssStrength is declared worm.fragment.wgsl line 37, listed worm.js
  line 57, set every sync worm.js line 255 from S.sssStrength 1.0. The
  fragment body never reads it. Dead uniform, fully wired. That makes the
  transmission slice a one-file WGSL edit with zero JS, zero new uniforms,
  zero warmUp change. worm.warmUp already gates beauty, depth and prepass
  materials, worm.js lines 259 to 266, main.js line 184.

## Exact smallest next diff proposal

Queue position: first max-shader code slice, after the terrain glint gate
from r8-085 passes and Steps 8, 9, 10 gates pass. One file, one block,
zero new identifiers beyond two locals with safe names.

File: src/shaders/worm.fragment.wgsl. Insert after line 73, the diffuse
color line, before the spec block at line 74:

```wgsl
    // Hide transmission: plate edges and throat glow looking into the sun.
    // Teeth stay opaque. sssStrength arrives wired from settings.
    var hideTransmit = select(0.10, 0.30, slot == 2);
    if (slot == 3) { hideTransmit = 0.0; }
    let hideBack = backScatter(N, L, V, 0.4, 4.0, 1.0);
    color += sun * albedo * hideBack * hideTransmit * uniforms.sssStrength
           * mix(0.35, 1.0, shadow);
```

Values and why:
- Hide and flank 0.10, near scarf 0.12. Hide albedo sits far under cloth
  albedo, so peak gain stays modest: pi times 0.10, about 31 percent of
  diffuse at full back lobe. Rim warmth, zero blowout risk at exposure
  0.105.
- Throat 0.30. Throat albedo red channel 0.030, so the term reads as deep
  red glow through the mouth wall, stacking with the existing ember term
  lines 88 to 90. Watch that pair in the gate shot.
- Teeth 0.0. Pale teeth glowing would read as plastic.
- Distortion 0.4, power 4.0, thickness 1.0 copy the character call exact,
  so one proven lobe shape serves cloth and hide.
- Shadow mix 0.35 to 1.0 copies character line 236, so a shadowed worm
  keeps a faint glow and a lit worm glows full.

Hold everything else: ALBEDO slots, groove maths, spec pow, ember values,
exposure, sun, settings. Later slices keep their own gates: sky dust,
scarf transmission 0.12 to 0.22, exposure 0.105 to 0.14 solo, contrast and
bloom only on exposure-gate evidence.

## NaN guards

- Spine guard, mandatory and already in tree: worm.js checks Number.isFinite
  on facing, position, height and speed before spine writes, lines 97 to
  229, with dt guard line 203 rejecting dt at or under 0 and non-finite dt.
  _writeSpine scans the texture buffer for non-finite values, line 131.
- Shader side, lib/worm.wgsl: wormSafeAxis returns a fallback axis when
  length falls under 1e-7, denominator max(wormCount minus 1.0, 1.0),
  spineT clamped 0 to 1, scale clamped 0.05 to 2.0, local z clamped
  minus 6.0 to 0.5, column clamped 0 to 95. Beauty, depth and prepass all
  share wormSkinPoint, so one guard set covers every draw.
- This diff adds zero division, zero dt, zero spine reads. backScatter
  normalizes L plus 0.4 N: L is unit sunDir, N is unit, sum length stays
  at or above 0.6, so normalize stays finite. Dot clamps to 0 to 1 before
  pow. sssStrength comes from settings schema range 0 to 3, default 1.0.
- Existing fragment guards stay: NdotV clamped 1e-4 to 1.0 line 66, slot
  clamped 0 to 3 line 54, ao clamped 0 to 1 line 64.
- Reserved WGSL words: hideTransmit and hideBack are fresh safe names.
  Zero use of patch, filter, pass, sample, type, match, move, final,
  common. backScatter already compiles inside snowShading include line 2.

## Gate screenshot needed

Player POV in Anthony Chrome, ultra preset, live link, after push:
1. Backlit worm: ride or stand so the worm sits between camera and low
   sun. Pass looks like warm rim on plate edges, deep red throat glow,
   teeth pale and matte, silhouette intact, zero black frame.
2. Front-lit worm, same session: hide matches the Step 7a gate shot,
   grooves and dust unchanged, zero wash toward grey.
3. Downhill W run past the worm: track forms, camera follows, HUD live,
   spell colours from Step 6 still read amber with zero hard clipping.
4. Overlay GPU ms noted. Cost expectation: one backScatter per worm pixel,
   coverage-bound, near zero at distance, small in a close breach frame.

## Risks

- Throat double glow: ember term plus 0.30 transmission may push the mouth
  toward orange clipping once exposure later moves to 0.14. Gate shot
  judges at frozen exposure first. Trim throat to 0.20 as a follow-up
  slice if the mouth reads hot.
- Hide rim too strong at grazing carve angles could read as wet skin.
  0.10 sits under scarf 0.12 on darker albedo, so risk stays low.
- sssStrength is a shared settings knob. A later terrain SSS trim would
  move worm glow too. Accept for now, split only on evidence.
- Gate collision: worm beauty, shadow, prepass and riding gates are still
  pending. This slice lands only on a green worm head, own commit, own
  push, own screenshot, per SNOWFLOW_NOTES.md safe diff rules.

## Revert point

Last fully green head: Step 6 commit 5040c4a, gate PASSED Dec 20 19:19 to
19:22 HKT with 4a c0f3038 and 5 eb53fd1 under it. Pending on top: 4b
eda2679, 7a 62bbbad, 7b 4a49a5f, 7c 71655e6, Step 8 riding. This slice
lands as one commit on the green head that clears Steps 8, 9, 10 and the
glint gate, and reverts alone on any break. Verify remote hash before
reverting, since local history shows a single Init commit 5450397.
