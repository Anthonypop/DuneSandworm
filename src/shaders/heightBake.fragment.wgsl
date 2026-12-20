// Bakes the desert landform into a float texture covering the whole field.
// Output R is height in metres. Output G is the rock mask, 0 to 1.
//
// Baked once at load for one reason: the CPU needs the same heights for worm
// grounding, rider placement and ability hit points. Reading back a GPU bake
// keeps the drawn surface and heightAt in exact agreement. A second noise
// copy in JavaScript would drift with f32 against f64 rounding.
//
// Landform layers, largest first:
//   base      the old macro field, stretched 2.2x and lowered. Long roll.
//   dunes     a transverse dune train across the wind. Gentle windward rise,
//             sharp crest, steep lee slip face at the angle of repose.
//   outcrops  flat top mesa forms plus the small rock domes from rockField.
//             They stand tall on the flat gravel zones and sit half buried
//             inside the deep sand zones.
//
// A calm disc around the origin keeps the spawn gentle. Dune and rock height
// fades in from 35 m to 130 m out. The base roll stays everywhere.

#include<snowNoise>
#include<snowTerrain>

varying vUV: vec2f;

uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform windAngle: f32;
uniform heightAmp: f32;

/// One dune cross section. t runs 0 to 1 across one wavelength and the wind
/// blows toward rising t. The windward side takes 79 percent of the run and
/// steepens toward the crest. The lee side drops the full height in the last
/// 21 percent, easing at the foot where loose sand piles up. Both ends meet
/// the trough with zero slope, so troughs stay smooth and wide.
fn duneProfile(t: f32) -> f32 {
    let crest = 0.79;
    if (t < crest) {
        return pow(t / crest, 1.55);
    }
    let u = (t - crest) / (1.0 - crest);
    return pow(1.0 - u, 1.28);
}

/// Transverse dune train. Returns vec2f(height, erg), where erg runs 0 on the
/// flat gravel zones to 1 in the deep sand zones. Rock burial reads erg.
///
/// Primary dunes: 205 m wavelength, up to 25 m crest to trough in the erg
/// core. The slip face run is about 43 m, so the steepest lee slope sits
/// near tan(32 degrees), the repose angle of dry sand. Secondary dunes at
/// 70 m wavelength and 4 m height ride on top and give the worm smaller
/// faces to carve and launch from between the big crests.
///
/// Crest lines wander sideways with slow noise, and crest height swells and
/// sags along each crest, so saddles open where crossing is easy. A fixed
/// phase with wandering crests keeps every slope inside the budget above.
fn transverseDunes(p: vec2f, w: f32, amp: f32) -> vec2f {
    let windDir = vec2f(cos(w), sin(w));
    let perp = vec2f(-sin(w), cos(w));
    let a = dot(p, windDir); // along the wind
    let b = dot(p, perp);    // across the wind, along the crests

    // Deep sand zones and flat gravel zones, about 600 m across each.
    let erg = smoothstep(-0.35, 0.45, noise2(p * 0.0016 + vec2f(13.7, 4.2)));
    let ampScale = mix(0.30, 1.0, erg);

    let wander = noise2(vec2f(b * 0.0038, a * 0.0011) + vec2f(7.3, 19.1)) * 46.0
               + noise2(vec2f(b * 0.011, a * 0.002) + vec2f(2.9, 8.4)) * 14.0;
    let alongCrest = 0.80 + 0.32 * noise2(vec2f(b * 0.0026, a * 0.0009) + vec2f(21.0, 3.0));
    let prof = duneProfile(fract((a + wander) / 205.0));
    var h = (prof - 0.36) * 25.0 * ampScale * alongCrest;

    let wander2 = noise2(vec2f(b * 0.012, a * 0.004) + vec2f(5.1, 14.6)) * 10.0;
    let prof2 = duneProfile(fract((a + wander2) / 70.0 + 0.37));
    h += (prof2 - 0.36) * 4.0 * mix(0.45, 1.0, erg);

    return vec2f(h * amp, erg);
}

/// Mesa outcrops. Returns vec2f(height, rock mask).
///
/// One candidate per 300 m cell, about 30 percent kept, so roughly four mesas
/// stand inside the play disc. Each form stretches along the wind, holds a
/// flat top, and falls away on a steep flank. Ridged noise breaks the rim so
/// the edge reads as broken rock. Height runs 4 m to 15 m before burial.
/// Burial scales height by erg: full height on gravel, about half height in
/// deep sand, where only the top pokes through the dunes.
fn mesaField(p: vec2f, w: f32, erg: f32) -> vec2f {
    let cell = 300.0;
    let gi = floor(p / cell);
    let windDir = vec2f(cos(w), sin(w));
    let perp = vec2f(-sin(w), cos(w));

    var hSum = 0.0;
    var mask = 0.0;

    // 3x3 neighbourhood so forms straddle cell borders cleanly.
    for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
            let id = gi + vec2f(f32(dx), f32(dy));
            let r = hash22(id + 5.2);
            let r2 = hash22(id + 76.5);
            if (r2.x > 0.30) { continue; }

            let centre = (id + 0.15 + r * 0.7) * cell;
            let local = p - centre;
            let la = dot(local, windDir);
            let lb = dot(local, perp);
            let ra = 45.0 + r.y * 45.0;   // half length along the wind
            let rb = 18.0 + r2.y * 16.0;  // half width across the wind
            let d = length(vec2f(la / ra, lb / rb));
            if (d > 1.35) { continue; }

            let rough = ridgedd(windMat(w, 1.0, 1.0, 9.0) * local, 3, 2.17, 0.55).x;
            let dd = d + (rough - 0.42) * 0.38;
            let mesaTop = 1.0 - smoothstep(0.35, 1.05, dd);

            let r3 = hash22(id + 39.7);
            let hgt = (5.0 + r3.x * 7.0) * clamp(rb / 24.0, 0.7, 1.25);
            let burial = mix(1.15, 0.55, erg);

            hSum += mesaTop * hgt * burial * (0.82 + 0.36 * rough);
            mask = max(mask, 1.0 - smoothstep(0.72, 1.02, dd));
        }
    }
    return vec2f(hSum, mask);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let p = uniforms.worldOrigin + input.vUV * uniforms.worldSize;
    let w = uniforms.windAngle;
    let amp = uniforms.heightAmp;

    // Long roll under everything. Sampling the macro field at 0.45x stretches
    // its broad wavelength from 58 m to about 129 m and its swell from 210 m
    // to about 467 m, so it lifts whole dune groups and stays clear of the
    // slip faces. The 0.60 height scale keeps its slopes gentle.
    var h = terrainMacro(p * 0.45, w, amp * 0.60);

    let dunes = transverseDunes(p, w, amp);
    let erg = dunes.y;

    // Rock height follows the dune height slider at half strength, so a flat
    // dune setting still leaves outcrops standing on the plain.
    let rockScale = 0.5 + 0.5 * amp;
    let rock = rockField(p, w);
    let mesa = mesaField(p, w, erg);

    // Calm spawn disc. Additions fade in with distance from the origin.
    let spawnFade = smoothstep(35.0, 130.0, length(p));
    h += spawnFade * (dunes.x + (rock.x + mesa.x) * rockScale);

    let mask = clamp(max(rock.y, mesa.y) * 1.15, 0.0, 1.0) * spawnFade;

    fragmentOutputs.color = vec4f(h, mask, 0.0, 1.0);
}
