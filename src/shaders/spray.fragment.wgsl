// -----------------------------------------------------------------------------
// Sand spray.
//
// Airborne sand is a cloud of warm mineral grains. Three things make it read
// as sand in desert sun:
//
//   warm albedo       Dust is pale tan, coarse grains run deeper and redder,
//                     and a rare fleck carries spice orange. A blue or white
//                     puff reads as smoke or snow at once, so every term
//                     here stays on the warm side.
//   forward scatter   Looking toward the sun through the plume, the dust
//                     glows amber. Looking down-sun it sits darker than the
//                     lit dune behind it. That swing is what separates a
//                     sunlit dust curtain from grey haze.
//   shadowing         Spray thrown inside the worm shadow must go dark, or
//                     every burst looks self-illuminated. It reads the same
//                     cascades everything else does.
//
// The billboard is shaded as a sphere: the normal is reconstructed from the
// quad's own coordinates, so a puff has a lit side and a dark side instead of
// being a flat disc.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vCorner: vec2f;
varying vState: vec4f;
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
uniform camRight: vec3f;
uniform camUp: vec3f;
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

uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let r2 = dot(input.vCorner, input.vCorner);
    if (r2 > 1.0) { discard; }

    let state = input.vState;
    let kind = state.z;

    // Break the disc's edge. A perfectly circular puff is the tell that gives
    // billboards away; a hashed radial wobble costs one noise fetch. Dust
    // wobbles more than grains, since a hanging dust puff has no hard rim.
    let ang = atan2(input.vCorner.y, input.vCorner.x);
    let wobAmp = mix(0.42, 0.24, kind);
    let wob = 1.0 + wobAmp * noise2(vec2f(cos(ang), sin(ang)) * 2.4 + state.y * 37.0);
    let r = sqrt(r2) / wob;
    if (r > 1.0) { discard; }

    // Soft-edged for dust, harder for a coarse grain of thrown sand.
    let edge = mix(
        pow(clamp(1.0 - r * r, 0.0, 1.0), 1.35),
        smoothstep(1.0, 0.55, r),
        kind
    );
    // Denser than the old snow spray. Sand dust is opaque stuff, and the
    // plume behind the worm should read as a solid curtain of grains with
    // light coming through it. Density still builds from overlap, so one
    // puff alone stays translucent.
    var alpha = state.w * edge * mix(0.42, 0.62, kind);
    if (alpha < 0.004) { discard; }

    // Spherical normal from the billboard's own coordinates.
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let nz = sqrt(max(0.0, 1.0 - r2));
    let N = normalize(
        uniforms.camRight * input.vCorner.x + uniforms.camUp * input.vCorner.y + V * nz
    );

    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, N, input.vViewDist, noiseRot);

    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // Warm tan albedo, linear space. Fine dust is pale and sun bleached.
    // Coarse grains run deeper, toward wet sand and rust. A per-particle
    // seed jitter breaks up the flatness, and a rare seed lands on spice
    // orange so the plume carries the odd glowing fleck.
    let dustAlbedo = vec3f(0.72, 0.53, 0.32);
    let grainAlbedo = vec3f(0.60, 0.40, 0.21);
    var albedo = mix(dustAlbedo, grainAlbedo, kind);
    let jitter = 0.88 + 0.24 * fract(state.y * 7.13);
    albedo *= jitter;
    let spiceFleck = step(0.94, fract(state.y * 13.71));
    albedo = mix(albedo, vec3f(0.82, 0.36, 0.09), spiceFleck * 0.65);

    // Sand grains scatter with less wrap than snow crystals, so the lit
    // side and the shade side separate more clearly.
    let diff = wrapDiffuse(dot(N, L), 0.45);
    var color = albedo * INV_PI * sun * diff * shadow;

    // Forward scatter through the plume. `mu` is 1 looking straight into
    // the sun. Dust glows amber against the light. Grains are mostly
    // opaque, so they take far less of this term. The coefficient stays
    // small because a phase function is normalised over the sphere, and
    // using it as a direct multiplier on radiance overstates the peak.
    let mu = dot(-V, L);
    let fwd = phaseMie(mu, 0.45) * 0.70;
    let fwdTint = vec3f(1.15, 0.80, 0.48);
    color += sun * albedo * fwdTint * fwd * mix(0.25, 1.0, shadow)
        * (1.0 - kind * 0.65);

    // Sky fill, warmed. Desert air and the dunes below bounce warm light
    // into the shade side, so the ambient term carries a tan tint plus a
    // ground bounce that grows toward the underside of the puff.
    let skyFill = shIrradiance(N, uniforms.shR) * vec3f(1.06, 0.92, 0.74);
    let groundBounce = vec3f(0.42, 0.28, 0.14)
        * (0.5 - 0.5 * N.y) * 0.35;
    color += albedo * INV_PI * (skyFill + groundBounce)
        * uniforms.ambientIntensity;

    // Grain sparkle. Coarse sand catches the sun on single crystal faces,
    // so a tight noise threshold adds small warm glints on grains in
    // direct sun. Dust stays matte.
    let glintNoise = noise2(input.vCorner * 5.0 + state.y * 91.0);
    let glint = smoothstep(0.72, 0.98, glintNoise) * kind * shadow;
    color += sun * vec3f(1.0, 0.82, 0.55) * glint * 0.35;

    // Ability light. Airborne sand inside a spice ability picks up the
    // emitter colour, which is what makes a bloom fallout curtain read as
    // lit from within.
    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingParticle(
            world, N, albedo,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    fragmentOutputs.color = vec4f(color, alpha);
}
