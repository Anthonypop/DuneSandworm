# Employee 3, Deformation Engineer

Mission: deep wide trench and berms behind a giant worm, sand slump and refill tuning.

## What changed

### src/character/snowContact.js
- The surf writer is now a worm trench. Cut radius 1.35 m (2.7 m across), widening to about 3.3 m at full speed, elongation 2.2 so stamps overlap into one channel at surf speed. Old groove was 0.6 m across.
- Simulated floor depth: 1.38 m at 7 m/s, 1.52 m at 14 m/s, 1.65 m clamp at 20 m/s and above. Berm crests near 1.5 m each side of the centre line, about 0.82 m tall straight, outer spoil ridge near 3.2 m from centre. Floor to crest relief is roughly 2.5 m.
- Carve asymmetry kept and softened: full carve gives a 0.95 m capped wall on the outside and about 0.67 m inside, so the wall grows without flat-topping across a wide band.
- New trench spray along both berm lines, owed per metre travelled (7 to 20 grains per metre, capped 42 per frame), outward, up, and backward, heavier and faster on the outside of a carve. Uses the existing spray emit API including its drag parameter.
- Breach guard: if the controller exposes `airborne`, trench stamps pause in the air and touchdown stamps one landing crater plus a 48-grain spray burst. Inert until that flag exists.
- Footfall and walking scuff writers keep boot scale on purpose, for scale contrast and for surf blend transitions.
- Class name, constructor, and update signature unchanged.

### src/terrain/deformation.js
- Window coverage 80 m to 112 m, so the trench fade starts near 45 m behind the rider. Texels: 5.5 cm at 2048, 10.9 cm at the 1024 medium preset, still about 25 texels across the trench floor. Terrain reads `deform.size`, so the change propagates with no other edits.
- Clamps at worm scale: maxDepth 0.55 m to 1.65 m, maxBerm 0.34 m to 0.95 m, still scaled by the existing settings.
- Brush API unchanged. The `ice` parameter name stays for callers; docs now describe the channel as packed spice crust.

### src/shaders/deformSim.fragment.wgsl
- Sand refill, roughly five times faster than snow: berm diffusion 0.012 to 0.090, depression diffusion 0.004 to 0.020, wind infill 0.002 to 0.006 with a stronger pull into the trench.
- Slump 0.002/s to 0.012/s, so half the shared berm mass falls back within about a minute.
- New angle-of-repose term: berm mass above 0.38 m settles with excess halving in roughly 25 seconds, even on ridge texels with little depression to trade against.
- Decay time constants: depression 400 s to 170 s, berm 250 s to 95 s, compression 300 s to 150 s, crust 900 s to 500 s. A one-minute-old trench still reads deep; a five-minute-old one has mostly healed.
- Brush profile: wider flat floor (smoothstep start 0.42 to 0.55), broader softer berm ring (centre 1.04 to 1.08, falloff 3.4 to 2.6), stronger berm grain.
- Em dashes scrubbed from all three owned files. Snow wording replaced with sand wording, apart from internal channel and include names kept for API stability.

## Checks
- `node --check src/character/snowContact.js` passed.
- `node --check src/terrain/deformation.js` passed.
- Numeric stamp-accumulation simulation of a straight run at 60 fps for speeds 7, 14, 20, 26 m/s and full carve both ways; depths and berm heights above come from that run. Rates were retuned once after the first simulation showed floor and crest both saturating their clamps at every speed.
- Grep confirmed zero em dashes in the three owned files and no remaining SURF_WIDTH or SURF_ELONG references.
- WGSL checked by reading only; no WGSL compiler was available on the VM and the build belongs to CEO integration.

## Risks
- The 112 m window coarsens texels at medium preset. Boot prints and small ability marks will look softer; the worm trench gains more than they lose. Worth an eyeball at Medium during integration.
- Deeper clamps also raise the ceiling for ability brushes, so repeated ability stamps in one spot can dig deeper than before. Amounts per stamp stayed small; watch Spice Bloom and Sand Vortex spots in playtest.
- Spray origin uses controller position height plus 0.15 m. If the rider figure and worm back sit well above controller height, the spray line may read low against the worm body. One constant to lift once worm geometry lands.
- Spray adds up to about 440 grains per second at full speed on top of the particle system work from Employee 12. Pool capacity is 5120; combined density needs a look in integration.
- Faster refill means circling back over an old trench shows a healed scar sooner. That is the sand fantasy, and refillRate in settings still scales the whole system.

## Requests for CEO
1. Employee 11, controller: please expose a boolean `airborne` on the controller during the breach arc. The trench pause and landing crater in snowContact.js already read it and stay inert until it exists. A landing impulse value would let the crater scale with fall height; current crater is fixed size.
2. Employee 13, wake: trench berm crests sit near 1.5 m each side of centre, outer ridge near 3.2 m. Please match wake wall width to those lines so the airborne wave lands on the spoil ridge.
3. Employee 2, sand shader: compression channel now saturates along the trench floor and the crust channel is documented as spice-darkened packed crust. A spice-orange tint keyed to compression will land exactly in the trench.
4. Settings labels owned by Employee 26: deformDepth and deformBerm sliders now scale a 1.65 m and 0.95 m base. Default 1.0 is the tuned look.
