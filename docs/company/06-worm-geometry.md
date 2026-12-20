# 06 Sandworm Geometry

Employee 6 report. Procedural segmented worm body, ring plates, open mouth
with concentric teeth rings, plus the hide WGSL pair.

## Files touched

- `src/worm/wormGeometry.js` (new)
- `src/shaders/worm.vertex.wgsl` (new)
- `src/shaders/worm.fragment.wgsl` (new)
- `docs/company/06-worm-geometry.md` (this report)

No other files edited. Registry and material wiring are CEO work, exact lines
and uniform lists below.

## Geometry design

Local space, straight tube along the Z axis. Mouth rim at z = 0, rolled lip
reaching z = +0.62, body running back along -Z, tail tip at z = -42.37
including the cap point. Head faces +Z. Default size: 42 m long, max radius
2.65 m, rim radius 2.44 m, bounds x -2.72..2.72, y -2.45..2.42. The cross
section is a flattened oval, top of the back at about 0.89 times the profile
radius, belly flattened where it drags. Radius profile: near full width at
the rim, widest ring just behind the head, massive middle for the rider,
last fifth tapering to the tail point.

Ring plates come from geometry and shading together. Radius grows toward the
rear edge of each 1.35 m plate and drops into a groove at the plate boundary,
with a small deterministic per plate radius jitter. Groove occlusion is baked
into aux.y. The fragment shader adds groove darkening, crest highlight and a
per plate tone shift from uv.x.

Mouth: the lip rolls forward and curls inward, then a throat funnel narrows
to a dark cap 4.55 m inside. Five concentric teeth rings sit on the funnel,
38, 34, 28, 22 and 16 teeth, 138 cones total, six sides each. Front teeth
lean forward out of the mouth, deeper teeth lean down the throat. Tooth roots
sit buried in the funnel wall, tips leave the throat open. Length and tilt
carry deterministic hash variation, so every build grows the same worm.

Default counts: 8,276 vertices, 14,884 triangles. A small build at
buildWormGeometry(48, 16) gives 1,988 vertices and 2,716 triangles. The
module imports nothing, so plain node loads it for checks.

## Exact exports

From `src/worm/wormGeometry.js`:

- `buildWormGeometry(segments, radial, options)` returns the geometry object
  below. segments defaults to 240 longitudinal body rows, radial defaults to
  28 vertices around the body. options accepts length, maxRadius and
  ringPitch overrides.
- `wormRadiusAt(spineT, maxRadius)` returns the smooth profile radius in
  metres before plate modulation. Top of back sits at about 0.89 times this.
- `WORM_MAT_HIDE = 0`, `WORM_MAT_LIP = 1`, `WORM_MAT_MOUTH = 2`,
  `WORM_MAT_TEETH = 3`.
- `WORM_DEFAULTS` frozen object: segments 240, radial 28, length 42,
  maxRadius 2.65, ringPitch 1.35.
- `WORM_ATTRIBUTES` frozen list of { name, size } in upload order.

Return object fields: positions Float32Array, normals Float32Array, uvs
Float32Array, indices Uint32Array, aux Float32Array, wormData Float32Array,
vertexCount, triangleCount, segments, radial, length, maxRadius, ringPitch,
rimRadius, bounds { min, max } as number arrays.

## Attribute layout

- position, 3 floats: local space, head toward +Z, body along -Z, spine axis
  on the Z axis. Employee 7 rewrites this buffer in world space per frame.
- normal, 3 floats: smooth area weighted normals, seam pairs welded after
  the pass. Employee 7 rotates these by the spine frame per frame.
- uv, 2 floats: uv.x counts ring plates from the mouth, one unit per ring
  pitch, negative inside the throat. fract(uv.x) is the plate phase the
  fragment shader bands on. uv.y runs 0..1 around the body from the top of
  the back.
- aux, 2 floats: (material id, baked occlusion), same convention as the
  character builder.
- wormData, 4 floats: (spineT, arc, angle, radius). spineT runs 0 at the
  mouth rim to 1 at the tail tip, mouth and teeth clamp to the head end.
  arc is metres behind the mouth rim, small negative values on the lip and
  front teeth. angle is radians around the body, 0 at the top of the back,
  growing toward +X, PI at the belly. radius is metres from the spine axis.

Skinning recipe for Employee 7: sample the spine frame at spineT, then
world = spinePoint + right * local.x + up * local.y
+ forward * (local.z + arc), with forward pointing tail to head. The
local.z + arc term is near zero along the body and carries the lip and teeth
offsets at the head. Upload position and normal as updatable buffers. aux,
uv and wormData stay static after upload.

## Shader registration request for CEO

Add to `src/shaders/registry.js`:

```js
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
```

Add to the SHADERS map:

```js
wormVertexShader: wormVert,
wormPixelShader: wormFrag,
```

