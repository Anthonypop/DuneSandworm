// -----------------------------------------------------------------------------
// Crystal Shards: amber crystal shading.
//
// What sells this spell is the facets. One shard does three different things
// depending on where you stand relative to it, sharply divided by facet
// edges:
//
//   near grazing   almost a mirror. Fresnel still returns nearly everything
//                  at 80 degrees, and against the desert sun that is a hard
//                  bright edge with a warm tint.
//   head on        you see through it, bent, and tinted amber by the path.
//                  Amber absorbs blue fastest, then green, so a thick base
//                  goes deep orange while a thin tip stays pale gold.
//   backlit        it glows. Light scatters inside the amber at every
//                  inclusion, and a shard with the sun behind it lights up
//                  along its whole length.
//
// Blended, and depth-writing. Opaque gives flat orange spikes. Blended with
// depth write off gives a smear where every shard blends over every other
// one in index order. Writing depth while blending gives the third thing:
// the first surface at a pixel blends over the sand behind it, so you
// genuinely see the dune through the amber, and every surface behind it is
// depth-rejected, so no shard ever blends over another one.
//
// The normal comes from the derivatives of the world position, so every
// facet is exactly flat and the edges between them are exactly hard. That
// facet-to-facet jump is the look of crystal.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vBase: vec3f;
varying vHeight01: f32;
varying vSeed: f32;
varying vGrowth: f32;
varying vViewDist: f32;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;

uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform sssStrength: f32;
uniform glintIntensity: f32;
uniform glintGrazing: f32;

uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Amber absorption per metre. Blue dies first, then green, red survives,
/// so path length alone paints the shard from pale gold tip to deep orange
/// base. Tuned so a hand-sized shard shows full amber colour.
const AMBER_ABSORB: vec3f = vec3f(0.18, 0.85, 3.10);

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // Flat facet normal, from the geometry itself.
    let dx = dpdx(world);
    let dy = dpdy(world);
    var N = normalize(cross(dx, dy));
    if (dot(N, V) < 0.0) { N = -N; }
    let geoN = N;

    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let NdotL = dot(N, L);
    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, geoN, input.vViewDist, noiseRot);

    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // ---- sand crust ---------------------------------------------------------
    // Where the shard comes out of the dune it is packed with the sand it
    // grew through. That gradient attaches it to the ground. Without it a
    // crystal looks placed on the surface, which is the single failure this
    // effect cannot afford. Confined to the bottom fifth, so the shard stays
    // amber with a sandy foot.
    let grain = noise2(world.xz * 34.0 + input.vSeed * 19.0) * 0.5 + 0.5;
    let crust = clamp(
        (1.0 - smoothstep(0.01, 0.22, input.vHeight01)) * (0.45 + 0.6 * grain),
        0.0, 1.0
    );

    // Optical path through the crystal: long across a facet seen edge-on,
    // short through one seen face-on, longer near the thick base than at the
    // tip. The constant term carries the amber through the middle of the
    // shard, since a path that only opens up at grazing puts all the colour
    // on the silhouette, where Fresnel then replaces it with sky.
    let path = clamp(
        (0.16 + 0.42 * (1.0 - input.vHeight01)) * (0.7 + 2.0 * (1.0 - NdotV)),
        0.02, 1.4
    );
    let transmit = exp(-AMBER_ABSORB * path);

    // ---- refraction, with dispersion ---------------------------------------
    // Same construction as the spell stream: the sky LUT holds both the sky
    // and the warm sand bounce, so one lookup along the refracted ray is a
    // good estimate of what is behind the crystal in any direction.
    let mirror = reflect(-V, N);
    let rr = refract(-V, N, 1.0 / 1.3050);
    let rg = refract(-V, N, 1.0 / 1.3090);
    let rb = refract(-V, N, 1.0 / 1.3170);
    let dr = select(mirror, rr, dot(rr, rr) > 0.5);
    let dg = select(mirror, rg, dot(rg, rg) > 0.5);
    let db = select(mirror, rb, dot(rb, rb) > 0.5);

    let behind = vec3f(
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(dr), 0.9).r,
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(dg), 0.9).g,
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(db), 0.9).b
    );
    var color = behind * transmit;

    // ---- internal transport -------------------------------------------------
    // A shard with the sun behind it lights along its whole length: light
    // enters the far facet, scatters off inclusions in the amber,
    // and leaves toward the eye, tinted by everything it did not survive.
    // The 1/PI belongs in front of a scattering lobe; see the same note in the
    // stream material, where leaving it out clipped the whole body to white.
    let through = backScatter(N, L, V, 0.42, 2.2, 1.0);
    let deepTint = mix(vec3f(1.0, 0.36, 0.05), vec3f(1.0, 0.72, 0.28), exp(-path * 2.5));
    color += sun * INV_PI * deepTint * through * uniforms.sssStrength * 1.6
           * mix(0.25, 1.0, shadow);

    // Sky through the body, which keeps a shard standing in shadow alive.
    color += shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * INV_PI
           * deepTint * 0.9;

    // ---- sandy skin ---------------------------------------------------------
    if (crust > 0.002) {
        let fa = vec3f(0.82, 0.57, 0.30);
        var fc = fa * INV_PI * sun * wrapDiffuse(NdotL, 0.62) * shadow;
        fc += fa * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
        fc += snowSubsurface(N, L, V, sun, 0.4, uniforms.sssStrength, 1.3)
            * fa * mix(0.4, 1.0, shadow);
        color = mix(color, fc, crust * 0.9);
    }

    // ---- surface ------------------------------------------------------------
    let rough = mix(0.045, 0.42, crust);
    let F = fresnelSchlick(NdotV, vec3f(0.045, 0.034, 0.022));
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(mirror), rough * 6.0).rgb;
    color = mix(color, skyRefl, F * (1.0 - crust * 0.75));

    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, rough);
        let Fs = fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), vec3f(0.045, 0.034, 0.022));
        color += sun * D * Vis * Fs * NdotL * shadow;
    }

    if (uniforms.glintIntensity > 0.001) {
        let g = snowGlints(
            world.xz, N, V, L, max(length(dx.xz) + length(dy.xz), 1e-4),
            uniforms.glintIntensity * (0.4 + 1.2 * crust), uniforms.glintGrazing
        );
        color += sun * g * shadow * 0.6;
    }

    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(
            world, N, V, mix(vec3f(0.92, 0.44, 0.10), vec3f(0.88, 0.62, 0.36), crust),
            vec3f(0.045, 0.034, 0.022), rough, 0.5,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // ---- opacity ------------------------------------------------------------
    //
    // Three things drive it, and they are the three things that decide how much
    // of a real crystal you can see through:
    //
    //   path      a thin tip is nearly clear; the thick base is not.
    //   grazing   a facet seen edge-on presents a long optical path and a strong
    //             reflection, and both make it opaque.
    //   crust     where the shard is packed with sand, it is opaque.
    //
    // The floor is high enough that a crystal never disappears against the field
    // behind it.
    let alpha = clamp(
        0.46 + 0.34 * (1.0 - exp(-path * 2.2)) + 0.26 * (1.0 - NdotV) + crust * 0.55,
        0.0, 1.0
    );
    fragmentOutputs.color = vec4f(color, alpha);
}
