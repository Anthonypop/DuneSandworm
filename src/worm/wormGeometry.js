/**
 * Procedural sandworm geometry.
 *
 * One static tube in local space. The mouth rim sits at z = 0, the lip rolls
 * forward to about z = +0.62, and the body runs back along -Z to a tapered
 * tail tip. The head faces +Z. The spine axis is the local Z axis, so every
 * vertex offset from the axis is simply (x, y, z + spineT * length).
 *
 * Employee 7 bends this on the CPU. Each vertex carries a `wormData` vec4:
 *
 *   x  spineT     0 at the mouth rim, 1 at the tail tip. Mouth and teeth
 *                 vertices clamp to the head end of the spine.
 *   y  arc        metres behind the mouth rim. Lip vertices ahead of the rim
 *                 carry a small negative value.
 *   z  angle      radians around the body. 0 is the top of the back, growing
 *                 toward +X, so PI is the belly.
 *   w  radius     metres from the spine axis in local space.
 *
 * Skinning recipe for the animation module: sample the spine frame at
 * spineT, then place the vertex at
 *
 *   spinePoint + right * local.x + up * local.y + forward * (local.z + arc)
 *
 * where forward points from tail toward head. The local.z + arc term is the
 * small forward or backward offset of mouth and teeth vertices relative to
 * their spine sample, and it is near zero along the body. Normals rotate by
 * the same frame. The shader expects world space positions, matching the
 * character and wake materials, so the mesh keeps an identity world matrix.
 *
 * UVs: uv.x counts ring plates from the mouth, one unit per ring pitch, so
 * fract(uv.x) is the phase inside a plate and the fragment shader bands on
 * it. uv.y runs 0..1 around the body starting at the top of the back.
 *
 * The `aux` vec2 follows the character convention: (material id, baked
 * occlusion). Material ids are exported below. Round 2 deepened the
 * groove occlusion on the hide and the depth occlusion down the throat
 * funnel, and the vertex shader deepens both further per frame. The
 * relief curve and breathing constants live in WORM_RELIEF and
 * wormPlateRelief below, mirrored in worm.vertex.wgsl.
 *
 * Build time only. This module imports nothing, so it loads in plain node
 * for checks and counts.
 */

// ------------------------------------------------------------- material slots
export const WORM_MAT_HIDE = 0;   // ringed desert hide, the body
export const WORM_MAT_LIP = 1;    // darker rolled lip around the mouth
export const WORM_MAT_MOUTH = 2;  // dark red-brown throat funnel
export const WORM_MAT_TEETH = 3;  // pale ivory teeth

export const WORM_DEFAULTS = Object.freeze({
    segments: 240,     // longitudinal rows along the body
    radial: 28,        // vertices around the body, plus a duplicated seam
    length: 42,        // metres, mouth rim to tail tip
    maxRadius: 2.65,   // metres, at the widest ring behind the head
    ringPitch: 1.35,   // metres per ring plate along the body
});

/**
 * Round 2 relief and breathing constants, shared with worm.vertex.wgsl.
 * The shader displaces along the normal by these fractions of the local
 * radius, so baked geometry and shader relief stay in the same family.
 * Keep the numbers in step when either side changes.
 */
export const WORM_RELIEF = Object.freeze({
    reliefAmp: 0.030,    // plate relief, fraction of local radius
    breatheAmp: 0.011,   // breathing swell, fraction of local radius
    breatheRate: 0.9,    // radians per second, about a seven second cycle
    breatheWave: 0.35,   // radians per metre of arc, head toward tail
    flareAmp: 0.008,     // breach flare near the head, fraction of radius
});

/**
 * Ring plate relief profile at a phase inside one plate, 0 at the groove
 * and 1 at the rear edge. Returns roughly -0.40 at the groove and +0.60
 * at the crest. worm.vertex.wgsl evaluates the same curve per vertex, so
 * the groove the fragment shader darkens is the groove the surface dips
 * into. Multiply by WORM_RELIEF.reliefAmp and the local radius for metres.
 */
export function wormPlateRelief(phase) {
    const p = phase - Math.floor(phase);
    return Math.pow(p, 1.7) - 0.40;
}