Shader names for ShaderMaterial: vertex "worm", fragment "worm". The vertex
shader expects world space positions and an identity mesh world matrix,
matching the character and wake materials. Back face culling can stay on:
body winding faces outward, funnel winding faces into the mouth cavity, teeth
cones face outward from their own axis.

## Material wiring request for CEO

Attributes list, exact:

```js
attributes: ["position", "normal", "uv", "aux", "wormData"]
```

Uniforms list, exact:

```js
uniforms: [
    "viewProjection", "cameraPos",
    "sunDir", "sunRadiance", "shR",
    "cascadeMatrices", "cascadeSplits", "cascadeParams",
    "shadowTexel", "shadowSoftness", "shadowBias",
    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
    "ambientIntensity", "wormMouthGlow", "wormTint",
]
```

Samplers list, exact:

```js
samplers: ["skyLUT", "cascade0", "cascade1", "cascade2"]
```

Uniform sources follow the character material wiring in character.js:
cameraPos per frame, sunDir and sunRadiance and shR from sky (setVector3,
setColor3, setArray4), cascade matrices and splits and params and shadowTexel
from the shadow system, shadowSoftness 1.4 and shadowBias 0.012 as starting
values, fog values and ambientIntensity from settings S, skyLUT from sky.lut,
cascade0..2 from shadows.maps. Two worm specific uniforms: wormMouthGlow is
a float 0..1 driving spice orange emissive deep in the throat, default 0,
pulse it on breach. wormTint is a vec3 albedo multiplier, set with setColor3,
white leaves the hide as authored.

Mesh upload sketch for whoever wires it:

```js
const geo = buildWormGeometry();
const mesh = new Mesh("sandworm", scene);
const vd = new VertexData();
vd.positions = geo.positions;
vd.normals = geo.normals;
vd.uvs = geo.uvs;
vd.indices = geo.indices;
vd.applyToMesh(mesh, true);
mesh.setVerticesData("aux", geo.aux, false, 2);
mesh.setVerticesData("wormData", geo.wormData, false, 4);
mesh.alwaysSelectAsActiveMesh = true;
mesh.isPickable = false;
mesh.freezeWorldMatrix();
mesh.doNotSyncBoundingInfo = true;
```

applyToMesh with updatable true covers position and normal rewrites per frame.

## Shading summary

Hide: dark red-brown back, tan flanks, pale sand belly, plate banding by
uv.x, seamless mottling from circular angle coordinates. Lip: darker smooth
hide with reduced banding. Mouth: dark red-brown throat with radial folds,
wet GGX sheen, baked depth occlusion, optional spice glow. Teeth: pale ivory
with root darkening from the occlusion ramp. Lighting: wrapped diffuse, one
GGX specular lobe, spherical harmonic sky ambient, warm sand bounce from
below, cascade shadow receive through the shared shadow lookup include,
shared aerial perspective. Includes used: snowNoise, snowShading,
snowAtmosphere, snowShadowLookup. No new includes requested.

## Checks run

- `node --check src/worm/wormGeometry.js` passes.
- Node import and build at default size: 8,276 vertices, 14,884 triangles,
  bounds as listed above, zero non-finite values across all attribute arrays,
  max index 8,275.
- Node build at buildWormGeometry(48, 16): 1,988 vertices, 2,716 triangles.
- Normal spot checks in node: body top normal points up, body side normal
  points out along +X, throat wall normal at the top points down into the
  cavity and forward, front tooth tip normal points toward the axis and
  forward. Material vertex counts: hide 6,990, lip 116, mouth 204, teeth 966.
- WGSL checked by reading against char and spray shaders: attribute, uniform
  and varying declarations match between the pair, every called helper exists
  in the included libraries (hash21, noise2, ign, wrapDiffuse,
  distributionGGX, visSmithGGXCorrelated, fresnelSchlick, shIrradiance,
  sunShadow, applyAerial). Compile proof waits on CEO registration and a
  build, since registry.js is CEO owned.

## Risks and requests

- Shadow casting and the depth prepass need worm depth and prepass vertex
  shaders. Those files sit outside my ownership. The worm receives shadows
  with the pair delivered here. Casting onto the dunes is the visible gap, a
  huge body with no cast shadow will float. Request: CEO assigns a wormDepth
  and wormPrepass pair, both trivial since positions arrive in world space,
  attribute position only, lightViewProjection or viewProjection uniform.
- Shadow bias starting values come from the character. A 42 m body in the
  cascades may want a larger bias. Tune after first render.
- The throat cap sits 4.55 m inside the mouth. A camera flying into the
  mouth will clip the funnel. Gameplay camera stays behind the rider, so this
  reads as depth. Flagging for the camera employee.
- Teeth count and plate pitch are tuned by eye from numbers alone. First
  render may want ringPitch or tooth length adjusted. Both are single
  constants, TEETH_RINGS and WORM_DEFAULTS in wormGeometry.js.
