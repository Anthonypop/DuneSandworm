# Employee 14, Post Chain, Round 4 Map

Status: frozen until green. Gate is the step 1 screenshot in Anthony Chrome. Revert point is commit 25e6800. This report proposes no diff and changes no code.

Files read line by line:

- `src/post/postChain.js`, 496 lines.
- `src/shaders/post/ssr.fragment.wgsl`, 139 lines.
- `src/shaders/post/taa.fragment.wgsl`, 175 lines.
- `src/shaders/post/shafts.fragment.wgsl`, 90 lines.
- `src/shaders/post/dof.fragment.wgsl`, 115 lines.
- `src/shaders/post/sharpen.fragment.wgsl`, 45 lines.

Supporting reads for wiring only: `COMPANY.md`, the `PostChain` call sites in `src/main.js`, the settings keys named in `postChain.js`, and `src/shaders/lib/postCommon.wgsl` for the shared helpers the five shaders call. Tonemap, bloom and postCommon shaders belong to employee 15. They appear below only where `postChain.js` wires them into the chain.

## 1. Pass order map

Babylon sizing reads backwards, and the file header at `postChain.js:1-57` is the source of truth. Pass i renders into the texture declared by pass i+1. The ratio argument in each `_pass(...)` call at `postChain.js:148-175` therefore sizes the target the previous stage renders into. The clearest cases are shafts and dof. Shafts declares ratio 1.0 and renders at quarter resolution because bloomA declares 0.25. Dof declares 0.0625 and renders at full resolution because composite declares 1.0.

Attachment order is fixed in the constructor. Each `_pass` call passes the camera, so Babylon attaches the pass at construction time, in call order. `this.passes` at `postChain.js:177-180` repeats the same order for warm-up and disposal.

| # | Pass | Shader name | Declared ratio | Renders at | Chain input (`textureSampler`) | Explicit samplers | Writes into | Texture type |
|---|------|-------------|----------------|------------|--------------------------------|-------------------|-------------|--------------|
| 1 | ssr | `snowSsr` | 1.0 | full | scene beauty pass | `depthTex` | taa input texture | half float |
| 2 | taa | `snowTaa` | 1.0 | full | ssr result | `historyTex`, `depthTex` | `history[k]`, forced, see below | half float |
| 3 | shafts | `snowShafts` | 1.0 | 1/4 | taa result, declared in shader, never sampled | `depthTex` | bloomA input texture | half float |
| 4 | bloomA | `snowBloomDown` | 0.25 | 1/4 | shafts result | `sourceTex` = `history[k]` | bloomB input texture | half float |
| 5 | bloomB | `snowBloomDown` | 0.25 | 1/16 | bloomA result | `sourceTex` = bloomA output | bloomC input texture | half float |
| 6 | bloomC | `snowBloomBlur` | 0.0625 | 1/16 | bloomB result | none | dof input texture | half float |
| 7 | dof | `snowDof` | 0.0625 | full | bloomC result, no `textureSampler` declared in shader | `sceneTex` = `history[k]`, `depthTex` | composite input texture | half float |
| 8 | composite | `snowTonemap` | 1.0 | full | dof result | `bloomNear`, `bloomFar`, `shaftsTex` | sharpen input texture | half float |
| 9 | sharpen | `snowSharpen` | 1.0 | full | composite result | none | swapchain | unsigned byte |

Reading the table as data flow:

