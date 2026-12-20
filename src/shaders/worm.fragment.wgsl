// -----------------------------------------------------------------------------
// The sandworm hide. Round 2 max shaders pass.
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
// Round 2 adds, all procedural and texture free:
//   ring segment shading with a screen-space normal tilt per plate, sand dust
//   coating that settles on up-facing hide and collects inside grooves, a sun
//   fresnel rim on the silhouette, a tight wet specular lobe for lip and
//   throat, and back-scatter translucency through tooth tips and mouth rim.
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

/// Screen-space cotangent frame from the uv derivatives. The worm carries no
/// authored tangent, and uv.x runs along the body while uv.y runs around it,
/// so column 0 is the along-body tangent and column 1 is the around-body
/// tangent. The epsilon guard keeps degenerate uv regions (tooth cones carry
/// a constant uv per tooth) finite. Callers gate the tilt by material slot.
fn wormFrame(N: vec3f, dp1: vec3f, dp2: vec3f, duv1: vec2f, duv2: vec2f) -> mat3x3f {
    let dp2perp = cross(dp2, N);
    let dp1perp = cross(N, dp1);
    let T = dp2perp * duv1.x + dp1perp * duv2.x;
    let Bv = dp2perp * duv1.y + dp1perp * duv2.y;
    let invmax = inverseSqrt(max(max(dot(T, T), dot(Bv, Bv)), 1e-12));
    return mat3x3f(T * invmax, Bv * invmax, N);
}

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

    // Detail fades. Micro grain and cracks die first with distance, ring
    // relief holds much longer because the plates are over a metre wide.
    let microFade = 1.0 - smoothstep(28.0, 85.0, input.vViewDist);
    let ringFade = 1.0 - 0.7 * smoothstep(60.0, 170.0, input.vViewDist);

    // Ring plate coordinates. Phase 0 is the groove at the front edge of a
    // plate, phase 1 is the raised rear edge that overhangs the next groove.
    let phase = fract(input.vUV.x);
    let ringId = floor(input.vUV.x);
    let groove = 1.0 - smoothstep(0.0, 0.16, phase);
    let grooveCore = 1.0 - smoothstep(0.0, 0.06, phase);
    let plateCrest = smoothstep(0.55, 0.88, phase) * (1.0 - smoothstep(0.90, 1.0, phase));
    let rearShadow = smoothstep(0.90, 1.0, phase);
    let ringTone = hash21(vec2f(ringId * 1.37, 3.71));

    // Plate height slope along the body, analytic from the phase bands. The
    // plate climbs out of its groove, flattens across the crest, then drops
    // hard at the rear overhang. Tilting the normal by this slope gives each
    // ring a lit front wall and a shadowed rear lip at zero geometry cost.
    let climb = smoothstep(0.0, 0.20, phase) * (1.0 - smoothstep(0.20, 0.45, phase));
    let drop = smoothstep(0.86, 1.0, phase);
    let ringSlope = climb * 0.85 - drop * 1.35;

    // Seamless surface variation. Circular coordinates around the body keep
    // the noise continuous across the uv seam at the top of the back.
    let circ = vec2f(cos(angle), sin(angle));
    let mottle = noise2(circ * 2.6 + vec2f(arc * 0.32, arc * 0.11)) * 0.5 + 0.5;
    let grain = noise2(circ * 5.0 + vec2f(arc * 1.9, -arc * 1.2)) * 0.5 + 0.5;
    let fine = noise2(circ * 8.0 + vec2f(arc * 3.7, arc * 2.3)) * 0.5 + 0.5;

    // Hairline cracks across the plates, from the ridged fine noise.
    let crackField = 1.0 - abs(fine * 2.0 - 1.0);
    let crack = smoothstep(0.84, 0.97, crackField) * microFade;

    // Sand dust coating. Dust settles where the surface faces the sky in
    // world space, so a carve roll moves the pale film with gravity, and it
    // collects inside grooves and cracks at any roll angle. Patch noise
    // breaks the film into drifts with clean hide showing through.
    let skyFacing = smoothstep(-0.15, 0.85, geoN.y);
    let dustPatch = clamp(mottle * 0.65 + grain * 0.55 - 0.18, 0.0, 1.0);
    var dust = clamp(
        skyFacing * (0.30 + 0.70 * topness) * dustPatch
            + groove * 0.55 * dustPatch
            + crack * 0.35,
        0.0, 1.0);
    let dustColor = vec3f(0.60, 0.45, 0.27);

    var albedo = vec3f(0.42, 0.27, 0.16);
    var roughness = 0.58;
    var wrap = 0.25;
    var emissive = vec3f(0.0);
    var f0 = vec3f(0.04);
    var cavity = 1.0;
    // Round 2 lighting weights, set per slot below.
    var rimAmt = 0.30;
    var rimTint = vec3f(1.0, 0.70, 0.40);
    var wetAmt = 0.0;
    var transmitAmt = 0.0;
    var transmitTint = vec3f(0.85, 0.45, 0.20);

    if (slot == 0) {
        // Hide: dark red-brown back, tan flanks, pale sand belly. The belly
        // tone also sells the roll of the body during a carve.
        let dorsal = vec3f(0.30, 0.18, 0.11);
        let flank = vec3f(0.44, 0.29, 0.17);
        let belly = vec3f(0.56, 0.43, 0.29);
        albedo = mix(belly, flank, smoothstep(0.08, 0.52, topness));
        albedo = mix(albedo, dorsal, smoothstep(0.62, 0.98, topness));

        // Plate banding: dark groove core, lit crest band, shadowed rear
        // overhang, and a tone shift per plate so the rings read as
        // separate segments along the whole body.
        albedo *= 0.86 + 0.28 * ringTone;
        albedo *= 1.0 - 0.30 * groove - 0.28 * grooveCore;
        albedo *= 0.93 + 0.16 * plateCrest;
        albedo *= 1.0 - 0.22 * rearShadow;
        albedo *= 0.90 + 0.20 * mottle;
        albedo *= 0.95 + 0.10 * grain;
        albedo *= 1.0 - 0.26 * crack;

        // Dust film over the hide. Crests stay cleaner because the plate
        // edge scrapes through sand first, grooves hold the deepest dust.
        dust *= 1.0 - 0.55 * plateCrest;
        albedo = mix(albedo, dustColor * (0.88 + 0.24 * grain), dust * 0.58);

        // Sparse spice flecks caught in the dust. One hash per small cell,
        // 64 sectors around the body keeps the pattern seamless.
        let sector = floor((angle + 3.14159265) * 10.18591636);
        let fleckHash = hash21(vec2f(floor(arc * 5.0) * 1.71, sector * 2.39));
        let fleck = step(0.978, fleckHash) * dust * microFade;
        emissive += vec3f(1.0, 0.42, 0.10) * fleck * 0.35;

        roughness = 0.62 - 0.18 * plateCrest + 0.12 * groove + 0.28 * dust + 0.10 * crack;
        cavity = 1.0 - 0.38 * grooveCore - 0.16 * crack;
        rimAmt = 0.34 + 0.30 * dust;
        transmitAmt = 0.05 * plateCrest;
    } else if (slot == 1) {
        // Lip: darker, smoother hide with the banding turned down. The roll
        // catches a rim of sun and frames the mouth opening. The lower lip
        // stays wet from the throat, the upper lip carries light dust.
        albedo = mix(vec3f(0.24, 0.14, 0.09), vec3f(0.34, 0.20, 0.12), topness);
        albedo *= 0.92 + 0.16 * mottle;
        albedo *= 1.0 - 0.22 * groove - 0.14 * grooveCore;
        albedo *= 0.96 + 0.08 * plateCrest;
        dust *= 0.45 * topness;
        albedo = mix(albedo, dustColor, dust * 0.45);
        wetAmt = 0.35 + 0.55 * (1.0 - topness);
        roughness = mix(0.50, 0.24, wetAmt) + 0.18 * dust;
        wrap = 0.30;
        f0 = vec3f(0.055);
        cavity = 1.0 - 0.20 * grooveCore;
        rimAmt = 0.52;
        transmitAmt = 0.12;
        transmitTint = vec3f(0.80, 0.34, 0.16);
    } else if (slot == 2) {
        // Throat: dark red-brown with radial folds running down the funnel.
        // The fold count is a whole number around the circle, so the pattern
        // meets itself at the seam. Baked occlusion deepens with depth.
        let foldWave = sin(angle * 24.0) * 0.5 + 0.5;
        let folds = 0.76 + 0.42 * foldWave;
        albedo = vec3f(0.19, 0.062, 0.045) * folds;
        albedo *= 0.85 + 0.30 * mottle;

        // Wet streaks run down the funnel between fold crests. They read as
        // saliva sheen lines once the tight specular lobe catches them.
        let streak = pow(sin(angle * 36.0 + 1.3) * 0.5 + 0.5, 6.0);
        albedo *= 1.0 + 0.22 * streak;
        wetAmt = 0.65 + 0.35 * streak;
        roughness = mix(0.34, 0.13, wetAmt) + 0.08 * foldWave;
        wrap = 0.35;
        f0 = vec3f(0.07);
        dust = 0.0;
        rimAmt = 0.30;
        rimTint = vec3f(1.0, 0.55, 0.32);
        // The funnel wall near the rim lets a little sun through, deep
        // throat stays opaque. ao is high near the rim, low at the floor.
        transmitAmt = 0.20 * smoothstep(0.25, 0.75, ao);
        transmitTint = vec3f(0.85, 0.30, 0.14);

        // Spice glow rises from the deep throat when the CEO drives it.
        let depthGlow = clamp(1.0 - ao * 2.4, 0.0, 1.0);
        emissive = vec3f(1.0, 0.38, 0.08) * depthGlow * uniforms.wormMouthGlow * 1.6;
    } else {
        // Teeth: amber root to pale ivory tip. The baked occlusion ramp
        // runs 0.45 at the root to 0.95 at the tip, so tipness keys the
        // gradient, the enamel polish and the translucency together.
        let tipness = smoothstep(0.45, 0.95, ao);
        albedo = mix(vec3f(0.44, 0.33, 0.20), vec3f(0.85, 0.76, 0.58), tipness);
        albedo *= 0.90 + 0.16 * grain;
        albedo *= 0.94 + 0.10 * mottle;
        // Faint lengthwise enamel lines from the fine noise field.
        albedo *= 0.96 + 0.08 * fine * microFade;
        roughness = mix(0.52, 0.30, tipness);
        wrap = 0.12;
        f0 = vec3f(0.05);
        dust = 0.0;
        rimAmt = 0.22;
        rimTint = vec3f(1.0, 0.80, 0.55);
        // Sun through the thin tip glows warm ivory. Roots stay solid.
        transmitAmt = 0.16 + 0.62 * tipness;
        transmitTint = vec3f(0.95, 0.66, 0.36);
    }

    albedo *= uniforms.wormTint;
    roughness = clamp(roughness, 0.08, 0.95);

    // ------------------------------------------------------ normal relief
    // Tilt the shading normal by the plate slope and a gentle around-body
    // facet wave. Fourteen facets around the circle is a whole number, so
    // the wave meets itself at the seam, and the per-ring phase shift keeps
    // facets from lining up into straight rails along the body.
    // Derivatives live outside the slot branches. WGSL derivative calls
    // belong in uniform control flow, and slot varies across fragments.
    let frame = wormFrame(
        geoN, dpdx(world), dpdy(world),
        dpdx(input.vUV), dpdy(input.vUV));
    if (slot == 0 || slot == 1) {
        let relief = select(0.34, 0.20, slot == 1) * ringFade;
        let facet = cos(angle * 14.0 + ringId * 2.13) * 0.10 * microFade;
        N = normalize(N - frame[0] * ringSlope * relief - frame[1] * facet * relief);
    } else if (slot == 2) {
        // Fold relief inside the throat: tilt around the funnel by the fold
        // derivative so each fold crest catches its own wet highlight.
        let foldSlope = cos(angle * 24.0) * 0.16;
        N = normalize(N - frame[1] * foldSlope);
    }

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
    // Cavity dims the groove floor and crack lines a touch further.
    let diff = wrapDiffuse(NdotL, wrap) * mix(0.82, 1.0, cavity);
    var color = albedo * INV_PI * sun * diff * shadow;

    // Specular: one GGX lobe for plate sheen and enamel, plus a second
    // tight lobe where the surface is wet. Grooves and dust stay matte
    // through the roughness map above.
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let VdotH = clamp(dot(V, H), 0.0, 1.0);
        let D = distributionGGX(NdotH, roughness);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, roughness);
        let F = fresnelSchlick(VdotH, f0);
        color += sun * D * Vis * F * NdotL * shadow;

        if (wetAmt > 0.001) {
            let wetRough = mix(0.30, 0.10, wetAmt);
            let Dw = distributionGGX(NdotH, wetRough);
            let Visw = visSmithGGXCorrelated(NdotV, NdotL, wetRough);
            let Fw = fresnelSchlick(VdotH, vec3f(0.06));
            color += sun * Dw * Visw * Fw * NdotL * shadow * wetAmt * 0.7;
        }
    }

    // Sun fresnel rim. The silhouette edge facing the sun picks up a warm
    // grazing glow, strongest on dusty hide and the wet lip roll. The
    // sun-facing gate keeps the dark side edge quiet.
    let rim = pow(1.0 - NdotV, 3.0);
    let rimSun = smoothstep(-0.35, 0.65, NdotL);
    color += sun * INV_PI * rimTint * rim * rimSun * rimAmt * mix(0.35, 1.0, shadow);

    // Translucency. Back-scatter peaks looking into the sun through thin
    // material: tooth tips, the lip roll, the throat wall near the rim.
    // The shadow term is softened because the body shadow map would
    // otherwise swallow the whole effect on the far side.
    if (transmitAmt > 0.001) {
        let back = backScatter(N, L, V, 0.35, 3.0, 1.0);
        color += sun * INV_PI * transmitTint * back * transmitAmt
            * mix(0.30, 1.0, shadow);
    }

    // Sky ambient through the spherical harmonics, scaled by baked
    // occlusion and the procedural cavity term.
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Warm bounce off the sand below. A body this size hovering over bright
    // dunes picks up a strong underlight, and the belly tone needs it.
    let under = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += vec3f(0.45, 0.30, 0.17)
        * shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
        * uniforms.ambientIntensity * 0.55 * under;

    color += albedo * INV_PI * irradiance * ao * cavity;

    // Ambient fresnel sheen from the sky. Wet throat walls and enamel keep
    // a soft sky reflection in shadow, rough dusty hide barely picks any up.
    let skyFresnel = fresnelSchlickRough(NdotV, f0, roughness);
    color += irradiance * skyFresnel * ao * mix(0.10, 0.38, wetAmt);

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
