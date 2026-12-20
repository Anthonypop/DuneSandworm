// -----------------------------------------------------------------------------
// The composite: shafts, bloom, exposure, the display transform, grain.
//
// Everything that has to happen in one place happens here, because each of these
// is defined relative to the one before it. Shafts are radiance and go in before
// exposure; bloom is thresholded in *exposed* units so its knee means something
// fixed; contrast is applied in linear so it pushes into the tone curve's
// shoulder rather than clipping after it; grain goes on after the encode so it
// reads evenly across the range instead of vanishing in the shadows.
//
// Desert renders die at the tonemapper. The scene is a huge, bright surface
// with long smooth dune faces, so any curve that saturates early turns every
// lit slope into one flat sheet with no form. That is the single most common
// failure in desert rendering, and it kills the slip-face shading first.
//
// AgX is the default here. It desaturates toward white as it approaches the
// shoulder instead of hue-shifting, and its shoulder is long enough that a
// sunlit dune face well above middle grey still has legible gradation instead
// of clipping to 1.0. ACES stays available for comparison. It crushes the last
// stop on this content and shifts spice orange toward red.
//
// The warm filmic grade sits around the curve in two places. A gentle white
// balance in exposed linear pushes red up and blue down before the curve, and
// a split tone after the curve warms shadows toward umber and highlights
// toward pale gold. Both scale with `warmGrade`, wired to the existing
// sunTempWarm setting, so one slider cools the whole frame back to neutral.
// -----------------------------------------------------------------------------

varying vUV: vec2f;

var textureSampler: texture_2d<f32>;
var textureSamplerSampler: sampler;
/// Quarter-resolution bright pass, the tight glow around a glint or the sun.
var bloomNear: texture_2d<f32>;
var bloomNearSampler: sampler;
/// Sixteenth-resolution, blurred, the broad halo that reads as atmosphere.
var bloomFar: texture_2d<f32>;
var bloomFarSampler: sampler;
var shaftsTex: texture_2d<f32>;
var shaftsTexSampler: sampler;

uniform exposure: f32;
uniform contrast: f32;
uniform mode: f32;       // 0 = AgX, 1 = ACES, 2 = none
uniform grainAmount: f32;
uniform time: f32;
uniform vignette: f32;
/// 0 = standing still, 1 = flat out on a worm ride. Drives the speed streaks.
uniform speedStreak: f32;
uniform bloomAmount: f32;
uniform shaftAmount: f32;
/// 0 = neutral grade, 1 = full warm desert grade. Wired to S.sunTempWarm.
uniform warmGrade: f32;

// ------------------------------------------------------------------ AgX

const AGX_IN = mat3x3f(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
);

const AGX_OUT = mat3x3f(
     1.19687900512017,  -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417,   -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
);

/// Sixth-order fit of the AgX contrast curve.
fn agxContrast(x: vec3f) -> vec3f {
    let x2 = x * x;
    let x4 = x2 * x2;
    return 15.5 * x4 * x2
         - 40.14 * x4 * x
         + 31.96 * x4
         - 6.868 * x2 * x
         + 0.4298 * x2
         + 0.1191 * x
         - 0.00232;
}

fn agx(color: vec3f) -> vec3f {
    const MIN_EV: f32 = -12.47393;
    const MAX_EV: f32 = 4.026069;

    var v = AGX_IN * max(color, vec3f(0.0));
    v = clamp(log2(max(v, vec3f(1e-10))), vec3f(MIN_EV), vec3f(MAX_EV));
    v = (v - MIN_EV) / (MAX_EV - MIN_EV);
    return agxContrast(v);
}

/// Gentle saturation recovery. AgX deliberately desaturates highlights; without
/// a little of it back, the warm sand and spice orange the whole look rests on
/// get flattened out along with the clipping it was there to prevent.
fn agxLook(color: vec3f, sat: f32) -> vec3f {
    let lw = vec3f(0.2126, 0.7152, 0.0722);
    let l = dot(color, lw);
    return max(vec3f(0.0), l + (color - l) * sat);
}

// ------------------------------------------------------------------ ACES