1. SSR runs first, in linear HDR, before temporal accumulation, so reflections get resolved by TAA along with everything else.
2. TAA resolves the SSR output into `history[k]`. That history texture is the resolved full resolution frame. BloomA and dof read it directly by explicit sampler, which is how they see the full frame after the chain itself has dropped to bloom resolutions.
3. Shafts produces a separate additive layer at quarter resolution. Composite reads it back through `shaftsTex`. The chain slot also carries the forced history landing, covered next.
4. BloomA is the bright pass over `history[k]` at quarter resolution. BloomB reduces it to one sixteenth. BloomC tent blurs at one sixteenth. Composite receives bloomA output as `bloomNear` and bloomC output as `bloomFar`.
5. Dof gathers from `history[k]` at full resolution, using depth for the circle of confusion. Its chain input, the bloomC result, goes unread by the shader.
6. Composite is the display transform. It takes the dof result as chain input and adds bloom and shafts.
7. Sharpen runs last, on display encoded values. Its declared texture type is unsigned byte, so the composite result lands in an 8 bit texture before sharpening. Every earlier stage is half float.

### The forced history landing

`update()` ends with two lines at `postChain.js:424-425`: flip `this._k`, then set `this.shafts._forcedOutputTexture = this.history[this._k].renderTarget`. Babylon renders pass i into pass i+1's texture, so the forced texture on shafts is where taa writes. That one assignment does three jobs, per the header comment. The temporal resolve lands in a persistent texture this class owns. Shafts allocates no full resolution target of its own. BloomA and dof gain a stable full resolution source to bind explicitly.

Two history textures alternate because a pass may not sample the target it writes. Taa reads `history[1 - k]` and writes `history[k]`. BloomA and dof read `history[k]`, the frame resolved moments earlier in the same chain.

History texture spec, `_makeHistory` at `postChain.js:197-219`: full render size, RGBA half float, bilinear sampling, clamp wrap on both axes, no mipmaps, no depth buffer, refresh rate render once, empty render list. The scene never renders into them. Only the taa pass writes them, through the forced output.

### Every pass stays attached

Toggles never detach a pass. Detaching reshuffles which texture each remaining pass renders into, mid frame. Instead each pass early-outs in its shader:

- ssr, taa, dof: `enabled` below 0.5 returns a straight copy of the input.
- shafts: disabled, sun behind camera, or radial weight at zero returns black, which is the correct neutral value for an additive layer. Composite also zeroes `shaftAmount` when shafts are off, a second gate.
- bloomA, bloomB, bloomC: no `enabled` uniform exists. The pyramid runs every frame. Composite zeroes `bloomAmount` when bloom is off.
- sharpen: `amount` below 0.001 returns a straight copy. The wiring sends 0 when sharpen is off.
- composite: always runs. It is the display transform.

### Frame timing

Construction, `postChain.js:109-195`: register shaders once behind a module flag, store scene, camera, engine, depth and sky, allocate both history textures, create the nine passes in order, bind every `onApply` closure, then subscribe to engine resize. Resize resizes both history textures and zeroes `_historyValid`, since reprojection against a changed frustum shape is invalid.

Warm-up in `src/main.js`: `post.update(0, 0, rig.distance)`, then `whenReady` on each entry of `post.passes`, so every pipeline compiles behind the loading screen.

Per frame, `src/main.js` order: rig moves the camera, `post.update(dt, character.streak01, rig.distance)`, sky and shadow updates, `scene.render()`, `post.endFrame()`. The update call must sit after the rig and before anything reads the scene transform matrix, because it jitters and freezes the projection. The depth prepass and the beauty pass then share one jittered matrix.

`update(dt, streak, focus)` at `postChain.js:357-428`, in order:

