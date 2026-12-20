// -----------------------------------------------------------------------------
// Volumetric light shafts.
//
// At a thirteen-degree sun these earn their cost: every dune crest in the frame
// is a horizon-line occluder with the sun sitting just above it, which is the
// geometry that produces shafts. The same effect at a midday sun would be
// invisible, and this is written so that it simply switches itself off there —
// the weight falls with the sun's screen distance and vanishes once the sun
// leaves the frustum.
//
// Occlusion comes from the depth prepass rather than a separate occlusion render:
// a pixel where the prepass wrote nothing is sky, and sky is where the beam gets
// through. That makes this a radial integral of sky visibility, and it costs one
// texture fetch per step with no extra geometry pass behind it.
//
// Runs at quarter resolution. Shafts are the lowest-frequency thing in the frame
// by an order of magnitude, and the composite reads this back bilinearly.
// -----------------------------------------------------------------------------

#include<snowPostCommon>

varying vUV: vec2f;

var textureSampler: texture_2d<f32>;
var textureSamplerSampler: sampler;
var depthTex: texture_2d<f32>;
var depthTexSampler: sampler;

/// Where the sun projects on screen, in the same UV space as everything else.
uniform sunUV: vec2f;
/// 1 when the sun is in front of the camera, 0 behind. No smoothing — the radial
/// weight has already faded to nothing long before the sun reaches the frustum
/// edge, so there is nothing to pop.
uniform sunOnScreen: f32;
uniform sunColor: vec3f;
uniform enabled: f32;
uniform strength: f32;
/// Aspect ratio, so the angular falloff is round on screen rather than elliptical.
uniform aspect: f32;

const STEPS: i32 = 24;
/// How far along the ray to the sun the march reaches. Short of 1.0 on purpose:
/// the shaft should read as light spilling *past* a crest, not as a star filter.
const REACH: f32 = 0.82;
/// Per-step attenuation. Sets how far a shaft runs before it dies out.
const DECAY: f32 = 0.955;

/// Sky visibility integrated along the ray toward the sun.
/// Returns vec2f(tight beam, broad dust wash) from the same depth taps:
/// the tight term decays fast and keeps crest edges readable, the broad
/// term decays slowly and fills the air between beams with lit dust.
fn marchShaft(uv: vec2f, pix: vec2f, radial: vec2f) -> vec2f {
    let delta = (uniforms.sunUV - uv) * (REACH / f32(STEPS));

    // Dither the start, or twenty-four steps quantise into visible rings
    // around the sun. The temporal resolve has already run by this point,
    // so the noise has to be broken up spatially rather than accumulated
    // away, hence a fixed hash rather than a per-frame one.
    var p = uv + delta * ignPost(pix);

    var illum = 1.0;
    var illumBroad = 1.0;
    var acc = 0.0;
    var accBroad = 0.0;
    for (var i = 0; i < STEPS; i++) {
        let z = textureSampleLevel(depthTex, depthTexSampler, p, 0.0).r;
        let open = select(0.0, 1.0, isBackground(z));
        acc += open * illum;
        accBroad += open * illumBroad;
        illum *= DECAY;
        illumBroad *= 0.985;
        p += delta;
    }
    acc /= f32(STEPS);
    accBroad /= f32(STEPS);

    // Squared, so a beam that is half occluded reads as clearly dimmer
    // than one that is not. Linear accumulation makes every crest emit
    // the same haze and the shafts lose their shape. The broad wash uses
    // a gentler power so dust stays present between beams.
    let tight = acc * acc * radial.x;
    let broad = pow(accBroad, 1.5) * radial.y * 0.26;
    return vec2f(tight, broad) * uniforms.strength;
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV;

    // Angular weight. Shafts belong near the sun; letting them reach the far
    // corner turns the whole frame into a radial blur, which is the failure mode
    // that makes this effect look cheap.
    let d = (uv - uniforms.sunUV) * vec2f(uniforms.aspect, 1.0);
    let dist = length(d);
    // Tight beams stay near the sun. The dust wash reaches further across
    // the frame at low strength, the way lit air fills the whole view
    // toward a low sun.
    let radial = vec2f(
        1.0 - smoothstep(0.03, 0.68, dist),
        1.0 - smoothstep(0.05, 0.95, dist)
    );

    var v = vec2f(0.0);
    if (uniforms.enabled > 0.5 && uniforms.sunOnScreen > 0.5
        && radial.y > 0.001) {
        v = marchShaft(uv, input.position.xy, radial);
    }

    // Colour split by layer: beams carry pale gold, the dust wash sits
    // deeper amber. Both scale off the sun radiance the post chain passes
    // in, so shafts track sun elevation with no extra uniforms.
    let beamCol = uniforms.sunColor * vec3f(1.0, 0.94, 0.86);
    let dustCol = uniforms.sunColor * vec3f(1.0, 0.72, 0.44);
    fragmentOutputs.color = vec4f(beamCol * v.x + dustCol * v.y, 1.0);
}
