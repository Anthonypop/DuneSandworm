# Dept A7 Glossary: engine words in plain words

Source: `~/workspace/snowflow-reference` README plus `src/` comments, read 2026-12-20.
Rule for reading: each term gets one plain meaning, then where Snowflow uses it, then the sand version for DuneSandworm.

## The whole picture first

Think of one frame as a kitchen line:

1. CPU (the manager) decides where things are.
2. GPU (the fast cook) draws millions of tiny triangles.
3. Shaders are the recipes the GPU follows.
4. Textures are trays of numbers the recipes read.
5. Post-processing is plating: glow, blur, colour, grain.

Snowflow twist: almost nothing is loaded from art files. Code and maths make the land, sky, person, cloth, water and ice at load time. That is why the words below keep saying bake, procedural and shader.

## 1. The platform

**WebGPU**: the browser door to the graphics card. Newer and faster than WebGL. Snowflow needs it and has no WebGL fallback. Sand version: same door, same browser rule.

**Babylon.js**: the helper library that talks to WebGPU, owns the scene, camera and render targets. Snowflow uses Babylon for plumbing and writes its own hard parts by hand. Sand version: keep Babylon as plumbing, keep our custom shaders.

**WGSL**: the language shaders are written in for WebGPU. Files end in `.wgsl`. Sand version: every sand, sky and worm look lives here.

**Shader**: a small program that runs on the GPU, many times in parallel. One recipe, millions of cooks. Sand version: one sand recipe colours every grain patch on screen.

**Vertex shader**: runs once per corner point of a triangle. Its job is placement: where does this point sit in the world and on screen. Snowflow places terrain, wake and cloth here. Sand version: dune height and worm shape get decided here.

**Fragment shader**: runs once per screen pixel covered by a triangle. Its job is colour: light, shadow, sparkle, fog. Sand version: sand colour, glints and heat haze colour live here.

**Mesh**: a net of triangles that makes a surface. Points plus triangles joining them. Sand version: the dune field is one big mesh, the worm is another.

**Vertex**: one corner point of a mesh. It can carry extra numbers, like a grid address or a bone number. Snowflow terrain vertices carry only grid index and ring level. Sand version: our dune vertices can stay just as light.

**Triangle**: the smallest flat piece the GPU draws. Snowflow draws about 353,000 per frame. Sand version: more triangles near the camera, fewer far away.

**Draw call**: one order from CPU to GPU saying draw this mesh with this recipe. Fewer orders means less overhead. Snowflow runs 15 to 19 per frame. Sand version: keep the count low, one draw for all dunes.

**Pipeline**: a ready to run bundle of shaders plus fixed settings like blending and depth rules. First use can stall while it compiles. Snowflow warms every pipeline behind the loading screen. Sand version: warm worm, sand and spray pipelines before play starts.

**Uniform**: a shared setting passed into a shader, like sun direction or time. Every pixel reads the same value. Sand version: wind bearing and sun angle travel this way.

**Varying**: a value the vertex shader hands to the fragment shader, smoothed across the triangle. Depth and world position travel this way. Sand version: height and slope reach the sand colour step this way.

**Include**: a shared shader chunk pasted into many shaders, kept in `src/shaders/lib/`. One fix lands everywhere. Sand version: one shared sand light chunk for dunes, wake and worm dust.

**Procedural**: made by code and maths at load or run time, with no art file behind it. Snowflow terrain, sky, person and fur are procedural. Sand version: dunes, worm skin and spice sparkle can be procedural too.

**Bake**: compute something slow once, store the answer in a texture, read it cheaply every frame. Snowflow bakes terrain height and sky colour. Sand version: bake dune height once, read it all session.

**Texture**: a grid of numbers stored on the GPU. It can hold colour, height, depth or bone positions. Snowflow stores bones and cloth points inside a texture. Sand version: worm spine points can ride in a texture the same way.

**Texel**: one cell of a texture, like one pixel of the stored grid. Snowflow deformation texels cover 3.9 cm each. Sand version: smaller texels mean sharper worm tracks, at more memory cost.

**Render target**: a texture the GPU draws into instead of the screen, so a later step can read it. Shadow maps and post steps use these. Sand version: depth and glow each need one.

