# r7-048 Step 7b worm shadow pass, revert planner

Role: revert planner. This note edits zero source files. It plans one small commit on top of a green Step 7a worm mesh, plus the exact way back if the screenshot gate fails.

Context read first: SNOWFLOW_NOTES.md (safe diff rules, black scene causes), PROGRESS.md (Step 2b plus Step 3 gate PASSED in Anthony Chrome, Step 4a pushing, Step 5 and Step 6 pushing, Step 7 worm slices next). No worm code exists in the tree yet: a search for worm in src returns zero hits. Step 7b therefore depends on Step 7a landing a worm mesh with a shared vertex displacement path. Names below (src/worm/worm.js, lib/worm.wgsl, wormPoint, wormTex) are placeholders for whatever Step 7a ships. Adapt names only, keep the structure.

## Teach-back: original shadow cascade registration

System: src/render/shadows.js, class ShadowSystem. Hand-rolled cascaded shadow maps, because terrain vertices are grid indices and real positions come from the clipmap vertex shader. A generic Babylon depth pass would render a flat sheet at y=0.

- CASCADE_COUNT = 3, RESOLUTION = 2048, SPLITS = [26, 95, 330] metres.
- Each cascade is an R32F colour render target, cleared to 1.0 (far plane, occludes nothing), rendered every frame, pushed into scene.customRenderTargets in creation order. Depth stored as colour lets PCSS run a blocker search in lib/shading.wgsl.
- registerCaster(mesh, makeMaterial, cascades) at shadows.js:153. It calls makeMaterial(i) once per cascade, pushes the mesh into maps[i].renderList, binds that material with setMaterialForRendering, and stores materials per cascade. One material instance per cascade, so each holds its own lightViewProjection matrix with zero mid-frame uniform juggling. The cascades argument limits how far out a caster draws, counted from the near end.
- update(camera, sunDir) refits all cascades each frame: frustum slice corners, bounding sphere, relative radius quantisation, texel snapping of the centre in world space before building the light view, a solved light-volume depth range from minHeight and maxHeight, then it writes lightViewProjection into every registered depth material. Callers in main.js run shadows.update before per-system sync, so receivers carry this frame matrices.
- setHeightBounds(min, max) feeds the depth solve. Terrain build calls it with heightfield.minHeight - 4 and heightfield.maxHeight + 6 (terrain.js:205). The fitter adds MARGIN = 12 m on top. Anything standing taller than maxHeight plus margin can fall outside the light volume and lose its shadow, silently.

Character pattern (src/character/character.js):
- CHAR_CASCADES = 2 at line 38. Rationale in shadows.js: cascade 2 covers 330 m at about 32 cm per texel, a two-metre figure is two texels wide there, its shadow reads as a grey smudge. Skipping cascade 2 saves a full re-skin per frame.
- Constructor registers bodyMesh and clothMesh separately, each with a factory: shadows.registerCaster(this.bodyMesh, (c) => this._makeDepthMaterial("charDepth", c, false), CHAR_CASCADES). Fur stays unregistered: its shadow lands inside the hood shadow and a 22-shell alpha-tested depth pass costs real fill for a fuzzier edge.
- _makeDepthMaterial builds a ShaderMaterial with vertex charDepth or clothDepth, fragment terrainDepth (shared, writes input.position.z into R32F), uniforms ["lightViewProjection"] plus panelParams for cloth, samplers ["charTex"], WGSL, defines ["CHAR_CASCADE " + cascade] to force a distinct Effect per cascade, backFaceCulling = false, texture bound once at creation. Each material gets pushed into this._depthMats.
- Depth vertex shaders (charDepth.vertex.wgsl, clothDepth.vertex.wgsl) include the same lib/charSkin.wgsl as the beauty pass and call the same skinPoint or sampleCloth. Only the projection matrix differs. This is the core rule: shadow surface equals drawn surface, bit for bit.
- warmUp() awaits whenReady for body, cloth, fur, then loops _depthMats and _prepassMats. main.js awaits figure.warmUp() behind the loading screen, after shadows.update and a figure.update(0) plus sync, before the three warm render-target frames.

