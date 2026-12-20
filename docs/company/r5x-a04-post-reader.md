# A4 Reading Academy: post chain teach-back

Sources read line by line in the pristine tree `~/workspace/snowflow-reference`:
`src/post/postChain.js` (496 lines), all eight shaders in
`src/shaders/post/` (ssr, taa, shafts, bloomDown, bloomBlur, dof, tonemap,
sharpen), the shared include `src/shaders/lib/postCommon.wgsl`, plus the
exposure default and its comment in `src/core/settings.js`. Read only.
Nothing in the reference tree was changed.

One path correction for the record: the shaders live at
`src/shaders/post/`, there is no top level `shaders/post/` directory.

## 1. The chain in one breath

Nine passes, attached to the camera in this order in the constructor and
again in `this.passes`:

`ssr -> taa -> shafts -> bloomA -> bloomB -> bloomC -> dof -> composite
(tonemap) -> sharpen -> swapchain`

Everything before composite works in linear HDR half float. Composite is
the one place where exposure, bloom, shafts, contrast, the display
transform, vignette and grain meet, in that order. Sharpen runs last, on
display encoded values, in the only 8 bit target in the chain.

## 2. The Babylon sizing rule, the thing everyone gets wrong

Babylon chains post processes by having pass i render into pass i+1's
texture. So the `size` ratio declared on a pass sets the resolution the
previous pass renders at. The declared ratios are
`1.0, 1.0, 1.0, 0.25, 0.25, 0.0625, 0.0625, 1.0, 1.0`, and they produce:

| pass | renders at | reads | writes into |
|---|---|---|---|
| ssr | full | scene, depth (ice mask in `g.g`) | taa texture |
| taa | full | ssr result, `history[1-k]`, depth | `history[k]`, forced |
| shafts | 1/4 | depth only | bloomA texture |
| bloomA | 1/4 | `history[k]` bright pass, explicit `sourceTex` | bloomB texture |
| bloomB | 1/16 | bloomA output, explicit `sourceTex` | bloomC texture |
| bloomC | 1/16 | bloomB result via chain input, tent blur | dof texture |
| dof | full | `history[k]` as `sceneTex`, depth | composite texture |
| composite | full | dof result, `bloomNear`, `bloomFar`, `shaftsTex` | sharpen texture |
| sharpen | full | composite result | swapchain, 8 bit |

Consequences to memorise:

1. The odd ratios belong to the pass before. `bloomA` at 0.25 makes
   shafts quarter resolution. `dof` at 0.0625 makes bloomC sixteenth
   resolution, while dof itself renders full because composite declares
   1.0. Anyone "fixing" the dof ratio to 1.0 silently promotes bloomC to
   full resolution and pays for it every frame.
2. The forced output is the keystone. Each `update()` flips `_k` and sets
   `this.shafts._forcedOutputTexture = this.history[this._k].renderTarget`.
   Taa renders into shafts' texture, so the temporal resolve lands in a
   persistent full resolution history texture this class owns. That is
   how bloomA and dof can still read the resolved scene after the chain
   has dropped to bloom resolutions. Two history textures alternate
   because a pass may not sample the target it writes: taa reads
   `history[1-k]`, writes `history[k]`, bloomA and dof read `history[k]`.
   Shafts itself allocates no target of its own in the process.
3. Explicit sampler bindings appear exactly where the chain input is the
   wrong texture or the wrong resolution. Shafts never reads the scene,
   it marches depth and writes `sunColor * v`. Composite pulls
   `bloomNear` from bloomA output, `bloomFar` from bloomC output and
   `shaftsTex` from shafts output, all via
   `setTextureFromPostProcessOutput`.

## 3. Why every pass stays attached

