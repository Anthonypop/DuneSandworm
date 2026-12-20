// -----------------------------------------------------------------------------
// Spell stream shading: sand and spice.
//
// Shared by all five abilities. Sand Sweep and Spice Ribbon use it too, so
// the palette here sets the look for every spell: spice orange absorption,
// warm sand load, bright spice froth where the body tears apart.
//
// Four things have to be true at once or it reads as a plastic tube:
//
//   it is translucent   You see the dune field through it, displaced, and
//                       the displacement says "dense stream" at a glance.
//   it is coloured by
//   what it absorbs     Spice absorbs blue first, then green. The tint
//                       follows the path length, so a thin wisp comes out
//                       pale gold while the belly of a fat column goes deep
//                       spice orange.
//   it catches light    A warm Fresnel rim keeps the body legible against a
//                       bright desert sky.
//   it scatters inside  A stream of sand and spice thrown through the air
//                       is full of grains, and that internal scatter keeps
//                       the shadowed side of an arc alive.
//
// Refraction uses the sky LUT. The bake stores sky above the horizon and
// warm sand bounce below it, so one lookup along the refracted ray returns
// a good estimate of what sits behind the stream in any direction. Three
// fetches at three slightly different indices give chromatic dispersion.
// What it cannot show is the specific dune behind the stream. At the
// distance and speed these effects are seen at, that trade is worth it:
// exact in hue and energy, one texture the shader already binds, and no
// scene copy mid-frame.
//
// Interface names keep their original spelling (vMilk, vFoam, waterTime,
// waterDepthTint) so every caller stays untouched. Read vMilk as sand load
// and vFoam as spice froth.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vQ: f32;
varying vU: f32;
varying vRadius: f32;
varying vFoam: f32;
varying vMilk: f32;
varying vAlpha: f32;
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
uniform waterTime: f32;
/// Artistic scale on the absorption coefficients. One slider for "how deep
/// does this spice stream read", the single most-tuned number here.
uniform waterDepthTint: f32;

uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

