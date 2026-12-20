# R5X B02 Sky Shader Review: Brightness Risk

Dept B, Shader Lab. Review only. No game code edited.

Scope note: no file, commit, or report named r4-12 exists in this tree.
This review therefore covers the sky diff actually present in the working
tree against pristine commit 5450397, plus the smaller Step 2 subset
proposed in `r5-04-sky.md`. Files read: `src/render/sky.js`,
`src/shaders/sky.fragment.wgsl`, `src/shaders/skyBake.fragment.wgsl`,
`src/shaders/lib/atmosphere.wgsl`, and the sun and exposure defaults in
`src/core/settings.js`. Numbers below are coefficient arithmetic from the
source. No screenshot was taken in this review, so every visual claim
still needs the player POV gate.

## Verdict

Full current diff stacked on current defaults: HIGH brightness risk,
concentrated in one place, the low sky toward the sun azimuth.
Step 2 subset at pristine sun and exposure: MEDIUM risk, same location,
smaller size. Zenith and shadow fill carry the opposite risk, going too
dark. One exposure value cannot fix both ends, so trims should target
the horizon terms first and leave exposure alone until the gate shot.

## Risk 1: stacked global gain with no sky-side offset

Current defaults move three global knobs at once. Sun intensity 4.2 to
4.6 lifts `sunScale` from 23.1 to 25.3, a 9.5 percent gain. Exposure
0.105 to 0.15 adds 43 percent. Combined gain is 1.56x, about 0.65 stop,
applied to sky, beam, disc, and aureole together.

Terrain has a partial offset, since sand albedo 0.55 red against snow
0.83 red cancels most of that gain on lit ground. The sky has no offset.
Every sky term in the diff then adds on top of a frame already 0.65 stop
hotter than the reference the coefficients were tuned against. The disc
shows the pattern clearly. Its peak coefficient drops from 42 to 34,
which looks like a safety cut. Exposed peak still rises, from about 102
to about 129 in red, because sun scale and exposure outrun the cut.
Disc angular area also grows 2.19x, radius 0.0046 to 0.0068 rad, so
bloom gets a larger and brighter source at the same time.

Recommendation: judge the sky diff at pristine elevation 13.0, intensity
4.2, and exposure 0.105 first, exactly as `r5-04-sky.md` proposes. Any
later exposure lift toward 0.15 needs its own gate shot, with disc peak
trimmed toward 28 before bloom settings move.

## Risk 2: aureole peak holds, aureole spread grows several times

The code comment says peak values stay near the old two-lobe total.
That holds only at the sun centre. Coefficient before `sunColor` and
`sunScale`, at the default sun height:

| Angle from sun | Pristine | Full diff | Step 2 subset |
|---|---|---|---|
| 0 degrees | 2.89 | 3.00 | 2.78 |
| 5 degrees | 0.12 | 0.55 | 0.45 |
| 10 degrees | 0.05 | 0.21 | 0.21 |
| 25 degrees | 0.0003 | 0.047 | 0.029 |

At 5 degrees the full diff adds about 13.9 red radiance before exposure,
against about 2.8 pristine. Exposed at current defaults that single term
sits near 2.1 in red, well past the bloom knee described in
`r5-04-sky.md`, across a wide disc of sky around the sun. The broad
lobes, `pow(mu, 14)` and the horizon halo `pow(mu, 6)`, are the cause.
They also reach the ridge line, where the 0.35 ridge gain cuts the
aureole while the sky beside the ridge keeps full strength. A bright
halo step at the ridge silhouette is a real possibility in the gate
shot, and it will read as a cutout edge.

Recommendation: keep one broad lobe for the first gate, sized so the
5 degree coefficient stays under about 0.25. Add the second broad lobe
only after a sun-facing shot proves the first one is too tight. This
applies to the Step 2 subset too, since its `pow(mu, 24)` lobe alone
reaches 0.45 at 5 degrees.

## Risk 3: every horizon term peaks in the same band

The diff adds or raises at least six terms, and all six peak low and
toward the sun azimuth:

1. `BETA_M` roughly doubles, 21e-6 to 38e-6 red, with `MIE_G` 0.76 to
   0.80 pushing more of it forward.
2. A second dust layer joins the bake integral, `BETA_DUST` 26e-6 red
   at `DUST_G` 0.86, the most forward-scattering term in the file.
3. Mie multiple scattering rises 0.4 to 0.65, plus a new dust multiple
   scattering term at 0.50.