**VRAM**: memory on the graphics card. Snowflow uses about 350 MB. Sand version: big height and shadow textures eat most of it, watch the total.

**Typed array / staging array**: a pre sized block of numbers on the CPU, refilled each frame and uploaded in one go. No new memory per frame means no garbage pauses. Sand version: worm spine and particle data should upload this way.

**Allocation**: asking for new memory. In a frame loop it causes stutters, so Snowflow allocates at build time only. Sand version: zero allocation per frame is the house rule.

## 2. Land: dunes under the snow

**Heightfield**: a map that stores one height for each ground position, like a relief map. Snowflow bakes a 4096 by 4096 height texture. Sand version: our dune map, same idea, sand heights.

**Gradient noise**: smooth random bumps made from maths, layered at several sizes to feel natural. Snowflow layers broad ridges, swell, drifts and rocks. Sand version: broad dune ridges plus medium drifts plus small ripples.

**Analytic derivative**: the slope of the maths worked out exactly by formula, instead of guessed from neighbours. Gives clean lighting normals. Sand version: exact dune slope for light and for worm steering.

**Anisotropic**: shaped differently along one direction than across it. Snowflow dunes stretch along the prevailing wind. Sand version: wind stretched dunes with a steep lee face, exactly our look.

**Lee face**: the sheltered steep side of a dune, away from the wind. Snowflow shears drifts to make it asymmetric. Sand version: the face the worm bursts over.

**Clipmap / geometry clipmap**: nested square rings of mesh around the player, fine near, coarse far, like map zoom levels stitched together. Snowflow uses 8 rings out to about 870 m in one draw call. Sand version: our whole desert in one mesh, detail follows the rider.

**Ring level**: which clipmap ring a vertex belongs to, so the shader knows its spacing. Sand version: tells the shader how far apart dune points are at that distance.

**CDLOD morphing**: smoothly sliding coarse ring points toward fine positions so detail fades in with no visible pop. Sand version: stops distant dunes from jumping as you ride.

**Displacement**: actually moving mesh points up or down by a stored height, so the silhouette changes. Stronger than a colour trick. Sand version: tracks and berms push real dune geometry.

**Normal**: an arrow pointing straight out of a surface. Lighting reads it to decide bright or dark. Sand version: dune slope arrows drive sun shading and sparkle.

**Multi-scale normals**: slope detail layered at several sizes, big slope plus ripples plus grain. Sand version: dune face plus wind ripples plus grain sparkle, all in one light answer.

**Sastrugi**: hard wind carved snow ridges and grooves. Snowflow builds them with maths in the shader. Sand version: wind ripples and knife edge crests on sand.

**Triplanar**: projecting detail texture from three directions and blending, so steep faces do not smear. Sand version: keeps grain detail clean on steep dune faces and rock.

**Grounding sample**: reading the same height map the GPU draws, on the CPU, so feet sit exactly on the visible ground. Sand version: worm belly and rider feet sample the drawn dune, never a second guess.

## 3. Snow and sand shading

**Diffuse**: soft matte light, bright when a surface faces the sun, dark when it turns away. Sand version: the base sun wash on a dune face.

**Wrapped diffuse**: diffuse light allowed to wrap a little around the edge, faking light bouncing inside snow. Sand version: softens the terminator line on dunes at low sun.

**Subsurface / back-scatter**: light entering a material, bouncing inside, and leaving nearby, often tinted. Snow glows blue through a berm crest. Sand version: warm glow through a thin sand lip at sunset, used gently.

**Specular**: the shiny highlight where light reflects toward your eye. Sand version: sheen on packed sand and on worm skin.

**GGX**: a standard maths model for that shiny highlight, with rough surfaces spreading it wide. Sand version: one roughness knob from matte sand to glossy ice or wet skin.

**Glints**: tiny bright sparkles from single grains catching the sun. Snowflow gates them to grazing angles. Sand version: spice flecks and quartz sparkle at low sun.

**Grazing angle**: looking almost along a surface instead of down at it, like sunset across a field. Sparkle and reflection grow here. Sand version: the money angle for dune crests.

