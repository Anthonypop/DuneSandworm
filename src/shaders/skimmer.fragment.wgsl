// -----------------------------------------------------------------------------
// Patrolling 4-wing Desert Skimmers — fragment shader.
//
// Shades graphite-basalt composite hull, reflective obsidian-gold canopy glass,
// brushed imperial bronze ribs/fins, and sunlit articulated dragonfly wings,
// fully integrated with the Nishita sky LUT and desert aerial haze.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vMatAo: vec2f;
varying vWingSpan: f32;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let toCam = uniforms.cameraPos - world;
    let viewDist = max(length(toCam), 0.001);
    let V = toCam / viewDist;
    let L = uniforms.sunDir;
    let sun = uniforms.sunRadiance;
    let N = normalize(input.vNormal);

    let matId = input.vMatAo.x;
    let ao = clamp(input.vMatAo.y, 0.25, 1.0);
    let NdotV = clamp(dot(N, V), 0.001, 1.0);
    let NdotL = max(dot(N, L), 0.0);
    let Hraw = V + L;
    let H = Hraw / max(length(Hraw), 0.0001);
    let NdotH = max(dot(N, H), 0.0);
    let VdotH = clamp(dot(V, H), 0.0, 1.0);

    var albedo = vec3f(0.11, 0.10, 0.095);
    var f0 = vec3f(0.06);
    var rough = 0.48;
    var metallic = 0.25;

    if (matId > 0.5 && matId < 1.5) {
        // Material 1: Reflective obsidian-amber cockpit canopy glass
        albedo = vec3f(0.04, 0.035, 0.03);
        f0 = vec3f(0.18, 0.13, 0.06);
        rough = 0.09;
        metallic = 0.72;
    } else if (matId >= 1.5 && matId < 2.5) {
        // Material 2: Brushed imperial bronze spine, skids, tail fins
        albedo = vec3f(0.32, 0.22, 0.11);
        f0 = vec3f(0.45, 0.30, 0.14);
        rough = 0.32;
        metallic = 0.65;
    } else if (matId >= 2.5) {
        // Material 3: Articulated carbon-bronze dragonfly wings with golden tip glint
        albedo = mix(vec3f(0.14, 0.12, 0.10), vec3f(0.28, 0.21, 0.13), input.vWingSpan);
        f0 = vec3f(0.22, 0.17, 0.10);
        rough = 0.28;
        metallic = 0.45;
    }

    const INV_PI: f32 = 0.31830988618;
    let diff = albedo * (1.0 - metallic * 0.65) * INV_PI * sun * NdotL;
    let amb = albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * ao;

    let D = distributionGGX(NdotH, rough);
    let Vis = visSmithGGXCorrelated(NdotV, max(NdotL, 0.001), rough);
    let F = fresnelSchlick(VdotH, f0);
    let spec = sun * D * Vis * F * NdotL;

    let reflDir = reflect(-V, N);
    let envRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(reflDir), rough * 5.0).rgb;
    let envF = fresnelSchlick(NdotV, f0);
    let ibl = envRefl * envF * (0.55 + metallic * 0.6) * ao;

    // Subtle warm desert sun rim along wing edges & hull underside
    let rim = pow(max(1.0 - NdotV, 0.0001), 3.2) * max(dot(-V, L) * 0.5 + 0.5, 0.2);
    let rimCol = sun * vec3f(0.28, 0.20, 0.10) * rim * (0.20 + input.vWingSpan * 0.35);

    var col = diff + amb + spec + ibl + rimCol;
    col = applyAerial(
        col, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength * 0.85
    );

    fragmentOutputs.color = vec4f(col, 1.0);
}