4. Baked glow lobes add up to about 0.71 red radiance at the low sun
   azimuth, plus a 0.06 red floor all round, at current `sunScale`.
5. Baked dust shelves in `skyBake` add up to about 0.22 red in the same
   band.
6. The grazing pull widens, edge 0.26 to 0.34, and its tint lifts red
   by 15 percent, 0.97 to 1.12.

Each term is defensible alone. Together they compound inside the LUT,
and the LUT feeds skybox, SH ambient, specular reflection, and aerial
inscatter at once. Far dunes dissolve into this band through
`applyAerial`, so an overbright band also lifts the far field and can
leave it brighter than the mid-ground in front of it. The near-sky
lookup tilt dropping from 0.42 to 0.26 pulls short-path haze from
closer to this same band, with a 1.07 red tint on top. The two-lobe
aerial forward term adds 5 percent at 25 degrees from the sun, 17
percent at 45 degrees, and 43 percent at 90 degrees, so side-on haze
brightens across the whole frame, not only toward the sun.

One offset exists. Animated dust veils mix toward a bounded colour,
about 1.11 red at most, with mix factor capped at 0.30. Veils can pull
a hot horizon down. Cirrus also thins, `cloudAmount` 0.55 to 0.32 and
alpha 0.62 to 0.50. Neither offset touches the baked LUT, so SH ambient
and aerial inscatter keep the full stacked gain.

Recommendation: land the Step 2 subset first, which keeps items 1, 3,
and 6 and leaves the second dust layer, baked glow, and shelves out.
Then add one baked term per gate shot, starting with the shelves at
half strength, since their 0.22 red peak is the smallest and smoothest.

## Risk 4: beam and sky disagree on dust extinction

CPU `tauM` matches `BETA_M * H_MIE` per channel, which is correct and
worth keeping. The second dust layer has no CPU counterpart. Its
vertical optical depth, `BETA_DUST * H_DUST`, is about 0.0169 red,
0.0124 green, 0.0072 blue. At air mass 4.37 for a 13 degree sun, the
beam reaching the ground should lose another 7 percent red, 5 percent
green, and 3 percent blue through that layer. The CPU beam keeps that
energy while the baked sky pays it. Direct light therefore runs a few
percent hot and slightly less red than the sky model implies. Small on
its own, and it stacks with Risk 1 in the same direction.

Recommendation: if the dust layer returns, extend CPU `tauM` by
`BETA_DUST * H_DUST` per channel in the same change. One line, and beam
and sky describe the same air again.

## Opposite risk: zenith and shadows going dark

Two changes pull brightness down. `MS_BOOST` drops 1.5 to 1.05, cutting
the blue multiple-scattering fill. Ground albedo drops from snow
0.83/0.86/0.91 to sand 0.55/0.41/0.27, so the bounce solve returns a
lower and warmer ambient floor. `ambientIntensity` 1.0 to 1.05 offsets
only 5 percent of that. Ridge albedo drops the same way, so the range
darkens while the horizon behind it brightens, which raises silhouette
contrast from both sides.

This split, bright horizon and dark shadows, is the desert read the
diff wants. The failure mode is crushed shadow detail on the worm and
rider against a blooming horizon. First compensation stays
`ambientIntensity` toward 1.15, per `r5-04-sky.md`. Raising exposure
instead would feed Risk 1 and Risk 2 at the same time.

## Gate checks for the owner

Four framings, real player POV: toward the sun with ridge in frame,
anti-sun horizon, zenith to horizon sweep, ridge feet where far field
meets sky. Pass signs: disc soft with gradation around it, horizon band
warm with visible falloff away from the sun, ridge edge free of halo
step, shadow side of the worm holding detail. Fail signs and first
trims, in order:

1. Bloom wall around the sun: cut the broad aureole lobes first, disc
   peak toward 28 second, bloom threshold last.
2. Far field brighter than mid-ground: halve the baked glow lobes,
   then check near-sky tilt back toward 0.34.
3. Orange anti-sun horizon: grazing tint blue 0.80 toward 0.86.
4. Crushed shadows: `ambientIntensity` toward 1.15, exposure untouched.

Cheap numeric probes beside the shot: `sunScale` 23.1 at Step 2
defaults, `sunRadiance` near (16.1, 12.5, 6.5), LUT maximum texel near
11 red at the sun-azimuth horizon. A LUT maximum well past 13 red at
pristine sun and exposure means the horizon stack landed too hot before
any post setting enters the argument.
