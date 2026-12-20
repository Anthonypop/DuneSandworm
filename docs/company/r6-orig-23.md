# R6 orig-23: Step 5 trench wake recolour

Verdict: approve one small diff. Three colour lines change. Geometry, spine, brushes, timing, uniforms and logic stay frozen.

## Teach-back: original code

- Wake wall: `src/vfx/surfWake.js` lays spine samples behind the rider, resolves left and right amplitude plus curl on CPU, uploads a 96 by 3 float texture. A fixed lattice mesh sweeps along the spine in `wake.vertex.wgsl` with `lib/wake.wgsl`. Spray plume reads the same amplitudes, so spray leaves the drawn crest.
- Wake shading: `src/shaders/wake.fragment.wgsl` line 139 sets fresh displaced albedo `vec3f(0.895, 0.920, 0.965)`, roughness 0.80. Thickness runs 0.92 at base to 0.32 at lip. Subsurface term uses `snowSubsurface` at factor 0.45. Barrel occlusion floor is 0.30 inside the curl. Line 262 multiplies finished colour by `occ * caveTint`, cave end `vec3f(0.55, 0.72, 1.0)`. That blue end made snow caves read blue.
- Deformation shading: `src/shaders/snow.fragment.wgsl` reads depression, berm mass, compression and ice from the deform buffer. Step 2 already warmed this side. Base albedo line 320 is `vec3f(0.62, 0.42, 0.24)`. Compression line 326 is `vec3f(0.46, 0.30, 0.165)`. Ice line 331 is `vec3f(0.34, 0.22, 0.13)`. Loose berm line 371 is `vec3f(0.70, 0.49, 0.29)`. Cave tint line 511 already ends warm at `vec3f(0.98, 0.66, 0.42)`. `lib/shading.wgsl` subsurface tints already run warm: shallow `vec3f(1.0, 0.90, 0.76)`, deep `vec3f(1.0, 0.62, 0.36)`.
- Gap: terrain trench reads sand. Wake wall plus spray still read blue-white snow. A carve throws a white wall beside a warm trench. Step 5 closes that gap with values copied from the Step 2 berm and cave lines, so wall, berm and trench share one palette.

## Exact small diff

| File and line | Old value | New value | Source of new value |
|---|---|---|---|
| `src/shaders/wake.fragment.wgsl` 139 | `let albedo = vec3f(0.895, 0.920, 0.965);` | `let albedo = vec3f(0.70, 0.49, 0.29);` | Loose berm, `snow.fragment.wgsl` 371. Fresh thrown sand matches fresh thrown berm sand. Brighter than base sand 0.62, 0.42, 0.24. |
| `src/shaders/wake.fragment.wgsl` 262 | `let caveTint = mix(vec3f(1.0), vec3f(0.55, 0.72, 1.0), (1.0 - occ) * 0.95);` | `let caveTint = mix(vec3f(1.0), vec3f(0.98, 0.66, 0.42), (1.0 - occ) * 0.95);` | Terrain cave tint, `snow.fragment.wgsl` 511. Curl inside goes dark warm brown. |
| `src/shaders/spray.fragment.wgsl` 111 | `let albedo = vec3f(0.92, 0.94, 0.98);` | `let albedo = vec3f(0.72, 0.51, 0.30);` | Berm value plus a small lift for airborne grains catching sun. |

Total: 3 lines, numeric literals only. Zero new identifiers. Zero uniform changes. Zero mechanics change. Roughness, thickness, subsurface factor 0.45, barrel floor 0.30, wrap 0.66, spine constants, brush sizes and deform channels stay frozen. Judge colour with shape held constant. Lip glow tuning waits for its own step if the gate shot shows a hot lip.

Comment text near lines 97, 182, 202 and 259 still says blue and snow. Leave comments for a later cleanup step. Comment edits add diff noise with zero pixel gain.

## Risks

- NaN dt: this diff touches zero dt code. Trap stays live elsewhere. `surfWake.js` update adds dt to its clock line 272 and scales travel by dt lines 275 and 456. A title gate feeding dt 0 can poison controller state upstream, then wake amplitude reads NaN and the mesh hides. Guard dt at the main loop step, own commit. Wake hiding plus live HUD points upstream. Wake colour lines stay innocent.
- Reserved WGSL words: banned identifiers are patch, filter, pass, sample, type, match, move, final, common, plus varying outside Babylon dialect. This diff adds zero identifiers. Existing names albedo and caveTint stay. Compile risk from naming stays at zero.
- Stock materials: zero materials added. Wake and spray keep custom WGSL materials. Adding Babylon StandardMaterial pieces would compile inside render frames in a scene with zero stock lights. Keep that pattern out.
- warmUp: `main.js` line 179 awaits spray warmUp, line 180 awaits wake warmUp. `surfWake.js` warmUp lines 660 to 671 gates material, depth materials and prepass through whenReady behind the loading screen. A WGSL typo still rejects warmUp and stalls boot. Build success proves little about WGSL. Browser gate decides.
- Tonemap read: open wall faces must sit near berm brightness. Albedo copied from berm gives that match by construction. Inside curl gets occ down to 0.30 times warm tint, so it reads dark brown. Risk is a muddy barrel if ambient sky stays cool. First fix is one number: cave green channel 0.66 toward 0.72. Judge from the shot.
- Spray alpha: spray colour multiplies through forward scatter. Sand albedo cuts blue hard, so plume may read thin against bright sky. First fix is spray red channel 0.72 toward 0.78. Keep alpha and counts frozen.

## Screenshot gate criteria

Player POV in Anthony Chrome, after Step 2 gate passes, own commit and push first.

1. Boot clears loading screen. Terrain, character and sky all draw. Black canvas fails the gate.
2. Ride downhill with W for 5 seconds, look back. Trench floor dark warm, berm lines pale warm, wake walls warm sand. Zero white or blue wall pixels.
3. Hard carve left, then right. Outside wall taller, inside curl dark warm brown, spray warm tan leaving the crest.
4. Stop, look at trench. Floor, berm and wall share one sand family. Seam between wall base and berm stays soft.
5. Compare against Step 2 shot. Sky, dunes, shadows and character unchanged. Only wall, curl and spray colour moved.

## Revert point

Revert the single Step 5 commit. Tree returns to Step 2 palette state, commit 538e17a per PROGRESS.md, with terrain sand plus white wake. Step 1 green base is commit 25e6800. Three literal lines revert clean by hand as a fallback.
