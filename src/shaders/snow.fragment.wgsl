// -----------------------------------------------------------------------------
// The snow material.
//
// Normals arrive from four independent sources and have to be combined in the
// right order or the surface stops holding together:
//
//   macro     baked landform gradient        tens of metres → ~1 m
//   fine      analytic sastrugi and ripples  ~2 m → ~10 cm
//   detail    tiled generated grain map      ~10 cm → ~5 mm
//   deform    the terrain state buffer       whatever the player carved
//
// Macro and fine and deform are all *heightfield gradients* in world space, so
// they add as slopes before ever becoming a normal. Only the detail map is a
// tangent-space normal, and it is folded in last with reoriented normal mapping.
// Adding normals instead of slopes is the classic way to lose the landform under
// the detail.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowTerrain>
#include<snowDeform>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vHeightUV: vec2f;
varying vViewDist: f32;
varying vSpacing: f32;

// ------------------------------------------------------------------ textures
var auxTex: texture_2d<f32>;
var auxTexSampler: sampler;
var detailTex: texture_2d<f32>;
var detailTexSampler: sampler;
var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
var deformTex: texture_2d<f32>;
var deformTexSampler: sampler;

// ------------------------------------------------------------------ uniforms
uniform cameraPos: vec3f;
uniform sunDir: vec3f;
/// Direct solar irradiance at the ground, already atmospherically extinguished
/// and in the same units the sky LUT stores radiance in.
uniform sunRadiance: vec3f;

uniform shR: array<vec4f, 9>;

uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
/// Per cascade: (depth range in metres, ortho width in metres, unused, unused).
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;

uniform windAngle: f32;
uniform sastrugiAmp: f32;
uniform detailStrength: f32;
uniform glintIntensity: f32;
uniform glintGrazing: f32;
uniform sssStrength: f32;
uniform sssRadius: f32;

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;

uniform worldOrigin: vec2f;
uniform worldSize: f32;

uniform deformCenter: vec2f;
uniform deformSize: f32;
uniform deformTexel: f32;
uniform deformDepthScale: f32;

uniform ambientIntensity: f32;
uniform debugMode: f32;
uniform screenSize: vec2f;

uniform bootContactL: vec4f;
uniform bootContactR: vec4f;
uniform bootAxes: vec4f;

// Spell lights. See `lib/spellLights.wgsl`; zero-count on almost every frame.
uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

// The cascade projection and PCSS selection live in a shared include, because
// the character material has to run the byte-identical lookup — the Y-flip
// convention and the receiver-plane gradient are exactly the sort of thing that
// two copies would quietly disagree about.
#include<snowShadowLookup>

// -----------------------------------------------------------------------------

/// Diagnostic: how far the depth map and the receiver disagree, in metres.
///
/// Projects exactly as `sampleCascadeTex` does — same normal offset, same
/// cascade selection — but takes the single centre tap and returns
/// (stored - receiver) scaled to world metres. Near zero means the two passes
/// are describing the same surface and any remaining artefact is a bias or
/// filter question. Hundreds of metres means they are not, and no amount of
/// bias tuning is going to help.
fn shadowMapDelta(world: vec3f, geoN: vec3f, viewDist: f32) -> f32 {
    let sp = uniforms.cascadeSplits;
    var m = uniforms.cascadeMatrices[2];
    var params = uniforms.cascadeParams[2];
    var idx = 2;
    if (viewDist < sp.x) { m = uniforms.cascadeMatrices[0]; params = uniforms.cascadeParams[0]; idx = 0; }
    else if (viewDist < sp.y) { m = uniforms.cascadeMatrices[1]; params = uniforms.cascadeParams[1]; idx = 1; }

    let lf = -uniforms.sunDir;
    let lr = normalize(cross(vec3f(0.0, 1.0, 0.0), lf));
    let nl3 = vec3f(dot(geoN, lr), dot(geoN, cross(lf, lr)), dot(geoN, lf));
    let sinL = sqrt(clamp(1.0 - nl3.z * nl3.z, 0.0, 1.0));
    let biased = world + geoN * (params.y * uniforms.shadowTexel * 1.5 * max(sinL, 0.2));

    let clip = m * vec4f(biased, 1.0);
    let ndc = clip.xyz / clip.w;
    // 1e9 flags "this point is not inside the cascade at all".
    if (any(abs(ndc.xy) > vec2f(1.0)) || ndc.z < 0.0 || ndc.z > 1.0) { return 1e9; }

    let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 + ndc.y * 0.5);
    var d = 0.0;
    if (idx == 0) { d = textureSampleLevel(cascade0, cascade0Sampler, uv, 0.0).r; }
    else if (idx == 1) { d = textureSampleLevel(cascade1, cascade1Sampler, uv, 0.0).r; }
    else { d = textureSampleLevel(cascade2, cascade2Sampler, uv, 0.0).r; }

    return (d - ndc.z) * params.x;
}

