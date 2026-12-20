// -----------------------------------------------------------------------------
// The sandworm hide.
//
// Four material slots arrive in aux.x, matching wormGeometry.js:
//
//   0 hide    ringed desert hide. uv.x counts ring plates from the mouth, so
//             the banding, the groove shadow and the per-plate tone shift all
//             read straight off fract(uv.x) and floor(uv.x).
//   1 lip     the darker rolled rim around the mouth.
//   2 mouth   dark red-brown throat funnel, wet sheen, baked depth occlusion.
//   3 teeth   pale ivory, dark at the root through the baked occlusion ramp.
//
// Lighting follows the character material: wrapped diffuse for flesh, one
// GGX lobe for the sheen on the plates, spherical harmonic sky ambient, a
// warm bounce term from the sand below, cascade shadows, and the shared
// aerial perspective. The worm has to sit in the same light as the dunes or
// a forty metre animal reads as a cutout.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vWorm: vec4f;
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

/// Spice glow deep in the throat, 0..1. The CEO pulses this on breach.
uniform wormMouthGlow: f32;
/// Overall albedo multiplier. White leaves the hide as authored.
uniform wormTint: vec3f;

#include<snowShadowLookup>

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // Turn the normal toward the viewer, same as the character material.
    // The mouth funnel and the teeth present inner faces at glancing angles,
    // and a flipped normal there shades as flesh instead of a black hole.
    var N = normalize(input.vNormal);
    if (dot(N, V) < 0.0) { N = -N; }
    let geoN = N;

    let slot = clamp(i32(input.vAux.x + 0.5), 0, 3);
    let ao = clamp(input.vAux.y, 0.0, 1.0);
    let angle = input.vWorm.z;
    let arc = input.vWorm.y;
    let topness = cos(angle) * 0.5 + 0.5;

    // Ring plate coordinates. Phase 0 is the groove at the front edge of a
    // plate, phase 1 is the raised rear edge that overhangs the next groove.
    let phase = fract(input.vUV.x);
    let ringId = floor(input.vUV.x);
    let groove = 1.0 - smoothstep(0.0, 0.16, phase);
    let plateCrest = smoothstep(0.55, 1.0, phase);
    let ringTone = hash21(vec2f(ringId * 1.37, 3.71));

    // Seamless surface variation. Circular coordinates around the body keep
    // the noise continuous across the uv seam at the top of the back.
    let circ = vec2f(cos(angle), sin(angle));
    let mottle = noise2(circ * 2.6 + vec2f(arc * 0.32, arc * 0.11)) * 0.5 + 0.5;
    let grain = noise2(circ * 5.0 + vec2f(arc * 1.9, -arc * 1.2)) * 0.5 + 0.5;

    var albedo = vec3f(0.42, 0.27, 0.16);
    var roughness = 0.58;
    var wrap = 0.25;
    var emissive = vec3f(0.0);

    if (slot == 0) {
        // Hide: dark red-brown back, tan flanks, pale sand belly. The belly
        // tone also sells the roll of the body during a carve.
        let dorsal = vec3f(0.30, 0.18, 0.11);
        let flank = vec3f(0.44, 0.29, 0.17);
        let belly = vec3f(0.56, 0.43, 0.29);
        albedo = mix(belly, flank, smoothstep(0.08, 0.52, topness));
        albedo = mix(albedo, dorsal, smoothstep(0.62, 0.98, topness));

        // Plate banding: dark groove, lit crest, a tone shift per plate so
        // the rings read as separate segments along the whole body.
        albedo *= 0.88 + 0.24 * ringTone;
        albedo *= 1.0 - 0.42 * groove;
        albedo *= 0.94 + 0.12 * plateCrest;
        albedo *= 0.90 + 0.20 * mottle;
        albedo *= 0.96 + 0.08 * grain;
        roughness = 0.62 - 0.16 * plateCrest + 0.10 * groove;
    } else if (slot == 1) {
        // Lip: darker, smoother hide with the banding turned down. The roll
        // catches a rim of sun and frames the mouth opening.
        albedo = mix(vec3f(0.24, 0.14, 0.09), vec3f(0.34, 0.20, 0.12), topness);
        albedo *= 0.92 + 0.16 * mottle;
        albedo *= 1.0 - 0.25 * groove;
        roughness = 0.48;
        wrap = 0.30;
    } else if (slot == 2) {
        // Throat: dark red-brown with radial folds running down the funnel.
        // The fold count is a whole number around the circle, so the pattern
        // meets itself at the seam. Baked occlusion deepens with depth.
        let folds = 0.82 + 0.30 * (sin(angle * 24.0) * 0.5 + 0.5);
        albedo = vec3f(0.17, 0.055, 0.04) * folds;
        albedo *= 0.85 + 0.30 * mottle;
        roughness = 0.36;
        wrap = 0.35;

        // Spice glow rises from the deep throat when the CEO drives it.
        let depthGlow = clamp(1.0 - ao * 2.4, 0.0, 1.0);
        emissive = vec3f(1.0, 0.38, 0.08) * depthGlow * uniforms.wormMouthGlow * 1.6;
    } else {
        // Teeth: pale ivory. The occlusion ramp from root to tip does the
        // modelling, and a faint lengthwise streak keeps the cones from
        // reading as smooth plastic.
        albedo = vec3f(0.79, 0.71, 0.56);
        albedo *= 0.92 + 0.14 * grain;
        albedo *= 0.94 + 0.10 * mottle;
        roughness = 0.42;
        wrap = 0.12;
    }

    albedo *= uniforms.wormTint;

    // ------------------------------------------------------------- lighting
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let noiseRot = ign(input.position.xy) * 6.28318530718;

    var shadow = 1.0;
    if (NdotL > -0.4) {
        shadow = sunShadow(world, geoN, input.vViewDist, noiseRot);
    }

    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // Diffuse, wrapped for flesh so the terminator rolls around the tube.
    let diff = wrapDiffuse(NdotL, wrap);
    var color = albedo * INV_PI * sun * diff * shadow;

    // Specular: one GGX lobe. Plate crests and the wet throat carry the
    // highlight, grooves stay matte through the roughness map above.
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let VdotH = clamp(dot(V, H), 0.0, 1.0);
        let D = distributionGGX(NdotH, roughness);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, roughness);
        let F = fresnelSchlick(VdotH, vec3f(0.04));
        color += sun * D * Vis * F * NdotL * shadow;
    }

    // Sky ambient through the spherical harmonics, scaled by baked occlusion.
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Warm bounce off the sand below. A body this size hovering over bright
    // dunes picks up a strong underlight, and the belly tone needs it.
    let under = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += vec3f(0.45, 0.30, 0.17)
        * shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
        * uniforms.ambientIntensity * 0.55 * under;

    color += albedo * INV_PI * irradiance * ao;
    color += emissive;

    // ------------------------------------------------------- aerial perspective
    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    fragmentOutputs.color = vec4f(color, 1.0);
}