Toggling a post process off in Babylon detaches it and reshuffles which
texture every remaining pass renders into, mid frame. So nothing ever
detaches. Each setting flips an `enabled` uniform or an amount, and the
shader early-outs into a full screen copy or a zero contribution. Ssr,
taa and dof copy through when off. Bloom and shafts zero out through
`bloomAmount` and `shaftAmount` in composite. Grain and sharpen zero
through their amounts. The cost is a fraction of a millisecond for a
settings overlay that is hidden by default.

History textures are half float RGBA, bilinear, clamped, no mipmaps, no
depth buffer, `REFRESHRATE_RENDER_ONCE` with an empty render list: the
scene never renders them, taa writes them directly. On resize both
resize and `_historyValid` drops to 0, because reprojection against a
differently shaped frustum and history in a differently sized buffer are
both garbage. `resetHistory()` does the same after a teleport.
`endFrame()` latches `_curViewProj` into `_prevViewProj` after
`scene.render()` and raises `_historyValid` by 0.5 per frame, so two
frames of grace pass before history at `1-k` is trusted.

## 4. Jitter, owned by this class

Taa needs the projection offset by a subpixel amount each frame, and
everything downstream must agree on the offset. `update(dt, streak,
focus)` runs after the rig moves the camera and before `scene.render()`:

1. Time accumulates. `speedStreak` and eased `focusDist` update when
   passed. Focus eases at `dt * 4.0` so a spring arm re-lengthening
   never snaps the focal plane. Default focus is 6.2 m.
2. Unfreeze the projection, copy unjittered view and projection, build
   `_curViewProj` and `_invView`. `projInfo` is
   `(tan(fov/2) * aspect, tan(fov/2))`, the pair every screen space pass
   uses to rebuild view positions with one multiply and no matrix.
3. Sun on screen for shafts: project `cam.position + sunDir * 2000`
   through the unjittered view projection. `TransformCoordinates` divides
   by w, so a sun behind the camera comes back mirrored. The honest test
   is the dot product of sun direction against camera forward, taken
   from the third column of the view matrix. `sunOnScreen` is 1 only
   when that dot exceeds 0.05. `sunColor` copies `sky.sunRadiance`.
4. Bloom knee recomputed, see section 8.
5. Jitter from Halton(2,3), 8 positions on [-0.5, 0.5] pixels, built by
   radical inverse. Low discrepancy means the accumulated pattern is even
   at every prefix length, which matters because history is constantly
   partially rejected and rarely gets a clean run of eight. Zero when
   taa is off. Converted to NDC as `(2*jx/w, 2*jy/h)`, added straight
   into projection matrix elements `m[8]` and `m[9]`, the two elements
   that shear clip x and y by w, then the projection is frozen so
   nothing recomputes it mid frame.
6. Flip `_k`, point shafts' forced output at `history[_k]`, advance the
   frame counter.

The depth prepass and the beauty pass both read
`scene.getTransformMatrix()`, so both get the same jittered matrix and
line up to the subpixel. If they disagreed, the resolve would integrate
two different samplings of the same surface.

## 5. postCommon: the coordinate agreement

One include, `snowPostCommon`, registered in
`ShaderStore.IncludesShadersStoreWGSL`, holds every convention the
screen space passes share. Getting it wrong is silent: a mirrored depth
lookup still produces plausible occlusion, just for a different part of
the frame.

- Babylon's WGSL processor multiplies `position.y` by a `yFactor` of -1
  for render targets and compensates in fragment for the swapchain. Net
  effect: `vUV` and `position.xy / renderSize` agree in every pass and
  both run bottom up. `vUV.y = 1` is the top of the image. NDC y is
  `vUV.y * 2 - 1`, a projected world point lands at `ndc * 0.5 + 0.5`,
  and no pass invents a flip.
- View space is left handed, +z forward, matching the camera.
- `POST_FAR = 9000.0` matches `DEPTH_FAR` in depthPass.js.
  `isBackground(z)` is `z > 4500`: sky, or a discarded fragment, where
  the prepass wrote nothing.