/**
 * Vertex attributes in upload order, for the CEO wiring the mesh.
 * `position`, `normal`, `uv` and `indices` go through VertexData.
 * `aux` and `wormData` go through mesh.setVerticesData(name, data, true, size)
 * with updatable true, since the animation module rewrites positions and
 * normals every frame.
 */
export const WORM_ATTRIBUTES = Object.freeze([
    Object.freeze({ name: "position", size: 3 }),
    Object.freeze({ name: "normal", size: 3 }),
    Object.freeze({ name: "uv", size: 2 }),
    Object.freeze({ name: "aux", size: 2 }),
    Object.freeze({ name: "wormData", size: 4 }),
]);

/**
 * Body radius profile as [spineT, fraction of maxRadius] keys. The head is
 * nearly full width at the rim, the widest ring sits just behind it, the
 * middle stays massive for the rider, and the last fifth tapers to the tail.
 */
const PROFILE = [
    [0.00, 0.92], [0.04, 1.00], [0.12, 0.99], [0.30, 0.90],
    [0.55, 0.76], [0.75, 0.58], [0.88, 0.38], [0.96, 0.18], [1.00, 0.02],
];

/**
 * Smooth body radius in metres at spineT, before ring plate modulation.
 * The top of the back sits at about 0.89 times this value because the
 * cross-section is a slightly flattened oval. The rider height code wants
 * that factor.
 */
export function wormRadiusAt(spineT, maxRadius = WORM_DEFAULTS.maxRadius) {
    const t = clamp01(spineT);
    for (let i = 1; i < PROFILE.length; i++) {
        if (t <= PROFILE[i][0]) {
            const [t0, r0] = PROFILE[i - 1];
            const [t1, r1] = PROFILE[i];
            const s = smoothstep01((t - t0) / (t1 - t0));
            return (r0 + (r1 - r0) * s) * maxRadius;
        }
    }
    return PROFILE[PROFILE.length - 1][1] * maxRadius;
}

/**
 * Mouth and throat profile as [radius fraction of rim radius, z in metres at
 * default size, material id, baked occlusion]. Rows run from the outer rim,
 * over the rolled lip, and down the funnel to the throat. A centre cap vertex
 * closes the funnel, so looking into the mouth always lands on dark surface.
 */
const MOUTH_PROFILE = [
    [1.00, 0.00, WORM_MAT_LIP, 0.95],
    [1.03, 0.22, WORM_MAT_LIP, 0.98],
    [1.01, 0.48, WORM_MAT_LIP, 1.00],
    [0.94, 0.62, WORM_MAT_LIP, 0.92],
    [0.85, 0.48, WORM_MAT_MOUTH, 0.62],
    [0.76, 0.10, WORM_MAT_MOUTH, 0.44],
    [0.66, -0.55, WORM_MAT_MOUTH, 0.32],
    [0.54, -1.35, WORM_MAT_MOUTH, 0.23],
    [0.41, -2.25, WORM_MAT_MOUTH, 0.16],
    [0.28, -3.15, WORM_MAT_MOUTH, 0.11],
    [0.15, -3.95, WORM_MAT_MOUTH, 0.07],
];

/**
 * Concentric teeth rings inside the mouth. z and length are metres at
 * default size, radius is a fraction of the rim radius, and tilt leans the
 * tooth tip forward when positive and down the throat when negative. The
 * front ring leans out toward the viewer. Deeper rings lean back, so the
 * whole mouth reads as a one-way funnel.
 */
const TEETH_RINGS = [
    { z: 0.35, radius: 0.88, count: 38, length: 0.85, tilt: 0.30 },
    { z: -0.35, radius: 0.70, count: 34, length: 0.80, tilt: -0.15 },
    { z: -1.25, radius: 0.55, count: 28, length: 0.70, tilt: -0.35 },
    { z: -2.15, radius: 0.42, count: 22, length: 0.58, tilt: -0.45 },
    { z: -3.00, radius: 0.30, count: 16, length: 0.45, tilt: -0.50 },
];

/** Sides per tooth cone. Six reads as a faceted fang at game distance. */
const TOOTH_SIDES = 6;

// -----------------------------------------------------------------------------

class Builder {
    constructor() {
        this.pos = [];
        this.uv = [];
        this.aux = [];      // (material id, baked occlusion)
        this.worm = [];     // (spineT, arc, angle, radius)
        this.idx = [];
        /** Vertex pairs that share a position across the uv seam. */
        this.seamPairs = [];
    }