1. Advance `this.time` by dt. Store `speedStreak` when passed. Ease `focusDist` toward the passed focus distance at rate `dt * 4.0`, clamped to a full step. Initial focus is 6.2 metres.
2. Publish `_invRes` as (1/width, 1/height) from the engine render size.
3. Unfreeze the projection. Copy the unjittered view and projection, build `_curViewProj`, invert the view into `_invView`. Publish `_projInfo` as (tan(fov/2) times aspect, tan(fov/2)).
4. Project the sun for shafts. Sun world point is camera position plus `sky.sunDir` scaled by 2000, transformed by the unjittered view-projection into `_sunUV`. `_sunOnScreen` is 1 when the dot product of sun direction and camera forward exceeds 0.05. The dot product test exists because the transform divides by w and mirrors points behind the camera. `_sunColor` copies `sky.sunRadiance`.
5. Set the bloom knee curve from threshold 3.0 and knee 1.4, giving curve (3.0, 1.6, 2.8, 0.1786). Threshold is in exposed units. The comment records sunlit snow exposing near 1.26, so the knee sits well above the lit field and only the sun disc, glints and lit spray bloom.
6. Pick this frame's jitter from the Halton(2,3) table of eight positions, built at module scope. Jitter is zero when TAA is off. `_jitterNdc` is (2*jx/width, 2*jy/height). The offset is added into projection matrix elements m[8] and m[9], the matrix is marked updated, then frozen so nothing recomputes it mid frame.
7. Flip `_k`, point `shafts._forcedOutputTexture` at `history[k]`, increment the frame counter.

`endFrame()` at `postChain.js:434-439` runs after `scene.render()`. It latches `_curViewProj` into `_prevViewProj` for next frame's reprojection and raises `_historyValid` by 0.5 while it is below 1. The taa shader accepts history at 0.5 and above, so the resolve starts using history on the second rendered frame. The comment above the increment describes two frames of grace. The code behaviour is the second frame. Recorded here as an observation, frozen either way.

`resetHistory()` zeroes `_historyValid`. `dispose()` disposes all nine passes and both history textures. A grep of `src` finds no caller for either method. Resize invalidation is handled internally. A future teleport feature would need to call `resetHistory()` itself.

### Shader registration

`registerPostShaders()` at `postChain.js:82-95` runs once behind the `registered` flag. It registers the shared include as `snowPostCommon` and eight pixel shaders: `snowTaaPixelShader`, `snowSsrPixelShader`, `snowShaftsPixelShader`, `snowBloomDownPixelShader`, `snowBloomBlurPixelShader`, `snowDofPixelShader`, `snowTonemapPixelShader`, `snowSharpenPixelShader`. Pass shader names drop the `PixelShader` suffix, and each pass instance name appends a unique id from `_nextId()`. All passes are WGSL, bilinear sampling, `reusable: false`.

Four of the five owned shaders include `snowPostCommon`: ssr, taa, shafts, dof. Sharpen includes nothing and stands alone. Shared helpers used by the owned shaders: `viewFromDepth`, `uvFromView`, `isBackground`, `ignPost`, `tonemapWeight`, `tonemapUnweight`, and the `POST_FAR` constant at 9000.0. Coordinate agreement from postCommon: vUV runs bottom up, vUV.y of 1 is the top of the image, NDC is `vUV * 2 - 1` with no flip anywhere, view space is left handed with +z forward.

Depth contract across the chain: `depthTex` is `depth.rtt` from the depth pass, captured once as a const in `_bind()`. Channel r holds linear view depth in metres, with background at the cleared far value. Channel g holds the ice mask that gates SSR. Employee 13 owns the depth pass. The contract itself is frozen from this side.

## 2. Shader maps, line by line in sections

### ssr.fragment.wgsl, reflections on ice only

