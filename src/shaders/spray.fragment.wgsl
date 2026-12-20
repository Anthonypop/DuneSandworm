// -----------------------------------------------------------------------------
// Sand spray.
//
// Airborne sand is a cloud of warm mineral grains. Four things make it read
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
//   transmission      Sunlight passes through the thin edge of each puff
//                     and dies in the thick core. The rim of the curtain
//                     lights up silver-amber against the sun while the
//                     middle stays dense and shaded. That contrast gives
//                     the plume volume instead of a flat wash.
//   shadowing         Spray thrown inside the worm shadow must go dark, or
//                     every burst looks self-illuminated. It reads the same
//                     cascades everything else does.
//
// Kind 2 is the ambient mote, a tiny speck drifting near the camera. Motes
// take a short path: forward scatter and a faint warm fill, with the shadow
// cascades and aerial perspective skipped. A speck a few centimetres wide
// earns neither, and the saving keeps hundreds of motes nearly free.
//
// The billboard is shaded as a sphere: the normal is reconstructed from the
// quad's own coordinates, so a puff has a lit side and a dark side instead of
// being a flat disc. Fragment cost stays small: two noise fetches, one phase
// function, and multiply chains where a pow would do.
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
uniform glintIntensity: f32;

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
    let grain01 = clamp(kind, 0.0, 1.0);
    let dust01 = 1.0 - grain01;
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let sun = uniforms.sunRadiance;

    // `mu` is 1 looking straight into the sun. Every backlit term below
    // keys off it, so the whole curtain swings together as the rider
    // turns toward and away from the light.
    let mu = dot(-V, L);
    let muPos = max(mu, 0.0);
    let backlit = muPos * muPos * muPos;

    // ---- ambient motes: short path -------------------------------------
    if (kind > 1.5) {
        let r = sqrt(r2);
        let edge = 1.0 - smoothstep(0.15, 1.0, r);
        // Motes earn their keep against the sun and all but vanish
        // down-sun, where a bright speck would read as dirt on the lens.
        let fwd = phaseMie(mu, 0.6);
        let twinkle = 0.8 + 0.2 * sin(state.x * 53.0 + state.y * 61.0);
        let nearFade = smoothstep(0.5, 2.4, input.vViewDist);
        let farFade = 1.0 - smoothstep(24.0, 34.0, input.vViewDist);
        let alpha = state.w * edge * nearFade * farFade
            * (0.04 + 0.55 * backlit) * twinkle;
        if (alpha < 0.003) { discard; }
        let glow = sun * vec3f(1.18, 0.82, 0.50) * (0.10 + 1.9 * fwd);
        let fill = vec3f(0.30, 0.21, 0.12) * uniforms.ambientIntensity;
        fragmentOutputs.color = vec4f((glow + fill) * twinkle, alpha);
        return fragmentOutputs;
    }

    // Break the disc's edge. A perfectly circular puff is the tell that gives
    // billboards away; a hashed radial wobble costs one noise fetch. Dust
    // wobbles more than grains, since a hanging dust puff has no hard rim.
    let ang = atan2(input.vCorner.y, input.vCorner.x);
    let wobAmp = mix(0.42, 0.24, grain01);
    let wob = 1.0 + wobAmp * noise2(vec2f(cos(ang), sin(ang)) * 2.4 + state.y * 37.0);
    let r = sqrt(r2) / wob;
    if (r > 1.0) { discard; }

    // Soft-edged for dust, harder for a coarse grain of thrown sand.
    let edge = mix(
        pow(clamp(1.0 - r * r, 0.0, 1.0), 1.35),
        1.0 - smoothstep(0.55, 1.0, r),
        grain01
    );
    // Denser than the old snow spray. Sand dust is opaque stuff, and the
    // plume behind the worm should read as a solid curtain of grains with
    // light coming through it. Density still builds from overlap, so one
    // puff alone stays translucent. The near fade keeps a puff crossing
    // the camera from washing the whole frame for a beat.
    let nearFade = 0.25 + 0.75 * smoothstep(0.35, 2.0, input.vViewDist);
    var alpha = state.w * edge * mix(0.46, 0.62, grain01) * nearFade;
    if (alpha < 0.004) { discard; }

    // Spherical normal from the billboard's own coordinates.
    let nz = sqrt(max(0.0, 1.0 - r2));
    let N = normalize(
        uniforms.camRight * input.vCorner.x + uniforms.camUp * input.vCorner.y + V * nz
    );

    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, N, input.vViewDist, noiseRot);
    let shadowMix = mix(0.25, 1.0, shadow);

    const INV_PI: f32 = 0.31830988618;

    // Warm tan albedo, linear space. Fine dust is pale and sun bleached.
    // Coarse grains run deeper, toward wet sand and rust. A per-particle
    // seed jitter breaks up the flatness, and a rare seed lands on spice
    // orange so the plume carries the odd glowing fleck.
    let dustAlbedo = vec3f(0.72, 0.53, 0.32);
    let grainAlbedo = vec3f(0.60, 0.40, 0.21);
    var albedo = mix(dustAlbedo, grainAlbedo, grain01);
    let jitter = 0.88 + 0.24 * fract(state.y * 7.13);
    albedo *= jitter;
    let spiceFleck = step(0.94, fract(state.y * 13.71));
    albedo = mix(albedo, vec3f(0.82, 0.36, 0.09), spiceFleck * 0.65);

    // Core shading. The middle of a dust puff is thick enough to shade
    // itself, and the underside sits away from the sky. Both effects
    // deepen the core so the lit rim has something to stand against.
    let coreShade = 1.0 - 0.28 * dust01 * clamp(1.0 - r * r, 0.0, 1.0);
    let underShade = 0.82 + 0.18 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);

    // Sand grains scatter with less wrap than snow crystals, so the lit
    // side and the shade side separate more clearly.
    let diff = wrapDiffuse(dot(N, L), 0.45);
    var color = albedo * INV_PI * sun * diff * shadow
        * coreShade * underShade;

    // Forward scatter through the plume. Dust glows amber against the
    // light. Grains are mostly opaque, so they take far less of this
    // term. The coefficient stays small because a phase function is
    // normalised over the sphere, and using it as a direct multiplier on
    // radiance overstates the peak. Dust uses a tighter lobe than
    // grains, so the curtain flares as the sun enters the frame.
    let fwd = phaseMie(mu, mix(0.55, 0.35, grain01)) * 0.80;
    let fwdTint = vec3f(1.15, 0.80, 0.48);
    color += sun * albedo * fwdTint * fwd * shadowMix
        * (1.0 - grain01 * 0.65) * coreShade;

    // Transmission through the thin edge. Where the puff thins toward
    // its rim, sunlight comes straight through and the edge burns
    // silver-amber. The sharp backlit gate keeps the effect for views
    // toward the sun, and the shadow mix keeps a curtain inside the
    // worm shadow from glowing on its own. Spice flecks catch a share
    // of the same light and smoulder orange.
    let thin = smoothstep(0.20, 0.95, r);
    let backlitSharp = backlit * backlit * muPos;
    let transmit = thin * backlitSharp * shadowMix;
    color += sun * vec3f(1.20, 0.72, 0.34) * transmit * dust01 * 0.50;
    color += sun * vec3f(0.90, 0.35, 0.08) * spiceFleck * backlit
        * shadowMix * 0.22;

    // Sky fill, warmed. Desert air and the dunes below bounce warm light
    // into the shade side, so the ambient term carries a tan tint plus a
    // ground bounce that grows toward the underside of the puff.
    let skyFill = shIrradiance(N, uniforms.shR) * vec3f(1.06, 0.92, 0.74);
    let groundBounce = vec3f(0.42, 0.28, 0.14)
        * (0.5 - 0.5 * N.y) * 0.35;
    color += albedo * INV_PI * (skyFill + groundBounce)
        * uniforms.ambientIntensity * coreShade;

    // Lit grain facets. A coarse grain is a cluster of crystal faces, so
    // it takes a tight half-vector specular on top of the diffuse ball,
    // plus a noise-threshold glint for the odd face that catches the sun
    // dead on. Both scale with the quality glint setting, and both need
    // direct sun. Dust stays matte. The specular power runs as a
    // multiply chain, cheaper than pow at this exponent.
    let H = normalize(L + V);
    let ndh = max(dot(N, H), 0.0);
    let ndh2 = ndh * ndh;
    let ndh4 = ndh2 * ndh2;
    let ndh8 = ndh4 * ndh4;
    let ndh32 = ndh8 * ndh8 * ndh8 * ndh8;
    let glintScale = 0.15 + uniforms.glintIntensity;
    color += sun * vec3f(1.0, 0.84, 0.58) * ndh32 * grain01 * shadow
        * glintScale * 0.55;
    let glintNoise = noise2(input.vCorner * 5.0 + state.y * 91.0);
    let glint = smoothstep(0.72, 0.98, glintNoise) * grain01 * shadow
        * (0.35 + 0.65 * diff);
    color += sun * vec3f(1.0, 0.82, 0.55) * glint * glintScale * 0.60;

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