    vert(x, y, z, u, v, matId, ao, spineT, arc, angle, radius) {
        this.pos.push(x, y, z);
        this.uv.push(u, v);
        this.aux.push(matId, ao);
        this.worm.push(spineT, arc, angle, radius);
        return this.pos.length / 3 - 1;
    }

    tri(a, b, c) {
        this.idx.push(a, b, c);
    }

    quad(a, b, c, d) {
        this.idx.push(a, b, c, a, c, d);
    }
}

/**
 * Area-weighted smooth normals, same pass as character/build.js. Area
 * weighting keeps long thin cap triangles from dragging pole normals sideways.
 */
function computeNormals(pos, idx) {
    const n = new Float32Array(pos.length);
    for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const fx = uy * vz - uz * vy;
        const fy = uz * vx - ux * vz;
        const fz = ux * vy - uy * vx;
        n[a] += fx; n[a + 1] += fy; n[a + 2] += fz;
        n[b] += fx; n[b + 1] += fy; n[b + 2] += fz;
        n[c] += fx; n[c + 1] += fy; n[c + 2] += fz;
    }
    for (let i = 0; i < n.length; i += 3) {
        const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
        n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
    }
    return n;
}

/**
 * Build the worm.
 *
 * @param {number} [segments] longitudinal rows along the body, default 240
 * @param {number} [radial] vertices around the body, default 28
 * @param {{length?:number, maxRadius?:number, ringPitch?:number}} [options]
 * @returns {{
 *   positions: Float32Array, normals: Float32Array, uvs: Float32Array,
 *   indices: Uint32Array, aux: Float32Array, wormData: Float32Array,
 *   vertexCount: number, triangleCount: number,
 *   segments: number, radial: number,
 *   length: number, maxRadius: number, ringPitch: number, rimRadius: number,
 *   bounds: {min: number[], max: number[]}
 * }}
 */
export function buildWormGeometry(segments, radial, options) {
    const opts = options || {};
    const rows = Math.max(16, Math.round(segments || WORM_DEFAULTS.segments));
    const around = Math.max(8, Math.round(radial || WORM_DEFAULTS.radial));
    const length = opts.length || WORM_DEFAULTS.length;
    const maxRadius = opts.maxRadius || WORM_DEFAULTS.maxRadius;
    const ringPitch = opts.ringPitch || WORM_DEFAULTS.ringPitch;
    /** Mouth and teeth dimensions scale with body width. */
    const k = maxRadius / WORM_DEFAULTS.maxRadius;
    const rimRadius = wormRadiusAt(0, maxRadius);

    const B = new Builder();
    buildBody(B, rows, around, length, maxRadius, ringPitch);
    buildMouth(B, around, length, ringPitch, rimRadius, k);
    buildTeeth(B, length, ringPitch, rimRadius, k);

    const positions = new Float32Array(B.pos);
    const indices = new Uint32Array(B.idx);
    const normals = computeNormals(positions, indices);
    weldSeamNormals(normals, B.seamPairs);

    return {
        positions,
        normals,
        uvs: new Float32Array(B.uv),
        indices,
        aux: new Float32Array(B.aux),
        wormData: new Float32Array(B.worm),
        vertexCount: positions.length / 3,
        triangleCount: indices.length / 3,
        segments: rows,
        radial: around,
        length,
        maxRadius,
        ringPitch,
        rimRadius,
        bounds: computeBounds(positions),
    };
}

