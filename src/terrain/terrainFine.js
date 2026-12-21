/**
 * CPU mirror of WGSL `terrainFine().x` from `src/shaders/lib/terrain.wgsl` and
 * `src/shaders/lib/noise.wgsl`.
 *
 * Guarantees character grounding, boot placement, and cloth hem collision see
 * the exact same sastrugi, wind ripples, and grain height that the clipmap
 * vertex shader displaces inside ring 0 (where `cv.spacing < 0.16 m` and the
 * fine-displacement fade is 1.0).
 *
 * Zero per-call allocations.
 */

const TAU = 6.28318530718;
const ROT_RIDGE_C = Math.cos(0.717);
const ROT_RIDGE_S = Math.sin(0.717);

function fract(x) {
    return x - Math.floor(x);
}

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function mix(a, b, t) {
    return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
}

/** Exact port of WGSL `hash21(vec2f)`. */
function hash21(px, py) {
    let p3x = fract(px * 0.1031);
    let p3y = fract(py * 0.1031);
    let p3z = p3x;
    const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
    p3x += d;
    p3y += d;
    p3z += d;
    return fract((p3x + p3y) * p3z);
}

/** Exact port of WGSL `noised(vec2f).x` / `noise2(vec2f)`. */
function noise2(px, py) {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;

    const ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
    const uy = fy * fy * fy * (fy * (fy * 6.0 - 15.0) + 10.0);

    const aa = hash21(ix, iy) * TAU;
    const ab = hash21(ix + 1.0, iy) * TAU;
    const ac = hash21(ix, iy + 1.0) * TAU;
    const ad = hash21(ix + 1.0, iy + 1.0) * TAU;

    const va = Math.cos(aa) * fx + Math.sin(aa) * fy;
    const vb = Math.cos(ab) * (fx - 1.0) + Math.sin(ab) * fy;
    const vc = Math.cos(ac) * fx + Math.sin(ac) * (fy - 1.0);
    const vd = Math.cos(ad) * (fx - 1.0) + Math.sin(ad) * (fy - 1.0);

    const k0 = va;
    const k1 = vb - va;
    const k2 = vc - va;
    const k3 = va - vb - vc + vd;

    return k0 + k1 * ux + k2 * uy + k3 * ux * uy;
}

/**
 * Exact port of WGSL `ridgedd(p0, octaves, lacunarity, gain).x`.
 * Note WGSL `mat2x2f(c, -s, s, c)` is column-major, so `m * p = (c*px + s*py, -s*px + c*py)`.
 */
function ridgedHeight(p0x, p0y, octaves, lacunarity, gain) {
    let px = p0x;
    let py = p0y;
    let amp = 0.5;
    let freq = 1.0;
    let sum = 0.0;
    let prev = 1.0;

    for (let i = 0; i < octaves; i++) {
        const nx = noise2(px * freq, py * freq);
        const r = 1.0 - Math.abs(nx);
        const r2 = r * r;
        sum += amp * r2 * prev;
        prev = mix(1.0, r2, 0.65);

        amp *= gain;
        freq *= lacunarity;

        const npx = ROT_RIDGE_C * px + ROT_RIDGE_S * py;
        const npy = -ROT_RIDGE_S * px + ROT_RIDGE_C * py;
        px = npx;
        py = npy;
    }
    return sum;
}

/**
 * Exact port of WGSL `terrainFine(vec2f(x, z), windAngleRad, exposure, sastrugiStrength).x`.
 *
 * WGSL `windMat(angle, sx, sy, scale) = mat2x2f(sx/scale, 0, 0, sy/scale) * mat2x2f(c, -s, s, c)`.
 * Applied to `(x, z)`:
 *   qx = (sx / scale) * (c * x + s * z)
 *   qy = (sy / scale) * (-s * x + c * z)
 *
 * @param {number} x world X, metres
 * @param {number} z world Z, metres
 * @param {number} windAngleRad prevailing wind bearing, radians
 * @param {number} exposure 0..1 crest exposure from macro curvature
 * @param {number} sastrugiStrength global fine-detail amplitude multiplier
 * @returns {number} fine displacement in metres
 */
export function terrainFineHeight(x, z, windAngleRad, exposure, sastrugiStrength) {
    if (sastrugiStrength === 0) return 0;

    // windLocal(p)
    const veer = noise2(x * 0.0083 + 31.7, z * 0.0083 + 12.3) * 0.42;
    const stretch = 2.3 + 2.4 * (noise2(x * 0.0126 + 7.1, z * 0.0126 + 41.9) * 0.5 + 0.5);

    let h = 0.0;

    // --- sastrugi: windMat(w + wl.x, 1.0, wl.y, 2.3) ---
    {
        const a = windAngleRad + veer;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const qx = (1.0 / 2.3) * (c * x + s * z);
        const qy = (stretch / 2.3) * (-s * x + c * z);
        const sas = ridgedHeight(qx, qy, 3, 2.11, 0.52);
        const scour = 0.45 + 0.55 * smoothstep(-0.25, 0.35, noise2(x * 0.021, z * 0.021));
        const sasAmp = 0.125 * sastrugiStrength * mix(0.45, 1.0, exposure) * scour;
        h += (sas - 0.35) * sasAmp;
    }

    // --- wind ripples: windMat(w + wl.x * 0.5, 2.9, 1.0, 0.42) ---
    {
        const a = windAngleRad + veer * 0.5;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const qx = (2.9 / 0.42) * (c * x + s * z);
        const qy = (1.0 / 0.42) * (-s * x + c * z);
        const rip = noise2(qx, qy);
        const ripAmp = 0.024 * sastrugiStrength * mix(1.0, 0.45, exposure);
        h += rip * ripAmp;
    }

    // --- grain: windMat(w, 1.0, 1.0, 0.115) ---
    {
        const c = Math.cos(windAngleRad);
        const s = Math.sin(windAngleRad);
        const qx = (1.0 / 0.115) * (c * x + s * z);
        const qy = (1.0 / 0.115) * (-s * x + c * z);
        const gr = noise2(qx, qy);
        const grAmp = 0.0075 * sastrugiStrength;
        h += gr * grAmp;
    }

    return h;
}
