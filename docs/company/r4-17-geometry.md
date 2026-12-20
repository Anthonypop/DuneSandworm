# Employee 17, Character Geometry, Round 4

Scope per COMPANY.md line 39: inspect src/character/build.js, src/character/character.js, the char shaders, and src/shaders/lib/charSkin.wgsl line by line. Owned diff: step 3b stillsuit palette constants only. Gate: step 3b screenshot. Revert point: last green commit.

Status: map and proposed diff only. No code edited.

Base tree note: at reading time this checkout sits on commit 5450397 (Init) with README.md, index.html, package.json, and package-lock.json modified and COMPANY.md untracked. COMPANY.md line 9 names 25e6800 as the pushed step 1 commit. CEO to confirm the exact base commit before this diff is applied, since line numbers below match the files as read in this tree.

## File map

### src/character/build.js (756 lines)

- Lines 1 to 24: header. Three meshes out: body (blend-skinned), cloth (simulated grids), fur (shells). Smooth normals derived, seam vertex shared.
- Lines 26 to 32: imports. VertexData, Mesh, bone constants from figure.js.
- Lines 34 to 41: material slot constants M_ROBE 0 through M_FUR 6. These ids are the whole palette addressing scheme.
- Line 44: SEG 14, segments around a limb.
- Lines 48 to 88: Builder class. Arrays for pos, nrm, uv, aux, boneIdx, boneWt, idx. Line 53: aux holds (matId, ao) on the body and (shellT, ao) on the fur. vert() lines 63 to 71 pushes one vertex with its matId into aux. tri() and quad() lines 79 to 87.
- Lines 96 to 116: computeNormals, area-weighted smooth normals.
- Lines 130 to 192: loft(). Closed tube through rings. Line 163: circumference for metre-scale UVs. Lines 172 to 176: each ring vertex gets the loft matId and the ring ao. Lines 190 to 191: end caps keep the same matId.
- Lines 194 to 208: capRing(), fan cap, same matId at line 201.
- Lines 211 to 222: spineBones(), bone blend by bind-pose height.
- Lines 225 to 227: ring() helper.
- Lines 230 to 244: limbRings(), rings along a bone segment with radius and weight interpolation.
- Lines 257 to 385: buildBody(). Slot assignments inside:
  - Torso lines 260 to 271, lofted with M_TRIM at line 271, ao 0.72.
  - Belt lines 273 to 279, M_LEATHER at line 279.
  - Neck lines 281 to 287, M_SKIN at line 287.
  - Head lines 289 to 304, M_SKIN at line 304, ao 0.22, featureless skull kept dark under the cowl.
  - Face scarf lines 306 to 313, M_TRIM at line 313. This is the lower-face wrap.
  - buildHood(B) call line 315.
  - Arms lines 317 to 345, both sides: upper arm M_ROBE line 328, forearm M_ROBE line 334, hand mitt M_LEATHER line 344.
  - Legs and boots lines 347 to 382, both sides: thigh M_ROBE line 358, shin M_ROBE line 369, boot M_LEATHER line 381.
  - Line 384: finishSkinned(scene, "charBody", B).
- Lines 398 to 405: HOOD_COLS 34, HOOD_ROWS 9, HEAD_C, FACE_DIR.
- Lines 408 to 422: hoodRimPoint(), face-opening rim curve, reused by fur trim.
- Lines 424 to 430: hoodBasePoint(), shoulder ring.
- Lines 432 to 491: buildHood(). Bezier sweep from rim to base. Line 478: ao ramp 0.34 to 0.89. Line 481: every hood vertex gets M_ROBE.
- Lines 497 to 499: HOOD_SHELLS 22, CUFF_SHELLS 18.
- Lines 517 to 565: buildFur(). Hood rim band line 539, cuff bands line 561, finishSkinned "charFur" line 564.
- Lines 568 to 569: FUR_ARC_STEPS 4, FUR_ARC 2.1 radians.
- Lines 584 to 660: emitFurBand(). Lines 639 to 645: fur vertex aux.x is shell t (0 to 1 across shells), aux.y is ao. Fur vertices carry no matId, so palette slot 6 never reaches the fur mesh.
- Lines 664 to 689: finishSkinned(). Builds Mesh and VertexData, uploads aux (2 floats, line 677), boneIdx (line 678), boneWt (line 679), freezes world matrix, always active, unpickable.
- Lines 706 to 756: buildClothMesh(). Position attribute holds (u, v, panelIndex) line 722. Line 726: aux holds (p.matId, ao interpolated top to hem). Panels therefore shade through the same palette slots as the body.