/** The ringed tube from mouth rim to tail tip. */
function buildBody(B, rows, around, length, maxRadius, ringPitch) {
    let prevRow = null;

    for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        const arc = t * length;
        const z = -arc;
        const phase = (arc / ringPitch) % 1;
        const ringIndex = Math.floor(arc / ringPitch);

        // Ring plates: radius grows toward the rear edge of each plate, then
        // drops into a groove at the next plate boundary. The modulation
        // fades at the rim so the lip joins cleanly, and fades at the tail
        // where plates would turn into noise on a thin tube. The profile
        // curve is wormPlateRelief, the same curve the vertex shader adds
        // on top, so baked plates and shader relief rise together.
        const plateAmp = 0.065
            * smoothstep01(t / 0.03)
            * (1 - smoothstep01((t - 0.90) / 0.08));
        const plate = 1 + plateAmp * wormPlateRelief(phase);
        const jitter = 1 + (hash1(ringIndex * 7.13) - 0.5) * 0.03;
        const r = wormRadiusAt(t, maxRadius) * plate * jitter;

        // Grooves sit in shade. The belly sits in shade too. Round 2
        // deepened the groove floor so segment relief reads in ambient
        // light as well as in silhouette.
        const grooveAo = 0.74 + 0.26 * Math.pow(phase, 0.6);

        const row = [];
        for (let s = 0; s <= around; s++) {
            const angle = (s / around) * Math.PI * 2;
            const [x, y] = sectionPoint(angle, r);
            const topness = Math.cos(angle) * 0.5 + 0.5;
            const ao = grooveAo * (0.74 + 0.26 * topness);
            row.push(B.vert(
                x, y, z,
                arc / ringPitch, s / around,
                WORM_MAT_HIDE, ao,
                t, arc, angle, Math.hypot(x, y)
            ));
        }
        B.seamPairs.push([row[0], row[around]]);

        if (prevRow) {
            for (let s = 0; s < around; s++) {
                B.quad(prevRow[s], prevRow[s + 1], row[s + 1], row[s]);
            }
        }
        prevRow = row;
    }

    // Tail cap: one centre vertex a little past the last ring, so the taper
    // ends in a point with a clean fan.
    const cap = B.vert(
        0, 0, -length - maxRadius * 0.14,
        length / ringPitch, 0.5,
        WORM_MAT_HIDE, 0.7,
        1, length, 0, 0
    );
    for (let s = 0; s < around; s++) {
        B.tri(prevRow[s], prevRow[s + 1], cap);
    }
}

/** The rolled lip and the throat funnel inside it. */
function buildMouth(B, around, length, ringPitch, rimRadius, k) {
    let prevRow = null;

    for (const [radiusFrac, zRaw, matId, ao] of MOUTH_PROFILE) {
        const r = radiusFrac * rimRadius;
        const z = zRaw * k;
        const arc = -z;
        const spineT = clamp01(arc / length);

        const row = [];
        for (let s = 0; s <= around; s++) {
            const angle = (s / around) * Math.PI * 2;
            const [x, y] = sectionPoint(angle, r);
            row.push(B.vert(
                x, y, z,
                z / ringPitch, s / around,
                matId, ao,
                spineT, arc, angle, Math.hypot(x, y)
            ));
        }
        B.seamPairs.push([row[0], row[around]]);

        if (prevRow) {
            // Reversed winding against the body: the visible face of the
            // funnel points toward the axis and out of the mouth.
            for (let s = 0; s < around; s++) {
                B.quad(prevRow[s], row[s], row[s + 1], prevRow[s + 1]);
            }
        }
        prevRow = row;
    }

    // Throat cap, deep and dark.
    const capZ = -4.55 * k;
    const cap = B.vert(
        0, 0, capZ,
        capZ / ringPitch, 0.5,
        WORM_MAT_MOUTH, 0.04,
        clamp01(-capZ / length), -capZ, 0, 0
    );
    for (let s = 0; s < around; s++) {
        B.tri(prevRow[s], cap, prevRow[s + 1]);
    }
}

/** Concentric rings of cone teeth on the throat funnel. */
function buildTeeth(B, length, ringPitch, rimRadius, k) {
    for (let ring = 0; ring < TEETH_RINGS.length; ring++) {
        const cfg = TEETH_RINGS[ring];
        const z = cfg.z * k;
        const baseRadius = cfg.radius * rimRadius;
        const toothBaseR = (2 * Math.PI * baseRadius / cfg.count) * 0.34;
        // Stagger each ring half a tooth against its neighbours.
        const stagger = (ring % 2) * 0.5;

        for (let i = 0; i < cfg.count; i++) {
            const seed = ring * 131.7 + i * 17.31;
            const angle = ((i + stagger) / cfg.count) * Math.PI * 2
                + (hash1(seed) - 0.5) * 0.04;
            const toothLen = cfg.length * k * (0.85 + hash1(seed + 3.7) * 0.3);
            const tilt = cfg.tilt + (hash1(seed + 9.1) - 0.5) * 0.12;
            buildTooth(B, {
                angle, z, baseRadius, toothBaseR, toothLen, tilt,
                length, ringPitch,
            });
        }
    }
}