Wake pattern (src/vfx/surfWake.js):
- WAKE_CASCADES = 2 at line 75, same reasoning as the character.
- Constructor: shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WAKE_CASCADES) at line 149. The mesh is a static lattice, the vertex shader places vertices from a spine data texture.
- _makeDepthMaterial(cascade): vertex wakeDepth, fragment wakeDepth (its own fragment, because the wake erodes and the depth pass must discard the same texels), uniforms lightViewProjection, wakeCount, wakeCols, wakeRows, wakeTime, samplers ["wakeTex"], defines ["WAKE_CASCADE " + cascade], backFaceCulling = false, static uniforms wakeCols and wakeRows set once, pushed into _depthMats.
- wakeDepth.vertex.wgsl includes lib/wake.wgsl and calls the identical wakePoint as the beauty pass, erosion included.
- Per-frame uniforms for depth materials get pushed in the same _pushUniforms path as the beauty material, so depth and beauty always read the same spine state and clock.
- warmUp() lays a synthetic straight spine first, uploads it, sets mesh visible, pushes uniforms, then whenReady on beauty, every depth material, and the prepass material. Reason: warm-up frames must rasterise real triangles, and the first real update overwrites the synthetic spine.

Terrain and crystals, for scale: terrain registers with zero cascades argument, meaning all three (terrain.js:83). Crystals use CRYSTAL_CASCADES = 2 (crystals.js:40). Receivers need zero changes for a new caster: snow.fragment.wgsl already samples all cascades through lib/shadowLookup.wgsl sunShadow, so a worm shadow lands on sand the moment the worm writes depth.

## Exact proposed diff for Step 7b

Scope: caster only. Worm beauty material, worm motion, worm self-shadow receiving, and depth prepass registration stay out of this commit. One commit, one push, one screenshot gate, per SNOWFLOW_NOTES safe diff rules.

Prerequisite from Step 7a: worm mesh plus a shared include (placeholder lib/worm.wgsl exporting wormPoint(wormTex, ...) or equivalent) used by the beauty vertex shader, plus a spine or bone data texture the depth pass can read identically.

Files touched, four maximum:

1. New file src/shaders/wormDepth.vertex.wgsl. Mirror charDepth.vertex.wgsl shape:

```wgsl
// Shadow-pass vertex shader for the worm.
// Runs the identical wormPoint path as worm.vertex.wgsl through the shared
// include, so the surface in the depth map is the surface being drawn.

#include<snowWorm>

attribute position: vec3f;

uniform lightViewProjection: mat4x4f;
uniform wormCount: f32;
uniform wormTime: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormPoint(wormTex, uniforms.wormCount, vertexInputs.position, uniforms.wormTime);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
}
```

Match attribute list, uniform list, and sampler list to Step 7a reality. Fragment stage reuses terrainDepth, exactly as charDepth and clothDepth do. A worm with alpha erosion or a discard in its beauty fragment needs its own fragment mirroring wakeDepth.fragment.wgsl instead; decide from Step 7a code, record the choice in the commit message.

2. src/shaders/registry.js, two lines: import wormDepthVert from "./wormDepth.vertex.wgsl?raw"; and wormDepthVertexShader: wormDepthVert in SHADERS. If Step 7a already added the snowWorm include, this file needs only those two lines.

