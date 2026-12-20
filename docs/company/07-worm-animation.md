# 07 Sandworm Animation

Employee 7. Files touched: `src/worm/worm.js` (new), this report. No other files edited.

## What shipped

A giant procedural worm the rider stands on, built and animated inside
`src/worm/worm.js` alone, so it stands independent of Employee 6 geometry work
landing in parallel.

- 63 m of body: mouth lip 15 m ahead of the rider, tail tip 48 m behind.
- Spine history behind the rider: past rider positions sampled every 0.6 m of
  travel into a preallocated ring, the same pattern the surf wake spine uses.
  The body follows the exact path ridden, through carves.
- Head ahead and raised: spine integrated forward from the facing, bent by
  carve and lean so the head leads into turns. Head height scales with speed.
- Undulation: travelling sine wave along the body, lateral plus vertical,
  phase tied to ground speed with an idle breathing rate. Amplitude envelope
  is zero at the rider station, so the standing platform stays still while
  head and tail swim. Tail amplitude reaches 1.1 m lateral.
- Ring segments: radius banding at 1.35 m wavelength plus a peristaltic pulse,
  faded out at the rider station.
- Mouth open: lip radius and throat depth scale with speed and breach.
  Throat rings fold inside the head. Three teeth rows (20, 16, 12 teeth),
  tips angled inward and toward the throat.
- Tail trailing in sand: spine centre sinks below sand level behind the
  rider, dorsal ridge showing, tip flicking with the undulation wave.
- Breach arc: reads `controller.breach01 || 0`, treats it as jump progress
  0..1, shapes lift with sin(pi * x), extra lift at the front. The spine also
  follows the airborne height of `controller.position.y` with a falloff along
  the body, so the back stays under the feet and the tail stays planted.
- Teleport guard: a rider jump over 10 m reseeds history straight behind the
  facing. Spawn and warm-up use the same seed path.
- One mesh, 2178 vertices, 3216 triangles. Positions and normals rewritten
  per frame into preallocated buffers. Zero allocation in `update`.

## Rider height contract

`RIDER_BACK_OFFSET = 1.2`, exported from `src/worm/worm.js`.

The spine centre at the rider station equals `controller.position`. Tube
radius there is exactly 1.2 m, held fixed against banding. Top of the back
sits 1.2 m above `controller.position.y` while grounded. CEO action: lift the
rider figure by `RIDER_BACK_OFFSET` above the controller position and the
feet land on the hide. During breach the spine follows the controller height,
so the same lift holds through the arc. Live value also exposed as
`worm.riderBackY` (world Y of the back top at the rider station).

## Exact API

```js
import { Sandworm, RIDER_BACK_OFFSET, WORM_HEAD_LEAD, WORM_TAIL_LENGTH }
    from "./worm/worm.js";

const worm = new Sandworm(scene, sky, shadows);
worm.mesh;            // Babylon Mesh, renderingGroupId 1, world-space verts
worm.material;        // ShaderMaterial, vertex "worm", fragment "worm"
await worm.warmUp();  // Promise<void>, compiles behind the loading screen
worm.update(dt, controller, terrain);
worm.setVisible(v);
worm.dispose();

// Live readouts, updated per frame, for spray, audio and camera work:
worm.headPosition;    // Vector3, mouth lip centre, world space
worm.headDirection;   // Vector3, unit, head pointing direction
worm.riderBackY;     // number, world Y of back top at rider station
worm.breach01;        // number, raw breach progress last frame
worm.mouth01;         // number, mouth openness 0..1
worm.mouthGlow;       // number, throat glow 0..1, full at breach peak

// Optional, only after CEO registers the two tiny vertex shaders below:
worm.registerShadowCaster();   // casts into 2 cascades
worm.registerPrepass(depthPass);
```

`update(dt, controller, terrain)` reads `controller.position`, `velocity`,
`facing`, `speed`, `speed01`, `lean`, `carve`, and `breach01` with a zero
guard. It calls `terrain.heightAt(x, z)`. Camera position comes from
`scene.activeCamera`. Call it after the controller integrates and after the
shadow refit, the same frame slot `figure.sync` occupies.

Suggested CEO wiring in main.js:

```js
const worm = new Sandworm(scene, sky, shadows);
// in warm-up, after wake.warmUp():
await worm.warmUp();
// in the run loop, after figure.sync(rig.camera.position):
worm.update(dt, character, terrain);
```

## Shader contract, aligned with Employee 6 WGSL