- `viewFromDepth(uv, z, projInfo)` rebuilds view position as
  `vec3(ndc.x * projInfo.x, ndc.y * projInfo.y, 1) * z`. The stored z is
  linear view depth, which for perspective is clip w. `uvFromView` is
  its exact inverse.
- `ignPost` is interleaved gradient noise, near blue over a 3x3
  neighbourhood, the cheapest per pixel dither taa resolves cleanly.
- `lumaPost` is Rec.709 luminance.
- `tonemapWeight(c) = c / (1 + luma)` and its inverse
  `tonemapUnweight` are Karis' pair. Averaging HDR samples with linear
  weights lets one 200 nit firefly dominate sixteen taps of ordinary
  snow. Averaging in compressed space keeps the mean where the eye
  expects it. Taa and the bloom prefilter both use it.

## 6. The passes, one by one

### SSR: reflections on ice only

Gated on the prepass mask, `g.g >= 0.02`, plus enabled and foreground.
Snow is a rough dielectric with F0 0.028 and the material's sky lookup
already gives its reflection exactly. The one specular surface is what
Crystallise leaves: hexagonal prisms at roughness 0.07 and the glaze in
the terrain ice channel. On frames with no Crystallise the pass costs
one fetch and a branch, which is why it can march at full resolution
when it fires. Strength is hardwired 1.0 in the binding.

The march: facet normal from depth neighbours right and up, exact on
flat prism facets, background neighbour means miss. Reflect the view
ray, reject rays heading back toward the eye (`R.z < 0.02`). 28 coarse
steps, stride `max(0.06, z * 0.035)` so the ray crosses roughly one
pixel per step near the surface, start jittered by `ignPost` to break
banding, geometric growth `stride * (1 + i * 0.16)`. A hit is depth
behind the buffer by less than `THICKNESS = 0.55` m, then 5 binary
refine steps. Screen edge fade over 0.10 of UV. Schlick with ice F0
0.045. What it buys: the ice already reflects sky correctly, this
replaces the sky estimate with the dune, trench or character actually
standing in the reflection direction, where the march can find it.

### TAA: the pass this content cannot do without

The snow material spends its detail budget below the pixel: discrete
crystal glints, three tiled grain scales, decimetre sastrugi, per pixel
dithered shadow rotation, two centimetre spray grains. All of it is
built to be resolved by accumulation. Without taa the field crawls.

Reprojection is depth based, deliberately. Almost everything is static
world geometry, so camera motion accounts for nearly all parallax. The
character, wake and spray are small, fast and high contrast, exactly
the case the neighbourhood clip rejects history for anyway. A motion
vector buffer would cost a second full screen target and velocity
outputs in five vertex programs to improve the part that already
refuses history.

Resolve steps: early out to current colour when disabled or history
invalid. Reconstruct the world point from depth with the jitter removed
first (`ndc - jitterNdc`), because the depth was rasterised through the
jittered projection and half a pixel is the difference between history
landing on the same surface or the far side of a berm crest. Project
into last frame's unjittered view projection, reject `w <= 1e-4` and
off screen UVs as disocclusion.

History fetch is a five tap Catmull-Rom, the largest quality decision
in the file. History is resampled at a fractional offset every frame
and fed back, so bilinear does not soften once, it convolves with a
tent kernel again and again, roughly ten applications at 0.9 feedback
standing still. The bicubic negative lobes undo most of that blur, five
bilinear taps by folding weight pairs into offset taps, clamped at zero
so undershoot never becomes a black fringe.

Clipping is variance based, mean plus or minus 1.35 sigma over the 3x3
neighbourhood in Karis weighted space. A min/max box over a field
containing discrete glints is enormous, one lit crystal opens it wide
enough to admit any ghost. The distribution tracks the surface and
ignores the outlier. NaN history is guarded twice, once by
`historyValid`, once by `raw != raw` falling back to the mean, because
a NaN survives a clamp and would propagate for the session.