**Ambient / SH ambient**: soft fill light from the whole sky, stored compactly as spherical harmonics, a few numbers per colour channel. Sand version: sky fill in shadowed dune bowls, tinted by our sky.

**IBL (image based lighting)**: lighting from a stored picture of the sky, so reflections and fill match the visible sky. Sand version: worm skin reflections carry the desert sky colours.

**HDRI**: a captured photo of a real place with very bright and dark values, often used for IBL. Snowflow skips it and computes the sky, so the sun slider stays honest. Sand version: computed sky wins for the same reason.

**LUT (lookup table)**: a precomputed answer grid. Feed in a direction or value, read the answer out. Snowflow sky and detail live in LUTs. Sand version: sky colour and sand detail read from LUTs each pixel.

**Mip / mip level**: smaller pre shrunk copies of a texture, used when it appears far away, to stop shimmer. Sand version: distant dune detail reads a small mip and stays calm.

**Surface state channels**: extra stored numbers per ground point, like compression, wetness and ice, that the material reads. One material, many looks. Sand version: packed, loose, damp and spice dusted sand as channels.

**Aerial perspective**: distant things fading toward sky colour because air sits between you and them. Sand version: far dunes haze into the horizon colour.

## 4. Shadows

**Shadow cascade**: one shadow map covering a distance band. Snowflow uses three: near sharp, far wide. Sand version: rider shadow sharp, far dune shadows cheap.

**Shadow map**: a texture drawn from the sun point of view, storing how far the first surface is. Pixels compare against it to know if they sit in shade. Sand version: worm shadow on sand comes from this.

**Caster**: anything that can throw a shadow. Snowflow casters register the exact vertex program they render with, so shadows match the visible shape. Sand version: worm, rider and wake all register as casters.

**PCSS**: shadow filtering that searches for blockers, estimates how wide the soft edge should be, then blurs by that amount. Contact shadows stay tight, distant ones soften. Sand version: worm belly shadow tight, head shadow soft.

**Penumbra**: the soft grey fringe of a shadow. Sand version: its width sells sun size and height above ground.

**Poisson filter**: blur samples scattered in a fixed random looking pattern, hiding banding. Sand version: smooth shadow edges with few samples.

**Texel snapping**: locking the shadow map grid to world steps so shadows stop swimming as the camera moves. Sand version: stable crest shadows while riding.

## 5. Deformation: tracks that remember

**Deformation buffer**: a stored map of ground changes: how deep, how much mass moved, how packed, how icy. Feet, wake and spells all write into it. Sand version: worm trench, rider tracks and blast craters share one buffer.

**Brush**: one write into that buffer, like a stamp with size, depth and softness. Snowflow routes every writer through one `brush()` call. Sand version: worm body, tail slap and footfalls each stamp through one call.

**Berm**: the raised ridge of pushed aside material beside a trench. Snowflow stores displaced mass so berms rise beside tracks. Sand version: the twin ridges beside a worm furrow, the key read at speed.

**Ping-pong**: two buffers taking turns, one read while the other is written, swapping each frame. Needed because a shader cannot safely read and write the same grid. Sand version: our track buffer ping-pongs every frame.

**Toroidal addressing**: wrapping coordinates with `fract(worldXZ / size)` so the map window follows the player forever with no copying, like a looping tile. Sand version: an 80 m track window that rides with the worm across an endless desert.

**Splat**: stamping a soft round blob of change into a buffer. Sand version: each footfall and spray hit splats a small dent.

**Diffusion / slump**: stored change slowly spreading and settling, loose berms faster than packed trench floors. Snowflow keeps about 71 percent of trail depth after a minute. Sand version: furrow walls slump, wind fills the trench, old tracks soften.

**Anisotropic diffusion**: spreading faster in one direction than another, here along wind and slope. Sand version: tracks fill from the upwind side first.

**Beauty pass**: the main colour drawing pass, the one you finally see, as opposed to helper passes like depth or shadow. Sand version: tracks must displace geometry in the beauty pass and in shadow passes, so they self shadow.

**Self-shadow**: a surface shadowing itself, like a berm shading its own trench. Sand version: furrow walls shade the trench floor at low sun.