- Header, lines 1-21: the snow field is a rough dielectric with F0 0.028 and the material sky lookup already covers it. The specular surface is Crystallise ice, prisms at roughness 0.07 plus glaze in the terrain state buffer. The pass is gated on the prepass mask, so frames with no ice cost one fetch and a branch. The march replaces the sky estimate with real occluders, a dune, trench or character in the reflection direction.
- Declarations, lines 23-35: `textureSampler` chain input, `depthTex`, uniforms `projInfo`, `invRes`, `enabled`, `strength`.
- Constants, lines 37-44: `STEPS` 28 coarse march steps, `REFINE` 5 binary refine steps, `THICKNESS` 0.55 metres of assumed depth buffer thickness for hit acceptance.
- `reflectionAt`, lines 51-124: miss value is rgb zero with weight -1. View position P comes from `viewFromDepth`. Facet normal comes from depth neighbours one texel right and one texel up. A background neighbour returns miss. Reflection vector R from reflect of view direction about N. R.z below 0.02 returns miss, since a ray heading back toward the eye finds nothing on screen. Stride is max(0.06, z times 0.035), start offset dithered by `ignPost` on pixel position. The march steps geometrically, each step adding stride times (1 + i times 0.16). A hit needs the ray behind the depth buffer by more than 0 and less than `THICKNESS`. The hit refines by five binary steps between last miss and first hit. Screen edge fade is smoothstep from 0 to 0.10 of the nearest edge distance. Fresnel is Schlick with base 0.045, the ice value in code. Final weight is mask times fresnel times edge fade times `strength`, clamped to 0..1. Reflected colour is sampled from the chain input at the hit UV.
- `main`, lines 126-139: gate is `enabled` above 0.5, mask channel g at 0.02 or above, and foreground depth. On a hit with positive weight, output mixes source toward reflection by the weight. Alpha passes through from source.

### taa.fragment.wgsl, temporal resolve

- Header, lines 1-21: subpixel detail everywhere, crystal glints, grain scales, sastrugi, dithered shadow filter, spray grains, all built to be resolved by accumulation. Reprojection is depth based, with no motion vector buffer. Static world geometry dominates, and the fast high contrast movers, character, wake, spray, are exactly what neighbourhood clipping rejects history for.
- Declarations, lines 23-47: `textureSampler` chain input, `historyTex`, `depthTex`, uniforms `prevViewProj`, `invView`, `projInfo`, `invRes`, `jitterNdc`, `historyValid`, `enabled`, `feedback`.
- `historyCatmullRom`, lines 63-94: five tap Catmull-Rom fetch of history. Bilinear resampling every frame convolves the image repeatedly under 0.9 feedback, so the bicubic negative lobes undo the accumulated blur. Result is floored at zero to stop black fringes from undershoot.
- `resolve`, lines 103-170: early copy when disabled or history invalid, which also keeps uninitialised VRAM and NaNs out of the accumulation. Reprojection reads depth, subtracts `jitterNdc` from NDC before reconstructing the view ray, clamps depth at `POST_FAR`, transforms through `invView` to world, then through `prevViewProj` to last frame's UV. Behind camera w or off screen UV returns the current pixel. Neighbourhood statistics come from a 3x3 tap of the current frame in Karis tonemap weighted space. Variance clipping bounds history to mean plus or minus 1.35 sigma. A variance box tracks the surface and ignores the single glint outlier that would open a min/max box wide enough to admit ghosts. NaN history is replaced with the neighbourhood mean before clamping. Feedback k is `feedback` scaled by motion fade, 1 minus clamped motion over 64 pixels times 0.35, and clip fade, 1 minus clamped clip distance times 4, times 0.45. k clamps to 0.97. Output unweights the mix of current and clipped history.
- `main`, lines 172-175: writes resolve result with alpha forced to 1.

### shafts.fragment.wgsl, volumetric light shafts

- Header, lines 1-19: a thirteen degree sun puts every dune crest on the horizon line as an occluder. Occlusion comes from the depth prepass. A pixel where the prepass wrote nothing is sky, and sky is where the beam gets through. Quarter resolution, since shafts are the lowest frequency element in frame and composite reads back bilinearly.
- Declarations, lines 21-39: `textureSampler` declared and never sampled, `depthTex`, uniforms `sunUV`, `sunOnScreen`, `sunColor`, `enabled`, `strength`, `aspect`.
- Constants, lines 41-46: `STEPS` 24, `REACH` 0.82 of the way to the sun, `DECAY` 0.955 per step.
- `marchShaft`, lines 49-72: step delta is sunUV minus uv, scaled by reach over steps. Start point dithers by `ignPost` on pixel position, a fixed spatial hash, since TAA has already run and temporal accumulation cannot break up the rings. Each step adds current illumination when the depth sample is background, then decays illumination. Accumulation divides by steps, squares the result so half occluded beams read clearly dimmer, then scales by radial weight and `strength`.
- `main`, lines 74-90: radial weight is 1 minus smoothstep from 0.03 to 0.68 of aspect corrected distance to sunUV, keeping shafts near the sun. Gate is enabled, sun on screen, radial above 0.001. Output is `sunColor` times marched value, alpha 1. Disabled output is black.