### src/character/character.js (520 lines)

- Lines 1 to 15: header. Owns skeleton, cloth sim, three meshes, seven pipelines, one transform texture. Zero per-frame allocation.
- Lines 17 to 29: imports, including buildBody, buildFur, buildClothMesh at line 25.
- Lines 31 to 38: TEX_W 48, TEX_H 64, CLOTH_ROW0 4, CHAR_CASCADES 2.
- Lines 40 to 68: PALETTE, eight slots of (rgb, roughness). Lines 48 to 56 record the measured reasoning: very saturated to survive a warm low sun, very dark to hold silhouette under AgX. Full slot table below.
- Lines 70 to 88: PARAMS, eight slots of (sheen, anisotropy, transmission, weave depth), same slot order as PALETTE.
- Lines 90 to 93: module scratch. Line 93: _furCol Color3(0.74, 0.755, 0.795), the fur colour, kept outside PALETTE.
- Lines 103 to 190: constructor. Transform texture lines 114 to 137. Palette upload staging lines 139 to 147: PALETTE and PARAMS copied into two Float32Array(32). Meshes lines 149 to 164. Shadow casters lines 168 to 177, fur excluded with reasoning in the comment.
- Lines 197 to 235: _makeSurfaceMaterial(). Body uses vertex "char", cloth uses vertex "cloth", both share fragment "char" (lines 154 to 155). Uniform list lines 198 to 208 includes matAlbedo and matParams at line 203. backFaceCulling off line 228.
- Lines 237 to 261: _makeFurMaterial(). Uniform furColor declared line 248.
- Lines 263 to 284: _makeDepthMaterial(), shadow cascades, terrainDepth fragment.
- Lines 296 to 322: registerPrepass(), body and cloth depth prepass, fur excluded.
- Lines 324 to 329: setVisible().
- Lines 341 to 350: update(). Figure pose, first-frame cloth settle, cloth solve, transform upload, in that order.
- Lines 363 to 366: sync(cameraPos), uniform push after camera move.
- Lines 376 to 390: _settleCloth(), one-time garment drop onto kinematic targets.
- Lines 392 to 427: _uploadTransforms(). Bone matrices rows 0 to 3, cloth nodes rows 4 and up, one texture update line 426.
- Lines 429 to 490: _pushUniforms(). Shared sun, shadow, fog uniforms lines 446 to 470. Lines 475 to 484: body and cloth materials get matAlbedo (line 476), matParams (line 477), sssStrength, screenSize, weaveDensity 210 (line 483). Line 489: furMat gets furColor from _furCol.
- Lines 493 to 509: warmUp(), pipeline compile behind loading screen.
- Lines 511 to 519: dispose().

### Char shaders

- src/shaders/char.vertex.wgsl (35 lines): includes snowCharSkin line 3. Attributes lines 5 to 10, aux documented as (material id, baked occlusion) line 8. main lines 25 to 35 skins point and normal, passes vWorld, vNormal, vUV, vAux, vViewDist. No colour constants.
- src/shaders/charDepth.vertex.wgsl (22 lines): same skinning, lightViewProjection only. No colour constants.
- src/shaders/charPrepass.vertex.wgsl (25 lines): same skinning, writes vViewZ and vMask 0.0. No colour constants.
- src/shaders/char.fragment.wgsl (328 lines): shared fabric shader for body and cloth.
  - Lines 30 to 33: includes noise, shading, spell lights, atmosphere.
  - Lines 62 to 65: matAlbedo array of 8 vec4 (rgb albedo, a roughness), matParams array of 8 vec4 (sheen, anisotropy, transmission, weave depth).
  - Lines 86 to 151: helpers. dCharlie sheen, vAshikhmin, dGGXAniso, weave(), envBRDFApprox, cotangentFrame.
  - Lines 164 to 167: normal flipped to face viewer, open sheets and cowl shell.
  - Lines 169 to 177: slot lookup. slot = clamp(i32(vAux.x + 0.5), 0, 7), then albedo, roughness, sheen, anisotropy, transmission, weave depth read from the two uniform arrays. This is the only palette read in any shader.
  - Lines 179 to 198: procedural weave normal and cavity, faded by pixel footprint.
  - Lines 204 to 206: slub tone variation on albedo and roughness.
  - Line 211: ao = vAux.y times weave cavity.
  - Lines 226 to 237: wrapped diffuse plus transmission back-scatter, both scaled by albedo.
  - Lines 239 to 274: anisotropic GGX specular and Charlie sheen. Line 269: sheen tint derived from albedo, so sheen colour follows the palette automatically.
  - Lines 276 to 300: ambient irradiance, ground bounce, ambient sheen rim, sky reflection.
  - Lines 302 to 317: spell light contribution, albedo based.
  - Lines 319 to 327: aerial perspective, output.
  - Verdict: zero hardcoded garment colours. A palette-only change in character.js recolours the whole figure. This file stays frozen in step 3b.