Employee 6 files landed while this module was in build, so the contract was
reconciled against the real `worm.vertex.wgsl` and `worm.fragment.wgsl`
before delivery. Attribute names, uniform names and sampler names match the
WGSL declarations exactly. Material shader names: vertex `"worm"`, fragment
`"worm"`. CEO registers `wormVertexShader` and `wormPixelShader` in
`src/shaders/registry.js`.

Attributes, all world space, positions already final:

```wgsl
attribute position: vec3f;  // world position
attribute normal: vec3f;    // world normal, unit
attribute uv: vec2f;        // x counts ring plates from the mouth at 1.35 m
                            // pitch, y runs around the body from the top
attribute aux: vec2f;       // x material id: 0 hide, 1 lip, 2 throat,
                            // 3 teeth. y baked occlusion
attribute wormData: vec4f;  // spineT, arc metres from the lip, angle
                            // radians with 0 at the top, radius metres
```

Uniforms pushed every frame:

```wgsl
uniform viewProjection: mat4x4f;   // Babylon binds this one
uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;       // pushed as 1.5
uniform shadowBias: f32;           // pushed as 0.02
uniform fogDensity: f32;           // from settings S
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform wormMouthGlow: f32;        // 0.12 base, 1.0 at breach peak
uniform wormTint: vec3f;           // pushed as white (1, 1, 1)
```

Samplers bound at construction: `skyLUT`, `cascade0`, `cascade1`, `cascade2`.
Back face culling is off, the throat and teeth are seen from inside.

Geometry note: this module builds its own tube internally per the defensive
brief, emitting the exact Employee 6 attribute layout, so it renders with
the Employee 6 shader today. Swapping in `buildWormGeometry` later is a
constructor change inside this file. The spine, history and undulation code
carries over unchanged.

## Requests for CEO

1. Register `worm` vertex and fragment shaders from Employee 6.
2. Lift rider figure by `RIDER_BACK_OFFSET` (1.2 m).
3. Optional shadow casting and depth prepass. The worm receives shadows
   today and casts none. Casting needs two trivial vertex shaders, since
   positions are already world space. Suggested files
   `src/shaders/wormDepth.vertex.wgsl` and `src/shaders/wormPrepass.vertex.wgsl`,
   registered as `wormDepthVertexShader` and `wormPrepassVertexShader`,
   then call `worm.registerShadowCaster()` and `worm.registerPrepass(depthPass)`
   before warm-up. Exact WGSL:

```wgsl
// wormDepth.vertex.wgsl
attribute position: vec3f;
uniform lightViewProjection: mat4x4f;
@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.position =
        uniforms.lightViewProjection * vec4f(vertexInputs.position, 1.0);
}
```

```wgsl
// wormPrepass.vertex.wgsl
attribute position: vec3f;
uniform viewProjection: mat4x4f;
varying vViewZ: f32;
varying vMask: f32;
@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let clip = uniforms.viewProjection * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
```

## Checks run

- `node --check src/worm/worm.js` passes.
- Headless stub harness in /tmp (Babylon classes stubbed, real worm code):
  600 simulated frames at 60 fps covering straight ride, hard carve, breach
  arc with 6 m airborne height, teleport reseed, visibility toggle.
  Results: 59 rings, 2178 verts, 3216 tris, zero NaN positions, all normals
  unit length, head 14.8 m ahead of rider in XZ, back top 1.19 m above rider
  position under full lean roll (1.2 m upright), mouth openness 0.92 at
  speed and 0.99 at breach peak, tail spine at sand level 48 m behind.
- Allocation audit by reading `update` and every helper it calls: buffers,
  scratch vectors and profile tables all allocated in the constructor.
  Per-frame work is arithmetic plus material setters, matching wake and
  character house style.
- Em dash and banned phrasing grep over both owned files: clean.

## Risks

- Shader contract reconciled against the landed Employee 6 WGSL. Attribute,
  uniform and sampler sets match declaration for declaration.
- `breach01` semantics assumed as jump progress. If Employee 11 ships it as
  height fraction instead, the sin shaping still peaks mid jump and reads
  fine. One line to change if exact tracking is wanted.
- No shadow casting and no prepass entry until request 3 lands. A 63 m worm
  with no cast shadow will read floaty at low sun. Recommend doing it.
- Head height at full speed puts the mouth centre about 3.6 m above the
  rider position, 15 m ahead. Camera framing from Employee 10 should confirm
  the head clears the rider silhouette without blocking the view line.
- CPU cost per frame: 59 spine stations, 2178 vertex writes, one history
  scan per behind station. Small against the terrain and cloth budgets.