**Silhouette**: the outline edge of a shape against the background. Real displacement breaks it, colour tricks cannot. Sand version: berms and worm back must break the dune outline.

## 6. Body, cloth and motion

**Skeleton / bones**: a chain of joints that pose a body. Snowflow uses 18 bones from a table of numbers. Sand version: rider bones, and a long bone chain option for the worm.

**Bind pose**: the rest pose the mesh was built in, before any animation bends it. Sand version: rider neutral pose, worm straight pose.

**Loft / swept ring**: building a tube by stacking rings along a path and joining them. Snowflow lofts limbs, cowl and boots this way. Sand version: worm body segments and rider limbs from rings.

**Skinning / blend-skinned**: mesh points follow bones with weights, so a point near an elbow follows both arm bones and bends smoothly. Sand version: rider sleeves and worm skin bend without creasing.

**IK (inverse kinematics)**: given where a foot or hand must land, solve the joint angles to reach it. Snowflow plants feet, then two bone IK reaches for them. Sand version: rider feet stay glued to the worm, hands reach reins.

**Gait / stance and swing**: the walking cycle split into foot planted on ground, then foot swinging forward. Snowflow advances gait by distance travelled, so feet never slide. Sand version: any on foot section keeps planted feet, no skating.

**Locomotion**: the system that turns input and physics into body motion. Sand version: riding, surfing sand and walking share one motion state.

**Verlet cloth**: cloth simulated as points linked by distance rules, moved by keeping their last position and applying forces. Simple and stable. Snowflow robe and mantle use it. Sand version: rider scarf and cloak, our hero cloth.

**Constraint**: a rule the simulation must keep, like two cloth points staying a set distance apart, or a hem staying above ground. Sand version: scarf length, bending stiffness and ground clearance as constraints.

**Capsule collider**: an invisible pill shape the cloth cannot enter, used for arms, torso and legs. Sand version: scarf slides around rider body and worm back.

**Catmull-Rom reconstruction**: a smooth curve through coarse points, evaluated in the shader, so a coarse cheap simulation renders as a smooth surface. Sand version: simulate scarf coarse, render it silky.

**Tessellation**: how finely a surface is split into triangles for drawing. Decoupled from simulation cost in Snowflow cloth. Sand version: scarf smoothness costs triangles, not simulation time.

**Shell fur**: the same rim ring drawn many times, each layer pushed out a little, cut into strands by a pattern test. Cheap fur with real depth. Sand version: worm mouth bristles or rider hood trim, if wanted.

**Alpha test**: discarding pixels whose pattern value falls under a cutoff, making hard edged strands or leaves. Sand version: bristles and torn cloth edges.

**Spring arm**: an invisible arm holding the camera behind the player, with spring smoothing and ground clearance. Sand version: chase camera that floats over crests without clipping dunes.

## 7. Wake, water and spells

**Spine**: the centre path of a moving thing, stored as a line of points. Wake, water strands and spells all build from a spine. Sand version: the worm spine is our master path for body, wake and spray.

**Swept mesh**: a surface built by sweeping a cross-section shape along a spine. Snowflow wake and water are swept meshes, placed in the vertex shader from a small data texture. Sand version: sand wake walls sweep along the worm path.

**Lattice**: a fixed grid of placeholder vertices whose real positions are computed in the shader. Same buffer serves a short or long wake. Sand version: one wake lattice, any length, same cost.

**Parallel-transported frame**: carrying an up and side direction along a curve without sudden twists, so a tube does not corkscrew. Sand version: worm body and water ribbons stay untwisted through turns.

**Curl**: one knob running a wake cross-section from low bank to a lip hanging over its own face. Sand version: carve strength drives sand wall curl.

**Foam channel**: a stored number along a water strand saying how foamy that part is. Sand version: dust density channel along the sand wake.

**Ballistic grains**: particles flung with real gravity arcs, as opposed to a slow curtain hugging the crest. Sand version: two spray populations, curtain plus flung grains, same split.

**Particle pool**: a fixed set of particles recycled through a free ring, dead ones reused, emission dropped when full. No allocation, hard cap. Sand version: sand spray, dust and spice motes share pooled systems.

