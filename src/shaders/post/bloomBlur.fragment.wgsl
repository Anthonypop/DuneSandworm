// Five by five binomial blur, at the bottom of the bloom chain.
//
// Widens the coarsest level into the broad halo that reads as atmosphere
// around the sun and a soft dust glow around spice. The round 1 tent kernel
// reached one step each way, and the composite upsamples this level sixteen
// times, so the tent facets showed through as a faint diamond around bright
// sources. The binomial weights (1, 4, 6, 4, 1) reach two steps each way and
// fall off smoothly, which hides the upsample and spreads the same total
// energy over a wider, softer halo. Twenty five taps sounds heavy and is
// not: this pass runs at a sixteenth of full resolution in each axis, so the
// whole kernel costs about a tenth of one full-resolution tap per pixel.

varying vUV: vec2f;

var textureSampler: texture_2d<f32>;
var textureSamplerSampler: sampler;

/// One texel of the source, in UV, times the desired spread.
uniform srcTexel: vec2f;

fn tap(uv: vec2f) -> vec3f {
    return textureSampleLevel(textureSampler, textureSamplerSampler, uv, 0.0).rgb;
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV;
    let t = uniforms.srcTexel;
    var bw = array<f32, 5>(1.0, 4.0, 6.0, 4.0, 1.0);

    var c = vec3f(0.0);
    for (var j = -2; j <= 2; j++) {
        for (var i = -2; i <= 2; i++) {
            let w = bw[i + 2] * bw[j + 2];
            c += tap(uv + vec2f(f32(i) * t.x, f32(j) * t.y)) * w;
        }
    }

    // Weights sum to 256, so total bloom energy is preserved and only the
    // shape of the halo changes.
    fragmentOutputs.color = vec4f(c * (1.0 / 256.0), 1.0);
}
