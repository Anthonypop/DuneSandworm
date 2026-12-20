# R5X-B01 Sand WGSL: review of the R4-09 palette

Dept B1, Shader Lab. Review only. No shader code was edited.

Sources checked:

- `~/workspace/DuneSandworm-clean/docs/company/r4-09-sand-palette.md`
- Pristine `src/shaders/snow.fragment.wgsl` in the clean tree, 597 lines.
  Its SHA-256 matches `~/workspace/snowflow-reference/src/shaders/snow.fragment.wgsl`
  exactly, so the clean copy is the pristine original.
- Pristine `src/shaders/lib/shading.wgsl`, 360 lines, also hash-identical to
  the reference tree. The two tint constants R4-09 proposes to change live
  there, so the review needed that file too.

Small correction to R4-09: it calls the fragment file 598 lines and the
shading file 361 lines. Both counts are one high. Every line number it cites
for a colour constant checks out against the pristine files, so the proposed
diff still lands where it says it lands.

## Verdict

Approve the eight-line palette diff as a step 2 probe. It is the right size:
numeric literals only, no new identifiers, no logic change, and the
brightness ordering the trail read depends on survives. Treat it as a probe,
though. The palette is being dropped into snow physics, and three of the
lighting terms will push the warm values further than R4-09 estimates. Judge
the gate screenshot for ordering and hue direction, and expect one follow-up
tuning diff for the terms listed under Risks.

## What holds up

Rec.709 luma of the proposed values, against the snow originals:

| State | Snow luma | Sand luma | Sand R/B |
|-------|-----------|-----------|----------|
| Loose berm | 0.918 | 0.520 | 2.41 |
| Base | 0.883 | 0.450 | 2.58 |
| Compressed | 0.662 | 0.324 | 2.79 |
| Ice channel | 0.540 | 0.239 | 2.62 |
| Rock, light end | 0.113 | 0.089 | 1.69 |
| Rock, dark end | 0.058 | 0.037 | 1.61 |

- Ordering is preserved at every step: loose brightest, then base, then
  compressed, then the ice channel, then rock. R4-09 claimed this and the
  numbers back it.
- Channel order flips cleanly. Snow ran blue-led at B/R near 1.1. Every sand
  state runs red-led at R/B between 1.6 and 2.8, so no state can read as
  grey-blue under a neutral light.
- The `caveTint` at snow line 511 and `deepTint` at shading line 88 stay
  identical to each other at `vec3f(0.98, 0.66, 0.42)`, honouring the tie the
  pristine comment at lines 505 to 510 demands.
- Keeping `f0` neutral at 0.028 and 0.045 is correct. Quartz and feldspar
  grains are dielectrics with near-neutral reflectance. Tinting `f0` would
  have made the specular read metallic.
- The reserved-word scan in R4-09 section 5 is sound, and the diff adds zero
  new identifiers, so it adds zero reserved-word risk. The `varying` tokens
  at lines 26 to 29 are Babylon dialect, pre-existing and untouched.

## Risks, ranked

### 1. The bounce term squares the albedo

Lines 446 to 449 add a self-bounce irradiance multiplied by `albedo`, and
line 451 then multiplies the whole irradiance by `albedo` again. The bounce
contribution therefore scales with albedo squared. For snow that was
`0.73, 0.78, 0.89`, near neutral and slightly blue, which is why troughs
stayed luminous. For the proposed base sand it is `0.384, 0.176, 0.058`. The
blue channel of the bounce nearly dies and the red channel drops to half.
Expect troughs and shadowed faces to go darker and browner than the albedo
values alone predict, with a muddy red-brown cast where the eye wants sky
fill. R4-09 does not mention this term. If the gate shot shows dead troughs,
the fix is the 0.28 bounce scalar or decoupling the bounce tint from albedo,
in its own diff. Pulling albedo up to compensate would blow out the lit
faces.

### 2. Subsurface and cave tint compound the warmth three times

R4-09 flags the double-warm watch item. The arithmetic is stronger than the
note suggests. Subsurface radiance is multiplied by albedo at line 427, so
the deep-tint path gives `0.62 x 0.98, 0.42 x 0.66, 0.24 x 0.42`, which is
`0.608, 0.277, 0.101`, a 6 to 1 red-to-blue ratio. The snow original ran
about 2 to 1 in the blue direction. On top of that, the cave tint at line
511 multiplies finished radiance in occluded spots. At the deepest trench
the analytic `ao` can reach roughly 0.40, which puts the tint near
`0.99, 0.81, 0.67`, cutting blue by a third after everything else. The
brightest, warmest spot in the frame will be a backlit berm crest, because
loose sand also mixes `thickness` toward 1.0 at line 372, which drives the
tint toward the deep end. Watch drift lips and berm crests first for orange
blowout. First knob, as R4-09 says: the two shading tints, then `caveTint`,
keeping lines 511 and 88 equal.

### 3. Snow translucency physics stays switched on