- src/shaders/lib/charSkin.wgsl (137 lines): shared vertex transform library.
  - Lines 20 to 27: skinPoint1(), one bone from texture rows 0 to 3.
  - Lines 29 to 35: skinDir1(), direction version, no translation.
  - Lines 39 to 43: skinPoint(), two-influence blend, renormalised.
  - Lines 45 to 49: skinNormal(), two-influence, normalised.
  - Lines 53 to 59: clothNode(), u wraps, v clamps.
  - Lines 61 to 81: crBasis() and crDeriv(), Catmull-Rom basis and derivative.
  - Lines 83 to 87: ClothSample struct (pos, nrm, tanU).
  - Lines 96 to 137: sampleCloth(), 16-tap Catmull-Rom surface reconstruction with tangents.
  - Verdict: transform math only. No colour, no material ids. Frozen in step 3b.

## Palette slots

PALETTE lives at character.js lines 58 to 68. PARAMS lives at character.js lines 79 to 88, same order: (sheen, anisotropy, transmission, weave depth). Slot ids are defined at build.js lines 35 to 41. The shader reads slot from aux.x at char.fragment.wgsl lines 169 to 171, clamped 0 to 7.

| Slot | Constant (build.js) | PALETTE line and value (rgb, roughness) | PARAMS line and value | Geometry using it | Stillsuit role |
|---|---|---|---|---|---|
| 0 | M_ROBE, line 35 | line 60: 0.030, 0.048, 0.125, 0.80 | line 80: 0.22, 0.55, 0.05, 1.00 | Hood build.js line 481; upper arms line 328; forearms line 334; thighs line 358; shins line 369. Cloth panels robe and sleeves, cloth.js lines 134 and 261 (employee 18 file, recolours automatically) | Stillsuit body and hood, charcoal grey-brown |
| 1 | M_MANTLE, line 36 | line 61: 0.075, 0.105, 0.185, 0.74 | line 81: 0.28, 0.45, 0.07, 0.90 | Cloth mantle panel only, cloth.js line 202. No body geometry uses slot 1 | Desert cloak over the suit, tan, one value step lighter than slot 0 |
| 2 | M_TUNIC, line 37 | line 62: 0.230, 0.225, 0.205, 0.82 | line 82: 0.35, 0.30, 0.22, 1.10 | No vertex anywhere assigns slot 2. Defined and uploaded, currently invisible | Collar lining, pale sand. Updated for consistency, zero visual effect today |
| 3 | M_LEATHER, line 38 | line 63: 0.048, 0.033, 0.024, 0.60 | line 83: 0.06, 0.20, 0.01, 0.35 | Belt build.js line 279; hand mitts line 344; boots line 381 | Belt, boots, gloves, near-black brown seals |
| 4 | M_SKIN, line 39 | line 64: 0.135, 0.095, 0.072, 0.85 | line 84: 0.05, 0.00, 0.08, 0.00 | Neck build.js line 287; head line 304, ao 0.22 | Skin. Unchanged in the diff |
| 5 | M_TRIM, line 40 | line 65: 0.120, 0.195, 0.310, 0.70 | line 85: 0.25, 0.60, 0.12, 1.00 | Torso build.js line 271; face scarf line 313 | Face wrap and torso wrap, sand. See the slot 5 note below |
| 6 | M_FUR, line 41 | line 66: 0.700, 0.720, 0.760, 0.85 | line 86: 1.00, 0.00, 0.90, 0.00 | No fabric vertex assigns slot 6. Fur mesh aux.x is shell t, build.js lines 53 and 644. Comment at character.js line 66 already says unused by the fabric shader | Hood and cuff trim colour mirror. Real fur colour is _furCol, character.js line 93 |
| 7 | none | line 67: 0.100, 0.100, 0.100, 0.80 | line 87: 0.20, 0.00, 0.00, 0.50 | Spare, unassigned | Spare. Unchanged |

