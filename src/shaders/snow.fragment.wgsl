// -----------------------------------------------------------------------------
// The sand material. File name and interfaces stay from the Snow Flow engine.
//
// Normals arrive from four independent sources and have to be combined in the
// right order or the surface stops holding together:
//
//   macro     baked landform gradient        tens of metres to ~1 m
//   fine      analytic wind ripples  ~2 m to ~10 cm
//   detail    tiled generated grain map      ~10 cm to ~5 mm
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

// Spell lights. See `lib/spellLights.wgsl`; zero-count on almost every frame.
uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

// The cascade projection and PCSS selection live in a shared include, because
// the character material has to run the byte-identical lookup, the Y-flip
// convention and the receiver-plane gradient are exactly the sort of thing that
// two copies would quietly disagree about.
#include<snowShadowLookup>

// -----------------------------------------------------------------------------

/// Diagnostic: how far the depth map and the receiver disagree, in metres.
///
/// Projects exactly as `sampleCascadeTex` does, same normal offset, same
/// cascade selection, and takes the single centre tap and returns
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

/// Triplanar detail-normal fetch. Sand on a steep rock face has no sensible
/// planar projection, and stretching the grain up a 60-degree slope is instantly
/// legible as a smear.
///
/// Gradients are passed in rather than taken here: every call site sits behind a
/// footprint test, and WGSL forbids implicit-derivative sampling under
/// non-uniform control flow. Explicit gradients keep full mip filtering, which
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

// ---------------------------------------------------------------------------
// Round 2 sand detail, local to this material. Every helper here is analytic
// or hash based, adds zero texture fetches, and fades out by pixel footprint
// before its feature size drops under a few pixels.
// ---------------------------------------------------------------------------

struct RippleField {
    grad: vec2f,
    crest: f32,
    trough: f32,
}

/// Asymmetric wind ripples as a heightfield gradient, two octaves.
///
/// Real sand ripples have a gentle stoss face and a steep lee face, with a
/// sharp crest between them. A plain sine reads as corduroy. The second
/// harmonic skews the profile so the crest sharpens and the lee slope
/// steepens, which is the shape raking desert light picks out. Phase warp
/// from one low-frequency noise call makes crest lines wander and break up
/// instead of running ruler straight across the whole dune field. The same
/// noise value modulates amplitude in patches, since ripple fields form in
/// patches and die out in patches.
///
/// Wavelengths are 0.36 m and 0.135 m. Each octave fades by footprint well
/// before aliasing starts, so the mid-distance keeps the macro dune form
/// clean and the near field gets the grain-scale relief.
fn sandRipples(
    p: vec2f, windAngle: f32, exposure: f32, amp: f32, footprint: f32
) -> RippleField {
    var result: RippleField;
    result.grad = vec2f(0.0);
    result.crest = 0.0;
    result.trough = 0.0;

    let fadeP = 1.0 - smoothstep(0.045, 0.20, footprint);
    let fadeS = 1.0 - smoothstep(0.014, 0.055, footprint);
    if (fadeP <= 0.001 && fadeS <= 0.001) { return result; }

    // Sheltered sand holds the crispest ripples. Scoured crests keep a
    // weaker set, since the wind there moves too fast to sort grains.
    let strength = amp * mix(1.0, 0.5, exposure);
    let warpN = noise2(p * 0.09 + vec2f(13.7, 4.2));
    let patchAmp = 0.62 + 0.38 * (warpN * 0.5 + 0.5);
    let warp = warpN * 2.4;

    // Primary ripple train, wavevector across the wind.
    let dir = vec2f(cos(windAngle), sin(windAngle));
    let kP = 17.45; // 2 pi / 0.36 m
    let tP = dot(p, dir) * kP + warp;
    let slopeP = cos(tP) - 0.42 * cos(2.0 * tP + 0.9);
    result.grad += dir * slopeP * (0.0062 * kP) * strength * patchAmp * fadeP;

    // Crest and trough factors ride the same phase, so albedo and sparkle
    // can key off the exact spots the normal says are crests.
    let prof = sin(tP) - 0.21 * sin(2.0 * tP + 0.9);
    result.crest = pow(clamp(prof * 0.72 + 0.28, 0.0, 1.0), 3.0) * fadeP * patchAmp;
    result.trough = pow(clamp(-prof * 0.72 + 0.28, 0.0, 1.0), 2.0) * fadeP * patchAmp;

    // Secondary train, finer and veered off the primary direction, the way
    // a shifting boundary layer lays a second ripple set across the first.
    if (fadeS > 0.001) {
        let aS = windAngle + 0.38;
        let dirS = vec2f(cos(aS), sin(aS));
        let kS = 46.5; // 2 pi / 0.135 m
        let tS = dot(p, dirS) * kS - warp * 1.7 + 2.1;
        let slopeS = cos(tS) - 0.35 * cos(2.0 * tS + 0.6);
        result.grad += dirS * slopeS * (0.0017 * kS) * strength * patchAmp * fadeS;
    }

    return result;
}