### dof.fragment.wgsl, restrained depth of field

- Header, lines 1-20: focal plane tracks the character through the spring arm distance. Aerial perspective is the scene depth cue and a heavy defocus would compete with it, so the circle of confusion caps at a few pixels. Sample weighting uses each sample's own circle of confusion, so blurred background cannot bleed onto sharp foreground.
- Declarations, lines 22-38: `sceneTex` explicit resolved frame, `depthTex`, uniforms `invRes`, `enabled`, `focusDist`, `maxCoc`. No `textureSampler` declaration. The chain input at this slot is the bloom pyramid bottom and the shader ignores it by construction.
- Constants, lines 40-60: `TAPS` 16, `GOLDEN` angle 2.39996323, `FAR_START` 130 metres, `FAR_FULL` 620 metres. The far ramp is absolute metres. The comment records the shipped bug behind this: keying the ramp to focal distance saturated defocus at eighty seven metres in a field running to eight hundred and seventy.
- `cocOf`, lines 63-74: background returns 1, full far defocus. Far term is smoothstep from 130 to 620 metres. Near term is smoothstep from focus times 0.55 down to focus times 0.16, keyed to focal distance because the near limit is a property of subject distance. Signed result is far minus near, range -1 to 1.
- `gather`, lines 77-97: sixteen taps on a golden angle spiral, radius scaled by square root of tap fraction for even disc coverage, whole pattern rotated by `ignPost` of pixel position. Each tap weight is clamp of tap circle of confusion times `maxCoc`, minus tap radius, plus 1. A tap contributes only when its own blur circle reaches the centre pixel. Centre pixel starts the accumulation with weight 1.
- `main`, lines 99-115: centre colour from `sceneTex`. When enabled, radius is absolute circle of confusion times `maxCoc`. Gather runs only at radius 1.5 pixels and above. Below that the centre passes through, and the comment notes almost the whole frame takes that branch. Alpha passes through from `sceneTex`.

### sharpen.fragment.wgsl, contrast adaptive sharpen

- Header, lines 1-13: TAA costs sharpness, this pass buys it back after the display transform. Sharpening in linear HDR rings around specular highlights, and the eye judges acutance after the tone curve. Local min/max clamp limits correction to the range already present nearby.
- Declarations, lines 15-22: `textureSampler` chain input, uniforms `invRes`, `amount`. No postCommon include.
- `main`, lines 24-45: centre sample always. Gate is `amount` at 0.001 and above. Four cross taps, left, right, down, up, one texel each. Lo and hi come from centre plus the four cross taps. The header says 3x3 neighbourhood. The code samples the cross only, corners excluded. Recorded as an observation. k is `amount` times 0.32. Output is centre times (1 + 4k) minus cross sum times k, clamped to lo..hi. Alpha passes through.

## 3. Uniform wiring table

Every uniform and sampler is set in an `onApply` closure inside `_bind()`, `postChain.js:240-344`. Closures run per frame during `scene.render()`, so settings changes take effect live with no rebind. Declared uniform and sampler lists in the constructor match the shader declarations exactly for all five owned shaders. `textureSampler` is the implicit Babylon chain input and appears in no constructor list. Settings defaults in parentheses come from `src/core/settings.js` and belong to employee 3. Presets there can override `ssr` and `dof`.

### ssr, onApply at postChain.js:243-249

