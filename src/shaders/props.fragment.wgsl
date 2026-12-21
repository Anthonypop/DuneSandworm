#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>
varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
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
uniform propsAlbedo: array<vec4f, 8>;
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform sssStrength: f32;
uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;
#include<snowShadowLookup>
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    var N = normalize(input.vNormal);
    if (dot(N, V) < 0.0) { N = -N; }
    let geoN = N;
    let slot = clamp(i32(input.vAux.x + 0.5), 0, 7);
    let alb4 = uniforms.propsAlbedo[slot];
    var albedo = alb4.rgb;
    let roughness = alb4.a;
    // Ultra detail weathering, round 12: rock strata bands, grain,
    // rust streaks running down metal, crystal facet sparkle.
    let grain = noise3(world * 2.6) * 0.5 + noise3(world * 11.0) * 0.5;
    albedo *= 0.78 + 0.44 * grain;
    if (slot == 0 || slot == 1) {
        let strata = 0.5 + 0.5 * sin(world.y * 2.1 + noise3(world * 0.35) * 5.0);
        albedo *= 0.82 + 0.30 * strata;
        let crack = smoothstep(0.46, 0.5, abs(noise3(world * 0.9) - 0.5));
        albedo *= 0.72 + 0.28 * crack;
    }
    if (slot == 2 || slot == 3) {
        let streak = noise3(vec3f(world.x * 3.0, world.y * 0.25, world.z * 3.0));
        albedo = mix(albedo, vec3f(0.32, 0.15, 0.06), smoothstep(0.55, 0.85, streak) * 0.55);
        let panel = step(0.92, fract(world.y * 0.5)) + step(0.92, fract((world.x + world.z) * 0.35));
        albedo *= 1.0 - clamp(panel, 0.0, 1.0) * 0.35;
    }
    if (slot == 6) {
        albedo *= 0.85 + 0.7 * pow(grain, 3.0);
    }
    // sand dusting on up-facing surfaces, darker base contact band
    let dust = clamp(N.y, 0.0, 1.0);
    albedo = mix(albedo, vec3f(0.30, 0.20, 0.11), dust * 0.35);
    albedo *= 0.90 + 0.10 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    let ao = clamp(input.vAux.y, 0.0, 1.0);
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    var shadow = 1.0;
    if (NdotL > -0.4) {
        shadow = sunShadow(world, geoN, input.vViewDist, ign(input.position.xy) * 6.28318530718);
    }
    let sun = uniforms.sunRadiance;
    let INV_PI = 0.31830988618;
    var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, 0.22) * shadow;
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let specPow = mix(90.0, 8.0, roughness);
        color += sun * pow(NdotH, specPow) * mix(0.10, 0.02, roughness) * NdotL * shadow;
    }
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let upBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 0.85 * upBounce;
    color += albedo * INV_PI * irradiance * ao;
    // sun rim on hide silhouette, warm spice edge
    let rim = pow(1.0 - NdotV, 3.0) * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0);
    color += sun * vec3f(0.30, 0.13, 0.04) * rim * 0.35 * shadow;
    if (slot == 6) {
        color += vec3f(0.55, 0.18, 0.02) * 0.16 * ao;
    }
    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(world, N, V, albedo, vec3f(0.035), roughness, 0.35,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount) * ao;
    }
    color = applyAerial(color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength);
    fragmentOutputs.color = vec4f(color, 1.0);
}