/// One octave of loose grain facets, tinted per grain.
///
/// Returns sparkle already multiplied by a warm grain tint: pale quartz
/// grains run cream, iron-stained grains run amber, and a rare deep amber
/// grain catches the eye. Blue stays the weakest channel in every tint, so
/// the sparkle field stays warm at any sun angle. The caller gates this on
/// grazing view angle and footprint, so the hash work only runs where the
/// sparkle can actually be seen.
fn sandGrainGlint(
    p: vec2f, cell: f32, seed: vec2f,
    N: vec3f, H: vec3f, T: vec3f, B: vec3f, sharpness: f32
) -> vec3f {
    let id = floor(p / cell) + seed;
    let r = hash22(id);
    let r2 = hash22(id + vec2f(27.17, 11.43));
    if (r2.x > 0.52) { return vec3f(0.0); }

    let centre = (floor(p / cell) + 0.5 + (r - 0.5) * 0.74) * cell;
    let d = length(p - centre) / (cell * 0.20);
    let disc = clamp(1.0 - d * d, 0.0, 1.0);
    if (disc <= 0.0) { return vec3f(0.0); }

    let ang = r.y * 6.28318530718;
    let tilt = 0.10 + r2.y * 0.44;
    let facet = normalize(N + (T * cos(ang) + B * sin(ang)) * tilt);
    let nh = clamp(dot(facet, H), 0.0, 1.0);
    let sparkle = disc * pow(nh, sharpness);

    var tint = mix(vec3f(1.0, 0.76, 0.44), vec3f(1.0, 0.92, 0.74), r.x);
    if (r.y > 0.86) { tint = vec3f(1.0, 0.54, 0.21); }
    return tint * sparkle;
}