/// Spice absorption per metre of path. Blue dies first, then green, red
/// survives longest, so a thin wisp reads pale gold and a fat column reads
/// deep spice orange. Strong on purpose: a spell body is only ten to forty
/// centimetres thick, and the colour has to land at arm's length.
const SPICE_ABSORB: vec3f = vec3f(0.30, 1.05, 3.30);

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    if (input.vAlpha <= 0.003 || input.vRadius <= 0.0005) { discard; }

    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // Both faces of the body are visible, it is transparent, and the sheet
    // profile is genuinely open, so winding says nothing. Turn the normal
    // toward the eye, exactly as the wake and the garments do.
    let Ng = normalize(input.vNormal);
    var N = select(-Ng, Ng, dot(Ng, V) >= 0.0);
    let geoN = N;

    // Flow-map ripple. Two counter-drifting octaves sliced along two oblique
    // world directions rather than the XZ plane: the body is as often vertical
    // as horizontal, and a planar lookup bands it into horizontal stripes on the
    // vertical parts, the one pattern that reads as a rendering error.
    let ddxW = dpdx(world);
    let ddyW = dpdy(world);
    let footprint = max(length(vec2f(length(ddxW.xz), length(ddyW.xz))), 1e-4);
    let fp = vec2f(
        dot(world, vec3f(0.88, 0.31, -0.36)),
        dot(world, vec3f(0.24, 0.79, 0.56))
    );

    let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(N.y) > 0.99);
    let T = normalize(cross(up, N));
    let B = cross(N, T);

    //
    // This is where *all* of the fine surface detail lives, and it has to be:
    // the mesh is 64 columns by 12 rings whatever the strand is doing, so
    // anything finer than that in the geometry is not detail, it is aliasing.
    // See the note on `waterRelief`. Here the sampling rate is the pixel, so
    // three octaves are affordable and the footprint fade keeps each of them
    // switched off before it can shimmer.
    let t = uniforms.waterTime;
    let rippleFade = 1.0 - smoothstep(0.03, 0.22, footprint);
    if (rippleFade > 0.002) {
        let g1 = noised(fp * 8.5 + vec2f(t * 0.7, -t * 0.5));
        let g2 = noised(fp * 21.0 + vec2f(-t * 1.6, t * 1.1));
        N = normalize(N + (T * (g1.y * 0.085 + g2.y * 0.055)
                         + B * (g1.z * 0.085 + g2.z * 0.055)) * rippleFade);
    }
    let fineFade = 1.0 - smoothstep(0.006, 0.045, footprint);
    if (fineFade > 0.002) {
        let g3 = noised(fp * 62.0 + vec2f(t * 3.1, t * 2.2));
        N = normalize(N + (T * g3.y + B * g3.z) * 0.030 * fineFade);
    }

    // ---- spell identity gates ---------------------------------------------
    // One shader serves five abilities, so identity keys off signals every
    // caller already sends. Radius plus sand load separate the two Round 2
    // spells cleanly and leave the rest near zero:
    //   Spice Ribbon  thin tube (radius near 0.2 m), low sand load
    //   Sand Sweep    tall sheet (radius is crest height, metres), high load
    //   Spice Bloom   fat tube, mid load: both gates stay small
    //   Sand Vortex   thin tube, very high load: spice gate closes
    let thinTube = 1.0 - smoothstep(0.16, 0.42, input.vRadius);
    let spiceLoad = 1.0 - smoothstep(0.58, 0.86, input.vMilk);
    let ribbonGlow = thinTube * spiceLoad;
    let sandSheet = smoothstep(0.45, 0.75, input.vMilk)
                  * smoothstep(0.35, 0.95, input.vRadius);

    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let NdotL = dot(N, L);
    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, geoN, input.vViewDist, noiseRot);

    let sun = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // ---- how far the light travelled through the body ---------------------
    // Grazing views cut a long chord, head-on views a short one. That single
    // relationship is most of what makes a tube of spice look like a volume
    // rather than like a shell: the silhouette is always the deepest part of it.
    //
    // The constant term matters as much as the grazing one. Keying the path
    // purely off view angle puts *all* of the colour at the silhouette, which
    // is also exactly where Fresnel is strongest, so the reflection replaces the
    // tint precisely where it exists and the body comes out white. Giving the
    // path a floor proportional to the radius means a fat body is coloured all
    // the way across it, which is what a 30 cm rope of spice looks like.
    let path = clamp(
        input.vRadius * (1.25 + 1.9 * (1.0 - NdotV)) * uniforms.waterDepthTint,
        0.01, 3.0
    );
    let transmit = exp(-SPICE_ABSORB * path);

    // ---- refraction, with dispersion --------------------------------------
    // Three indices, one per channel. The spread is small, and on a surface
    // this curved the ray fans far enough to put a visible fringe on the rim,
    // which is exactly where the eye looks for it.
    let rr = refract(-V, N, 1.0 / 1.3300);
    let rg = refract(-V, N, 1.0 / 1.3330);
    let rb = refract(-V, N, 1.0 / 1.3400);
    // Total internal reflection returns a zero vector; fall back to the mirror
    // direction there, which is what actually happens.
    let mirror = reflect(-V, N);
    let dr = select(mirror, rr, dot(rr, rr) > 0.5);
    let dg = select(mirror, rg, dot(rg, rg) > 0.5);
    let db = select(mirror, rb, dot(rb, rb) > 0.5);

    // A mid mip: the body is rippled, so a mirror-sharp background through it
    // would alias, and a little blur is what a centimetre of moving sand does
    // to what is behind it anyway.
    let behind = vec3f(
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(dr), 1.6).r,
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(dg), 1.6).g,
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(db), 1.6).b
    );
    var color = behind * transmit;

    // ---- internal scatter --------------------------------------------------
    // Light that entered the body, bounced off entrained sand grains, and came
    // back out toward the eye. Peaks looking into the sun through the thin
    // parts, so the arc lights up from the inside where the sun is behind it.
    //
    // Tinted by what the spice did *not* absorb on the way in and out, so the
    // glow is deep orange at depth and pale gold at the edges, for free.
    //
    // The 1/PI is not decoration. A scattering lobe is a *distribution*, and
    // multiplying radiance by one without the 1/PI that belongs in front of it
    // overstates the peak by a factor of three, which on a term already fed by
    // a strong desert sun put this several times brighter than sunlit sand. The body
    // clipped to flat white along its whole length and no amount of tinting
    // underneath could show through it. Exactly the failure the spray's forward
    // scatter had, for exactly the same reason.
    let inScatter = backScatter(N, L, V, 0.55, 2.6, 1.0);
    let scatterTint = mix(vec3f(1.0, 0.34, 0.05), vec3f(1.0, 0.70, 0.32), exp(-path * 1.6));
    color += sun * INV_PI * scatterTint * inScatter
           * (0.55 + 1.3 * input.vMilk) * uniforms.sssStrength
           * mix(0.30, 1.0, shadow);

    // Sky filling the body from above. Without this the shadowed side of an arc
    // has nothing in it but the refraction, and goes dead.
    color += shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * INV_PI
           * scatterTint * (0.35 + 0.5 * input.vMilk);

    // ---- loose sand --------------------------------------------------------
    // `vMilk` is the sand load a spell dials to move between clear spice stream
    // and the sand it tore out of the ground on the way up. It is an
    // opaque diffuse population *inside* the body, so it fills in behind the
    // transparency and coexists with it the way real airborne sand does.
    if (input.vMilk > 0.002) {
        let sandAlbedo = vec3f(0.80, 0.53, 0.26);
        let d = wrapDiffuse(NdotL, 0.62);
        var sandBody = sandAlbedo * INV_PI * sun * d * shadow;
        sandBody += sandAlbedo * INV_PI * shIrradiance(N, uniforms.shR)
               * uniforms.ambientIntensity;
        sandBody += snowSubsurface(N, L, V, sun, 0.45, uniforms.sssStrength * 0.8, 1.2)
               * sandAlbedo * mix(0.35, 1.0, shadow);
        // Sand Sweep face grain. Streaks run down the sheet face (vQ climbs
        // base to crest on the sheet profile) and drift crestward with time,
        // so the crescent reads as thrown grains sliding over each other.
        // The base sits darker where the sheet meets its own channel.
        if (sandSheet > 0.003) {
            let streak = noise2(vec2f(input.vU * 96.0,
                                      input.vQ * 5.0 - t * 2.4)) * 0.5 + 0.5;
            let grain = noise2(fp * 34.0 + vec2f(t * 0.9, -t * 1.7)) * 0.5 + 0.5;
            let faceShade = mix(0.70, 1.06, smoothstep(0.0, 0.5, input.vQ));
            sandBody *= mix(1.0,
                faceShade * (0.84 + 0.30 * streak) * (0.90 + 0.20 * grain),
                sandSheet);
        }
        color = mix(color, sandBody, input.vMilk * 0.85);
    }

    // ---- spice froth -------------------------------------------------------
    // The leading edge, where the body is tearing itself apart against the
    // air. Opaque, bright spice orange, broken up by drifting noise so it
    // reads as froth.
    var foam = input.vFoam;
    if (foam > 0.002) {
        let fn2 = noise2(fp * 22.0 + vec2f(t * 1.7, -t * 1.1)) * 0.5 + 0.5;
        let fn3 = noise2(fp * 61.0 - vec2f(t * 3.3, t * 2.1)) * 0.5 + 0.5;
        foam = clamp(foam * (0.35 + 1.5 * fn2 * (0.5 + 0.7 * fn3)), 0.0, 1.0);
        let foamAlbedo = vec3f(1.0, 0.66, 0.28);
        var fc = foamAlbedo * INV_PI * sun * wrapDiffuse(NdotL, 0.72) * shadow;
        fc += foamAlbedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
        fc += snowSubsurface(N, L, V, sun, 0.25, uniforms.sssStrength, 1.4)
            * foamAlbedo * mix(0.4, 1.0, shadow);
        color = mix(color, fc, foam);
    }

    // ---- reflection --------------------------------------------------------
    // The warm Fresnel rim keeps the stream legible against a bright desert
    // sky. Applied after the body terms because it sits *on* the surface:
    // what it returns never went through the spice, so it stays untinted.
    //
    // Capped at 0.58, short of the full Schlick 1.0 at grazing. This body is
    // a decimetre through and lit from inside, so letting the reflection
    // reach unity deletes the volume exactly at the silhouette, the one
    // place the eye reads the material from. The cap also keeps sky blue
    // from washing the spice orange out.
    //
    // Sand load has to take the *surface* out as well as filling the body in.
    // A vortex of lifted sand at 0.88 load was still returning a third of the
    // sky at grazing and running a 0.27 roughness lobe, and it came out
    // looking like moulded plastic, opaque and polished. A mass of sand
    // grains in air has no specular surface at all.
    let F = min(fresnelSchlick(NdotV, vec3f(0.038, 0.030, 0.020)), vec3f(0.58));
    var skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(mirror), 0.7).rgb;
    // Warm the reflection on the ribbon and the sweep. Raw sky reflection
    // carries blue into the rim; spice and thrown sand bounce warm light.
    skyRefl = mix(skyRefl, skyRefl * vec3f(1.18, 0.80, 0.48),
                  max(ribbonGlow, sandSheet) * 0.75);
    color = mix(color, skyRefl, F * (1.0 - foam * 0.7) * (1.0 - input.vMilk * 0.88));

    // Sun glint. A tight warm lobe: the highlight that runs along the top of
    // an arc and sells its curvature.
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let rough = mix(0.055, 0.68, max(foam * 0.55, input.vMilk));
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, rough);
        let Fs = fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), vec3f(0.038, 0.030, 0.020));
        color += sun * D * Vis * Fs * NdotL * shadow;
    }

    // Loose grains on the outer skin catch the sun as points. The sand's own
    // glint field, at a much finer cell and gated the same way, so the
    // sparkle on the stream and the sparkle on the dune are one effect.
    if (uniforms.glintIntensity > 0.001) {
        let g = snowGlints(
            fp, N, V, L, footprint,
            uniforms.glintIntensity * (0.6 + 0.8 * max(foam, input.vMilk)),
            uniforms.glintGrazing
        );
        color += sun * g * shadow * 0.7;
    }

    // ---- spell light -------------------------------------------------------
    // A spell body lit by its own emitter. This is why a Spice Bloom column
    // glows from inside against its lit crater.
    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(
            world, N, V, mix(vec3f(0.88, 0.40, 0.10), vec3f(0.94, 0.68, 0.40), input.vMilk),
            vec3f(0.038, 0.030, 0.020), 0.12, 0.55,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    // ---- spice emissive: ribbon core and sweep crest seam ------------------
    // Spice Ribbon carries its own light. A bright core sits face-on, a hot
    // rim wraps the silhouette, and a pulse travels tailward along vU (u is
    // distance behind the tip) over a slow breathing swell. The head burns
    // brightest. Colour stays saturated orange with red far above blue, so
    // the bloom prefilter spice gate picks it up at modest radiance.
    if (ribbonGlow > 0.003) {
        let wave = 0.5 + 0.5 * sin(input.vU * 34.0 - t * 10.0
                                 + sin(input.vU * 9.0 - t * 3.0) * 1.2);
        let pulse = wave * wave * wave;
        let breath = 0.84 + 0.16 * sin(t * 3.4);
        let head = 1.0 - smoothstep(0.0, 0.20, input.vU);
        let core = pow(NdotV, 1.6);
        let rim = pow(1.0 - NdotV, 2.0);
        let glowAmt = (2.0 * core + 3.4 * pulse * core
                     + 2.6 * head + 1.3 * rim) * breath;
        color += vec3f(1.0, 0.30, 0.035) * glowAmt * ribbonGlow
               * input.vAlpha;
        // Pale gold heart inside the orange, strongest at the pulse crest.
        color += vec3f(1.0, 0.62, 0.18) * (pulse * core * 1.1 + head * 0.7)
               * ribbonGlow * input.vAlpha;
    }
    // Sand Sweep keeps a thin spice seam along its crest lip (vQ near 1 on
    // the sheet), flickering as grains spill over. Matte sand everywhere
    // else is the contrast that sets the sweep apart from the ribbon.
    if (sandSheet > 0.003) {
        let crest = smoothstep(0.70, 0.98, input.vQ);
        let spill = 0.65 + 0.35 * sin(t * 7.0 + input.vU * 46.0);
        color += vec3f(1.0, 0.40, 0.07) * crest * spill * 1.7
               * sandSheet * input.vAlpha;
    }

    // ---- opacity -----------------------------------------------------------
    //
    // Nearly opaque, which is the opposite of the obvious answer and is the
    // single change that made this read as a dense stream.
    //
    // Running the alpha off Fresnel, transparent face-on and mirror at
    // grazing, comes out pale and washed, because the
    // background is then counted *twice*: once through the refracted sky lookup,
    // which is the physically-placed, dispersed, absorbed version of it, and
    // again through the blend, which is the undistorted version at full
    // brightness. Over a bright dune field the second one wins. A high
    // alpha deletes the duplicate and leaves the refraction as the only path the
    // background takes through the body.
    //
    // What is left for the alpha to do is the ends. The radius tapers to nothing
    // there, so keying opacity to the radius closes the tube on a soft point
    // and closes on a soft point. That is also why nothing fades
    // in `u`: `u` means "along the spine" and cannot tell a ribbon's trailing
    // wisp from the symmetric horn of a crescent wave.
    let taper = clamp(input.vRadius / 0.055, 0.0, 1.0);
    let clearAlpha = taper * mix(0.74, 0.97, 1.0 - NdotV);
    let alpha = mix(clearAlpha, taper, max(foam, input.vMilk * 0.9)) * input.vAlpha;
    if (alpha < 0.004) { discard; }

    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    fragmentOutputs.color = vec4f(color, alpha);
}