The palette diff freezes `wrapAmount` at 0.62 (line 414), `thickness` at 1.0
for base sand (line 323), and the `sssStrength` and `sssRadius` uniforms.
That models a material with a millimetre mean free path. Dry sand is opaque
granular material with almost no wrap and no through-glow at dune scale.
With warm albedo the retained wrap and subsurface may read as amber resin or
wax on backlit crests, especially combined with risk 2. This is a settings
and scalar question for a later diff, and the gate screenshot should be
judged knowing the glow is physics, not palette. Do not desaturate the
albedo to fight it.

### 4. Retained roughness reads wet at grazing angles

R4-09 flags the ice channel at roughness 0.07. The exposure is wider. Base
sand keeps roughness 0.62 and compressed sand 0.34, and the ambient sky
specular at line 457 carries a `mix(1.0, 2.6, iceAmount)` boost. Dry sand
sits nearer 0.85 to 0.95 roughness. At grazing view angles the GGX lobe plus
sky reflection will give base and compressed sand a sheen, and the ice
channel will read as polished stone or standing water. The dark damp albedo
R4-09 chose for that channel helps sell packed wet sand, so the read may
land as intentional in a trench floor. It will not land on an open dune
face if `iceAmount` ever appears there. A roughness diff with its own
screenshot is the clean fix, exactly as R4-09 scopes it.

### 5. Berm contrast jumps more than the original

The loose value beats base by more than loose snow beat snow. After the
`loose * 0.55` mix at line 371, a full berm sits at luma 0.488 against base
0.450, about 8.5 percent brighter. The snow equivalent was about 2 percent.
Combined with the warmer, paler ratio, berms may read as a painted stripe
along the trail rather than displaced mass, and the 10 percent chunk
darkening at line 377 is the only breakup. This one is cheap to judge in a
close trail screenshot and cheap to fix by pulling the loose value toward
base. It is also the change most likely to be a matter of taste, so it wants
Anthony eyes on the gate shot before any adjustment.

### 6. Red channel clips first under a warm sun

Base sand R/B of 2.58 in linear space is strongly saturated. The pristine
comment at line 500 puts the sun near a 17:13:6 channel ratio, so direct
light multiplies an already red-led albedo by a red-led source. The red
channel will reach the tonemap shoulder well before green and blue, which
shifts lit faces toward yellow-white and flattens crest detail while
shadowed faces stay saturated orange. Whether this is a problem depends on
the sun and sky values owned by the settings and sky employees, which R4-09
correctly lists as outside its scope. The palette cannot be signed off as
final until those land in the same frame. Judge ordering at step 2, final
saturation after the desert sky.

### 7. Shadow hue has two opposing pushes

Shadowed sand gets blue SH sky irradiance multiplied by warm albedo, which
desaturates toward grey-brown, and then the warm cave tint pushes occluded
spots back toward orange. Until the desert sky replaces the blue SH, shadow
colour in the gate shot will be some mix of the two and will not predict the
final look. R4-09 already warns about judging shadow hue early. The added
point: if shadows look muddy at the gate, that is the expected intermediate
state, not evidence against the palette.

### 8. Smaller items

- Rock at luma 0.037 to 0.089 is very dark in linear space. Against base
  sand at 0.450 the contrast ratio is actually softer than snow had, so
  outcrops should still separate. The risk is detail loss inside the rock
  itself, near-black silhouettes on steep faces. Check one steep rock face
  in the gate set.
- Glints at lines 480 to 488 keep snow crystal behaviour, scaled 0.55 and
  coloured by the sun. Quartz sparkle on sand is real, so this may pass
  as-is. If it reads as sequins or snow glitter at grazing angles, the knob
  is `glintIntensity` in settings, not the palette.
- The detail normal map and cavity channel were generated for snow grain.
  Palette cannot fix grain shape. If close-ups read as snow texture tinted
  orange, that is a texture regeneration task, separate from this diff.
- Debug mode 10 shows raw albedo from line 571, which is the fastest palette
  check. Confirm whether the post chain still tonemaps that view before
  treating screenshot colours as the literal constants.
- Stale snow-physics comments after the diff are already listed in R4-09.
  The comment-only pass it proposes is worth doing, because lines 347 to 368
  and 490 to 510 argue for blue casts that the new values deliberately
  invert, and a future editor following those comments would undo the
  palette.

## Gate screenshot set

One fixed camera set, judged in this order:

1. Debug mode 10, same frame as the beauty shot. Confirms albedo ordering
   with lighting removed.
2. Open dune, sun high. Base saturation and red clipping, risk 6.
3. Backlit crest, camera looking into the sun. Subsurface and wrap glow,
   risks 2 and 3.
4. Trench and berm close-up. Berm stripe read, cave tint depth, ice channel
   gloss, risks 2, 4, and 5.
5. Shadowed trough. Bounce loss and muddy shadow, risks 1 and 7.
6. Steep rock face. Rock detail floor, risk 8.
7. Grazing horizon view. Sheen and glint read, risks 4 and 8.

## Recommendation

Land the eight lines as written, with the settings and sky slices R4-09
names, in one commit, revert point 25e6800 held until the screenshot set
above exists. Then tune in this order, one small diff each: tints first if
crests blow orange, bounce scalar if troughs die, roughness and subsurface
scalars if the surface reads wet or waxy. Keep the albedo values fixed
through those three, so each screenshot isolates one cause. Revisit albedo
only after the desert sky is in frame.