Feedback starts at 0.90 and pulls down two ways: motion fade, up to
0.35 off at 64 pixels of travel, and clip fade, up to 0.45 off when
history had to be clipped hard, the signal that this pixel is a
different surface now. Final k clamps to [0, 0.97]. Mix in weighted
space, unweight, done.

### Shafts: radial integral of sky visibility

At a 13 degree sun every dune crest is a horizon occluder with the sun
just above it, the geometry that produces shafts. The effect switches
itself off at midday: weight falls with sun screen distance and
vanishes off frustum. Quarter resolution, the lowest frequency thing in
the frame, composite reads it back bilinearly.

Occlusion comes from the depth prepass: background means sky, sky is
where the beam gets through. 24 steps marching 0.82 of the way to
`sunUV`, short of 1.0 on purpose so it reads as light spilling past a
crest. Per step decay 0.955. Start dithered by a fixed `ignPost` hash,
spatial because taa has already run and cannot accumulate it away.
Accumulation squared, so a half occluded beam reads clearly dimmer.
Angular weight `1 - smoothstep(0.03, 0.68, length(d))` with aspect
correction so the falloff is round. Output is `sunColor * v`, radiance,
added in composite before exposure. Strength default 0.30.

### Bloom: two downs, one tent

BloomA is the bright pass at quarter resolution reading `history[k]`.
BloomB is a straight 4x reduction to sixteenth. BloomC is a nine tap
tent blur (weights 1,2,1 / 2,4,2 / 1,2,1 over 16) at sixteenth, spread
at twice a texel, widening the coarsest level into haze. A tent rather
than a box because composite upsamples bilinearly at 16x and a box flat
top makes the interpolation visible as facets.

The downsample kernel is Jimenez' 13 tap from the Call of Duty
presentation: a centre 2x2 box at weight 0.5 plus four corner boxes at
0.125 each. Tap spacing is twice a source texel, set in the bindings,
because each level is a 4x reduction and one destination pixel covers a
4x4 source block. A kernel spaced at one texel reaches half of it and
the missed half aliases into the glow. On a field emitting single
pixel glints by design, that shows as bloom that seethes.

On the prefilter level only, the five groups are Karis weighted by
`1 / (1 + luma)` before combining, then soft knee thresholded once. A
plain mean lets one glint dominate its group and the bloom flickers as
the glint field turns over, crawling sparkle arriving by the back door
after taa stabilised the glints themselves. The soft knee avoids a
visible contour where a smooth gradient crosses a hard threshold, and
on snow almost every gradient crosses it. Brightness measure is max
channel. Curve is `(th, th - knee, 2*knee, 0.25/knee)`.

### DOF: restrained on purpose

Focal plane tracks the character via the spring arm distance. Near
defocus keys to focus: `smoothstep(focus * 0.55, focus * 0.16, z)`.
Far defocus is absolute metres, `smoothstep(130, 620, z)`, sky counts
as fully far. The absolute far ramp is a shipped bug fix worth
remembering: keying far to `focus * 14` saturated at 87 m in a field
running to 870 m, so every dune past the player's sat at full circle
of confusion. The scene does not rescale when the player zooms, so the
ramp cannot either. Values are far more conservative than thin lens
physics, where nothing past about 12 m defocuses at all. What remains
is cosmetic softening of the last ridge, where aerial perspective has
already taken most of the contrast. Heavy defocus would compete with
aerial perspective, the scene's real depth cue, and win.

`maxCoc` is render height times 0.0024, 3.5 px at 1440p, scaled so the
look survives resolution and resolution scale changes. Under 1.5 px
radius the pass copies through, the branch almost the whole frame
takes, so only pixels past roughly 300 m or very near the camera run
the gather. The gather is 16 taps on a golden angle spiral, radius
scaled by square root for even coverage, rotation from `ignPost`. Each
tap is weighted by its own circle of confusion: a tap contributes only
if its blur circle is wide enough to reach this pixel. That one line
is the foreground bleed fix, blurred background cannot smear onto a
sharp silhouette.