3. Worm module (placeholder src/worm/worm.js), four additions:
   - const WORM_CASCADES = 3; with a comment citing size: a breaching worm spans tens of metres, so cascade 2 at 32 cm per texel still resolves its silhouette and its shadow stays legible past the 95 m split. Character, wake, and crystals stop at 2 because they are small. Terrain and worm take all three.
   - In constructor, after mesh and beauty material exist: this._depthMats = []; shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES);
   - _makeDepthMaterial(cascade) copied from wake shape: name "wormDepth" + cascade, vertex wormDepth, fragment terrainDepth, attributes matching the lattice, uniforms ["lightViewProjection", "wormCount", "wormTime"], samplers ["wormTex"], WGSL, defines ["WORM_CASCADE " + cascade], backFaceCulling = false, wormTex bound once, pushed into _depthMats, returned.
   - Height bounds raise, once, in constructor: shadows.setHeightBounds(shadows.minHeight, Math.max(shadows.maxHeight, WORM_BREACH_TOP_Y)); where WORM_BREACH_TOP_Y is the highest world Y the worm head reaches, taken from Step 7a motion constants, plus the existing 12 m fitter margin stays as slack. Order matters: main.js builds terrain (which sets bounds) before later systems, so the worm constructor must run after terrain.build() resolves. Verify construction order in main.js at diff time. Widening the depth range costs depth precision; R32F has plenty, and PCSS penumbra maths reads params in metres, so softness stays correct.
   - warmUp() gains a loop over _depthMats with whenReady(m, m.name, [this.mesh, false]), after a synthetic spine pose plus uniform push, mirroring wake warmUp. If Step 7a warmUp already poses a synthetic spine for the beauty material, reuse it and add only the loop.
   - Per-frame uniform push: wherever wormCount and wormTime go into the beauty material, loop _depthMats and set the same values. Same frame state in depth and beauty, always.

4. src/main.js, only if Step 7a left gaps: pass shadows into the worm constructor, and await worm.warmUp() in the compiling-pipelines phase beside figure, wake, and spells warmUp calls, before the three warm render-target frames. If Step 7a already wired both, main.js stays untouched in 7b.

Explicitly zero changes: shadows.js, snow.fragment.wgsl, shadowLookup.wgsl, settings, sun azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105. Frozen values stay frozen.

## Cost

- Vertex: lattice verts times 3 cascades, depth only. A 128 by 24 lattice is 3,072 verts, so about 9k vertex invocations per frame, trivial beside the terrain clipmap drawn into all three cascades already. Even a 256 by 48 lattice stays near 37k.
- Fragment: R32F depth write, one texture fetch path in wormPoint, backFaceCulling false roughly doubles rasterised area of a closed tube. Screen area inside a 2048 cascade is the real cost, and a breaching worm near camera can cover a large share of cascade 0. Still depth-only shading, far cheaper than any beauty pass. If profiling shows pain, first lever is backFaceCulling = true for a closed tube (front faces nearest the sun carry correct depth), second lever is WORM_CASCADES = 2. Both are one-line reverts inside the same commit shape, gate each separately.
- Memory: three ShaderMaterials, zero new render targets, zero new textures.
- Compile: three new pipelines, all behind warmUp.

## Risks

NaN (highest risk, per black scene cause 1 in SNOWFLOW_NOTES):
- Worm spine maths will normalise segment tangents. A zero-length segment (duplicate spine points at spawn, synthetic warm-up spine, worm at rest) gives division by zero, NaN world position, NaN depth. NaN depth in a cascade can poison PCSS blocker search over a screen region and read as black or smeared shadow. Guard in the shared include, once, so beauty and depth inherit it: tangent length floored with max(len, 0.0001), plus a fallback axis when length sits under epsilon. Guard on the CPU side too: spine upload checks Number.isFinite on head position before writing the texture, and worm update returns early unless dt > 0. dt rules from SNOWFLOW_NOTES: never feed dt 0 into damp or division. The existing controller guard (commit 4ebf2bc) covers the character; worm code needs its own.
- Warm-up synthetic spine must contain finite, distinct points. Copy wake _syntheticSpine discipline: straight run, real spacing, uploaded before whenReady.

Reserved WGSL words (black scene cause 2): banned identifiers patch, filter, pass, sample, type, match, move, final, common, varying outside Babylon dialect. Worm vocabulary is a trap field: segment, ring, spine, crest, breach, maw all read safe. Check every new identifier in wormDepth.vertex.wgsl and any Step 7a include edits against the banned list before push. A compile failure inside warmUp rejects the boot promise and the loading screen hangs or the scene goes black.