Separate colour constant: _furCol at character.js line 93, Color3(0.74, 0.755, 0.795), pale blue-white. Pushed to furMat at line 489. This is the visible hood rim and cuff trim colour. The constant sits in my file, and the fur look sits with employee 18 (COMPANY.md line 40, scarf colour and length constants). The diff below includes the _furCol change so the stillsuit reads as one garment, flagged for employee 18 sign-off before apply. If the CEO prefers strict ownership, that one hunk moves to employee 18 unchanged.

## Design reasoning for the values

- Hue rotates, value holds. Each proposed slot keeps roughly the original luminance, so the step 3b screenshot judges hue and layer separation with silhouette strength preserved. Slot 0 luminance moves 0.050 to 0.042, slot 1 moves 0.104 to 0.110, slot 2 moves 0.225 to 0.216, slot 5 moves 0.187 to 0.161. Slot 3 drops 0.036 to 0.023 so belt, boots, and gloves read as dark seals against the suit.
- The saturation trick inverts. The original blue needed roughly 4x red over blue to survive a warm 17:13:6 sun (character.js lines 48 to 51). A stillsuit wants warm neutral grey-brown, and a warm sun on a near-neutral albedo already renders warm grey, so the proposed albedos carry only a small warm bias (red slightly above green above blue).
- Darkness logic still applies. Sand after step 2 is a bright field like snow, and the figure still has to hold silhouette at distance (character.js lines 53 to 56). Values stay in the original dark range.
- Roughness (PALETTE fourth component) and all PARAMS stay untouched. Sheen, anisotropy, transmission, and weave depth already describe heavy fabric, and holding them fixed keeps the screenshot a pure colour test. weaveDensity 210 at character.js line 483 also stays; the weave reads as suit fabric texture at close range.
- Constant names M_ROBE through M_FUR stay. Renaming would touch cloth.js imports (cloth.js line 39) for zero visual gain. Only the trailing comments change to stillsuit roles.
- Slot 5 note: one slot serves torso (build.js line 271) and face scarf (line 313). The torso sits mostly under the robe and mantle cloth panels, so a sand wrap value works for the visible slivers and gives the face wrap its desert cloth read. If the screenshot shows the torso reading too pale where the cloak opens, the follow-up is a separate one-token change, M_TRIM to M_ROBE at build.js line 271. That is a geometry assignment change, outside the palette-constants-only scope, so it needs CEO approval and its own screenshot. It stays out of the exact diff below.

## Exact step 3b diff (text only, apply after step 2 gate)

Two files. character.js: palette values, fur colour, and the two comment blocks that describe them. build.js: slot comments only. No shader edits, no PARAMS edits, no geometry edits.