function buildTooth(B, cfg) {
    const { angle, z, baseRadius, toothBaseR, toothLen, tilt, length, ringPitch } = cfg;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);

    // Base centre on the funnel wall, using the same oval section as the body.
    const [bx, by] = sectionPoint(angle, baseRadius);

    // Tooth axis: mostly toward the spine axis, leaning by tilt along Z.
    let dx = -sinA * 0.85;
    let dy = -cosA * 0.85;
    let dz = tilt;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;

    // Base centre pushed into the wall, so the cone root stays buried when
    // the head bends. Tip lands short of the axis, leaving the throat open.
    const rootX = bx - dx * toothBaseR * 0.9;
    const rootY = by - dy * toothBaseR * 0.9;
    const rootZ = z - dz * toothBaseR * 0.9;
    const tipX = bx + dx * toothLen;
    const tipY = by + dy * toothLen;
    const tipZ = z + dz * toothLen;

    // Frame around the tooth axis. The around-body tangent is perpendicular
    // to the radial direction, and the axis lives in the radial-Z plane, so
    // the tangent is already perpendicular to the axis.
    const tx = cosA, ty = -sinA, tz = 0;
    let ux = dy * tz - dz * ty;
    let uy = dz * tx - dx * tz;
    let uz = dx * ty - dy * tx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;

    const spineT = clamp01(-z / length);
    const arc = -z;
    const u = z / ringPitch;
    const v = angle / (Math.PI * 2);

    const baseRow = [];
    for (let s = 0; s < TOOTH_SIDES; s++) {
        const phi = (s / TOOTH_SIDES) * Math.PI * 2 + 0.26;
        const c = Math.cos(phi) * toothBaseR;
        const sn = Math.sin(phi) * toothBaseR;
        const px = rootX + tx * c + ux * sn;
        const py = rootY + ty * c + uy * sn;
        const pz = rootZ + tz * c + uz * sn;
        baseRow.push(B.vert(
            px, py, pz, u, v,
            WORM_MAT_TEETH, 0.38,
            spineT, arc, angle, Math.hypot(px, py)
        ));
    }
    const tip = B.vert(
        tipX, tipY, tipZ, u, v,
        WORM_MAT_TEETH, 1.0,
        spineT, arc, angle, Math.hypot(tipX, tipY)
    );

    for (let s = 0; s < TOOTH_SIDES; s++) {
        const s2 = (s + 1) % TOOTH_SIDES;
        B.tri(baseRow[s], baseRow[s2], tip);
    }
}

/**
 * Oval cross-section point at an angle, 0 at the top of the back. The top
 * flattens a little where the rider stands, and the belly flattens where it
 * drags through sand.
 */
function sectionPoint(angle, r) {
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    let x = sinA * r;
    let y = cosA * r * 0.94;
    if (cosA > 0.7) {
        const f = (cosA - 0.7) / 0.3;
        y -= r * 0.05 * f * f;
    } else if (cosA < -0.7) {
        const f = (-cosA - 0.7) / 0.3;
        y += r * 0.04 * f * f;
    }
    return [x, y];
}

/**
 * Seam vertices duplicate a position for the uv wrap, so the smooth normal
 * pass sees each copy from one side only. Averaging the pair restores the
 * shared-seam smoothness the character builder gets from shared vertices.
 */
function weldSeamNormals(normals, pairs) {
    for (const [a, b] of pairs) {
        const ai = a * 3, bi = b * 3;
        let nx = normals[ai] + normals[bi];
        let ny = normals[ai + 1] + normals[bi + 1];
        let nz = normals[ai + 2] + normals[bi + 2];
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        normals[ai] = nx; normals[ai + 1] = ny; normals[ai + 2] = nz;
        normals[bi] = nx; normals[bi + 1] = ny; normals[bi + 2] = nz;
    }
}

function computeBounds(pos) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) {
        for (let axis = 0; axis < 3; axis++) {
            const value = pos[i + axis];
            if (value < min[axis]) min[axis] = value;
            if (value > max[axis]) max[axis] = value;
        }
    }
    return { min, max };
}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Hermite smoothstep on an already-normalised parameter. */
function smoothstep01(t) {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
}

/** Deterministic hash to 0..1, so every build grows the same worm. */
function hash1(n) {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
}