warmUp (black scene cause 3 pattern): every new material gets whenReady behind the loading screen, depth materials included. Skipping the _depthMats loop means first compile happens inside a render frame, the exact failure class SNOWFLOW_NOTES flags. Also confirm the worm mesh is visible during warm frames, as wake does, so pipelines rasterise real triangles.

Stock materials: zero Babylon StandardMaterial anywhere in this diff. Custom WGSL ShaderMaterial only, matching every existing caster. Scene has zero stock lights; a stock material here breaks the pattern that caused trouble before.

Uniform wiring: every uniform in wormDepth.vertex.wgsl needs a JS uniforms list entry plus a setter or a per-frame push. lightViewProjection gets set by ShadowSystem._fitCascade for registered materials, so it needs the list entry only. wormCount and wormTime need both. A missing list entry fails silently in Babylon and the shadow freezes or collapses to origin.

Shadow acne and detachment: bias lives receiver-side (shadowBias per material, terrain carries its own). Caster diff changes zero bias values. If the gate shot shows acne stripes on sand under the worm or a floating shadow detached from the body, that is a receiver tuning slice, separate commit, separate gate. Record it, keep 7b scope clean.

Height bounds: forgetting the setHeightBounds raise gives a shadow with the head sliced off at high breach, worst at cascade 0. Gate shot must include a full-height breach to catch it.

Cascade pop: shadow crossing the 26 m and 95 m splits changes texel size. Existing cross-fade band plus PCSS softness handles terrain and character; worm scale makes pops more visible. Watch it in motion during the gate, judge from video or sequential shots, keep tuning out of 7b.

## Screenshot gate criteria

Player POV in Anthony Chrome, per SNOWFLOW_NOTES: build success and HUD prove nothing. All must hold:

1. Boot completes, loading screen clears, scene renders sand dunes with golden ridges, hooded character, footprint track. Zero black scene, zero hung boot bar. This re-proves the Step 2b plus Step 3 gate still holds.
2. Worm breached beside the character, inside 26 m: a long shadow falls across the sand on the side away from the sun, direction matching the character shadow direction in the same frame. Shadow edge softness comparable to character shadow at similar distance.
3. Contact: shadow meets the worm body where it exits the sand, zero visible gap, zero dark halo offset.
4. Full-height breach: shadow includes the head, zero sliced-off top.
5. Mid distance, worm between 26 m and 95 m: shadow still present and shaped like the body, zero grey smudge collapse.
6. Far distance, worm past 95 m: shadow still legible in cascade 2, or a recorded decision to drop to WORM_CASCADES = 2 with cost evidence.
7. Sand under and around the worm: zero acne striping, zero shadow swimming while camera pans slowly, zero black blotches (NaN symptom).
8. Character and wake shadows unchanged from the Step 5 gate shot. Regression check on existing casters.
9. Frame rate overlay or feel: zero new stutter at breach moment. First-breach compile hitch means warmUp missed a pipeline, gate fails.

## Revert point and procedure

- Revert point: the Step 7a green commit, the last commit with a passed screenshot gate before 7b. Record its hash in the 7b commit message body before pushing 7b. Current known green line from PROGRESS.md: Step 2b cbfb94a plus Step 3 86ed9a8 gate PASSED, Step 4a c0f3038, Step 5 eb53fd1, Step 6 pushing. The 7b revert target gets named once Step 7a lands.
- 7b ships as exactly one commit touching at most the four files listed. Zero data migrations, zero settings changes, zero asset changes. Revert is therefore clean: git revert <7b-sha>, push, re-shoot the gate frame. Worm remains visible with zero cast shadow, which is the Step 7a state.
- Partial fallback inside the commit, if only cascade 2 misbehaves: WORM_CASCADES 3 to 2, one line, new gate shot. If only height clipping misbehaves: raise WORM_BREACH_TOP_Y. Each fallback gets its own commit so the revert chain stays readable.
- Hard stop rule: black scene, hung boot, or NaN blotches at gate means revert first, diagnose second, on the reverted green tree. Zero fix-forward stacking on a black scene, per the Step 2 history in SNOWFLOW_NOTES.