| Name | Kind | Setter | Source and value |
|------|------|--------|------------------|
| `textureSampler` | sampler, implicit | Babylon chain | scene beauty pass output |
| `projInfo` | vec2 uniform | setVector2 | `this._projInfo`, (tan(fov/2) times aspect, tan(fov/2)), refreshed in update |
| `invRes` | vec2 uniform | setVector2 | `this._invRes`, (1/width, 1/height) |
| `enabled` | float uniform | setFloat | `S.ssr` as 1 or 0, default true |
| `strength` | float uniform | setFloat | hardcoded 1.0 |
| `depthTex` | sampler | setTexture | `depth.rtt`, captured once in `_bind()` |

### taa, onApply at postChain.js:251-262

| Name | Kind | Setter | Source and value |
|------|------|--------|------------------|
| `textureSampler` | sampler, implicit | Babylon chain | ssr result |
| `prevViewProj` | mat4 uniform | setMatrix | `this._prevViewProj`, unjittered, latched in endFrame |
| `invView` | mat4 uniform | setMatrix | `this._invView`, current frame inverse view |
| `projInfo` | vec2 uniform | setVector2 | `this._projInfo` |
| `invRes` | vec2 uniform | setVector2 | `this._invRes` |
| `jitterNdc` | vec2 uniform | setVector2 | `this._jitterNdc`, Halton offset in NDC, zero when TAA off |
| `historyValid` | float uniform | setFloat | `this._historyValid`, 0, 0.5 or 1 |
| `enabled` | float uniform | setFloat | `S.taa` as 1 or 0, default true |
| `feedback` | float uniform | setFloat | hardcoded 0.90 |
| `historyTex` | sampler | setTexture | `this.history[1 - this._k]`, last frame resolved |
| `depthTex` | sampler | setTexture | `depth.rtt` |

### shafts, onApply at postChain.js:264-276

| Name | Kind | Setter | Source and value |
|------|------|--------|------------------|
| `textureSampler` | sampler, implicit | Babylon chain | taa result, declared in shader, never sampled |
| `sunUV` | vec2 uniform | setVector2 | `this._sunUV`, projected sun position, may sit outside 0..1 |
| `sunOnScreen` | float uniform | setFloat | `this._sunOnScreen`, 1 when sun direction dot camera forward exceeds 0.05 |
| `sunColor` | vec3 uniform | setColor3 | `this._sunColor`, copy of `sky.sunRadiance` |
| `enabled` | float uniform | setFloat | `S.showLightShafts` as 1 or 0, default true |
| `strength` | float uniform | setFloat | `S.shaftStrength`, default 0.30 |
| `aspect` | float uniform | setFloat | engine render width over height, read live in onApply |
| `depthTex` | sampler | setTexture | `depth.rtt` |

### bloomA and bloomB, snowBloomDown, onApply at postChain.js:284-299, employee 15 shader

| Name | Kind | Setter | Source and value |
|------|------|--------|------------------|
| `srcTexel` | vec2 uniform | setFloat2 | bloomA: `_invRes` times 2. bloomB: texel of bloomA output times 2, via `_texelOf` |
| `prefilter` | float uniform | setFloat | bloomA 1, bright pass. bloomB 0, straight reduction |
| `curve` | vec4 uniform | setFloat4 | bloomA: `_bloomCurve` (3.0, 1.6, 2.8, 0.1786). bloomB: all zero |
| `sourceTex` | sampler | setTexture, setTextureFromPostProcessOutput | bloomA: `history[k]`. bloomB: bloomA output |

Tap spacing is twice a source texel at both levels, since each level is a 4x reduction and one destination pixel covers a 4x4 source block. The comment at `postChain.js:278-283` records the aliasing failure behind this choice.

### bloomC, snowBloomBlur, onApply at postChain.js:301-306, employee 15 shader

| Name | Kind | Setter | Source and value |
|------|------|--------|------------------|
| `textureSampler` | sampler, implicit | Babylon chain | bloomB result |
| `srcTexel` | vec2 uniform | setFloat2 | texel of bloomB output times 2.0, spread wider for haze |

### dof, onApply at postChain.js:308-319

