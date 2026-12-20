// Bakes the desert atmosphere integral (warm dust, golden horizon) into an
// equirectangular LUT.
// Re-run only when the sun moves, never per frame.

#include<snowNoise>
#include<snowAtmosphere>

varying vUV: vec2f;

uniform sunDir: vec3f;
uniform sunIntensity: f32;
uniform groundBounce: vec3f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let dir = latLongToDir(input.vUV);
    var col = nishitaSky(dir, uniforms.sunDir, uniforms.sunIntensity, uniforms.groundBounce);

    // Layered dust gradient, baked so sky, SH ambient and aerial inscatter
    // share one horizon. Two exponential shelves: a thin amber sheet right
    // at eye level and a paler shelf above it, both strongest toward the
    // sun azimuth. Smooth shelves survive the 256-row LUT cleanly; fine
    // strata would alias, so the animated strata live in the sky material.
    let mu = dot(dir, uniforms.sunDir);
    let azWarm = pow(max(mu, 0.0), 2.5);
    let above = smoothstep(-0.02, 0.03, dir.y);
    let sheetLow = exp(-max(dir.y, 0.0) * 9.0) * above;
    let sheetMid = exp(-max(dir.y, 0.0) * 3.2) * above;
    col += uniforms.sunIntensity * (
          vec3f(1.0, 0.60, 0.32) * sheetLow * (0.0020 + 0.0045 * azWarm)
        + vec3f(0.98, 0.72, 0.48) * sheetMid * 0.0022 * azWarm
    );

    // The solar disc itself. Kept out of nishitaSky so the IBL projection can
    // use the same LUT without a 100,000x spike blowing out the SH fit.
    fragmentOutputs.color = vec4f(col, 1.0);
}
