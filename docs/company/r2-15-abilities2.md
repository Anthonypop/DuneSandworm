# Round 2, Employee 15: Abilities II

Mission: Spice Bloom eruption glow, amber crystal refraction feel, Sand Vortex dust identity.
Files owned and touched: src/spells/bloom.js, src/spells/crystallize.js, src/spells/crystals.js, src/spells/vortex.js, src/shaders/crystal.fragment.wgsl, src/shaders/lib/crystal.wgsl, plus this report.
Spell APIs unchanged. Uniform and sampler interface of the crystal material unchanged. No new passes, no new texture fetches.

## Spice Bloom (bloom.js)

- Burst flash: the crater light spikes to roughly triple strength on the frame the crater opens, wider radius, hotter colour, gone inside a third of a second. The head light spikes with it. This gives the bloom pass a real peak to catch at eruption.
- Fallout ember light: the crater keeps glowing through the whole fallout window, one light, breathing wobble, decaying to zero at spell end. Before this, fallout grains fell through unlit air for most of the spell life. The ember starts as the column lights fade, so the shared four light pool stays within budget.
- Sand load curve: the column runs clear and glowing on the rise, dusty and opaque on collapse, through the existing milkiness parameter.
- Spice embers: a sparse second population in the burst, small glinting grains on high drag that hang over the crater and drift down through the ember light.
- Fallout curtain: one grain in five is now a glinting spice crystal among the dust, so the curtain sparkles as it settles.

## Amber crystal (crystal.fragment.wgsl, lib/crystal.wgsl, crystallize.js, crystals.js)

- Stronger refraction: index raised from about 1.31 to about 1.36 with a wider per channel spread. Facet edges throw a visible colour fringe against bright sand, which is the cheapest bent light cue available.
- Internal inclusions: ridged noise bands crawl inside the shard and hashed cell sparkles switch with view angle. Both ride the through light, so backlit shards glitter and frontlit shards stay calm. One noise3 call and one hash per pixel, crystal pixels only.
- Caustic pool: bright amber threads on the sandy foot where sun leaves the shard, grounding the refraction story at the sand line.
- Growth tip glow: a shard still spearing up or sinking away runs spice bright at the tip, cooling as it settles. Standing shards carry zero glow, so glow always means movement. Uses the existing vGrowth varying.
- Sun rim: thin amber edge where sun grazes the silhouette.
- Per shard tint: seed driven absorption scale, deep red amber through pale honey inside one cluster. Zero extra data. The tint channel in the data texture now stores the same value for any future shader path.
- Clearer tips: alpha eases down near the tip when seen face on.
- Shape: shoulder ring twists a few degrees against the base with a seed picked angle, base ring flares wider for a rooted read, growth curve gains a small overshoot snap near full height. Vertex count and data layout unchanged, and the shared include keeps beauty, shadow, and prepass shapes identical.
- Crystallize light: each shard breaking the surface kicks the forming light, thirty four small kicks across the planting window. An ember tail then holds a low caustic glow on the surrounding sand for several seconds, decaying so the light pool frees up. Spell active window extended to cover the tail. Trigger and update signatures unchanged.
- Amber dust: glint fraction raised, plus slow rising motes over the cluster heart.
- Sinking ease in crystals.js: eased sink curve, gentle at the sand line.

## Sand Vortex (vortex.js)

- Grain identity split: matte dust carries the mass, bigger thrown clods ride near the base, a thin slice of glinting spice crystals rides the whole spiral. Three sizes of thing in one column separates a dust devil from fog.
- Ground skirt: a low wide sheet of dust races outward along the stripping ring, tangential first. It shows where the sand came from and hides the seam between column and dune. About twelve extra grains per frame at 60 fps, well inside the 8192 particle pool.
- Helix breathing: each strand swells and pinches on its own phase, one slow term inside the spine sample rate.
- Froth profile: spice froth concentrates at the grinding base and the tearing top, calmer through the waist.
- Dust load waves: milkiness surges per strand on split phases, so density travels around the column.
- Rotating light pulse: intensity pulses three times per spin turn, once per helix passing, and the colour deepens at full envelope.

## Checks run

- node --check on bloom.js, crystallize.js, crystals.js, vortex.js: all pass.
- npm run build: passes, exit 0, built in 26.75s. WGSL ships as raw strings through Vite, so the build proves bundling only. WGSL compile stays unproven on this VM, which has no WebGPU adapter.
- Brace and paren balance checked on both WGSL files. New shader names checked against existing varyings, uniforms, and noise library functions (noise2, noise3, hash33 all exist in lib/noise.wgsl).
- Em dash scan across all six owned files: clean. Three leftover em dashes in lib/crystal.wgsl comments removed, along with stale ice wording.

## Cost notes

- Crystal fragment adds one noise3, one noise2, and one hash33 per crystal pixel. Crystal screen coverage is small, so Medium preset cost is negligible.
- Bloom and vortex add no shader cost. Extra particles: about 120 embers per Bloom cast, about 470 extra live skirt grains during Vortex. Both small against the pool.
- Light pool: Bloom peaks at three slots briefly during collapse overlap, Vortex one, Crystallize one. Simultaneous casts can still exhaust the four slot pool, and the pool drops extra lights silently by design.

## Risks and requests for CEO

- Ride POV screenshot still needed on Anthony desktop Chrome to judge flash strength, fringe width, and skirt density. Values are tuned by reasoning, and the screenshot gate is the real test.
- If the burst flash reads too hot after the post round bloom threshold changes, trim the 58.0 flash term in bloom.js first.
- crystal.vertex.wgsl still carries ice era comments. That file sits outside my ownership this round. A comment sweep there would finish the rename.
