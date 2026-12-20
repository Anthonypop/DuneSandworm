# R2-03 Shading Library

Mission: warm subsurface back-scatter, wrapped diffuse tuning, fresnel sand rim in the shared shading includes.

Files touched (owned only):
- src/shaders/lib/shading.wgsl
- src/shaders/lib/terrain.wgsl
- docs/company/r2-03-shading-lib.md (this report)

## Caller audit first

Grepped every shared function before editing. wrapDiffuse has callers in char, fur, spray, wake, water, crystal, worm, sky, snow and spellLights, with wrap values from 0.08 to 0.8. snowSubsurface feeds terrain, wake, sky sand, water, crystal and spell lights. backScatter feeds char, fur, water and crystal. Every existing signature stays byte identical. One new helper was added, sandFresnelRim, and it is called from inside snowSubsurface, so the rim goes live for all current callers with zero caller edits. The helper is also free for the worm and rider shaders to call directly later.

## What changed

shading.wgsl:
- sandFresnelRim(N, V, L, thickness) returns a tinted rim factor. Grazing view cubed keeps it on silhouette edges. A backlit gate (sun ahead of the camera) keeps it quiet with the sun behind the rider. Thin sand rims at full weight, deep sand at 0.35 so distant crest lines still read. Tint is warm amber (1.0, 0.62, 0.30).
- snowSubsurface folds the rim in at 0.30 weight, adds a warm terminator band (cheap tent around NdotL = -0.05, weight 0.16 thin to 0.05 deep), warms both tint stops a touch, clamps thickness, and routes radius through sqrt so the settings slider top end widens the lobe gently. Radius 1 gives the exact round 1 distortion.
- backScatter gains a wide faint halo lobe at 0.35 of the core power and 0.16 weight, so glow spreads along a crest line either side of the exact sun-through point. One extra pow per call.
- wrapDiffuse gains a faint wide tail past the terminator, reaching NdotL = -0.65, gated shut by NdotL = 0.15. The lit face keeps exact round 1 values, so no caller needs rebalancing. The tail keys off min(w, 0.45), so wide-wrap callers gain the same gentle tail as sand. At w = 0 the result stays plain Lambert.
- fresnelSchlick and fresnelSchlickRough clamp their input and use multiplies in place of pow. Same curve, safe against unclamped dots.

terrain.wgsl:
- Ripple crest sharpening in terrainFine and terrainFineFiltered, applied identically in both twins: height gains a sign-preserving square term (0.35 * x * |x|) and the derivative gains the matching chain-rule factor (1 + 0.7 * |x|). Crests tighten, troughs relax, vertex displacement and fragment normal stay the same surface. Macro terrain, rock field and CPU height agreement are untouched.

## Checks run

- Numeric sweep of wrapDiffuse old against new in Python for w = 0.08, 0.28, 0.65, 0.8. Lit values at NdotL 0.15 and above match round 1 exactly. At NdotL = 0, w = 0.28 rises 0.171 to 0.197. At NdotL = -0.3 it rises 0 to 0.023, a dim tail into the slip face. This sweep caught an earlier gate leaking onto the lit face at NdotL = 0.3, fixed before shipping.
- npm run build passed, built in 17.23s, exit 0. The usual large chunk warning only.
- No em dashes in my edits or this report. Pre-existing em dashes in terrain.wgsl comments from the original engine were left alone, since rewriting them is outside this mission.
- No JS files touched, so no node --check needed.

## Honest limits

- The VM has no WebGPU adapter and no WGSL validator (tint, naga) is installed, so shader compile and visual balance are unverified here. The build bundles WGSL as strings, it does not compile them. My WGSL uses only constructs already present in these files (clamp, mix, pow, sqrt, abs, dot), and every signature is unchanged, which keeps compile risk low.
- Frame cost is an estimate: a few extra ALU ops and one extra pow per snowSubsurface and backScatter call, zero extra texture fetches, zero new passes. Medium preset should feel no change.
- Balance risk to check on Anthony desktop Chrome: crest rim plus terminator band plus wrap tail all lift the shaded side together. If slip faces look washed, first knob is the rim weight 0.30 in snowSubsurface, second is the band weight 0.16.

## Requests for CEO

- None blocking. Optional: worm and char shaders can call sandFresnelRim directly for a hide and stillsuit rim, owners 6 and 8, if the CEO wants that in a later pass.
