// -----------------------------------------------------------------------------
// The sand trench wake: shading.
//
// This is sand that has just left the ground, and it reads as a different
// material from the dune it came out of. Freshly thrown sand is looser and
// rougher than the packed surface, darker where the body compressed it at the
// trench floor, paler and drier at the crest. A crest edge held up against
// the sun still transmits a little warm light, the way a dune lip glows.
//
// So albedo and the subsurface term both run off the section parameter:
// dark, thick and opaque at the base, pale and thin at the crest. That
// gradient is most of what separates a trench wall from a sand ribbon.
//
// Everything else, the cascades, the SH ambient, the grain glints, the aerial
// perspective, is the same code the terrain runs, out of the same includes.
// The wake has to sit in the frame as part of the same world.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>
#include<snowWake>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vQ: f32;
varying vAlong: f32;
varying vAge: f32;
varying vAmp: f32;
varying vCurl: f32;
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
uniform sssStrength: f32;
uniform glintIntensity: f32;
uniform glintGrazing: f32;
uniform wakeTime: f32;
/// Per-term diagnostic. See the switch at the bottom; `SNOWFLOW.wake.debug`.
uniform wakeDebug: f32;

uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let q = input.vQ;

    if (wakeEroded(input.vAlong, q, input.vAge, uniforms.wakeTime)) { discard; }

    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // The wake is an open sheet, so both faces are visible and winding says
    // nothing useful. Turning the normal toward the eye keeps the inside face
    // lit. The alternative is a black inner wall.
    let Ng = normalize(input.vNormal);
    let facing = select(-1.0, 1.0, dot(Ng, V) >= 0.0);
    var N = Ng * facing;
    let geoN = N;

    // `Ng` is built by the sweep pointing to the *concave* side, so this is
    // true exactly when the eye looks at the inside face. That is the one
    // thing the shading needs to know that the normal alone cannot say: the
    // inside of a trench wall sits in its own shade, warm and dark, or the
    // whole wall reads as a cut-out lit from nowhere.
    let inside = facing > 0.0;

    // Broken sand grain. Cheap, and without it the wall is the one surface in
    // frame with no detail on it, instantly legible next to dunes carrying
    // three scales of it.
    let ddxW = dpdx(world);
    let ddyW = dpdy(world);
    let footprint = max(length(vec2f(length(ddxW.xz), length(ddyW.xz))), 1e-4);
    // Two oblique projections of the world position rather than the XZ plane.
    // The wall face is close to vertical over most of its height, so a planar
    // XZ lookup barely moves across it and the grain comes out as horizontal
    // banding, the one pattern that reads as a rendering error rather than as
    // sand. Slicing 2D noise along two non-axis-aligned directions gives a
    // field that varies at the same rate whichever way the surface faces, for
    // the cost of two dot products.
    let gp = vec2f(
        dot(world, vec3f(0.91, 0.23, -0.35)),
        dot(world, vec3f(0.28, 0.84, 0.46))
    );
    // Two scales, each faded out by pixel footprint, mirroring what the
    // terrain material does over three. One scale alone gives the wall a
    // single characteristic grain size, which is how it reads as a different
    // substance from the dune it was thrown out of.
    let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(N.y) > 0.99);
    let T = normalize(cross(up, N));
    let B = cross(N, T);

    let fineFade = 1.0 - smoothstep(0.012, 0.09, footprint);
    if (fineFade > 0.002) {
        let g = noised(gp * 26.0);
        N = normalize(N + (T * g.y + B * g.z) * 0.15 * fineFade);
    }
    let coarseFade = 1.0 - smoothstep(0.09, 0.55, footprint);
    if (coarseFade > 0.002) {
        let g = noised(gp * 5.5);
        N = normalize(N + (T * g.y + B * g.z) * 0.14 * coarseFade);
    }

    // ------------------------------------------------------------- material
    // Freshly displaced sand. Dark and compressed at the trench floor, pale
    // and dry at the crest, with a breath of spice orange low on the wall
    // where the body churned the trench. Age pales it a little as it dries.
    let baseSand = vec3f(0.50, 0.34, 0.19);
    let crestSand = vec3f(0.80, 0.62, 0.38);
    var albedo = mix(baseSand, crestSand, smoothstep(0.05, 0.95, q));
    albedo = mix(albedo, albedo * vec3f(1.10, 0.92, 0.78), (1.0 - smoothstep(0.0, 0.45, q)) * 0.35);
    albedo *= 1.0 + input.vAge * 0.06;
    let roughness = 0.94;
    let f0 = vec3f(0.030);

    // Thick at the base, thinner at the crest. A sand wall is metres of mass,
    // so even the crest stays fairly opaque and the warm transmission only
    // rims the edge against the sun.
    let thickness = mix(0.98, 0.62, smoothstep(0.15, 0.95, q));

    // ------------------------------------------------------------- lighting
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, geoN, input.vViewDist, noiseRot);

    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // ---- occlusion ---------------------------------------------------------
    // Analytic, because the shadow map cannot supply it. The wake is a
    // zero-thickness sheet, so a point on it sits at exactly the depth its
    // own caster wrote and can never self-occlude. The crest's cast shadow
    // lands away from the face beneath it. Every bit of the "inside face is
    // dark" read has to come from here.
    //
    //   base      the foot of the wall stands in the trench it came out of
    //   barrel    the concave side is enclosed by the crest above it, and the
    //             harder the lean the less sky it sees
    // Only the inside face, and nothing else. Open faces stay at full
    // brightness so the wall matches the dune it was thrown out of.
    let barrel = select(0.0, smoothstep(0.05, 0.75, q) * (0.45 + 0.55 * input.vCurl), inside);
    let occ = mix(1.0, 0.38, barrel);

    let diff = wrapDiffuse(NdotL, 0.30);
    let directTerm = albedo * INV_PI * sun * diff * shadow;
    var color = directTerm;

    // Warm transmission through the crest edge, coupled hard to the shadow
    // term. A wall standing in its own shadow has no lit neighbour feeding it
    // scattered light. Strength runs under the terrain's: metres of sand pass
    // far less light than a dune lip.
    let sss = snowSubsurface(N, L, V, sun, thickness, uniforms.sssStrength * 0.22, 1.5);
    let sssTerm = sss * albedo * mix(0.18, 1.0, shadow);
    color += sssTerm;

    var specTerm = vec3f(0.0);
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), roughness);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, roughness);
        let F = fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), f0);
        specTerm = sun * D * Vis * F * NdotL * shadow;
    }
    color += specTerm;

    // Ambient, plus the warm bounce off the bright sand underneath it.
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
                * uniforms.ambientIntensity * 0.30 * clamp(-N.y * 0.5 + 0.5, 0.0, 1.0) * albedo;
    let ambientTerm = albedo * INV_PI * irradiance;
    color += ambientTerm;

    let R = reflect(-V, N);
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), sqrt(roughness) * 6.0).rgb;
    let skyTerm = skyRefl * fresnelSchlickRough(NdotV, f0, roughness) * uniforms.ambientIntensity;
    color += skyTerm;

    // Ability light, above the occlusion so the barrel darkens it along with
    // everything else. A glow cast into the trench should light the inside
    // face, with no shine through the wall of it.
    if (uniforms.spellLightCount > 0.5) {
        color += spellLighting(
            world, N, V, albedo, thickness,
            uniforms.sssStrength * 0.22, 1.5,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    // ---- occlusion, applied last and to everything ------------------------
    //
    // It scales the *finished radiance*, so the warm sun and the sky ambient
    // darken together and the hue holds. Where it darkens, it warms in
    // proportion: light reaching into a fold of sand has bounced off sand to
    // get there, and sand bounce comes back amber. Tying the tint to the
    // darkening keeps the two in step.
    let caveTint = mix(vec3f(1.0), vec3f(1.05, 0.82, 0.62), (1.0 - occ) * 0.95);
    color *= occ * caveTint;

    if (uniforms.glintIntensity > 0.001) {
        let g = snowGlints(
            world.xz, N, V, L, footprint,
            uniforms.glintIntensity, uniforms.glintGrazing
        );
        color += sun * g * shadow * 0.35;
    }

    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // ------------------------------------------------------------------ debug
    //
    // Per-term, because "the wall is the wrong colour" is a question staring
    // at the composite cannot answer. Each mode returns one term in the same
    // radiance units the beauty pass works in, so the tonemapper shows them
    // at the exposure they actually contribute at.
    //
    //   1 direct  2 subsurface  3 ambient  4 sky spec  5 sun spec
    //   6 occlusion (grey)      7 shadow (grey)        8 |N.L| (grey)
    let dbg = uniforms.wakeDebug;
    if (dbg > 0.5) {
        if (dbg < 1.5) { color = directTerm; }
        else if (dbg < 2.5) { color = sssTerm; }
        else if (dbg < 3.5) { color = ambientTerm; }
        else if (dbg < 4.5) { color = skyTerm; }
        else if (dbg < 5.5) { color = specTerm; }
        else if (dbg < 6.5) { color = vec3f(occ * 12.0); }
        else if (dbg < 7.5) { color = vec3f(shadow * 12.0); }
        else if (dbg < 8.5) { color = vec3f(max(NdotL, 0.0) * 12.0); }
        // Unscaled, to line up with the terrain material's own `ndotl` view.
        // Comparing the two surfaces takes one screen at one scale.
        else if (dbg < 9.5) { color = vec3f(max(NdotL, 0.0)); }
        // 10: which side of the sheet the eye is on. Red = inside face,
        // green = the open outer face. The two walls are mirror images, so
        // this is the view that says whether they agree.
        else { color = select(vec3f(0.0, 9.0, 0.0), vec3f(9.0, 0.0, 0.0), inside); }
    }

    fragmentOutputs.color = vec4f(color, 1.0);
}
