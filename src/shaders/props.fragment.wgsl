#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAux: vec4f;
varying vPropMeta: vec4f;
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
    let geoN = normalize(input.vNormal);
    var N = geoN;

    let slot = clamp(i32(input.vAux.x + 0.5), 0, 7);
    let ao = clamp(input.vAux.y, 0.0, 1.0);
    let edgeWear = clamp(input.vAux.z, 0.0, 1.0);
    let height01 = clamp(input.vAux.w, 0.0, 1.0);
    let seedVal = input.vPropMeta.x;
    let fractureTint = clamp(input.vPropMeta.y, 0.0, 1.0);
    let tintVar = input.vPropMeta.z;

    let foot = max(length(dpdx(world)), length(dpdy(world)));
    let detailFade = 1.0 - smoothstep(0.08, 0.72, foot);
    let macroFade = 1.0 - smoothstep(0.35, 2.20, foot);

    let alb4 = uniforms.propsAlbedo[slot];
    var albedo = alb4.rgb;
    var roughness = alb4.a;
    var metallic = 0.0;
    var f0 = vec3f(0.04);
    var wrapAmt = 0.18;
    var emissive = vec3f(0.0);

    let pSeed = vec3f(seedVal * 7.3, seedVal * 3.1, seedVal * 5.7);

    // -------------------------------------------------------------------------
    // Slots 0 & 1: Stratified desert rock & eroded carved sandstone
    // -------------------------------------------------------------------------
    if (slot == 0 || slot == 1) {
        let warp = noise3(world * 0.22 + pSeed);
        let strataCoord = world.y * 0.65 + warp * 1.4;
        let bandA = sin(strataCoord * 3.8 + noise3(world * 0.55 + pSeed) * 1.05) * 0.5 + 0.5;
        let bandB = sin(strataCoord * 9.4 + 1.7) * 0.5 + 0.5;
        let grain = noise3(world * 2.4 + pSeed * 2.0) * 0.5 + 0.5;

        let ochre = vec3f(0.285, 0.148, 0.074);
        let varnish = vec3f(0.108, 0.070, 0.046);
        let caliche = vec3f(0.385, 0.290, 0.188);

        var strataCol = mix(varnish, ochre, smoothstep(0.18, 0.68, bandA));
        strataCol = mix(strataCol, caliche, smoothstep(0.62, 0.92, bandB) * 0.55);
        let strataWeight = select(0.42, 0.62, slot == 0) * (0.45 + 0.55 * macroFade);
        albedo = mix(albedo, strataCol, strataWeight);
        albedo *= 0.92 + 0.16 * grain * detailFade;

        roughness = clamp(
            roughness + (bandA - 0.5) * 0.14 + (grain - 0.5) * 0.08 * detailFade,
            0.55, 0.98
        );

        // Wind-scoured convex edge brightening along Blender-baked edgeWear
        albedo = mix(albedo, vec3f(0.41, 0.30, 0.19), edgeWear * 0.36);

        // Freshly cleaved rock contrast on flying debris
        let cleaveCol = albedo * vec3f(1.22, 1.12, 1.02) + vec3f(0.032, 0.022, 0.014);
        albedo = mix(albedo, cleaveCol, fractureTint * 0.65);

        // Footprint-faded micro-normal strata bump (zero TAA shimmer)
        if (detailFade > 0.01) {
            let strataSlope = cos(strataCoord * 3.8) * 0.22 + cos(strataCoord * 9.4 + 1.7) * 0.12;
            let tangUp = vec3f(0.0, 1.0, 0.0) - geoN * geoN.y;
            let bumpN = geoN + tangUp * (strataSlope * 0.22 * detailFade);
            N = normalize(bumpN);
        }
    }
    // -------------------------------------------------------------------------
    // Slots 2 & 3: Weathered rusted wreckage metal (crevice rust + bare edges)
    // -------------------------------------------------------------------------
    else if (slot == 2 || slot == 3) {
        let rustNoise = noise3(world * 0.72 + pSeed) * 0.5 + 0.5;
        let rustBias = select(0.20, -0.06, slot == 2);
        let rustMask = clamp(
            (1.0 - ao) * 0.85 + rustNoise * 0.52 - edgeWear * 0.72 + rustBias,
            0.0, 1.0
        );
        let rustCol = vec3f(0.245, 0.096, 0.042);
        let bareMetal = vec3f(0.29, 0.27, 0.25);

        let rustFactor = smoothstep(0.30, 0.78, rustMask);
        let bareFactor = smoothstep(0.36, 0.84, edgeWear) * (1.0 - rustFactor * 0.62);

        albedo = mix(albedo, rustCol, rustFactor * 0.80);
        albedo = mix(albedo, bareMetal, bareFactor * 0.68);

        metallic = clamp(mix(0.72, 0.08, rustFactor) + bareFactor * 0.28 + fractureTint * 0.22, 0.0, 0.95);
        roughness = clamp(mix(0.32, 0.86, rustFactor) - bareFactor * 0.18 - fractureTint * 0.10, 0.18, 0.92);
        f0 = mix(vec3f(0.04), max(albedo, vec3f(0.55)), metallic);
    }
    // -------------------------------------------------------------------------
    // Slot 5: Woven spice banner cloth with warm backlit wrap diffuse
    // -------------------------------------------------------------------------
    else if (slot == 5) {
        let weave = noise3(world * 9.0) * 0.5 + 0.5;
        albedo *= 0.92 + 0.14 * weave * detailFade;
        albedo = mix(albedo, vec3f(0.66, 0.24, 0.048), edgeWear * 0.26);
        roughness = 0.84;
        wrapAmt = 0.42;
        let backGlow = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0) * 0.42;
        emissive += uniforms.sunRadiance * albedo * backGlow * 0.16;
    }
    // -------------------------------------------------------------------------
    // Slot 6: Glowing faceted spice crystals
    // -------------------------------------------------------------------------
    else if (slot == 6) {
        roughness = 0.15;
        f0 = vec3f(0.085, 0.052, 0.030);
        let crystalCore = mix(0.45, 1.0, height01) * (0.65 + 0.35 * ao);
        let fres = pow(1.0 - clamp(dot(geoN, V), 0.0, 1.0), 2.5);
        let sparkle = pow(clamp(dot(reflect(-V, geoN), L), 0.0, 1.0), 48.0) * (0.4 + 0.6 * edgeWear);
        emissive += vec3f(0.95, 0.34, 0.045) * (0.20 * crystalCore + 0.30 * fres + 0.16 * edgeWear + 0.18 * fractureTint);
        emissive += vec3f(1.0, 0.58, 0.14) * sparkle * 0.24;
    }
    // -------------------------------------------------------------------------
    // Slot 7: Sun-bleached leviathan bone & dry timber
    // -------------------------------------------------------------------------
    else if (slot == 7) {
        let striation = sin(world.y * 5.2 + world.x * 2.1 + noise3(world * 1.3 + pSeed) * 1.6) * 0.5 + 0.5;
        albedo *= mix(0.86, 1.08, striation * detailFade);
        albedo = mix(vec3f(0.24, 0.17, 0.10), albedo, smoothstep(0.12, 0.72, ao));
        albedo = mix(albedo, vec3f(0.44, 0.39, 0.31), edgeWear * 0.34);
        roughness = clamp(0.68 - edgeWear * 0.18 + (1.0 - ao) * 0.20, 0.42, 0.92);
    }

    // Per-instance natural colour variation
    albedo *= (1.0 + tintVar);

    // -------------------------------------------------------------------------
    // Organic sand-drift grounding (upward ledges + buried bases for intact props)
    // -------------------------------------------------------------------------
    let sandCol = vec3f(0.32, 0.22, 0.125);
    let ledgeCap = select(0.44, 0.10, slot == 6 || slot == 5);
    let dustBreakup = 0.72 + 0.28 * noise3(world * 0.45 + pSeed);
    let ledgeDust = clamp(
        smoothstep(0.42, 0.88, N.y) * ledgeCap * dustBreakup * (1.0 - fractureTint * 0.85),
        0.0, 0.65
    );
    let allowBaseDrift = select(1.0, 0.0, fractureTint >= 0.05 || slot == 5);
    let rawBaseDrift = smoothstep(0.24, 0.0, height01) * allowBaseDrift;
    let baseDrift = clamp(
        rawBaseDrift + noise3(world * 0.38 + pSeed) * 0.16 * rawBaseDrift,
        0.0, 1.0
    );
    let sandBlend = clamp(max(ledgeDust, baseDrift * 0.88), 0.0, 0.90);
    albedo = mix(albedo, sandCol, sandBlend);
    roughness = mix(roughness, 0.92, sandBlend);
    metallic = mix(metallic, 0.0, sandBlend);
    f0 = mix(f0, vec3f(0.035), sandBlend);

    // -------------------------------------------------------------------------
    // Lighting: 3-cascade PCSS shadows, GGX BRDF, SH + sand bounce, spells, fog
    // -------------------------------------------------------------------------
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);

    var shadow = 1.0;
    if (NdotL > -0.4) {
        shadow = sunShadow(world, geoN, input.vViewDist, ign(input.position.xy) * 6.28318530718);
    }

    let sun = uniforms.sunRadiance;
    let INV_PI = 0.31830988618;
    let kd = 1.0 - metallic;

    var color = albedo * kd * INV_PI * sun * wrapDiffuse(NdotL, wrapAmt) * shadow;
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let VdotH = clamp(dot(V, H), 0.0, 1.0);
        let specR = clamp(roughness, 0.12, 0.98);
        let D = distributionGGX(NdotH, specR);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, specR);
        let F = fresnelSchlick(VdotH, f0);
        color += sun * (D * Vis * F) * NdotL * shadow;
    }

    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let upBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    let sandBounce = shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
        * uniforms.ambientIntensity * vec3f(1.04, 0.85, 0.62) * 0.85 * upBounce;
    irradiance += sandBounce;
    color += albedo * kd * INV_PI * irradiance * ao;

    // Subtle SH specular reflection for bare metal & crystal facets
    let Fenv = fresnelSchlickRough(NdotV, f0, roughness);
    let reflDir = reflect(-V, N);
    let envSpec = shIrradiance(reflDir, uniforms.shR) * uniforms.ambientIntensity * 0.42;
    color += envSpec * Fenv * (0.25 + 0.75 * metallic) * ao;

    // Warm desert sun rim on silhouette
    let rim = pow(1.0 - NdotV, 3.2) * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0);
    color += sun * vec3f(0.28, 0.14, 0.05) * rim * 0.24 * shadow * (1.0 - sandBlend * 0.5);

    color += emissive;

    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(world, N, V, albedo, f0, roughness, 0.35,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount) * ao;
    }

    color = applyAerial(color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength);

    fragmentOutputs.color = vec4f(color, 1.0);
}
