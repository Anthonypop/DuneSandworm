#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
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
uniform wormTime: f32;
uniform wormMouth: f32;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;
uniform wormAlbedo: array<vec4f, 4>;
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform sssStrength: f32;
uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;
uniform bootContactL: vec4f;
uniform bootContactR: vec4f;
uniform bootAxes: vec4f;
#include<snowShadowLookup>

fn bootContactShadow(worldPos: vec3f, bootPos: vec4f, fwdXZ: vec2f) -> f32 {
    let w = bootPos.w;
    if (w < 0.001) { return 0.0; }
    let dy = bootPos.y - worldPos.y;
    if (dy < -0.08 || dy > 0.24) { return 0.0; }
    let dXZ = worldPos.xz - bootPos.xz;
    let fl = max(length(fwdXZ), 1e-4);
    let fDir = fwdXZ / fl;
    let rDir = vec2f(fDir.y, -fDir.x);
    let along = dot(dXZ, fDir);
    let across = dot(dXZ, rDir);
    let halfLen = 0.19;
    let halfWid = 0.10;
    let e2 = (along * along) / (halfLen * halfLen) + (across * across) / (halfWid * halfWid);
    let radial = exp(-e2 * 1.45) * smoothstep(2.2, 0.2, e2);
    let vGate = smoothstep(-0.08, 0.0, dy) * smoothstep(0.24, 0.03, dy);
    return clamp(radial * vGate * w, 0.0, 1.0) * 0.58;
}
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let N = normalize(input.vNormal);
    let geoN = N;
    let slot = clamp(i32(input.vAux.x + 0.5), 0, 3);
    let alb4 = uniforms.wormAlbedo[slot];
    var albedo = alb4.rgb;
    let roughness = alb4.a;
    // ring plates: groove darkening keyed on arc metres, footprint faded
    let arc = input.vWorm.y;
    let groovePhase = fract(arc / 1.35);
    let groove = smoothstep(0.0, 0.16, groovePhase) * smoothstep(0.42, 0.18, groovePhase);
    let foot = max(length(dpdx(world)), length(dpdy(world)));
    let grooveFade = 1.0 - smoothstep(0.25, 1.2, foot);
    if (slot == 0) { albedo *= mix(1.0, 1.0 - 0.45 * groove, grooveFade); }
    // sand dusting on up-facing hide, darker belly
    let dust = clamp(N.y, 0.0, 1.0);
    albedo = mix(albedo, vec3f(0.30, 0.20, 0.11), dust * 0.45 * f32(slot == 0));
    albedo *= 0.90 + 0.10 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    let bootOcc = min(
        1.0,
        bootContactShadow(world, uniforms.bootContactL, uniforms.bootAxes.xy)
        + bootContactShadow(world, uniforms.bootContactR, uniforms.bootAxes.zw)
    );
    var ao = clamp(input.vAux.y, 0.0, 1.0) * (1.0 - bootOcc);
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    var shadow = 1.0;
    if (NdotL > -0.4) {
        shadow = sunShadow(world, geoN, input.vViewDist, ign(input.position.xy) * 6.28318530718);
    }
    shadow *= (1.0 - bootOcc);
    let throatGate = select(1.0, ao * ao, slot == 2);
    let sun = uniforms.sunRadiance;
    let INV_PI = 0.31830988618;
    var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, 0.22) * shadow * throatGate;
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let specPow = mix(90.0, 8.0, roughness);
        color += sun * pow(NdotH, specPow) * mix(0.10, 0.02, roughness) * NdotL * shadow * throatGate;
    }
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let upBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 0.85 * upBounce;
    color += albedo * INV_PI * irradiance * ao * throatGate;
    // sun rim on hide silhouette, warm spice edge
    let rim = pow(1.0 - NdotV, 3.0) * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0);
    color += sun * vec3f(0.30, 0.13, 0.04) * rim * 0.60 * shadow * f32(slot == 0);
    if (slot == 2) {
        let abyssDepth = 1.0 - smoothstep(0.01, 0.28, ao);
        color += vec3f(0.45, 0.11, 0.018) * (0.012 + 0.095 * uniforms.wormMouth) * (0.20 + 0.80 * abyssDepth);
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