```diff
diff --git a/src/character/build.js b/src/character/build.js
--- a/src/character/build.js
+++ b/src/character/build.js
@@ -32,13 +32,13 @@
 } from "./figure.js";
 
 // ------------------------------------------------------------- material slots
-export const M_ROBE = 0;     // deep indigo wool
-export const M_MANTLE = 1;   // lighter blue-grey over-mantle
-export const M_TUNIC = 2;    // pale cream under-layer
-export const M_LEATHER = 3;  // belt and boots
+export const M_ROBE = 0;     // stillsuit body and hood, charcoal
+export const M_MANTLE = 1;   // desert cloak over-mantle, tan
+export const M_TUNIC = 2;    // pale sand under-layer
+export const M_LEATHER = 3;  // belt, boots, gloves, dark seals
 export const M_SKIN = 4;     // face, deep in shade
-export const M_TRIM = 5;     // pale blue banding
-export const M_FUR = 6;      // hood and cuff trim
+export const M_TRIM = 5;     // face scarf and torso wrap, sand
+export const M_FUR = 6;      // hood and cuff trim, sand
 
 /** Segments around a limb. 14 is smooth at the distances this is seen from. */
 const SEG = 14;
diff --git a/src/character/character.js b/src/character/character.js
--- a/src/character/character.js
+++ b/src/character/character.js
@@ -39,8 +39,8 @@
 
 /**
  * Material palette. Eight slots, uploaded as two vec4 arrays so every value is
- * live-tunable and nothing is baked into the shader: deep indigo wool, a
- * lighter blue-grey mantle, a pale under-layer at the collar, dark leather.
+ * live-tunable and nothing is baked into the shader: charcoal stillsuit, a
+ * tan desert cloak mantle, a pale sand under-layer, dark seals.
  *
  * Two properties of these numbers are deliberate and were measured off the
  * render rather than picked as colours.
@@ -57,13 +57,13 @@
  */
 const PALETTE = [
     // rgb, roughness
-    [0.030, 0.048, 0.125, 0.80], // 0 robe, deep indigo
-    [0.075, 0.105, 0.185, 0.74], // 1 mantle, blue-grey
-    [0.230, 0.225, 0.205, 0.82], // 2 collar lining, warm pale
-    [0.048, 0.033, 0.024, 0.60], // 3 leather
+    [0.045, 0.042, 0.038, 0.80], // 0 stillsuit body, charcoal
+    [0.140, 0.105, 0.065, 0.74], // 1 desert cloak mantle, tan
+    [0.260, 0.210, 0.145, 0.82], // 2 collar lining, pale sand
+    [0.028, 0.022, 0.018, 0.60], // 3 belt, boots, gloves, dark seals
     [0.135, 0.095, 0.072, 0.85], // 4 skin, deep in shade
-    [0.120, 0.195, 0.310, 0.70], // 5 trim / scarf, pale blue
-    [0.700, 0.720, 0.760, 0.85], // 6 fur (unused by the fabric shader)
+    [0.200, 0.155, 0.105, 0.70], // 5 face scarf / torso wrap, sand
+    [0.550, 0.460, 0.340, 0.85], // 6 trim (unused by the fabric shader)
     [0.100, 0.100, 0.100, 0.80], // 7 spare
 ];
 
@@ -90,7 +90,7 @@
 // ------------------------------------------------------- module-scope scratch
 const _droop = new Vector3();
 const _screen = new Vector2();
-const _furCol = new Color3(0.74, 0.755, 0.795);
+const _furCol = new Color3(0.55, 0.46, 0.34);
 
 export class Character {
     /**
```

One comment sync rides with the same commit, stated by line numbers to keep this report em dash free: replace character.js lines 48 to 51 (the saturation rationale paragraph) with these four lines, verbatim:

```
 * They are warm neutrals. At thirteen degrees the direct beam is roughly
 * 17:13:6, so a neutral albedo already renders warm grey. A small warm
 * bias in the albedo is enough to read as desert cloth, and the layer
 * separation comes from value steps between slots.
```

The darkness paragraph at character.js lines 53 to 56 stays as written. It still describes the proposed values accurately.

## Risks and checks for the gate screenshot

- Cloak against sand: slot 1 tan at luminance 0.110 sits well under a bright sand field, and the screenshot decides whether the shoulder silhouette still separates at gameplay distance. If it melts into the field, darken slot 1 toward slot 0 value before touching anything else.
- Face read: head ao 0.22 (build.js line 301) plus hood ao ramp (line 478) keep the face cavity dark. The sand scarf slot 5 is the lightest suit element near the face and should frame it. Check the scarf against the hood trim (_furCol) so the two sand tones layer instead of merging.
- Torso slivers: slot 5 on the torso (build.js line 271) is the known compromise, with the one-token follow-up recorded above.
- Cloth panels recolour through slots 0 and 1 with zero cloth.js edits. Employee 18 scarf length work stays independent of this diff.
- Revert: single commit, palette constants and comments only, revert to last green per COMPANY.md line 39 if the render breaks or the read fails.