/// Unpack a two-channel tangent-space normal.
fn unpackN(rg: vec2f) -> vec3f {
    let xy = rg * 2.0 - 1.0;
    return vec3f(xy, sqrt(max(0.0, 1.0 - dot(xy, xy))));
}

/// Triplanar detail-normal fetch. Snow on a steep rock face has no sensible
/// planar projection, and stretching the grain up a 60-degree slope is instantly
/// legible as a smear.
///
/// Gradients are passed in rather than taken here: every call site sits behind a
/// footprint test, and WGSL forbids implicit-derivative sampling under
/// non-uniform control flow. Explicit gradients keep full mip filtering — which
/// this absolutely needs, since the whole point of the fade-in is anti-aliasing.
fn detailNormal(
    world: vec3f, N: vec3f, scale: f32, blendSteep: f32,
    ddxW: vec3f, ddyW: vec3f
) -> vec3f {
    var n = unpackN(textureSampleGrad(
        detailTex, detailTexSampler, world.xz * scale,
        ddxW.xz * scale, ddyW.xz * scale
    ).xy);

    if (blendSteep > 0.01) {
        let a = unpackN(textureSampleGrad(
            detailTex, detailTexSampler, world.xy * scale,
            ddxW.xy * scale, ddyW.xy * scale
        ).xy);
        let b = unpackN(textureSampleGrad(
            detailTex, detailTexSampler, world.zy * scale,
            ddxW.zy * scale, ddyW.zy * scale
        ).xy);
        let w = abs(N);
        let sum = w.x + w.y + w.z;
        n = normalize(mix(n, (a * w.z + b * w.x + n * w.y) / sum, blendSteep));
    }
    return n;
}