| Name | Kind | Setter | Source and value |
|------|------|--------|------------------|
| `invRes` | vec2 uniform | setVector2 | `this._invRes` |
| `enabled` | float uniform | setFloat | `S.dof` as 1 or 0, default true |
| `focusDist` | float uniform | setFloat | `this.focusDist`, eased toward `rig.distance`, initial 6.2 |
| `maxCoc` | float uniform | setFloat | render height times 0.0024, 3.5 pixels at 1440p |
| `sceneTex` | sampler | setTexture | `this.history[this._k]`, resolved frame |
| `depthTex` | sampler | setTexture | `depth.rtt` |

### composite, snowTonemap, onApply at postChain.js:321-337, employee 15 shader

| Name | Kind | Setter | Source and value |
|------|------|--------|------------------|
| `textureSampler` | sampler, implicit | Babylon chain | dof result |
| `exposure` | float uniform | setFloat | `S.exposure`, default 0.105 |
| `contrast` | float uniform | setFloat | `S.contrast`, default 1.14 |
| `mode` | float uniform | setFloat | `TONEMAP_MODES[S.tonemap]`, agx 0, aces 1, none 2, fallback 0, default agx |
| `grainAmount` | float uniform | setFloat | `S.grain` gate on `S.grainStrength`, default 0.022 |
| `time` | float uniform | setFloat | `this.time`, accumulated dt |
| `vignette` | float uniform | setFloat | hardcoded 0.22 |
| `speedStreak` | float uniform | setFloat | `S.windStreaks` gate on `this.speedStreak` times `S.streakStrength`, defaults true and 1.0. `speedStreak` arrives from `character.streak01` through update |
| `bloomAmount` | float uniform | setFloat | `S.bloom` gate on `S.bloomStrength`, defaults true and 0.22 |
| `shaftAmount` | float uniform | setFloat | `S.showLightShafts` as 1 or 0 |
| `bloomNear` | sampler | setTextureFromPostProcessOutput | bloomA output, quarter resolution |
| `bloomFar` | sampler | setTextureFromPostProcessOutput | bloomC output, one sixteenth resolution |
| `shaftsTex` | sampler | setTextureFromPostProcessOutput | shafts output, quarter resolution |

### sharpen, onApply at postChain.js:339-342

| Name | Kind | Setter | Source and value |
|------|------|--------|------------------|
| `textureSampler` | sampler, implicit | Babylon chain | composite result, 8 bit texture |
| `invRes` | vec2 uniform | setVector2 | `this._invRes` |
| `amount` | float uniform | setFloat | `S.sharpen` gate on `S.sharpenStrength`, defaults true and 0.55, zero when off |

## 4. Frozen list

Everything below stays exactly as committed at 25e6800 until the step 1 screenshot gate passes. Step 2 is palette only and touches no post code. Any later post tuning waits for a green playable game, its own commit, and its own screenshot gate, per COMPANY.md step discipline.

Structure and wiring:

- Pass order: ssr, taa, shafts, bloomA, bloomB, bloomC, dof, composite, sharpen.
- Declared ratios 1.0, 1.0, 1.0, 0.25, 0.25, 0.0625, 0.0625, 1.0, 1.0, with the backwards Babylon sizing rule intact.
- Texture types: half float everywhere, unsigned byte for sharpen input only.
- All nine passes attached at all times. Toggles early-out in shader. No detach, ever.
- The forced output assignment `shafts._forcedOutputTexture = history[k].renderTarget`, including the private Babylon field. A Babylon upgrade is the moment to recheck this line.
- History ping-pong: taa reads `history[1 - k]`, writes `history[k]`, bloomA and dof read `history[k]`. History texture spec and resize invalidation as mapped above.
- Shader store names, the `snowPostCommon` include name, WGSL language, bilinear sampling, `reusable: false`, unique pass instance ids.
- `depthTex` captured once in `_bind()` from `depth.rtt`. If the depth pass ever swaps its render target object, this capture goes stale. Flagged for employee 13 awareness, no action now.
- Depth channel contract: r is linear view depth in metres with far background, g is the SSR ice mask. `POST_FAR` 9000.0 must match the depth pass clear value.
- Sky contract: `sky.sunDir` and `sky.sunRadiance` feed shafts. Step 2 desert sky colours flow through these values. The wiring stays frozen while the values change, owned by employee 12.

