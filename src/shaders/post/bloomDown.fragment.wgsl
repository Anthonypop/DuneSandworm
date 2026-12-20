// Bloom downsample, with an optional bright-pass on the first level.
//
// The thirteen-tap kernel is the one from Jimenez' Call of Duty presentation: a
// centre box plus four corner boxes, which behaves like a proper low-pass at a
// 2x reduction and does not fall apart at 4x the way a naive bilinear chain does.
//
// The Karis average on the prefilter level earns its keep on this content. The
// sand material emits discrete grain sparkle, single pixels at many times the
// surrounding radiance. A plain mean of a 2x2 group lets one such pixel
// dominate the whole group, and the bloom flickers as the sparkle field turns
// over. Weighting each group by 1/(1+luma) before averaging keeps the energy
// and drops the flicker. It also helps spice: a dim saturated marker group
// outweighs the bright sand groups around it, so its colour ratios survive
// the downsample well enough for the spice gate below to find them.
//
// The prefilter also applies exposure before thresholding, so the knee curve
// lives in exposed units and means the same thing at any exposure slider
// value. The composite adds bloom after exposure and relies on this.
//
// Spice gets a much lower effective threshold, keyed on colour ratios.
// Spice emissive in the game sits at radiance 1.0, colour (1.0, 0.42, 0.05),
// which exposes to a red channel near 0.15 at the default exposure. Lit sand
// exposes far brighter, near 0.6 in red, so brightness alone can never pick
// spice out of a dune face. The ratios can. Emissive spice carries almost no
// blue (blue over red near 0.05) and green over red near 0.42. Lit sand sits
// near 0.32 and 0.75. Spice-tinted trench sand sits between, near 0.14 and
// 0.48, and the gate keeps it mostly out, so the trench reads as tinted sand
// with a faint glow while true spice markers halo properly.

#include<snowPostCommon>

varying vUV: vec2f;

/// The source. On the prefilter level this is the resolved scene, bound
/// explicitly; on later levels it is the previous bloom level.
var sourceTex: texture_2d<f32>;
var sourceTexSampler: sampler;

/// One texel of the *source*, in UV.
uniform srcTexel: vec2f;
/// 1 on the first level: threshold and Karis-average. 0 on the rest.
uniform prefilter: f32;
/// Knee curve: (threshold, threshold - knee, 2*knee, 0.25/knee), in exposed
/// units. The prefilter multiplies scene radiance by `exposure` first.
uniform curve: vec4f;
/// Scene exposure, matching the composite. Only the prefilter level uses it.
uniform exposure: f32;

fn tap(uv: vec2f) -> vec3f {
    return textureSampleLevel(sourceTex, sourceTexSampler, uv, 0.0).rgb;
}

/// How spice-like a colour is, 0..1, from channel ratios alone. Blue over
/// red does the heavy lifting: emissive spice near 0.05, spice patches near
/// 0.07, the beacon column near 0.10 before alpha blending dilutes it,
/// spice-tinted trench sand near 0.14, lit sand near 0.32. Green over red
/// backs it up: spice near 0.42, lit sand near 0.75. The sun disc and warm
/// horizon haze stay outside the gate and bloom on brightness alone.
fn spiceWeight(c: vec3f) -> f32 {
    let r = max(c.r, 1e-4);
    let gateB = 1.0 - smoothstep(0.06, 0.15, c.b / r);
    let gateG = 1.0 - smoothstep(0.55, 0.75, c.g / r);
    return gateB * gateG;
}

/// Soft-knee threshold. A hard cut puts a visible contour through any smooth
/// gradient that crosses it, and on dune faces almost every gradient does.
/// Spice colours scale the whole knee down to 0.12 of the highlight
/// threshold and gain energy on the way out, which is what lets a marker at
/// exposed red 0.15 halo while a dune face at exposed red 0.6 stays clean.
/// The gain is sized for the current emissive radiance of 1.0. If spice
/// emissive ever rises several times, drop the gain toward 1.6 in the same
/// change or the halo will blow out.
fn brightPass(c: vec3f, curve: vec4f) -> vec3f {
    let br = max(c.r, max(c.g, c.b));
    let spice = spiceWeight(c);
    let scale = mix(1.0, 0.12, spice);
    let rq = clamp(br - curve.y * scale, 0.0, curve.z * scale);
    let soft = rq * rq * curve.w / scale;
    let passAmt = max(soft, br - curve.x * scale) / max(br, 1e-5);
    return c * passAmt * mix(1.0, 3.2, spice);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV;
    let t = uniforms.srcTexel;

    // Inner 2x2 box (weight 0.5 total) ...
    let a = tap(uv + vec2f(-t.x, -t.y));
    let b = tap(uv + vec2f( t.x, -t.y));
    let c = tap(uv + vec2f(-t.x,  t.y));
    let d = tap(uv + vec2f( t.x,  t.y));

    // ... and the four overlapping outer boxes (weight 0.125 each).
    let e = tap(uv + vec2f(-2.0 * t.x, -2.0 * t.y));
    let f = tap(uv + vec2f( 0.0,       -2.0 * t.y));
    let g = tap(uv + vec2f( 2.0 * t.x, -2.0 * t.y));
    let h = tap(uv + vec2f(-2.0 * t.x,  0.0));
    let i = tap(uv);
    let j = tap(uv + vec2f( 2.0 * t.x,  0.0));
    let k = tap(uv + vec2f(-2.0 * t.x,  2.0 * t.y));
    let l = tap(uv + vec2f( 0.0,        2.0 * t.y));
    let m = tap(uv + vec2f( 2.0 * t.x,  2.0 * t.y));

    var g0 = (a + b + c + d) * 0.25;
    var g1 = (e + f + h + i) * 0.25;
    var g2 = (f + g + i + j) * 0.25;
    var g3 = (h + i + k + l) * 0.25;
    var g4 = (i + j + l + m) * 0.25;

    var outCol: vec3f;
    if (uniforms.prefilter > 0.5) {
        // Weight the five groups by their own luminance before combining, then
        // threshold once. See the note above.
        let w0 = 1.0 / (1.0 + lumaPost(g0));
        let w1 = 1.0 / (1.0 + lumaPost(g1));
        let w2 = 1.0 / (1.0 + lumaPost(g2));
        let w3 = 1.0 / (1.0 + lumaPost(g3));
        let w4 = 1.0 / (1.0 + lumaPost(g4));
        let wsum = w0 * 0.5 + (w1 + w2 + w3 + w4) * 0.125;
        outCol = (g0 * w0 * 0.5 + (g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) * 0.125)
               / max(wsum, 1e-5);
        // Into exposed units before the knee, matching the composite, which
        // adds bloom after exposure. Karis weighting above stays in scene
        // units, where its flicker behaviour was tuned.
        outCol = brightPass(outCol * uniforms.exposure, uniforms.curve);
    } else {
        outCol = g0 * 0.5 + (g1 + g2 + g3 + g4) * 0.125;
    }

    fragmentOutputs.color = vec4f(outCol, 1.0);
}
