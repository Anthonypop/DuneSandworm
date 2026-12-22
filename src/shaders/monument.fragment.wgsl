#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAux: vec4f;
varying vMonMeta: vec4f;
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
uniform monumentTime: f32;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;
uniform monumentAlbedo: array<vec4f, 8>;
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
    let seedVal = input.vMonMeta.x;
    let fractureTint = clamp(input.vMonMeta.y, 0.0, 1.0);
    let tintVar = input.vMonMeta.z;

    let foot = max(length(dpdx(world)), length(dpdy(world)));
    let detailFade = 1.0 - smoothstep(0.10, 0.85, foot);
    let macroFade = 1.0 - smoothstep(0.45, 3.00, foot);

    let alb4 = uniforms.monumentAlbedo[slot];
    var albedo = alb4.rgb;
    var roughness = alb4.a;
    var metallic = 0.0;
    var f0 = vec3f(0.04);
    var wrapAmt = 0.12;
    var emissive = vec3f(0.0);

    let pSeed = vec3f(seedVal * 5.9, seedVal * 2.7, seedVal * 4.3);
    let wallMask = clamp(1.0 - abs(geoN.y), 0.0, 1.0);

    // -------------------------------------------------------------------------
    // Slot 0: Dark volcanic basalt bedrock, cliff faces & carved plinths
    // -------------------------------------------------------------------------
    if (slot == 0) {
        let warp = noise3(world * 0.14 + pSeed);
        let strataY = world.y * 0.52 + warp * 1.65;
        let bandA = sin(strataY * 3.1 + noise3(world * 0.36 + pSeed) * 1.1) * 0.5 + 0.5;
        let bandB = sin(strataY * 7.8 + 1.2) * 0.5 + 0.5;
        let grain = noise3(world * 1.85 + pSeed * 2.0) * 0.5 + 0.5;

        let darkBasalt = vec3f(0.068, 0.056, 0.050);
        let warmIronstone = vec3f(0.142, 0.095, 0.066);
        let dustVein = vec3f(0.245, 0.172, 0.112);

        var rockCol = mix(darkBasalt, warmIronstone, smoothstep(0.22, 0.78, bandA));
        rockCol = mix(rockCol, dustVein, smoothstep(0.72, 0.96, bandB) * 0.35 * macroFade);
        albedo = mix(albedo, rockCol, 0.58 * (0.45 + 0.55 * macroFade));
        albedo *= 0.90 + 0.18 * grain * detailFade;
        albedo = mix(albedo, vec3f(0.265, 0.205, 0.155), edgeWear * 0.34);

        let cleaveCol = albedo * vec3f(1.24, 1.16, 1.08) + vec3f(0.024, 0.018, 0.014);
        albedo = mix(albedo, cleaveCol, fractureTint * 0.65);

        roughness = clamp(roughness + (bandA - 0.5) * 0.14 + (grain - 0.5) * 0.08 * detailFade, 0.56, 0.96);

        if (detailFade > 0.01) {
            let slopeY = cos(strataY * 3.1) * 0.24 + cos(strataY * 7.8 + 1.2) * 0.10;
            let tangUp = vec3f(0.0, 1.0, 0.0) - geoN * geoN.y;
            N = normalize(geoN + tangUp * (slopeY * 0.22 * detailFade));
        }
    }
    // -------------------------------------------------------------------------
    // Slot 1: Board-formed brutalist desert concrete-sandstone
    // -------------------------------------------------------------------------
    else if (slot == 1) {
        let strataNoise = noise3(world * 0.14 + pSeed);
        let fineGrain = noise3(world * 1.65 + pSeed * 1.9) * 0.5 + 0.5;

        // Horizontal board-formed concrete lift bands (~1.8 m pours + recessed joints)
        let liftCoord = world.y * 0.555 + strataNoise * 0.08;
        let liftFrac = fract(liftCoord);
        let liftIndex = floor(liftCoord);
        let pourVar = fract(sin(liftIndex * 19.37 + seedVal * 43.1) * 43758.5453);
        let pourSeam = (1.0 - smoothstep(0.0, 0.055, liftFrac))
            + smoothstep(0.955, 1.0, liftFrac);
        let seamMask = clamp(pourSeam, 0.0, 1.0) * wallMask * detailFade;

        // Subtle vertical rib flutes on monumental walls
        let ribCoord = (world.x * geoN.z - world.z * geoN.x) * 1.25;
        let fluteWave = sin(ribCoord * 3.14159265) * 0.5 + 0.5;
        let fluteMask = (fluteWave - 0.5) * wallMask * detailFade;

        // Wind-carved desert sandstone strata
        let desertBand = sin((world.y * 0.42 + strataNoise * 1.55) * 3.2) * 0.5 + 0.5;

        let shadowConcrete = vec3f(0.185, 0.135, 0.095);
        let ochreStone = vec3f(0.325, 0.228, 0.145);
        let sunBakedCaliche = vec3f(0.395, 0.305, 0.212);

        var stoneCol = mix(shadowConcrete, ochreStone, smoothstep(0.18, 0.78, desertBand));
        stoneCol = mix(stoneCol, sunBakedCaliche, (0.35 + 0.45 * pourVar) * 0.42);
        albedo = mix(albedo, stoneCol, 0.55 * (0.40 + 0.60 * macroFade));
        albedo *= 1.0 + (pourVar - 0.5) * 0.10 * macroFade;
        albedo *= 0.94 + 0.12 * fineGrain * detailFade;
        albedo *= 1.0 - seamMask * 0.24;
        albedo *= 1.0 + fluteMask * 0.06;

        // Wind-scoured convex arris highlights along Blender-baked edgeWear
        albedo = mix(albedo, vec3f(0.455, 0.355, 0.245), edgeWear * 0.40);

        // Freshly fractured pale concrete contrast on smashed brutalist debris
        let cleaveCol = albedo * vec3f(1.20, 1.14, 1.06) + vec3f(0.036, 0.028, 0.018);
        albedo = mix(albedo, cleaveCol, fractureTint * 0.68);

        roughness = clamp(
            roughness + (desertBand - 0.5) * 0.10 + seamMask * 0.14 - edgeWear * 0.08 + (fineGrain - 0.5) * 0.07 * detailFade,
            0.54, 0.96
        );

        // Footprint-faded board-form + strata micro-normal bump (zero TAA shimmer)
        if (detailFade > 0.01) {
            let seamSlope = (smoothstep(0.0, 0.045, liftFrac) - smoothstep(0.045, 0.10, liftFrac)) * 0.35;
            let bandSlope = cos((world.y * 0.42 + strataNoise * 1.55) * 3.2) * 0.14;
            let tangUp = vec3f(0.0, 1.0, 0.0) - geoN * geoN.y;
            let tangSide = normalize(vec3f(geoN.z, 0.0, -geoN.x) + vec3f(1e-5, 0.0, 0.0));
            let fluteSlope = cos(ribCoord * 3.14159265) * 0.07 * wallMask;
            N = normalize(
                geoN
                + tangUp * ((seamSlope + bandSlope) * 0.22 * detailFade)
                + tangSide * (fluteSlope * detailFade)
            );
        }
    }
    // -------------------------------------------------------------------------
    // Slot 2: Dark structural basalt-iron collars, ribs & frames
    // -------------------------------------------------------------------------
    else if (slot == 2) {
        let patinaN = noise3(world * 0.48 + pSeed) * 0.5 + 0.5;
        let rustMask = clamp((1.0 - ao) * 0.72 + patinaN * 0.44 - edgeWear * 0.65, 0.0, 1.0);
        let oxideCol = vec3f(0.195, 0.092, 0.048);
        let wornIron = vec3f(0.245, 0.228, 0.215);

        let oxFac = smoothstep(0.32, 0.80, rustMask);
        let bareFac = smoothstep(0.38, 0.85, edgeWear) * (1.0 - oxFac * 0.55);

        albedo = mix(albedo, oxideCol, oxFac * 0.65);
        albedo = mix(albedo, wornIron, bareFac * 0.62);

        metallic = clamp(mix(0.68, 0.14, oxFac) + bareFac * 0.26 + fractureTint * 0.18, 0.0, 0.94);
        roughness = clamp(mix(0.36, 0.82, oxFac) - bareFac * 0.16 - fractureTint * 0.08, 0.20, 0.90);
        f0 = mix(vec3f(0.04), max(albedo, vec3f(0.48)), metallic);
    }
    // -------------------------------------------------------------------------
    // Slot 3: Weathered imperial bronze friezes, louvers & architectural trim
    // -------------------------------------------------------------------------
    else if (slot == 3) {
        let oxNoise = noise3(world * 0.42 + pSeed) * 0.5 + 0.5;
        let patinaMask = clamp((1.0 - ao) * 0.82 + oxNoise * 0.46 - edgeWear * 0.72, 0.0, 1.0);
        let darkPatina = vec3f(0.145, 0.125, 0.085);
        let burnishedBronze = vec3f(0.56, 0.39, 0.175);

        let patFac = smoothstep(0.30, 0.78, patinaMask);
        let polishFac = smoothstep(0.32, 0.82, edgeWear) * (1.0 - patFac * 0.52);

        albedo = mix(albedo, darkPatina, patFac * 0.72);
        albedo = mix(albedo, burnishedBronze, polishFac * 0.68);

        metallic = clamp(mix(0.80, 0.18, patFac) + polishFac * 0.18 + fractureTint * 0.16, 0.0, 0.96);
        roughness = clamp(mix(0.28, 0.76, patFac) - polishFac * 0.14 - fractureTint * 0.08, 0.16, 0.86);
        f0 = mix(vec3f(0.04), max(albedo * 1.15, vec3f(0.58, 0.42, 0.22)), metallic);
    }
    // -------------------------------------------------------------------------
    // Slot 4: Carved pale travertine paving slabs & ceremonial stair treads
    // -------------------------------------------------------------------------
    else if (slot == 4) {
        let grain = noise3(world * 1.45 + pSeed) * 0.5 + 0.5;
        let slabX = abs(fract(world.x * 0.25) - 0.5) * 2.0;
        let slabZ = abs(fract(world.z * 0.25) - 0.5) * 2.0;
        let joint = max(smoothstep(0.93, 0.99, slabX), smoothstep(0.93, 0.99, slabZ)) * detailFade;
        let vein = sin(world.x * 0.85 + world.z * 0.65 + noise3(world * 0.32 + pSeed) * 2.2) * 0.5 + 0.5;

        albedo = mix(albedo * 0.88, vec3f(0.455, 0.375, 0.272), vein * 0.42 * macroFade);
        albedo *= 0.94 + 0.12 * grain * detailFade;
        albedo = mix(albedo, vec3f(0.23, 0.17, 0.11), joint * 0.45);
        albedo = mix(albedo, vec3f(0.50, 0.42, 0.31), edgeWear * 0.30);
        roughness = clamp(0.62 + joint * 0.24 - edgeWear * 0.10 + (grain - 0.5) * 0.08 * detailFade, 0.44, 0.92);
    }
    // -------------------------------------------------------------------------
    // Slot 6: Glowing amber spice sanctuary braziers & conduits
    // -------------------------------------------------------------------------
    else if (slot == 6) {
        roughness = 0.22;
        f0 = vec3f(0.09, 0.055, 0.032);
        let pulse = 0.86 + 0.14 * sin(uniforms.monumentTime * 2.1 + seedVal * 6.2831853 + world.y * 0.22);
        let fres = pow(1.0 - clamp(dot(geoN, V), 0.0, 1.0), 2.2);
        let coreGlow = mix(0.62, 1.0, height01) * (0.72 + 0.28 * ao);
        emissive += vec3f(1.18, 0.44, 0.065) * (0.48 * coreGlow + 0.42 * fres + 0.20 * edgeWear) * pulse;
        emissive += vec3f(1.45, 0.76, 0.18) * (0.20 + 0.25 * fractureTint) * pulse;
    }
    // -------------------------------------------------------------------------
    // Slot 7: Pale carved desert limestone
    // -------------------------------------------------------------------------
    else if (slot == 7) {
        let bed = sin(world.y * 2.8 + noise3(world * 0.28 + pSeed) * 1.4) * 0.5 + 0.5;
        albedo *= mix(0.90, 1.08, bed * macroFade);
        albedo = mix(albedo, vec3f(0.49, 0.41, 0.31), edgeWear * 0.32);
        roughness = clamp(0.70 - edgeWear * 0.12 + (1.0 - ao) * 0.14, 0.48, 0.94);
    }

    // Per-monument natural stone variation
    albedo *= (1.0 + tintVar);

    // -------------------------------------------------------------------------
    // Organic windward & lower skirt sand-drift grounding (masked on debris)
    // -------------------------------------------------------------------------
    let sandCol = vec3f(0.32, 0.22, 0.125);
    let windDir = normalize(vec3f(-0.78, 0.0, 0.62));
    let windward = clamp(dot(geoN, windDir) * 0.5 + 0.5, 0.0, 1.0);
    let driftNoise = noise3(world * 0.18 + pSeed);
    let dustBreakup = 0.72 + 0.28 * noise3(world * 0.42 + pSeed);

    let ledgeCap = select(select(0.40, 0.22, slot == 4), 0.06, slot == 6);
    let ledgeDust = clamp(
        smoothstep(0.48, 0.90, N.y) * ledgeCap * dustBreakup * (1.0 - fractureTint * 0.88),
        0.0, 0.55
    );

    let allowBaseDrift = select(1.0, 0.0, fractureTint >= 0.05 || slot == 6);
    let skirtCeiling = mix(0.18, 0.30, windward);
    let rawBaseDrift = smoothstep(skirtCeiling, 0.0, height01) * allowBaseDrift;
    let baseCap = select(0.86, 0.36, slot == 4);
    let baseDrift = clamp(
        (rawBaseDrift + driftNoise * 0.18 * rawBaseDrift) * baseCap,
        0.0, baseCap
    );
    let sandBlend = clamp(max(ledgeDust, baseDrift), 0.0, 0.88);
    albedo = mix(albedo, sandCol, sandBlend);
    roughness = mix(roughness, 0.92, sandBlend);
    metallic = mix(metallic, 0.0, sandBlend);
    f0 = mix(f0, vec3f(0.035), sandBlend);

    // -------------------------------------------------------------------------
    // Lighting: 3-cascade PCSS shadows, GGX BRDF, deep canyon AO + sand bounce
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

    // Monumental shadow-canyon contrast: deep AO in recesses, crisp sunlit planes
    let canyonAO = mix(0.24, 1.0, ao * ao * 0.35 + ao * 0.65);

    var color = albedo * kd * INV_PI * sun * wrapDiffuse(NdotL, wrapAmt) * shadow;
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let VdotH = clamp(dot(V, H), 0.0, 1.0);
        let specR = clamp(roughness, 0.14, 0.98);
        let D = distributionGGX(NdotH, specR);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, specR);
        let F = fresnelSchlick(VdotH, f0);
        color += sun * (D * Vis * F) * NdotL * shadow;
    }

    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let upBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    let sandBounce = shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
        * uniforms.ambientIntensity * vec3f(1.06, 0.84, 0.58) * 0.90 * upBounce;
    irradiance += sandBounce;
    color += albedo * kd * INV_PI * irradiance * canyonAO;

    // Oxidized metallic / stone environmental specular reflection
    let Fenv = fresnelSchlickRough(NdotV, f0, roughness);
    let reflDir = reflect(-V, N);
    let envSpec = shIrradiance(reflDir, uniforms.shR) * uniforms.ambientIntensity * 0.45;
    color += envSpec * Fenv * (0.22 + 0.78 * metallic) * canyonAO;

    // Warm desert rim along monolithic silhouettes
    let rim = pow(1.0 - NdotV, 3.4) * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0);
    color += sun * vec3f(0.26, 0.13, 0.045) * rim * 0.22 * shadow * (1.0 - sandBlend * 0.5);

    color += emissive;

    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(world, N, V, albedo, f0, roughness, 0.35,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount) * canyonAO;
    }

    color = applyAerial(color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength);

    fragmentOutputs.color = vec4f(color, 1.0);
}