fn acesFitted(x: vec3f) -> vec3f {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

// -----------------------------------------------------------------------------

fn linearToSrgb(c: vec3f) -> vec3f {
    let lo = c * 12.92;
    let hi = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
    return select(hi, lo, c <= vec3f(0.0031308));
}

// ------------------------------------------------------------ speed streaks
//
// Two effects, both gated on the same value and both confined to the periphery,
// because that is where speed is actually read: the centre of the frame is what
// the player is looking at and blurring it just makes the demo feel broken.
//
//   radial smear    six taps drawn toward the focus. This is the one that does
//                   the work, it is the only thing in the chain that makes the
//                   *scene* look fast rather than decorating it.
//   sand dust       sparse radial strands of blown sand tearing past the lens,
//                   phase-advanced with time so they stream outward.
//
// Both are applied before the tonemapper so its shoulder rolls the strands off
// rather than letting them clip, and both cost nothing at all when the player is
// not moving, `speedStreak` is zero and the whole block is skipped.

fn streakStrands(d: vec2f, r: f32, t: f32) -> f32 {
    let ang = atan2(d.y, d.x);
    let a = ang * 96.0;
    let cell = floor(a);
    let rnd = fract(sin(cell * 12.9898 + 4.1) * 43758.5453);
    // Only a fraction of the angular cells carry a strand; a strand in every one
    // reads as a zoom-blur artefact rather than as blowing sand.
    if (rnd > 0.34) { return 0.0; }

    let across = abs(fract(a) - 0.5) * 2.0;
    // The radial frequency is the number that decides whether this reads as
    // blowing sand or as scratches on the lens. At one cycle across the frame a
    // strand is a straight line from the centre to the corner; at fourteen it is
    // a two-centimetre dash, which is what a grain of sand crossing the
    // frame in a fifteenth of a second actually looks like.
    let phase = fract(r * (11.0 + rnd * 24.0) - t * (7.0 + rnd * 22.0));
    let seg = smoothstep(0.55, 0.86, phase) * (1.0 - smoothstep(0.86, 1.0, phase));
    return pow(1.0 - across, 20.0) * seg;
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    var c = textureSample(textureSampler, textureSamplerSampler, input.vUV).rgb;

    // Radial smear, on the scene radiance before exposure.
    let dFocus = input.vUV - vec2f(0.5, 0.5);
    let radius = length(dFocus) * 2.0;
    let streak = uniforms.speedStreak * smoothstep(0.34, 1.05, radius);
    if (streak > 0.002) {
        var acc = c;
        for (var i = 1; i <= 6; i++) {
            let t = f32(i) / 6.0 * streak * 0.026;
            // textureSampleLevel, not textureSample: this loop sits under a
            // non-uniform branch, where implicit derivatives are undefined.
            acc += textureSampleLevel(
                textureSampler, textureSamplerSampler, input.vUV - dFocus * t, 0.0
            ).rgb;
        }
        c = mix(c, acc / 7.0, 0.88);
    }

    // Light shafts, in scene radiance so the tone curve rolls them off with
    // everything else. Added rather than blended: a shaft is light arriving at
    // the lens along a path, not a surface that replaces what is behind it.
    if (uniforms.shaftAmount > 0.0001) {
        c += textureSampleLevel(shaftsTex, shaftsTexSampler, input.vUV, 0.0).rgb
           * uniforms.shaftAmount;
    }

    c *= uniforms.exposure;

    // Bloom. Both levels are already in exposed units, the prefilter applied the
    // same exposure before thresholding, which is what lets the knee sit at a
    // fixed 1.0 instead of chasing the exposure slider.
    if (uniforms.bloomAmount > 0.0001) {
        let near = textureSampleLevel(bloomNear, bloomNearSampler, input.vUV, 0.0).rgb;
        let far = textureSampleLevel(bloomFar, bloomFarSampler, input.vUV, 0.0).rgb;
        // Near and far split close to even. The tight level makes spice read
        // as a glowing object with its own halo, and the wide level reads as
        // glare hanging in dusty air around the sun and the horizon.
        c += (near * 0.45 + far * 0.55) * uniforms.bloomAmount;
    }

    // Blown sand dust, added in exposed linear so its brightness is stated
    // relative to middle grey rather than to whatever the scene happens to be
    // sitting at. Warm and a touch dimmer than the old snow strands, since
    // dust absorbs where snow scattered.
    if (streak > 0.002) {
        let s = streakStrands(dFocus, radius, uniforms.time);
        c += vec3f(1.05, 0.88, 0.66) * s * streak * 0.14;
    }

    // Warm white balance, applied to the whole frame in exposed linear so
    // scene, shafts, bloom and dust all grade together. Red up, blue down,
    // green held as the anchor. At warmGrade 0 this is exactly neutral.
    if (uniforms.warmGrade > 0.001) {
        c *= mix(vec3f(1.0), vec3f(1.06, 1.0, 0.90), uniforms.warmGrade);
    }

    // Contrast about middle grey, applied in linear before the curve so it
    // pushes into the tonemapper's shoulder rather than clipping after it.
    if (abs(uniforms.contrast - 1.0) > 0.001) {
        c = 0.18 * pow(max(c / 0.18, vec3f(1e-5)), vec3f(uniforms.contrast));
    }

    // Every branch below returns *display-linear*, ready for one sRGB encode.
    var mapped: vec3f;
    if (uniforms.mode < 0.5) {
        // AgX's contrast polynomial already emits display-encoded values, so it
        // needs its EOTF (the 2.2 power) applied before the shared sRGB encode
        // at the bottom. Skipping that double-encodes the image: everything
        // lifts toward mid grey and the whole frame goes flat and milky,
        // which on bright sand is indistinguishable from "the shader is wrong".
        var v = agx(c);
        // A little more saturation back than the snow grade used. Sand and
        // spice chroma carry the desert read, and AgX takes more of it away
        // in the highlights than this scene can spare.
        v = agxLook(v, 1.18);
        mapped = pow(max(AGX_OUT * v, vec3f(0.0)), vec3f(2.2));
    } else if (uniforms.mode < 1.5) {
        // The Narkowicz fit is already display-linear.
        mapped = acesFitted(c);
    } else {
        mapped = clamp(c, vec3f(0.0), vec3f(1.0));
    }

    // Split tone, in display-linear after the curve. Shadows lean toward warm
    // umber and highlights toward pale gold, both multiplicative so true
    // black stays black and the grade never lifts the frame into milk.
    if (uniforms.warmGrade > 0.001) {
        let l = dot(mapped, vec3f(0.2126, 0.7152, 0.0722));
        let shadowW = (1.0 - l) * (1.0 - l);
        let highW = l * l;
        mapped *= mix(vec3f(1.0), vec3f(1.05, 0.99, 0.90),
                      shadowW * uniforms.warmGrade);
        mapped *= mix(vec3f(1.0), vec3f(1.03, 1.0, 0.94),
                      highW * uniforms.warmGrade);
    }

    // Vignette with warm corners. A neutral grey corner on a bright desert
    // frame reads as dirt on the lens, so the falloff darkens blue hardest
    // and red least, like heat haze closing in. Speed deepens it a little,
    // which sells the tunnel feel while riding flat out. The centre half of
    // the frame stays untouched so the worm and the route ahead stay clean.
    let vigAmt = uniforms.vignette + uniforms.speedStreak * 0.12;
    if (vigAmt > 0.001) {
        let d = length(input.vUV - vec2f(0.5)) * 1.414;
        let corner = smoothstep(0.45, 1.25, d);
        mapped *= mix(vec3f(1.0), vec3f(0.62, 0.47, 0.38), corner * vigAmt);
    }

    var outCol = linearToSrgb(mapped);

    // Grain, added after the encode. Weighted by luminance the film way:
    // strongest in shadows and mids, gentle in highlights, so bright sand and
    // sky stay clean while the worm shadow and trench walls get texture.
    // Slightly warm, matching the grade. It also dithers the sky gradient,
    // which is where banding would show first on a desert frame.
    if (uniforms.grainAmount > 0.0001) {
        let n = fract(sin(dot(input.vUV * vec2f(1920.0, 1080.0)
                + vec2f(uniforms.time * 91.7, uniforms.time * 43.3),
                vec2f(12.9898, 78.233))) * 43758.5453);
        let gl = dot(outCol, vec3f(0.2126, 0.7152, 0.0722));
        let weight = mix(1.15, 0.35, smoothstep(0.15, 0.85, gl));
        outCol += vec3f(1.0, 0.94, 0.86) * (n - 0.5)
                * uniforms.grainAmount * weight;
    }

    fragmentOutputs.color = vec4f(outCol, 1.0);
}