**Billboard**: a flat quad that always faces the camera, used for spray and soft puffs. The shader expands one particle into four corners. Sand version: every spray grain cluster is a billboard.

**Refraction**: light bending as it passes through water or ice, shifting what you see behind it. Snowflow fakes the behind view from the sky LUT, no scene copy needed. Sand version: heat shimmer and any water or crystal effect can borrow the trick.

**Index of refraction**: how strongly a material bends light. Three lookups at three indices give colour fringing. Sand version: crystal and lens effects only, keep subtle.

**Chromatic dispersion**: colours bending by slightly different amounts, splitting white light into fringes. Sand version: edge fringing on ice or crystal, never on plain sand.

**Absorption**: light losing strength and colour as it travels through a material, tinting by path length. Sand version: deep water tint, or dust cloud density tint.

**Dynamic light pool**: a small fixed set of extra lights, four in Snowflow, that spells declare each frame and every material reads. Sand version: explosion, spice glow and rider lamp share four slots.

**Depth writing with alpha blending**: transparent ice that still records depth, so you see snow through it and never one prism through another. Sand version: crystal shards and glassy spice crust.

**Screen-space derivatives**: measuring how fast a value changes across neighbouring pixels, used to get exact flat facet normals. Sand version: hard flat crystal facets with sharp edges.

## 8. Sky and far mountains

**Nishita sky model**: a physics based sky calculation, integrating sunlight scattering through air. Sun angle drives horizon warmth, zenith colour and ambient tint together. Sand version: one sun slider moves our whole desert mood honestly.

**Single scattering**: light bouncing once off air before reaching your eye. The base sky term. Sand version: main sky gradient.

**Multiple scattering**: light bouncing many times in air and off the ground, filling shadows with blue. Snowflow approximates it and solves the snow bounce. Sand version: sand bounce fills shadowed bowls with warm light.

**Rayleigh scattering**: air scattering short blue wavelengths far more than red, which is why sky is blue and sunset is red. Sand version: same physics, dustier air shifts it amber.

**Extinction / inscatter**: light removed along a view ray, plus sky light added back along it. Together they make haze. Sand version: distance haze over the erg, dust storm density knob.

**Equirectangular LUT**: the whole sky stored as a wrapped rectangle texture, direction in, colour out. Sand version: sky lookup for lighting, reflection and refraction.

**Raymarching**: stepping along a view ray in small increments, testing a maths shape at each step, until a hit. Snowflow far mountains are raymarched on the skybox with no geometry. Sand version: far dune ranges and rock mesas with zero mesh cost.

**Skybox**: the background shell drawn behind everything, carrying sky and far range. Sand version: sky, sun disc and far ranges live here.

**Analytic normals (far range)**: exact slope arrows from the mountain maths, so ridges light and shadow each other. Sand version: far mesas shade themselves at sunset.

## 9. Post-processing: the plating

**Post chain**: a series of full screen steps after the scene draws: anti-aliasing, glow, shafts, blur, colour. Snowflow post costs about 1.1 ms of a 3.22 ms frame. Sand version: budget post as its own line item.

**Depth prepass**: drawing the scene once early just to record distance per pixel, plus a mask for special surfaces. Later steps read it instead of redrawing. Sand version: feeds anti-aliasing, shafts, blur and reflections.

**Linear view depth**: true distance from camera stored as a plain number, easy maths for fog and blur. Sand version: one depth number drives haze, focus and shafts.

**TAA (temporal anti-aliasing)**: smoothing jagged edges by blending this frame with reprojected past frames. Sand version: clean dune crests in motion, our main edge fixer.

**Jitter / Halton jitter**: shifting the camera projection by a tiny planned pattern each frame, so TAA gathers subpixel detail over time. Sand version: frozen per frame so prepass and beauty pass agree exactly.

**Reprojection**: finding where a pixel sat last frame, using depth and camera motion, to fetch its history colour. Sand version: history follows the moving worm and dunes.

**Variance clipping**: rejecting history colours that fall outside the range of current neighbours, stopping ghost trails. Sand version: no smearing behind fast worm turns.