Jitter and matrices:

- Halton(2,3), eight positions, index `(frame mod 8)`, zero offset when TAA is off.
- Jitter written into projection m[8] and m[9], matrix frozen for the frame, unfrozen at the start of the next update.
- `_prevViewProj` and `_curViewProj` stay unjittered. Taa subtracts `jitterNdc` during reprojection. Both halves of that agreement move together or not at all.
- Call order in main: rig, post.update, render, post.endFrame. Warm-up update plus per pass `whenReady` behind the loading screen.
- `_historyValid` increments of 0.5 and the shader acceptance threshold of 0.5, including the comment and code timing gap noted in section 1.

Hardcoded values in postChain.js:

- SSR strength 1.0. TAA feedback 0.90. Vignette 0.22.
- Bloom threshold 3.0, knee 1.4, curve derived in update.
- `maxCoc` scale 0.0024 of render height. Focus initial 6.2 metres, ease rate 4.0 per second.
- Sun projection distance 2000, on-screen dot threshold 0.05.
- Tonemap mode map agx 0, aces 1, none 2, fallback 0.

Shader constants:

- SSR: 28 steps, 5 refine steps, thickness 0.55, mask gate 0.02, R.z gate 0.02, stride max(0.06, z times 0.035), step growth 0.16, edge fade 0 to 0.10, Schlick base 0.045.
- TAA: Catmull-Rom history fetch with zero floor, variance clip at 1.35 sigma, motion fade over 64 pixels at 0.35, clip fade factor 4 at 0.45, feedback clamp 0.97, NaN guard, alpha forced to 1.
- Shafts: 24 steps, reach 0.82, decay 0.955, radial smoothstep 0.03 to 0.68, squared accumulation, fixed IGN dither, black when off.
- Dof: 16 golden angle taps, far ramp 130 to 620 metres absolute, near ramp focus times 0.55 to 0.16, gather threshold radius 1.5 pixels, per tap own coc weighting.
- Sharpen: amount gate 0.001, k scale 0.32, cross taps, lo/hi clamp from centre plus cross.

Settings keys feeding the chain, defaults owned by employee 3: `ssr`, `taa`, `dof`, `showLightShafts`, `shaftStrength`, `bloom`, `bloomStrength`, `grain`, `grainStrength`, `sharpen`, `sharpenStrength`, `tonemap`, `exposure`, `contrast`, `windStreaks`, `streakStrength`. Step 2 reviews colour bearing values line by line under employee 3 and employee 15. This report changes none of them.

Observations recorded, no action proposed:

1. Shafts declares `textureSampler` and never samples it. Dof declares no `textureSampler` at all. Both rely on Babylon chain allocation behaviour. Editing either declaration risks reshuffling render targets.
2. Sharpen header describes a 3x3 neighbourhood. Code samples centre plus cross, five taps, corners excluded from the clamp range.
3. SSR header cites snow F0 0.028. Shader Schlick base is 0.045 for ice. Different surfaces, both values recorded.
4. `resetHistory()` and `dispose()` have no caller in `src` today.
5. Bloom pyramid runs at full cost when bloom is off, gated only at composite amount. Shafts has the double gate. Cost note for employee 30 after green.

Later candidates, after green only, each as a small diff with its own screenshot gate and CEO approval: shaft strength against the desert sun, dof far ramp against final dune scale, SSR mask relevance once spells are renamed and recoloured in step 3d, sharpen amount against sand detail. No values chosen here. Step 4 shader work happens on a green playable game only.
