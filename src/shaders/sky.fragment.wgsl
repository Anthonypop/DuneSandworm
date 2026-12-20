#include<snowNoise>
#include<snowAtmosphere>
#include<snowShading>
#include<snowRidge>

varying vDir: vec3f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;

uniform sunDir: vec3f;
uniform sunColor: vec3f;
uniform sunIntensity: f32;
uniform time: f32;
uniform windDir: vec2f;
uniform cloudAmount: f32;
uniform cameraPosition: vec3f;
/// Direct solar irradiance at the ground, on the same scale the LUT stores
/// radiance in - so the range is lit by the identical number the sand is.
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
/// Peak height of the far range, metres. Zero switches it off entirely.
uniform ridgeAmp: f32;

// The field's own aerial perspective, so the range can be hazed by the same
// atmosphere the sand in front of it is. See `shadeRidge`.
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
/// Dust veil strength, driven by the fog density setting in sky.js so the
/// horizon veils and the ground haze thicken together. 1 at defaults.
uniform dustAmount: f32;

/// Shade a point on the far range.
///
/// Deliberately the *sand field's* material logic, not a separate one: the same
/// wrapped diffuse, the same SH ambient, the same near-white albedo that is
/// never 1.0. A distant mountain rendered with its own ad-hoc lighting is the
/// classic way a matte painting announces itself - it does not sit in the same
/// light as the ground in front of it.
fn shadeRidge(hit: RidgeHit, dir: vec3f) -> vec3f {
    let N = hit.normal;
    let L = uniforms.sunDir;

    // Sand aprons on the gentle slopes, bare rock where the face is too steep
    // to hold sand. A desert range: warm sandstone and dark rock, sand
    // collecting at the feet exactly as it does around the dunes in front.
    let steep = 1.0 - N.y;
    let sandMask = clamp(1.0 - smoothstep(0.30, 0.62, steep), 0.0, 1.0);

    let rock = vec3f(0.105, 0.068, 0.046);
    let sand = vec3f(0.55, 0.41, 0.27);
    let albedo = mix(rock, sand, sandMask);

    let shadow = ridgeShadow(hit.pos, hit.height, L, uniforms.ridgeAmp);

    const INV_PI: f32 = 0.31830988618;
    let diff = wrapDiffuse(dot(N, L), mix(0.12, 0.45, sandMask));
    var col = albedo * INV_PI * uniforms.sunRadiance * diff * shadow;

    // --- subsurface ---------------------------------------------------------
    // The term the first version left out, and the reason the range read as a
    // different material from the field it stands behind.
    //
    // Sunlit sand and dust glow when back-lit. The ground shader spends much
    // of its budget saying so, and a sand apron with the sun behind it *glows*
    // through its own dust - it does not go to a
    // dark silhouette. Without this the range came out as dark warm shapes
    // against bright warm haze, which is the one combination that reads as dirt,
    // and it was most visible in exactly the framing where a range should look
    // its best: looking into a low sun.
    //
    // Same `snowSubsurface` the ground runs, so the two cannot disagree about
    // what back-lit sand does.
    let V = -dir;
    col += snowSubsurface(N, L, V, uniforms.sunRadiance, 0.30, sandMask, 1.0)
         * albedo * mix(0.5, 1.0, shadow);

    // Sky fill. At this distance it is most of what is left after extinction,
    // and it is the reason distant sand reads warm tan rather than grey.
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Bounce off the range's own sand, exactly as the field does off itself. A
    // sand massif is lit from every direction by the rest of the massif, and
    // leaving it out is what makes shaded faces read as too dark by a stop.
    col += albedo * INV_PI * shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
         * uniforms.ambientIntensity * 0.30 * clamp(-N.y * 0.5 + 0.5, 0.0, 1.0)
         * sandMask;

    // ---- aerial perspective ------------------------------------------------
    //
    // The scene's own, not a second atmosphere of the range's own - and that
    // change is most of what makes the range sit *in* the landscape rather than
    // behind it.
    //
    // Deliberately *not* a second, physically-real atmosphere integrated over
    // the true kilometres. That gives the frame two different atmospheres and
    // the seam lands exactly where the eye is looking: the scene's haze is
    // roughly a hundred times thicker than real air, so an 800 m dune is hazed
    // as though it were eighty kilometres away while a 20 km massif gets a
    // genuine 20 km of it - and the range comes out sharper and more contrasty
    // than the ground in front of it, which reads as a matte painting hung
    // behind the set.
    //
    // What makes one atmosphere work at these distances is the height falloff
    // the field's fog already has: at 0.045 per metre the haze has a 22 m scale
    // height, so a summit at two kilometres sits almost entirely clear of it
    // while its own feet are buried. On the current settings a 2 km peak keeps
    // about two thirds of its contrast at 9 km and a fifth at 35 km, and
    // anything below ~300 m is gone by 8 km - peaks emerging from a sea of
    // haze, on the same curve the dunes 600 m away are already on.
    let hitPos = vec3f(hit.pos.x, hit.height, hit.pos.y);
    let t = aerialTransmittance(
        uniforms.cameraPosition, hitPos,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart
    );
    let ext = clamp(1.0 - pow(t, uniforms.aerialStrength), 0.0, 1.0);

    // The identical inscatter the ground converges to. This is the part that has
    // to match exactly: the clipmap's far edge and the range's feet are adjacent
    // pixels in the frame, and if they resolve to two different "fully hazed"
    // colours there is a visible line between them whatever else is right. At
    // full extinction it is the plain sky lookup, which is what this shader draws
    // where the march missed - so a fully hazed massif and the sky beside it are
    // literally the same value.
    let inscatter = aerialInscatterSky(
        skyLUT, skyLUTSampler, dir, L, uniforms.sunRadiance, ext
    );

    return mix(col, inscatter, ext);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let dir = normalize(input.vDir);
    let uv = dirToLatLong(dir);

    var col = textureSampleLevel(skyLUT, skyLUTSampler, uv, 0.0).rgb;
    let mu = dot(dir, uniforms.sunDir);

    // -------------------------------------------------------- dust veils
    // Slow strata of lifted dust drifting across the low sky. The bake
    // carries the smooth gradient; these add the moving texture that sells
    // depth between the far range and the eye. One 3-octave fBm, gated to
    // the low band, so the upper sky pays nothing. Veils thicken toward
    // the sun azimuth where forward scatter lights them, and thin away
    // from it where they read as pale mauve sheets.
    if (dir.y > -0.02 && dir.y < 0.38 && uniforms.dustAmount > 0.01) {
        // Direction-based coords stay continuous all the way round; an
        // azimuth angle would seam where it wraps.
        var vp = vec2f(dir.x * 2.6 + dir.z * 1.3,
                       dir.y * 16.0 + dir.x * 0.8);
        vp += uniforms.windDir * uniforms.time * 0.006;
        vp.x += uniforms.time * 0.004;
        let vn = fbmd(vp, 3, 2.13, 0.55).x;
        let strata = smoothstep(-0.05, 0.55, vn);
        let band = exp(-max(dir.y, 0.0) * 6.5)
            * smoothstep(-0.02, 0.03, dir.y);
        let sunSide = 0.30 + 0.70 * pow(max(mu, 0.0), 2.0);
        let veil = strata * band * sunSide
            * clamp(uniforms.dustAmount, 0.0, 1.6);
        let veilWarm = vec3f(1.05, 0.70, 0.42);
        let veilCool = vec3f(0.62, 0.54, 0.50);
        let veilCol = mix(veilCool, veilWarm, pow(max(mu, 0.0), 2.0))
            * (0.30 + uniforms.sunIntensity * 0.030);
        col = mix(col, veilCol, veil * 0.30);
    }

    // ------------------------------------------------------- far-field range
    // Above the band the march's ceiling test rejects immediately, so the upper
    // bound is only there to skip the call.
    //
    // The lower bound reaches well *below* the horizon on purpose, and an earlier
    // version's did not. Fading the range out at a fixed elevation angle drew a
    // dead straight horizontal line under the whole massif - a ruler across the
    // frame, which is the one thing a landscape never has. A real range's feet are
    // hidden by the land in front of it, and here that happens for free: the
    // clipmap is drawn *after* the sky and covers everything below its own
    // silhouette, so letting the range paint down past the horizon lets the near
    // dunes occlude it exactly where they actually stand. A ray at -0.05 from eye
    // height meets the ground inside eighty metres, so there is nowhere it can
    // escape the terrain and show a base.
    var ridgeHit = false;
    if (uniforms.ridgeAmp > 1.0 && dir.y < 0.230 && dir.y > -0.050) {
        let hit = ridgeMarch(uniforms.cameraPosition, dir, uniforms.ridgeAmp);
        if (hit.hit) {
            col = shadeRidge(hit, dir);
            ridgeHit = true;
        }
    }

    // ---------------------------------------------------------- solar disc
    // ~0.53 degrees across, with limb darkening. The glow around it is the
    // aureole: forward-scattered light in the first few degrees, which at this
    // sun elevation is a large part of why the horizon reads warm.
    // Dust swells the apparent disc and dims it: a bigger, softer sun with a
    // broad amber aureole, the signature of a low sun through desert air.
    // The disc edge is a smooth rolloff across the outer fifth, so the rim
    // melts into the aureole the way a dust-dimmed sun does. A ridge in
    // front hides the disc itself; the aureole stays at reduced strength
    // because the dust between eye and ridge still scatters.
    let discCos = cos(0.0068);
    if (mu > discCos && !ridgeHit) {
        let r = sqrt(max(0.0, 1.0 - mu * mu)) / 0.0068;
        let limb = pow(max(0.0, 1.0 - r * r * 0.72), 0.42);
        let edge = 1.0 - smoothstep(0.78, 1.0, r);
        // Warm rim: the disc edge reddens where the path through dust is
        // longest, centre stays pale gold.
        let discCol = mix(uniforms.sunColor,
                          vec3f(1.0, 0.52, 0.24), smoothstep(0.45, 1.0, r) * 0.55);
        col += discCol * uniforms.sunIntensity * 34.0 * limb * edge;
    }
    // Layered aureole: tight core, inner glow, mid halo, and a broad dust
    // halo that hugs the horizon band. Each layer is one pow; the sum is
    // what bloom picks up as sun glow, so peak values stay near the old
    // two-lobe total and the grade keeps its balance.
    let muPos = max(0.0, mu);
    let horizonHalo = pow(muPos, 6.0)
        * exp(-max(dir.y, 0.0) * 3.5)
        * clamp(uniforms.dustAmount, 0.0, 1.6);
    let aureole = pow(muPos, 1400.0) * 3.2
                + pow(muPos, 350.0) * 1.6
                + pow(muPos, 60.0) * 0.42
                + pow(muPos, 14.0) * 0.16
                + horizonHalo * 0.22;
    let aureoleGain = select(1.0, 0.35, ridgeHit);
    col += uniforms.sunColor * uniforms.sunIntensity * aureole * 0.55
        * aureoleGain;

    // ------------------------------------------------------------- cirrus
    // Thin, high, wind-aligned. Restrained on purpose: the reference skies are
    // mostly clean gradient, and clouds here exist to stop the upper sky from
    // being a flat wash, not to become subject matter.
    if (uniforms.cloudAmount > 0.001 && dir.y > 0.0) {
        // Project onto a high plane so bands converge at the horizon.
        let planeY = 1.0 / max(0.06, dir.y);
        var cp = dir.xz * planeY * 0.5 + uniforms.windDir * uniforms.time * 0.004;

        // Stretch across the wind so the streaks run with it.
        let a = atan2(uniforms.windDir.x, uniforms.windDir.y);
        cp = rot2(a) * cp;
        cp.x *= 0.28;

        let n = fbmd(cp, 4, 2.13, 0.52).x;
        var cloud = smoothstep(0.06, 0.34, n);
        // Fade out at the horizon and at the zenith.
        cloud *= smoothstep(0.0, 0.22, dir.y) * (1.0 - smoothstep(0.55, 1.0, dir.y) * 0.45);
        cloud *= uniforms.cloudAmount;

        // Lit from below-ish by a low sun, so the underside catches warmth.
        let sunLit = pow(max(0.0, mu * 0.5 + 0.5), 3.0);
        // Dusty mauve-grey away from the sun, warm amber toward it.
        let cloudCol = mix(vec3f(0.58, 0.52, 0.50), uniforms.sunColor * 1.35, sunLit * 0.75);
        col = mix(col, cloudCol * (0.55 + uniforms.sunIntensity * 0.06), cloud * 0.50);
    }

    fragmentOutputs.color = vec4f(col, 1.0);
}