**History fetch**: reading the stored past frame, with a five tap Catmull-Rom filter for sharpness. Sand version: sharp history keeps crest lines crisp.

**Bloom**: glow around very bright things, made by blurring a thresholded copy and adding it back. Snowflow thresholds in exposed units so only sun, glints and lit spray glow. Sand version: sun disc and spice sparkle glow, sand stays matte.

**Karis averaging**: weighting bright samples down during bloom shrink steps, stopping single hot pixels from flickering. Sand version: stable glint glow.

**Volumetric light shafts**: sun rays through air, computed by integrating sky visibility toward the sun. They fade out at high sun by themselves. Sand version: god rays over crests at dawn, dust makes them stronger.

**Depth of field / circle of confusion**: focus blur, slight in Snowflow, focal plane tracking the camera arm length. Circle of confusion is the blur size for each pixel. Sand version: gentle background softness, never blur the worm.

**SSR (screen-space reflections)**: reflections traced inside the already drawn image, gated here to ice only by a mask. Sand version: only if we add water, glass or polished crystal.

**Tonemapping / AgX and ACES**: squeezing very bright scene values into screen range with a film like curve, protecting highlights from clipping to flat white. Sand version: sun and bright sand keep detail instead of blowing out.

**Exposure**: overall brightness scaling before tonemapping, like camera exposure. Sand version: one slider for dawn to noon feel, paired with sun angle.

**Contrast-adaptive sharpen**: edge sharpening that backs off in high contrast areas, undoing TAA softness without halos. Sand version: crest lines and worm scales regain bite.

**Grain and vignette**: fine film noise plus darkened corners. Sand version: light grain hides banding in sky gradients, vignette focuses the eye.

**Banding**: visible steps in a smooth gradient, like sky bands. Grain and dither break it up. Sand version: watch dawn sky gradients first.

## 10. Performance words

**Frame time / GPU frame**: milliseconds to draw one frame. Snowflow totals 3.22 ms at 2560 by 1440 on an RTX 5070 Ti. Sand version: our budget anchor, measured the same way.

**Millisecond budget**: time available per frame at a target rate, about 11.1 ms at 90 FPS. Snowflow keeps 7.9 ms headroom. Sand version: headroom is where worm and storm effects will spend.

**Timestamp query**: GPU timer marks around work, giving true GPU cost per system. Sand version: overlay shows sand, worm, post and sky costs separately.

**Median / 95th / 1 percent low**: typical frame, bad frame, and worst sliver of frames. Smoothness lives in the worst sliver. Sand version: judge builds by 1 percent low, not average FPS.

**CPU breakdown**: per system CPU time in the overlay, labelled cpu because GPU rows are whole frame totals. Sand version: tells us if cloth, spine or particles eat the CPU.

**Warm-up / isReady gate**: forcing every material and pipeline to compile and draw once behind the loading screen, so first spell cast never stalls mid frame. Sand version: first breach, first spray and first ability all pre warmed.

**Debug views**: overlay modes showing normals, depth, cascade coverage, deformation buffer or raw shadow map as colours. Sand version: our first tool when a track or shadow looks wrong.

**Overlay sliders**: every art parameter live in the F1 overlay, sun angle to exposure. Sand version: tune dune, wind and glow live, then bake the chosen numbers into settings.

## 11. Quick translation table

| Snowflow word | Sand word for DuneSandworm |
|---|---|
| snowfield clipmap | dune field clipmap |
| deformation buffer | track and trench buffer |
| berm | furrow ridge |
| sastrugi | wind ripples |
| subsurface blue glow | warm lip glow, gentle |
| surf wake | sand wake wall |
| spray curtain | dust curtain |
| spells | abilities |
| water strand | sand or spice strand |
| crystallise prisms | crystal shards |
| robe cloth | rider scarf and cloak |
| shell fur | mouth bristles |
| far range raymarch | far mesas and dune ranges |
| snow bounce | sand bounce |
| ice channel | packed or glassy sand channel |

## 12. How to use this glossary

1. When a report uses a hard word, find it here first.
2. Read the plain meaning line only. Skip the rest until curious.
3. If a word is missing, flag it for Dept A7 and it gets added with a sand translation.