### Composite (tonemap): everything defined relative to its neighbour

Order inside the shader, each step placed for a stated reason:

1. Radial speed smear on scene radiance before exposure. Six taps drawn
   toward frame centre, periphery only via
   `speedStreak * smoothstep(0.34, 1.05, radius)`, mixed at 0.88. The
   centre is what the player looks at, blurring it feels broken.
   `textureSampleLevel` because the loop sits under a non uniform
   branch where implicit derivatives are undefined. Skipped entirely at
   rest.
2. Shafts added in scene radiance, added rather than blended because a
   shaft is light arriving at the lens, so the tone curve rolls it off
   with everything else.
3. `c *= exposure`. The 0.105 rule is section 7.
4. Bloom added: `(near * 0.35 + far * 0.65) * bloomAmount`, weighted to
   the wide level because a tight halo on snow reads as artefact and a
   broad one reads as glare in air. Default strength 0.22.
5. Spindrift strands added in exposed linear, colour
   `(0.88, 0.94, 1.06)`, scaled `streak * 0.16`. Angular cells at 96
   around the circle, only cells with hash under 0.34 carry a strand,
   radial phase frequency 11 to 35 cycles with time streaming outward.
   At one cycle a strand is a line to the corner, at fourteen it is a
   two centimetre dash. Before the tonemapper so the shoulder rolls
   strands off instead of clipping them.
6. Contrast about middle grey in linear, `0.18 * pow(c / 0.18,
   contrast)`, default 1.14, applied before the curve so it pushes
   into the shoulder rather than clipping after it.
7. Display transform, mode uniform: 0 AgX, 1 ACES, 2 none.
8. Vignette 0.22 hardwired in the binding, slight, eye centring on a
   scene with no UI anchor.
9. One shared sRGB encode, exact piecewise curve.
10. Grain after the encode, default 0.022, hash of UV scaled to
    1920x1080 plus time offsets. After encode so it reads evenly
    across the range instead of vanishing in shadows.

AgX is the default because snow renders die at the tonemapper. The
scene is a huge bright low contrast surface, any curve saturating
early turns the field into a flat white sheet. AgX desaturates toward
white approaching the shoulder instead of hue shifting, and its
shoulder is long enough that a sunlit drift at 6x middle grey keeps
legible gradation. ACES, the Narkowicz fit, is offered for comparison
and visibly worse here: warm cast on bright snow, crushed last stop.
Mode none is a plain clamp, a debug view of exposed values.

AgX implementation: input matrix rotates into AgX primaries, log2
clamped to [-12.474, 4.026] EV, normalised, sixth order polynomial
contrast fit. Then `agxLook` at saturation 1.14 recovers a little of
the deliberate highlight desaturation so the cool shadow and warm
light split survives. Then the output matrix, then a 2.2 power. That
power is load bearing: the AgX polynomial emits display encoded
values, so its EOTF must be applied before the shared sRGB encode.
Skip it and the image double encodes, everything lifts toward mid grey
and the frame goes flat and milky, on snow indistinguishable from the
shader being wrong. ACES output is already display linear and takes no
such power. Every branch returns display linear ready for one encode.

### Sharpen: buying back what taa spent

Taa is a weighted average over eight subpixel positions and lands
softer than the jittered frame that went in. Sharpen runs after the
display transform because sharpening in linear HDR rings dark around
every specular highlight, overshoot measured in stops, and the eye
judges acutance after the tone curve. Four neighbour cross kernel,
`k = amount * 0.32`, default amount 0.55, output clamped to the local
min/max of centre plus cross neighbours. The clamp is the adaptive
part: a sharp edge steepens, a flat expanse of snow gains no halo it
has no gradient to justify.

## 7. The exposure 0.105 rule

