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
varying vSide: f32;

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
    // Age dries and pales the wall toward loose surface sand, and pulls a
    // little saturation out as the fresh churn colour settles.
    albedo = mix(albedo, vec3f(0.78, 0.64, 0.44), input.vAge * 0.16);

    // Thrown strata. Each pass of the body lays a layer, so the face shows
    // faint banding up its height, warped by the grain field so the bands
    // wander the way real layers do. Subtle on purpose: a hint of bedding,
    // held well under the value where it reads as stripes.
    let strataWarp = noise2(gp * 1.4) * 1.6;
    let strata = sin((q * 13.0 + strataWarp) * 3.14159265);
    albedo *= 1.0 + strata * 0.035 * smoothstep(0.08, 0.45, q);

    // Avalanche streaks, sampled from the same lane field the geometry
    // carves with. Lane floors darken where sand has run and packed. Lane
    // edges catch a pale levee line, taken from the field gradient along
    // the spine with one extra sample. Contrast grows with age, since
    // lanes deepen the longer the wall stands.
    let chan = wakeChannel(input.vAlong, q, input.vSide);
    let chanEdge = wakeChannel(input.vAlong + 0.07, q, input.vSide);
    let laneMask = smoothstep(0.10, 0.70, chan);
    let laneBell = 4.0 * q * (1.0 - q);
    albedo *= 1.0 - laneMask * laneBell * (0.05 + 0.10 * input.vAge);
    let levee = clamp(abs(chanEdge - chan) * 6.0, 0.0, 1.0) * laneBell;
    albedo *= 1.0 + levee * 0.05;

    // Flowing sand inside the lanes. Fine grain scrolling down the face,
    // strongest while the wall is young and still shedding, easing as it
    // settles. One noise sample, masked hard to the lanes, so the flow
    // reads as sand running in channels. Faded by footprint with the
    // coarse grain, so distant walls stay calm.
    let flowFade = 1.0 - smoothstep(0.06, 0.40, footprint);
    var flowGlow = 0.0;
    if (flowFade > 0.002 && laneMask > 0.02) {
        let run = noise2(vec2f(
            input.vAlong * 16.0 + input.vSide * 9.0,
            q * 5.0 + uniforms.wakeTime * 1.9
        ));
        flowGlow = laneMask * laneBell * flowFade
                 * (1.0 - input.vAge * 0.65)
                 * smoothstep(0.05, 0.65, run);
    }

    // Spice flecks in the trench floor. The body churns spice up out of
    // the deep sand and it settles low on the wall, thickest at the foot,
    // thinning up the face. Sparse hash cells on the oblique grain plane,
    // roundish grains with a soft edge, faded by footprint so they hold
    // their size on screen instead of aliasing into noise. The mask feeds
    // an emissive term after occlusion, further down.
    let spiceBand = (1.0 - smoothstep(0.02, 0.42, q))
                  * mix(0.35, 1.0, select(0.0, 1.0, inside));
    let spiceFade = 1.0 - smoothstep(0.015, 0.10, footprint);
    var spiceMask = 0.0;
    if (spiceBand > 0.002 && spiceFade > 0.002) {
        let cell = gp * 34.0 + input.vSide * 13.7;
        let cellId = floor(cell);
        let pick = hash21(cellId);
        if (pick > 0.955) {
            let grainPos = fract(cell) - 0.5;
            let grain = 1.0 - smoothstep(0.10, 0.34, length(grainPos));
            // Each grain twinkles on its own phase as the sun catches it.
            let twinkle = 0.65 + 0.35 * sin(uniforms.wakeTime * 2.4 + pick * 61.0);
            spiceMask = grain * spiceBand * spiceFade * twinkle;
        }
    }
    // Flecked sand tints orange even where the glow term stays faint.
    albedo = mix(albedo, vec3f(0.85, 0.42, 0.12), spiceMask * 0.55);

    let roughness = mix(0.94, 0.88, smoothstep(0.80, 1.0, q));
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
    // Trench floor contact. The foot of the inside face stands against the
    // trench floor and the body track, so sky access dies toward the base.
    // This term grounds the wall in the trench. Without it the foot floats
    // at full brightness over dark compressed sand.
    let floorOcc = select(0.0, (1.0 - smoothstep(0.0, 0.30, q)) * 0.55, inside);
    let occ = mix(1.0, 0.38, barrel) * (1.0 - floorOcc);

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

    // Berm crest highlight. The lip is the driest, loosest sand on the
    // wall and it catches light three ways at once: a pale sunlit band
    // where the face rolls over the top, a warm fresnel rim at grazing
    // view angles, and transmitted glow when the sun sits behind the
    // crest. All three ride one crest band, so the lip reads as a bright
    // drawn line running the length of the trench, strongest fresh and
    // softening as scallops chew the edge with age.
    let crestBand = smoothstep(0.78, 0.97, q);
    let crestFresh = 1.0 - input.vAge * 0.45;
    let crestSun = crestBand * clamp(NdotL, 0.0, 1.0) * shadow;
    let crestRim = crestBand * pow(1.0 - NdotV, 3.0) * mix(0.25, 1.0, shadow);
    let crestBack = crestBand * pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 4.0)
                  * mix(0.20, 1.0, shadow);
    color += sun * albedo * (crestSun * 0.032 + crestRim * 0.051) * crestFresh;
    color += sun * vec3f(1.0, 0.55, 0.24) * crestBack * crestFresh
           * uniforms.sssStrength * 0.05;

    // Running sand catches the sun brighter than packed face, so the flow
    // term adds a pale warm lift inside the lanes.
    color += sun * albedo * flowGlow * 0.10 * mix(0.30, 1.0, shadow);

    // Spice glow. Added after occlusion so flecks keep a faint ember read
    // in the shaded trench foot, scaled down where the wall shadow falls.
    // Kept small: spice should sparkle at the edge of attention and let
    // the bloom pass find only the brightest grains.
    color += vec3f(1.0, 0.38, 0.06) * spiceMask
           * (0.22 + 0.55 * clamp(NdotL, 0.0, 1.0) * shadow);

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
        else if (dbg < 10.5) { color = select(vec3f(0.0, 9.0, 0.0), vec3f(9.0, 0.0, 0.0), inside); }
        // 11: spice fleck mask. 12: avalanche lane mask with flow glow.
        else if (dbg < 11.5) { color = vec3f(9.0, 3.4, 0.5) * spiceMask; }
        else { color = vec3f(laneMask * laneBell * 6.0 + flowGlow * 6.0); }
    }

    fragmentOutputs.color = vec4f(color, 1.0);
}