/// Distance to nearest Voronoi cell boundary (f2 - f1), used for desiccated
/// alkali salt-flat playa mud cracks in low flat dune troughs.
fn voronoiCrack(p: vec2f) -> f32 {
    let n = floor(p);
    let f = fract(p);
    var d1 = 8.0;
    var d2 = 8.0;
    for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) {
            let g = vec2f(f32(i), f32(j));
            let o = hash22(n + g) * 0.78 + 0.11;
            let r = g + o - f;
            let d = dot(r, r);
            if (d < d1) {
                d2 = d1;
                d1 = d;
            } else if (d < d2) {
                d2 = d;
            }
        }
    }
    return sqrt(d2) - sqrt(d1);
}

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
    let viewDist = input.vViewDist;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // World-space size of this pixel — drives every filtering decision below.
    // Taken once here, in uniform control flow, and threaded down to the texture
    // fetches that sit behind footprint tests.
    let ddxW = dpdx(world);
    let ddyW = dpdy(world);
    let footprint = max(length(vec2f(length(ddxW.xz), length(ddyW.xz))), 1e-4);

    // The *narrow* axis of that footprint, which is a very different number.
    //
    // At grazing incidence a pixel's world footprint is a long thin sliver: one
    // axis blows up while the other stays small. `footprint` above averages the
    // two, so simply tilting the camera down towards the horizon inflates it by
    // an order of magnitude — and anything keyed off it fades out, even though
    // the surface is no further away and is still perfectly resolvable across the
    // sliver's short axis. For the natural detail layers that trade is fine and
    // deliberate. For carved snow it is not: it means the trail changes shape
    // when you move the camera and not the player, which reads as a bug because
    // it is one. This is the same reasoning anisotropic texture filtering runs on.
    let footprintMin = max(min(length(ddxW.xz), length(ddyW.xz)), 1e-4);

    // ---------------------------------------------------------------- slopes
    let aux = textureSampleLevel(auxTex, auxTexSampler, input.vHeightUV, 0.0);
    var grad = aux.xy;
    let rockMask = aux.z;
    let exposure = aux.w;

    let fine = terrainFineFiltered(
        world.xz, uniforms.windAngle, exposure, uniforms.sastrugiAmp, footprint
    );
    grad += fine.yz;

    // ------------------------------------------------------------ deformation
    // Depression, displaced berm mass and compression, written by feet, the
    // surf wake and every spell. Read here so lighting responds to carved snow
    // exactly as it does to natural relief.
    var compression = 0.0;
    var iceAmount = 0.0;
    var deformDepth = 0.0;
    var deformBerm = 0.0;

    let dWeight = deformFalloff(world.xz, uniforms.deformCenter, uniforms.deformSize);
    if (dWeight > 0.001) {
        let dUV = deformUV(world.xz, uniforms.deformSize);
        let c = textureSampleLevel(deformTex, deformTexSampler, dUV, 0.0);

        // Gradient of (berm - depression), by central difference.
        //
        // The step *widens with the pixel* rather than being fixed at two texels
        // behind a distance fade. Two texels differenced at 30 m is a normal
        // sampled far below the pixel's own footprint, so it aliases. Fading it
        // out fixes the aliasing but stops the trail existing about fifteen
        // metres out, and a run should be visible from across the field.
        //
        // Widening the baseline is the better answer: it is the low-pass filter
        // the fade was standing in for. The difference stays bounded while the
        // divisor grows, so the gradient rolls off smoothly with distance instead
        // of being switched off, and the trail survives as a tonal line long
        // after it has stopped being a shape.
        //
        // Keyed to the narrow footprint axis, so the width tracks how far away the
        // snow is and not how obliquely it is being looked at.
        let step = max(uniforms.deformTexel * 2.0, footprintMin * 1.4);
        let eUV = step / uniforms.deformSize;

        let dxA = textureSampleLevel(deformTex, deformTexSampler, dUV + vec2f(eUV, 0.0), 0.0);
        let dxB = textureSampleLevel(deformTex, deformTexSampler, dUV - vec2f(eUV, 0.0), 0.0);
        let dzA = textureSampleLevel(deformTex, deformTexSampler, dUV + vec2f(0.0, eUV), 0.0);
        let dzB = textureSampleLevel(deformTex, deformTexSampler, dUV - vec2f(0.0, eUV), 0.0);
        let sx = (dxA.g - dxA.r) - (dxB.g - dxB.r);
        let sz = (dzA.g - dzA.r) - (dzB.g - dzB.r);

        // The four neighbours are already fetched, so blending them into the
        // state channels once the pixel is wider than a texel costs nothing and
        // stops a distant trail breaking into a dotted line.
        let wide = clamp(footprintMin / (uniforms.deformTexel * 4.0), 0.0, 1.0) * 0.8;
        let df = mix(c, (c + dxA + dxB + dzA + dzB) * 0.2, wide);

        deformDepth = df.r * dWeight;
        deformBerm = df.g * dWeight;
        compression = clamp(df.b, 0.0, 1.0) * dWeight;
        iceAmount = clamp(df.a, 0.0, 1.0) * dWeight;

        grad += vec2f(sx, sz) / (2.0 * step) * uniforms.deformDepthScale * dWeight;
    }

    var N = normalFromGradient(grad);

    // The surface the *depth pass* rendered: macro landform, the analytic fine
    // layer and carved snow, but nothing finer. The shading normal below picks up
    // three tiled grain scales on top of this, and biasing the shadow lookup
    // against that would describe a surface orders of magnitude higher in
    // frequency than the one in the depth map — the offset would point off in a
    // different direction on every pixel and reintroduce the noise it exists to
    // remove.
    let geoN = N;

    // ---------------------------------------------------------- detail normals
    // Three tiling scales, each faded by footprint so the finest only exists
    // when it is actually resolvable, and cross-faded so no scale ever pops in.
    let steep = smoothstep(0.55, 0.9, 1.0 - N.y);
    if (uniforms.detailStrength > 0.001) {
        var acc = vec3f(0.0, 0.0, 1.0);

        let f0 = 1.0 - smoothstep(0.004, 0.02, footprint);
        if (f0 > 0.001) {
            let d = detailNormal(world, N, 7.5, steep, ddxW, ddyW);
            acc = blendNormalRNM(acc, mix(vec3f(0.0, 0.0, 1.0), d, f0));
        }
        let f1 = 1.0 - smoothstep(0.02, 0.12, footprint);
        if (f1 > 0.001) {
            let d = detailNormal(world, N, 1.7, steep, ddxW, ddyW);
            acc = blendNormalRNM(acc, mix(vec3f(0.0, 0.0, 1.0), d, f1 * 0.85));
        }
        let f2 = 1.0 - smoothstep(0.1, 0.7, footprint);
        if (f2 > 0.001) {
            let d = detailNormal(world, N, 0.31, steep, ddxW, ddyW);
            acc = blendNormalRNM(acc, mix(vec3f(0.0, 0.0, 1.0), d, f2 * 0.6));
        }

        // Lift the tangent-space result onto the geometric normal.
        let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(N.y) > 0.99);
        let T = normalize(cross(up, N));
        let B = cross(N, T);
        let s = uniforms.detailStrength * mix(1.0, 0.45, compression);
        N = normalize(N + (T * acc.x + B * acc.y) * s);
    }

    let cavity = textureSampleGrad(
        detailTex, detailTexSampler, world.xz * 1.7,
        ddxW.xz * 1.7, ddyW.xz * 1.7
    ).z;

    // ------------------------------------------------------------- material
    // Snow albedo sits in a narrow, high, slightly blue band. It is never 1.0:
    // pushing albedo to white is what produces the blown-out clipped highlights
    // that read as "untextured white blob" rather than as snow.
    var albedo = vec3f(0.62, 0.42, 0.24);
    var roughness = 0.62;
    var f0 = vec3f(0.028);
    var thickness = 1.0; // 1 = deep drift, 0 = thin crust

    // Compressed snow: denser, darker, tighter specular, scatters less.
    albedo = mix(albedo, vec3f(0.46, 0.30, 0.165), compression * 0.85);
    roughness = mix(roughness, 0.34, compression);
    thickness = mix(thickness, 0.35, compression);

    // Refrozen ice: smooth and genuinely reflective.
    albedo = mix(albedo, vec3f(0.34, 0.22, 0.13), iceAmount * 0.8);
    roughness = mix(roughness, 0.07, iceAmount);
    f0 = mix(f0, vec3f(0.045), iceAmount);
    thickness = mix(thickness, 0.15, iceAmount);

    // Exposed rock. Snow keeps its grip on the flatter faces, so the mask is
    // gated by slope rather than applied flat.
    let rockExposed = rockMask * smoothstep(0.32, 0.66, 1.0 - N.y);
    if (rockExposed > 0.001) {
        let rn = noise2(world.xz * 2.3) * 0.5 + 0.5;
        let rockCol = mix(vec3f(0.045, 0.035, 0.028), vec3f(0.11, 0.085, 0.065), rn);
        albedo = mix(albedo, rockCol, rockExposed);
        roughness = mix(roughness, 0.85, rockExposed);
        thickness = mix(thickness, 0.0, rockExposed);
    }

    // --- carved-snow surface state -----------------------------------------
    // Freshly displaced mass is the opposite of trodden snow: it has just been
    // broken up and thrown, so it is loose, bright and rough. Without this the
    // berms shade identically to the trench and the whole trail flattens into
    // one grey smear.
    //
    // Both numbers here must not make carved snow *less blue*, which is the one
    // axis this material cannot afford to lose. Drain the cool cast out of a
    // heavily worked patch and it reads as bare ground even while its luminance
    // goes up — a warm-grey patch surrounded by blue-white snow is not snow.
    //
    //  1. The loose colour was a *whiter* white — B/R 1.078 against snow's 1.105
    //     — so brightening toward it desaturated. It is now brighter than snow in
    //     every channel and very slightly bluer, which is also the truer answer:
    //     freshly broken snow has more surface per unit volume and scatters more,
    //     and snow's scattering is what its blue comes from.
    //  2. Roughness at 0.78 cut the ambient sky specular, through both the
    //     roughness-dependent Fresnel and a blurrier mip. That term is one of the
    //     bluest things in the frame, and a berm loses it exactly where the eye
    //     is comparing it against snow that still has it. Loose snow is still
    //     rougher than packed — it should be — just not by enough to strip the
    //     sky out of it.
    let bulgeLift = max(0.0, -deformDepth);
    if (deformBerm > 0.002 || bulgeLift > 0.002) {
        let loose = clamp(max(deformBerm * 5.0, bulgeLift * 2.5), 0.0, 1.0);
        albedo = mix(albedo, vec3f(0.70, 0.49, 0.29), loose * 0.55);
        roughness = mix(roughness, 0.78, loose * 0.7);
        thickness = mix(thickness, 1.0, loose * 0.6);
        // Broken snow has crystal faces pointing everywhere, which is where the
        // chunky granular read at a trail edge actually comes from.
        let chunk = noise2(world.xz * 34.0) * 0.5 + 0.5;
        albedo *= 1.0 - loose * 0.10 * chunk;
    }

    // ----------------------------------------- desert ground biomes (4 layers)
    // Footprint-faded procedural biomes with zero new uniforms/textures:
    //   A. Cracked Alkali Salt-Flat Playa Patches (low flat dune troughs)
    //   B. Glowing Spice Blow Craters & Rich Cinnamon Spice Veins
    //   C. Weathered Stone Paving Slabs & Scattered Rubble Fields (monument plazas)
    //   D. Wind-Scoured Sand Streak Decals (exposed dune crests)
    var biomeAO = 1.0;
    var spiceMask = 0.0;
    let troughBoost = 1.0 - smoothstep(0.18, 0.58, exposure);
    let carvedBoost = clamp(compression * 0.75 + max(deformDepth, 0.0) * 1.35, 0.0, 1.0);

    // A. Cracked Alkali Salt-Flat Playa Patches
    let playaN = noise2(world.xz * 0.018 + vec2f(7.3, -4.1)) * 0.5 + 0.5;
    let playaMask = smoothstep(0.88, 0.97, geoN.y)
                  * (1.0 - smoothstep(0.22, 0.44, exposure))
                  * smoothstep(0.50, 0.74, playaN)
                  * (1.0 - rockExposed);
    let crackFade = 1.0 - smoothstep(0.03, 0.24, footprint);
    if (playaMask > 0.005) {
        let alkaliN = noise2(world.xz * 0.35) * 0.04;
        let alkaliCol = vec3f(0.74, 0.64, 0.50) + vec3f(alkaliN);
        albedo = mix(albedo, alkaliCol, playaMask * 0.78);
        roughness = mix(roughness, 0.72, playaMask * 0.75);
        thickness = mix(thickness, 0.25, playaMask * 0.8);

        if (crackFade > 0.005) {
            let crackJitter = noise2(world.xz * 0.6) * 0.22;
            let edge = voronoiCrack(world.xz * 1.35 + vec2f(crackJitter, -crackJitter));
            let crackW = max(0.055, footprint * 1.55);
            let crack = (1.0 - smoothstep(crackW * 0.35, crackW, edge)) * crackFade * playaMask;
            albedo = mix(albedo, vec3f(0.28, 0.17, 0.09), crack * 0.85);
            roughness = mix(roughness, 0.92, crack);
            biomeAO *= 1.0 - crack * 0.48;
        }
    }

    // B. Glowing Spice Blow Craters & Rich Cinnamon Spice Veins
    let spWarp = vec2f(
        noise2(world.xz * 0.045 + vec2f(3.1, 9.7)),
        noise2(world.xz * 0.045 + vec2f(14.2, -5.4))
    );
    let spCoord = world.xz * 0.075 + spWarp * 1.35;
    let veinRaw = 1.0 - abs(noise2(spCoord));
    let vein = smoothstep(0.80, 0.96, veinRaw);
    let pocketN = noise2(world.xz * 0.022 + vec2f(-11.4, 8.2)) * 0.5 + 0.5;
    let pocket = smoothstep(0.68, 0.86, pocketN);
    let spiceRegion = clamp(
        pocket * (0.45 + 0.55 * troughBoost) + vein * (0.35 * troughBoost + 0.65 * carvedBoost),
        0.0, 1.0
    );
    spiceMask = clamp(spiceRegion * (1.0 - rockExposed) * (1.0 - playaMask * 0.75), 0.0, 1.0);
    if (spiceMask > 0.005) {
        albedo = mix(albedo, vec3f(0.46, 0.16, 0.045), spiceMask * 0.82);
        roughness = mix(roughness, 0.44, spiceMask * 0.50);
    }

    // C. Weathered Stone Paving Slabs & Scattered Rubble Fields
    // Keyed to the Round 13 Hero Monumental Avenue & Plazas plus sparse periodic ruins.
    let dGate = length(world.xz - vec2f(41.9, -45.7));
    let dCourt = length(world.xz - vec2f(66.2, -72.3));
    let dVault = length(world.xz - vec2f(85.1, -45.5));
    let dHarv = length(world.xz - vec2f(150.0, -120.0));
    let heroPlaza = max(
        max(1.0 - smoothstep(14.0, 24.0, dGate), 1.0 - smoothstep(16.0, 26.0, dCourt)),
        max(1.0 - smoothstep(12.0, 22.0, dVault), 1.0 - smoothstep(14.0, 24.0, dHarv))
    );

    let gridCell = floor(world.xz / 120.0);
    let cellRnd = hash22(gridCell + vec2f(17.3, 41.9));
    let cellCenter = (gridCell + 0.25 + cellRnd * 0.50) * 120.0;
    let dRuins = length(world.xz - cellCenter);
    let spawnClear = smoothstep(18.0, 26.0, length(world.xz));
    let hasRuins = select(0.0, 1.0, hash21(gridCell + vec2f(5.1, 29.7)) >= 0.68);
    let ruinsPlaza = (1.0 - smoothstep(9.0, 19.0, dRuins))
                   * hasRuins * spawnClear * smoothstep(0.90, 0.96, geoN.y);
    let plazaZone = max(heroPlaza, ruinsPlaza);

    if (plazaZone > 0.005) {
        const SPAWN_YAW: f32 = 2.4;
        let slabP = rot2(-SPAWN_YAW) * world.xz;
        let rowIdx = floor(slabP.y / 1.4);
        let rowShift = fract(rowIdx * 0.5) * 2.2;
        let uSlab = (slabP.x + rowShift) / 2.2;
        let vSlab = slabP.y / 1.4;
        let slabId = vec2f(floor(uSlab), rowIdx);
        let slabFrac = vec2f(fract(uSlab), fract(vSlab));

        let slabRnd = hash21(slabId);
        let driftNoise = noise2(world.xz * 0.14) * 0.18;
        let slabExposed = smoothstep(0.18, 0.42, plazaZone - slabRnd * 0.42 + driftNoise)
                        * smoothstep(0.84, 0.94, geoN.y)
                        * (1.0 - rockExposed)
                        * (1.0 - clamp(max(deformDepth, 0.0) * 2.0, 0.0, 0.85));

        if (slabExposed > 0.005) {
            let slabFade = 1.0 - smoothstep(0.06, 0.45, footprint);
            let edgeU = min(slabFrac.x, 1.0 - slabFrac.x) * 2.2;
            let edgeV = min(slabFrac.y, 1.0 - slabFrac.y) * 1.4;
            let edgeM = min(edgeU, edgeV);
            let jointW = max(0.045, footprint * 1.5);
            let jointMask = (1.0 - smoothstep(jointW * 0.4, jointW, edgeM)) * slabFade;

            let slabTone = 0.86 + 0.24 * hash21(slabId + vec2f(31.7, 11.3));
            let slabGrain = noise2(world.xz * 3.8) * 0.05;
            let stoneCol = vec3f(0.42, 0.33, 0.23) * slabTone + vec3f(slabGrain);
            let mortarCol = vec3f(0.26, 0.18, 0.11);

            albedo = mix(albedo, mix(stoneCol, mortarCol, jointMask * 0.75), slabExposed * 0.92);
            roughness = mix(roughness, 0.78, slabExposed);
            thickness = mix(thickness, 0.0, slabExposed);
            spiceMask *= (1.0 - slabExposed * 0.9);
            biomeAO *= 1.0 - jointMask * slabExposed * 0.52;
        }

        // Scattered basalt rubble chips around plaza margins (footprint-faded).
        let rubbleFade = 1.0 - smoothstep(0.02, 0.16, footprint);
        let marginMask = smoothstep(0.02, 0.22, plazaZone)
                       * (1.0 - smoothstep(0.55, 0.95, plazaZone) * 0.65);
        if (marginMask > 0.005 && rubbleFade > 0.005) {
            let rGrid = world.xz * 2.4;
            let rId = floor(rGrid);
            let rF = fract(rGrid);
            let rH = hash22(rId + vec2f(9.2, 23.7));
            let rPick = hash21(rId + vec2f(41.1, 3.8));
            let hasChip = select(0.0, 1.0, rPick >= 0.62);
            let chipPos = 0.22 + rH * 0.56;
            let chipR = 0.09 + fract(rPick * 7.3) * 0.13;
            let dChip = length(rF - chipPos);
            let chipSoft = max(0.025, footprint * 2.88);
            let chipMask = (1.0 - smoothstep(chipR - chipSoft, chipR + chipSoft, dChip))
                         * hasChip * marginMask * rubbleFade * (1.0 - rockExposed);
            let basaltCol = mix(vec3f(0.09, 0.072, 0.058), vec3f(0.16, 0.125, 0.095), rH.x);
            albedo = mix(albedo, basaltCol, chipMask * 0.90);
            roughness = mix(roughness, 0.86, chipMask);
            thickness = mix(thickness, 0.0, chipMask);
            biomeAO *= 1.0 - chipMask * 0.28;
        }
    }

    // D. Wind-Scoured Sand Streak Decals (5.5:1 along windAngle on exposed crests)
    let crestGate = smoothstep(0.48, 0.82, exposure) * (1.0 - rockExposed) * (1.0 - plazaZone * 0.85);
    let streakFade = 1.0 - smoothstep(0.08, 0.90, footprint);
    if (crestGate > 0.005 && streakFade > 0.005) {
        let streakMat = windMat(uniforms.windAngle, 1.0, 5.5, 5.5);
        let streakCoord = streakMat * world.xz;
        let sN1 = noise2(streakCoord) * 0.5 + 0.5;
        let sN2 = noise2(streakCoord * 2.3 + vec2f(13.7, 5.1)) * 0.5 + 0.5;
        let windStreak = smoothstep(0.46, 0.82, sN1 * 0.65 + sN2 * 0.35) * crestGate * streakFade;
        albedo = mix(albedo, vec3f(0.75, 0.55, 0.34), windStreak * 0.48);
        roughness = mix(roughness, 0.42, windStreak * 0.55);
    }

    // Micro-occlusion in the grain crevices, and stronger in carved edges. See
    // the note where this is applied, at the bottom: it scales the whole
    // radiance, not the ambient, and it carries a blue shift with it.
    //
    // Analytic only, deliberately. A snow field is the worst possible content
    // for a screen-space occlusion pass: an open, smooth, high-albedo surface
    // viewed at grazing angles, so the estimator has almost no real occluders to
    // find and what it returns is dominated by its own view-dependent bias — a
    // broad, soft darkening keyed to distance from the camera, which slides
    // across the ground when the camera moves and nothing else does.
    let bootOcc = min(
        1.0,
        bootContactShadow(world, uniforms.bootContactL, uniforms.bootAxes.xy)
        + bootContactShadow(world, uniforms.bootContactR, uniforms.bootAxes.zw)
    );

    var ao = mix(1.0, cavity, 0.35 * (1.0 - smoothstep(0.02, 0.25, footprint)))
           * (1.0 - clamp(max(deformDepth, 0.0) * 1.15, 0.0, 1.0) * 0.42)
           * (1.0 - bootOcc)
           * biomeAO;

    // ------------------------------------------------------------- lighting
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);

    // Stable per-pixel rotation for the shadow filter. IGN over pixel coords is
    // exactly the noise TAA is built to resolve.
    let pix = input.position.xy;
    let noiseRot = ign(pix) * 6.28318530718;

    var shadow = 1.0;
    if (NdotL > -0.35) {
        shadow = sunShadow(world, geoN, viewDist, noiseRot);
    }
    shadow *= (1.0 - bootOcc);

    let sunRadiance = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // --- direct diffuse, wrapped -------------------------------------------
    // Snow's mean free path is millimetres, so light wraps well past the
    // geometric terminator. This is why snow shadow edges are soft even where
    // the shadow map is pin sharp.
    let wrapAmount = mix(0.62, 0.15, max(compression, rockExposed));
    let diff = wrapDiffuse(NdotL, wrapAmount);
    var direct = albedo * INV_PI * sunRadiance * diff * shadow;

    // --- subsurface --------------------------------------------------------
    let sss = snowSubsurface(
        N, L, V, sunRadiance, thickness,
        uniforms.sssStrength * (1.0 - rockExposed), uniforms.sssRadius
    );
    // Only partly shadowed: scattered light arrives through the snow, so a
    // shadowed drift lip still glows. Killing this with the shadow term is what
    // makes shadowed snow go flat and grey.
    direct += sss * albedo * mix(0.42, 1.0, shadow);

    // --- direct specular ---------------------------------------------------
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let VdotH = clamp(dot(V, H), 0.0, 1.0);
        let D = distributionGGX(NdotH, roughness);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, roughness);
        let F = fresnelSchlick(VdotH, f0);
        direct += sunRadiance * D * Vis * F * NdotL * shadow;
    }

    // --- ambient -----------------------------------------------------------
    // Sky irradiance from SH. Strongly blue by construction, which is the other
    // half of the warm-light / cool-shadow split that sells snow.
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Snow bounces onto itself: a huge, bright, near-white surround. Without a
    // bounce term the troughs go far too dark for a material with 0.85 albedo.
    let bounceUp = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
                * uniforms.ambientIntensity * 0.28 * bounceUp * albedo;

    var ambient = albedo * INV_PI * irradiance;

    // Ambient specular from the sky, at a roughness-selected mip.
    let R = reflect(-V, N);
    let mip = sqrt(roughness) * 6.0;
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), mip).rgb;
    let Fr = fresnelSchlickRough(NdotV, f0, roughness);
    ambient += skyRefl * Fr * uniforms.ambientIntensity * mix(1.0, 2.6, iceAmount);

    var color = direct + ambient;

    // --- spell light -------------------------------------------------------
    // Same wrapped diffuse and the same transmission lobe the sun drives, so a
    // ribbon of lit water lying across a berm glows *through* the crest instead
    // of merely putting a bright patch on the near face. That through-scatter is
    // the whole reason the term is here rather than being a stock point light.
    //
    // The occlusion below scales this along with everything else: a spell casting
    // into an open field and a spell casting into the bottom of its own crater
    // are lighting very different amounts of visible snow.
    if (uniforms.spellLightCount > 0.5) {
        color += spellLighting(
            world, N, V, albedo, thickness,
            uniforms.sssStrength * (1.0 - rockExposed), uniforms.sssRadius,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    // --- glints ------------------------------------------------------------
    // Last, and added as radiance rather than modulated into the BRDF, because
    // a glint is a specular highlight from a crystal facet that the shading
    // normal does not represent.
    if (uniforms.glintIntensity > 0.001 && rockExposed < 0.5) {
        let g = snowGlints(
            world.xz, N, V, L, footprint,
            uniforms.glintIntensity, uniforms.glintGrazing
        );
        let glintTint = mix(vec3f(1.0), vec3f(1.25, 0.62, 0.24), spiceMask);
        color += sunRadiance * glintTint * g * shadow * (1.0 - iceAmount * 0.6) * 0.55;
    }

    // Grazing burnt-orange iridescent spice sheen + subtle trough/carved glow
    // applied before aerial perspective so distant spice hazes with the dunes.
    if (spiceMask > 0.005) {
        let spiceSheen = pow(1.0 - NdotV, 3.5) * spiceMask;
        color += vec3f(0.95, 0.38, 0.08) * spiceSheen
               * (sunRadiance * 0.08 * mix(0.25, 1.0, shadow) + vec3f(0.18));
        let spiceGlow = spiceMask * (0.28 + 0.72 * max(troughBoost * 0.6, carvedBoost));
        color += vec3f(0.92, 0.34, 0.06) * spiceGlow * 0.24;
    }

    // ---- occlusion, applied last and to everything -------------------------
    //
    // Two rules, the same two the surf wake's fragment shader carries. Both are
    // about hue rather than brightness.
    //
    //  1. It scales the *finished radiance*, not the ambient. The textbook says
    //     occlusion darkens ambient and leaves direct light alone, and in this
    //     scene that is actively wrong: the ambient is where all the blue lives —
    //     the sky is strongly blue-shifted by construction — and the sun is a
    //     13-degree beam at roughly 17:13:6. Attenuating one and not the other
    //     does not darken a surface, it re-weights a cool source against a warm
    //     one. A trench floor at 40% ambient and 100% sun is not a dark trench,
    //     it is a *brown* trench, and it lands there because AgX stops rolling
    //     saturation off half a stop below its shoulder.
    //
    //  2. Wherever it does darken, it goes blue in proportion. Light reaching
    //     into a hollow in snow has scattered through snow to get there, and snow
    //     absorbs red over any appreciable path — which is why a real snow cave
    //     is blue and not grey. The tint is the same `deepTint` the subsurface
    //     term uses, and tying it to the darkening rather than to `deformDepth`
    //     means the two can never drift apart.
    let caveTint = mix(vec3f(1.0), vec3f(0.98, 0.66, 0.42), (1.0 - ao) * 0.95);
    color *= ao * caveTint;

    // ------------------------------------------------------- aerial perspective
    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sunRadiance,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // ------------------------------------------------------------------ debug
    if (uniforms.debugMode > 0.5) {
        if (uniforms.debugMode < 1.5) {
            // Depression and berm are metres and berms are the shallower of the
            // two, so both are scaled to fill the range rather than shown raw —
            // otherwise the channel that matters most reads as black.
            color = vec3f(max(deformDepth, 0.0) * 1.2, (deformBerm + max(-deformDepth, 0.0)) * 2.0, compression * 0.6);
        } else if (uniforms.debugMode < 2.5) {
            color = N * 0.5 + 0.5;
        } else if (uniforms.debugMode < 3.5) {
            color = vec3f(viewDist / 400.0);
        } else if (uniforms.debugMode > 4.5 && uniforms.debugMode < 5.5) {
            // Pixel footprint, log-scaled: green ~1 cm, yellow ~10 cm, red ~1 m.
            // Every detail fade in this shader is keyed off this value, so being
            // able to see it directly turns "why is there no detail here" from a
            // guess into a reading.
            let lf = log2(footprint);
            color = vec3f(
                clamp((lf + 3.3) / 3.3, 0.0, 1.0),
                clamp(1.0 - abs(lf + 4.6) / 2.0, 0.0, 1.0),
                clamp(-(lf + 5.0) / 2.0, 0.0, 1.0)
            );
        } else if (uniforms.debugMode > 5.5 && uniforms.debugMode < 6.5) {
            // Fine + detail normal only, with the macro landform removed, so
            // the high-frequency content can be judged on its own.
            let fineN = normalFromGradient(fine.yz);
            color = fineN * 0.5 + 0.5;
        } else if (uniforms.debugMode > 6.5 && uniforms.debugMode < 7.5) {
            // The sun visibility term on its own — cast shadow only, with no
            // N.L, no albedo, no ambient and no fog. This is the one view that
            // separates "this surface faces away from the sun" from "something
            // is occluding it", which are the two completely different causes of
            // a dark frame and are otherwise indistinguishable by eye.
            //
            // Red where the surface is back-lit (NdotL < 0), because there the
            // shadow term is not what is making it dark and reading the grey
            // value would be misleading.
            color = select(vec3f(shadow), vec3f(0.35, 0.06, 0.06), NdotL <= 0.0);
        } else if (uniforms.debugMode > 7.5 && uniforms.debugMode < 8.5) {
            // Lambert term alone, same framing as the shadow view above: this is
            // the *other* half of why a pixel is dark.
            color = vec3f(max(NdotL, 0.0));
        } else if (uniforms.debugMode > 9.5) {
            // Albedo alone, before a single lighting term touches it. The one
            // view that separates "this surface is lit badly" from "this surface
            // is the wrong colour", which are otherwise indistinguishable — and
            // on carved snow specifically, where four independent channels
            // (compression, ice, displaced mass, rock) all write here, it is the
            // only way to see which of them is talking.
            color = albedo;
        } else if (uniforms.debugMode > 8.5) {
            // Depth-map agreement, in metres.
            //   blue    = point falls outside every cascade box
            //   grey    = map and receiver agree within 0.5 m
            //   red     = map claims an occluder in front, brighter with distance
            //   green   = map sits behind the receiver (should be impossible on
            //             a closed heightfield, so it means the projection is off)
            let dz = shadowMapDelta(world, geoN, viewDist);
            if (dz > 1e8) {
                color = vec3f(0.0, 0.15, 0.6);
            } else {
                let mag = clamp(abs(dz) / 12.0, 0.0, 1.0);
                let agree = 1.0 - smoothstep(0.0, 0.5, abs(dz));
                color = vec3f(agree * 0.45)
                      + select(vec3f(0.0, mag, 0.0), vec3f(mag, 0.0, 0.0), dz < 0.0);
            }
        } else {
            let c = vec3f(f32(viewDist < uniforms.cascadeSplits.x),
                          f32(viewDist < uniforms.cascadeSplits.y),
                          f32(viewDist < uniforms.cascadeSplits.z));
            color = color * 0.6 + c * 0.25;
        }
    }

    fragmentOutputs.color = vec4f(color, 1.0);
}