/// Spice flecks embedded in packed trench sand.
///
/// Returns (fleck mask, sun sparkle). Roughly one cell in five holds a
/// fleck. The mask drives a faint orange emission, so flecks read even in
/// shadowed trench walls, and the sparkle term fires when a fleck facet
/// lines up with the half vector, giving the trench floor a glitter that
/// moves as the rider moves. Two cell sizes at the call site cover near
/// and mid distance, each footprint faded before it can alias.
fn spiceFleck(
    p: vec2f, cell: f32, seed: vec2f,
    N: vec3f, H: vec3f, T: vec3f, B: vec3f
) -> vec2f {
    let id = floor(p / cell) + seed;
    let r = hash22(id);
    if (r.x > 0.20) { return vec2f(0.0); }

    let centre = (floor(p / cell) + 0.5 + (r - 0.5) * 0.7) * cell;
    let d = length(p - centre) / (cell * 0.17);
    let mask = clamp(1.0 - d * d, 0.0, 1.0);
    if (mask <= 0.0) { return vec2f(0.0); }

    let r2 = hash22(id + vec2f(9.31, 23.77));
    let ang = r2.x * 6.28318530718;
    let tilt = 0.06 + r2.y * 0.26;
    let facet = normalize(N + (T * cos(ang) + B * sin(ang)) * tilt);
    let nh = clamp(dot(facet, H), 0.0, 1.0);
    return vec2f(mask * mask, mask * pow(nh, 260.0));
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let viewDist = input.vViewDist;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // World-space size of this pixel, drives every filtering decision below.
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
    // an order of magnitude, and anything keyed off it fades out, even though
    // the surface is no further away and is still perfectly resolvable across the
    // sliver's short axis. For the natural detail layers that trade is fine and
    // deliberate. For carved sand it is not: it means the trail changes shape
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
    // surf wake and every spell. Read here so lighting responds to carved sand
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
        // sand is and not how obliquely it is being looked at.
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

    // ------------------------------------------------------------ ripples
    // Asymmetric wind ripples join the slope sum here, after deformation,
    // because packed trench sand and fused sand hold no ripple train: the
    // worm irons its own trail smooth. Crest and trough factors are kept
    // for albedo, translucency and sparkle further down.
    var rippleCrest = 0.0;
    var rippleTrough = 0.0;
    let rippleDamp = (1.0 - compression * 0.85)
                   * (1.0 - iceAmount * 0.9)
                   * (1.0 - rockMask * 0.7);
    if (rippleDamp > 0.02 && footprint < 0.22) {
        let rip = sandRipples(
            world.xz, uniforms.windAngle, exposure,
            uniforms.sastrugiAmp, footprint
        );
        grad += rip.grad * rippleDamp;
        rippleCrest = rip.crest * rippleDamp;
        rippleTrough = rip.trough * rippleDamp;
    }

    var N = normalFromGradient(grad);

    // The surface the *depth pass* rendered: macro landform, the analytic fine
    // layer and carved sand, but nothing finer. The shading normal below picks up
    // three tiled grain scales on top of this, and biasing the shadow lookup
    // against that would describe a surface orders of magnitude higher in
    // frequency than the one in the depth map, the offset would point off in a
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
            acc = blendNormalRNM(acc, mix(vec3f(0.0, 0.0, 1.0), d, f2 * 0.75));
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
    // Dry desert sand: warm gold albedo, well under snow brightness, red well
    // ahead of blue in every state below. Values are linear reflectance.
    var albedo = vec3f(0.62, 0.44, 0.24);
    var roughness = 0.86;
    var f0 = vec3f(0.032, 0.028, 0.022);
    var thickness = 1.0; // 1 = deep loose sand, 0 = thin packed crust

    // Broad tonal patchiness, so a whole dune field never reads as one flat
    // colour. Two scales: dune-to-dune drift and a finer grain mottling.
    let patchMask = noise2(world.xz * 0.045) * 0.5 + 0.5;
    let mottle = noise2(world.xz * 0.6) * 0.5 + 0.5;
    albedo = mix(albedo, vec3f(0.56, 0.36, 0.18), patchMask * 0.45);
    albedo *= 0.94 + mottle * 0.12;

    // Warm depth from the fine relief itself. Raised sand catches pale,
    // sun-bleached grains on top. Hollows collect heavier iron-stained
    // grains and read deeper amber. Keying albedo off the same height the
    // normal came from keeps colour and shape in agreement at every scale,
    // and the eye reads that agreement as depth.
    let fineLift = clamp(fine.x * 2.4, -1.0, 1.0);
    albedo *= 1.0 + fineLift * 0.045;
    albedo = mix(albedo, albedo * vec3f(1.03, 0.87, 0.72),
                 clamp(-fineLift, 0.0, 1.0) * 0.45);

    // Ripple crests carry the palest, most polished grains, so they lighten
    // and smooth a touch. Troughs hold the coarse dark grains the wind
    // dropped, so they deepen toward amber. This pair is what makes the
    // ripple train read even when the sun sits high and normals go quiet.
    albedo = mix(albedo, vec3f(0.70, 0.52, 0.31), rippleCrest * 0.26);
    albedo = mix(albedo, vec3f(0.50, 0.32, 0.16), rippleTrough * 0.20);
    roughness = mix(roughness, 0.78, rippleCrest * 0.45);

    // Grain speckle at arm's length. One hash per pixel, gated to the
    // footprint range where a 1 cm cell still resolves, so close sand shows
    // individual pale and dark grains instead of a smooth wash.
    let speckleFade = 1.0 - smoothstep(0.004, 0.016, footprint);
    if (speckleFade > 0.001) {
        let grain = hash21(floor(world.xz * 95.0));
        albedo *= 1.0 + (grain - 0.5) * 0.13 * speckleFade;
        albedo = mix(albedo, albedo * vec3f(1.04, 0.90, 0.74),
                     step(0.82, grain) * 0.35 * speckleFade);
    }

    // Compressed trench sand, packed hard by the worm passing: darker, redder,
    // and tinted spice orange. The deeper and harder packed the trench, the
    // stronger the orange reads.
    let spiceTint = vec3f(0.66, 0.32, 0.10);
    albedo = mix(albedo, spiceTint, compression * 0.8);
    roughness = mix(roughness, 0.68, compression);
    thickness = mix(thickness, 0.35, compression);

    // The trench floor itself goes deeper amber with depth, the way wet
    // packed earth darkens below the dry crust. Depth times compression
    // keeps this on the floor and off the loose berm shoulders.
    let trenchDeep = clamp(deformDepth * 1.6, 0.0, 1.0) * compression;
    albedo = mix(albedo, vec3f(0.47, 0.23, 0.085), trenchDeep * 0.45);

    // Fused glassy sand where an ability has scorched the surface (the old
    // ice channel): smooth amber, genuinely reflective.
    albedo = mix(albedo, vec3f(0.45, 0.26, 0.10), iceAmount * 0.8);
    roughness = mix(roughness, 0.18, iceAmount);
    f0 = mix(f0, vec3f(0.05, 0.035, 0.02), iceAmount);
    thickness = mix(thickness, 0.15, iceAmount);

    // Exposed rock: warm sandstone and dark basalt. Sand keeps its grip on
    // the flatter faces, so the mask is gated by slope rather than flat.
    let rockExposed = rockMask * smoothstep(0.32, 0.66, 1.0 - N.y);
    if (rockExposed > 0.001) {
        let rn = noise2(world.xz * 2.3) * 0.5 + 0.5;
        let rockCol = mix(vec3f(0.10, 0.07, 0.05), vec3f(0.22, 0.15, 0.10), rn);
        albedo = mix(albedo, rockCol, rockExposed);
        roughness = mix(roughness, 0.92, rockExposed);
        thickness = mix(thickness, 0.0, rockExposed);
    }

    // --- carved-sand surface state -----------------------------------------
    // Freshly displaced berm sand is the opposite of packed trench sand: it
    // has just been thrown up by the worm, so it is loose, pale and rough.
    // The pale gold against the spice-orange trench floor is what makes the
    // worm trail read from a distance.
    if (deformBerm > 0.002) {
        let loose = clamp(deformBerm * 5.0, 0.0, 1.0);
        albedo = mix(albedo, vec3f(0.72, 0.54, 0.32), loose * 0.55);
        roughness = mix(roughness, 0.95, loose * 0.7);
        thickness = mix(thickness, 1.0, loose * 0.6);
        // Broken clumps and grain clusters at the trail edge.
        let chunk = noise2(world.xz * 34.0) * 0.5 + 0.5;
        albedo *= 1.0 - loose * 0.10 * chunk;
    }

    // Micro-occlusion in the grain crevices, and stronger in carved edges. See
    // the note where this is applied, at the bottom: it scales the whole
    // radiance and carries a warm shift with it.
    //
    // Analytic only, deliberately. A dune field is poor content for a
    // screen-space occlusion pass: an open, smooth surface viewed at grazing
    // angles, so the estimator has almost no real occluders to find and what
    // it returns is dominated by its own view-dependent bias, a broad soft
    // darkening keyed to distance from the camera, which slides across the
    // ground when the camera moves and nothing else does.
    var ao = mix(1.0, cavity, 0.35 * (1.0 - smoothstep(0.02, 0.25, footprint)))
           * (1.0 - clamp(deformDepth * 1.9, 0.0, 1.0) * 0.38);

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

    let sunRadiance = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // --- direct diffuse, wrapped -------------------------------------------
    // Grain-to-grain bounce wraps light a little past the geometric
    // terminator. Sand wraps far less than snow did, so slip faces keep a
    // clear shaded side and the dune form stays readable.
    let wrapAmount = mix(0.28, 0.08, max(compression, rockExposed));
    let diff = wrapDiffuse(NdotL, wrapAmount);
    var direct = albedo * INV_PI * sunRadiance * diff * shadow;

    // --- subsurface --------------------------------------------------------
    let sss = snowSubsurface(
        N, L, V, sunRadiance, thickness,
        uniforms.sssStrength * (1.0 - rockExposed), uniforms.sssRadius
    );
    // Only partly shadowed: bounced light arrives through the sand, so a
    // shadowed crest lip still glows gold. Killing this with the shadow term
    // is what makes shadowed sand go flat and grey.
    direct += sss * albedo * mix(0.42, 1.0, shadow);

    // Crest translucency. Looking toward the sun across a ripple field, the
    // thin crest lines glow as light pushes through the top layer of
    // grains. Keyed to ripple crest and fine-relief lift, gated hard by
    // view direction, so it costs a few multiplies and only shows in the
    // one viewing setup where real sand does this.
    let towardSun = pow(clamp(dot(V, -L), 0.0, 1.0), 5.0);
    let crestGlow = towardSun
                  * (rippleCrest * 0.65 + clamp(fine.x * 2.0, 0.0, 1.0) * 0.35)
                  * thickness * (1.0 - rockExposed);
    direct += sunRadiance * vec3f(0.85, 0.48, 0.20) * crestGlow
            * uniforms.sssStrength * 0.09 * mix(0.35, 1.0, shadow);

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
    // Sky irradiance from SH, warmed on the way in: desert air carries dust,
    // and the terrain should never pick up a cool cast from the sky term.
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity
                   * vec3f(1.06, 0.94, 0.80);

    // Sand bounces onto itself: a huge warm surround. This is the main light
    // source inside the worm trench and on slip faces, so it runs strong.
    let bounceUp = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
                * uniforms.ambientIntensity * 0.55 * bounceUp * albedo;

    // Trench walls bounce warm light onto the trench floor. Packed spice
    // sand is the most saturated surface in the scene, so its bounce runs
    // deep orange and lifts the floor out of flat shadow while keeping the
    // warm cast the hollow tint applies later.
    irradiance += vec3f(0.55, 0.30, 0.13) * trenchDeep
                * uniforms.ambientIntensity * 0.22;

    var ambient = albedo * INV_PI * irradiance;

    // Ambient specular from the sky, at a roughness-selected mip.
    let R = reflect(-V, N);
    let mip = sqrt(roughness) * 6.0;
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), mip).rgb;
    let Fr = fresnelSchlickRough(NdotV, f0, roughness);
    ambient += skyRefl * vec3f(1.0, 0.88, 0.70) * Fr
             * uniforms.ambientIntensity * mix(1.0, 1.8, iceAmount);

    var color = direct + ambient;

    // --- spell light -------------------------------------------------------
    // Same wrapped diffuse and the same bounce lobe the sun drives, so a
    // ribbon of spice light lying across a berm glows *through* the crest
    // instead of merely putting a bright patch on the near face. That
    // through-scatter is the whole reason the term is here rather than being
    // a stock point light.
    //
    // The occlusion below scales this along with everything else: an ability
    // casting into an open field and one casting into the bottom of its own
    // crater are lighting very different amounts of visible sand.
    if (uniforms.spellLightCount > 0.5) {
        color += spellLighting(
            world, N, V, albedo, thickness,
            uniforms.sssStrength * (1.0 - rockExposed), uniforms.sssRadius,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    // --- grain glints --------------------------------------------------------
    // Last, and added as radiance rather than modulated into the BRDF, because
    // a glint is a specular highlight from a single grain facet that the
    // shading normal does not represent. Packed trench sand and fused sand
    // hold fewer loose grains, so both damp the sparkle.
    // Shared half vector and tangent frame for the glint and spice fleck
    // work below. Built once, used by both.
    let glintH = normalize(V + L);
    let glintUp = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0),
                         abs(N.y) > 0.95);
    let glintT = normalize(cross(glintUp, N));
    let glintB = cross(N, glintT);
    // Cubic grazing factor: near zero looking down, near one looking
    // across the sand. This single curve gates every extra sparkle cost.
    let graze3 = pow(1.0 - NdotV, 3.0);

    if (uniforms.glintIntensity > 0.001 && rockExposed < 0.5) {
        let g = snowGlints(
            world.xz, N, V, L, footprint,
            uniforms.glintIntensity, uniforms.glintGrazing
        );
        // The shared glint field earns a grazing boost here: looking across
        // a dune face into the sun is where real sand turns to glitter, and
        // the boost keeps that moment ahead of the flat noon look.
        color += sunRadiance * vec3f(1.0, 0.82, 0.55) * g * shadow
               * (1.0 - iceAmount * 0.6) * (1.0 - compression * 0.5)
               * 0.7 * (0.8 + 1.15 * graze3);

        // Finer tinted grain facets on top, gated to grazing views and
        // near footprints, so the hash work vanishes in top-down and
        // distant views. Ripple crests sparkle hardest, since polished
        // crest grains present the cleanest facets.
        if (graze3 > 0.015 && footprint < 0.09 && shadow > 0.01) {
            var grains = vec3f(0.0);
            let fadeNear = 1.0 - smoothstep(0.008, 0.035, footprint);
            if (fadeNear > 0.001) {
                grains += sandGrainGlint(world.xz, 0.022, vec2f(41.3, 7.9),
                                         N, glintH, glintT, glintB, 520.0)
                        * fadeNear;
            }
            let fadeMid = 1.0 - smoothstep(0.03, 0.09, footprint);
            if (fadeMid > 0.001) {
                grains += sandGrainGlint(world.xz, 0.06, vec2f(3.7, 29.1),
                                         N, glintH, glintT, glintB, 700.0)
                        * fadeMid * 1.25;
            }
            color += sunRadiance * grains * shadow * uniforms.glintIntensity
                   * graze3 * (1.0 - iceAmount * 0.6)
                   * (1.0 - compression * 0.45)
                   * (0.75 + rippleCrest * 0.9) * 1.6;
        }
    }

    // --- spice glow in the trench --------------------------------------------
    // A faint orange emission where the worm has packed the sand hardest, so
    // the fresh trench reads as spice-rich ground. Kept small: the albedo
    // tint does the main work, this just lifts the deepest packed areas.
    let spiceGlow = compression * compression * clamp(deformDepth * 2.0 + 0.35, 0.0, 1.0);
    color += vec3f(0.66, 0.32, 0.10) * spiceGlow * 0.045 * (1.0 - rockExposed);

    // Spice flecks in the packed trench: discrete orange grains with their
    // own faint emission and a sun sparkle, laid over the broad glow above.
    // Gated by compression, so flecks live only where the worm packed the
    // sand, and footprint faded in two octaves, so the trench glitters up
    // close and settles into the broad glow at distance. The whole block
    // skips on open dune, which is most pixels on most frames.
    if (compression > 0.18 && rockExposed < 0.6 && footprint < 0.30) {
        var fleck = vec2f(0.0);
        let fleckNearFade = 1.0 - smoothstep(0.03, 0.10, footprint);
        if (fleckNearFade > 0.001) {
            fleck += spiceFleck(world.xz, 0.05, vec2f(17.3, 5.1),
                                N, glintH, glintT, glintB) * fleckNearFade;
        }
        let fleckFarFade = 1.0 - smoothstep(0.10, 0.30, footprint);
        if (fleckFarFade > 0.001) {
            fleck += spiceFleck(world.xz, 0.14, vec2f(8.9, 31.7),
                                N, glintH, glintT, glintB) * fleckFarFade * 0.7;
        }
        let fleckStrength = compression * compression * (1.0 - rockExposed);
        // Fleck body: faint emission, visible in shadowed trench walls.
        color += vec3f(1.0, 0.42, 0.10) * fleck.x * fleckStrength * 0.07;
        // Fleck sparkle: sun-driven, shadow gated, the moving glitter.
        color += vec3f(1.0, 0.50, 0.16) * fleck.y * fleckStrength
               * shadow * 0.9;
    }

    // ---- occlusion, applied last and to everything -------------------------
    //
    // It scales the *finished radiance*, keeping the balance between sun and
    // sky terms intact while the trench floor and grain crevices darken.
    //
    // Wherever it darkens, it warms in proportion. Light reaching into the
    // worm trench has bounced off sand walls to get there, and every bounce
    // strips short wavelengths, so hollows go amber. The tint keys off the
    // darkening itself, so the two can never drift apart.
    let hollowTint = mix(vec3f(1.0), vec3f(1.0, 0.72, 0.48), (1.0 - ao) * 0.8);
    color *= ao * hollowTint;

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
            // two, so both are scaled to fill the range rather than shown raw,
            // otherwise the channel that matters most reads as black.
            color = vec3f(deformDepth * 2.5, deformBerm * 5.0, compression * 0.6);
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
            // The sun visibility term on its own: cast shadow only, with no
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
            // is the wrong colour", which are otherwise indistinguishable, and
            // on carved sand specifically, where four independent channels
            // (compression, fused sand, displaced mass, rock) all write here, it is the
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