Default in settings: `exposure: 0.105`, slider range 0.01 to 0.6. The
comment says measured, not guessed, and the arithmetic is the rule:

- Sunlit snow sits around 12 in linear radiance.
- 12 x 0.105 = 1.26 exposed.
- Contrast 1.14 about the 0.18 pivot takes 1.26 to about 1.65.
- In AgX log terms that lands near normalised 0.79 to 0.80, where the
  curve slope is about 0.09 per stop. Lit slopes still separate.
- Higher exposure pushes the whole lit field into the shoulder, slope
  collapses, every lit slope resolves to the same flat white sheet.
  That failure is the one this number exists to prevent.

Rules that follow:

1. Exposure is a placement decision for the dominant surface, not a
   brightness knob. 0.105 places sunlit snow just under the shoulder
   with gradation intact. If upstream radiance changes, exposure must
   be re-measured against the new snow value. Raising exposure to
   fight an upstream radiance failure blows out the field instead of
   fixing the cause.
2. Exposure applies once, in composite, after shafts and speed smear
   (scene radiance) and before bloom, spindrift, contrast and the
   curve. Anything added before that line scales with the slider.
   Anything added after is stated in exposed units relative to middle
   grey.
3. Contrast and exposure are a pair. Contrast about 0.18 multiplies
   exposed snow by about 1.31 at the default, so changing one without
   rechecking the other moves snow on the curve.
4. The AgX 2.2 power and the sRGB encode are part of the exposure
   chain. A milky flat frame at correct exposure points at a missing
   or doubled encode before it points at the 0.105 value.

## 8. One inconsistency in the pristine code, flagged plainly

The comments describe bloom thresholding in exposed units. PostChain
sets threshold 3.0 with knee 1.4, curve `(3.0, 1.6, 2.8, 0.1786)`, and
argues sunlit snow exposes to 1.26, so 3.0 sits a stop and a half
above the field and only sun disc, glints and lit spray reach it.
Composite comments agree, claiming the prefilter applied the same
exposure before thresholding and the knee sits at a fixed value.

The pristine bloomDown shader has no exposure uniform and bloomA reads
`history[k]` raw, in scene radiance. So as written, threshold 3.0 is
in scene units, well under sunlit snow at 12, and bloom energy scales
with the exposure slider in a way nobody tuned. The stated intent and
the wiring disagree. Any port or fix must change the uniform wiring
and the knee together in one diff: add exposure to the prefilter and
retune the knee into exposed units at the same time, or bloom energy
jumps by roughly the exposure factor. Copying the 3.0 threshold into
an exposed pipeline, or adding exposure while keeping 3.0, both break
the balance the comments describe.

## 9. Binding defaults worth carrying

From `onApply` closures and settings defaults: taa feedback 0.90, ssr
strength 1.0, shaft strength 0.30, bloom strength 0.22, grain 0.022,
sharpen 0.55, contrast 1.14, vignette 0.22, streak strength 1.0,
tonemap agx, all toggles on. Uniform lists in the constructor must
match shader declarations exactly, Babylon WGSL fails silently enough
that a missing name is a day lost. Shader registration is once only,
guarded by a module flag, names prefixed `snow`: snowSsr, snowTaa,
snowShafts, snowBloomDown, snowBloomBlur, snowDof, snowTonemap,
snowSharpen, include snowPostCommon. Each pass instance gets a unique
numeric suffix via `_nextId`. Module scope scratch matrices and vectors
mean `update()` allocates nothing per frame. `dispose()` disposes all
nine passes against the camera plus both history textures.

Early-out style note: Babylon rewrites fragment `main` to return its
`FragmentOutputs` struct, so a bare return inside main does not
compile. Every early-out in this chain lives in a helper returning a
value: `resolve` in taa, `reflectionAt` in ssr, `marchShaft` in
shafts, `gather` in dof. Keep that shape when editing.
