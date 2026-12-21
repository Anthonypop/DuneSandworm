// snowWorm: shared spine placement for beauty, depth and prepass.
// Spine texture 96 x 4: row0 xyz+arc, row1 right xyz+radiusScale,
// row2 up xyz+mouth01, row3 reserved zeros.
fn wormStation(wormTex: texture_2d<f32>, col: i32) -> array<vec4f, 4> {
    let c = clamp(col, 0, 95);
    var rows: array<vec4f, 4>;
    rows[0] = textureLoad(wormTex, vec2i(c, 0), 0);
    rows[1] = textureLoad(wormTex, vec2i(c, 1), 0);
    rows[2] = textureLoad(wormTex, vec2i(c, 2), 0);
    rows[3] = textureLoad(wormTex, vec2i(c, 3), 0);
    return rows;
}

fn wormSafeAxis(v: vec3f, fallback: vec3f) -> vec3f {
    let l = length(v);
    if (l < 1e-7) { return fallback; }
    return v / max(l, 1e-8);
}

// localPos: x,y cross-section offset, z small local offset along fwd relative to spineT.
// wormData: (spineT, arc, ang, rad).
fn wormSkinPoint(
    wormTex: texture_2d<f32>,
    wormCount: f32,
    wormTime: f32,
    wormData: vec4f,
    localPos: vec3f
) -> vec3f {
    let spineT = wormData.x;
    let arc = wormData.y;
    let ang = wormData.z;
    let denom = max(wormCount - 1.0, 1.0);
    let fcol = clamp(spineT, 0.0, 1.0) * denom;
    let c0 = i32(floor(fcol));
    let c1 = min(c0 + 1, 95);
    let t = fcol - floor(fcol);
    let s0 = wormStation(wormTex, c0);
    let s1 = wormStation(wormTex, c1);
    let centre = mix(s0[0].xyz, s1[0].xyz, t);
    let right = wormSafeAxis(mix(s0[1].xyz, s1[1].xyz, t), vec3f(1.0, 0.0, 0.0));
    let up = wormSafeAxis(mix(s0[2].xyz, s1[2].xyz, t), vec3f(0.0, 1.0, 0.0));
    let fwd = wormSafeAxis(cross(right, up), vec3f(0.0, 0.0, 1.0));
    let scale = clamp(mix(s0[1].w, s1[1].w, t), 0.05, 2.0);
    let mouth01 = clamp(mix(s0[2].w, s1[2].w, t), 0.0, 1.0);

    // 3-lobe Shai-Hulud jaw flare at head, smoothly zeroed well before RIDER_ARC = 13.
    let headMask = smoothstep(0.13, 0.0, spineT);
    let flare = 1.0 + mouth01 * headMask * (0.22 + 0.045 * cos(ang * 3.0));

    // Muscular peristaltic pulse, strictly masked to 0 across the flat rider saddle.
    let dSad = max(0.0, abs(arc - 13.0) - 1.5);
    let saddleMask = exp(-(dSad * dSad) / (2.8 * 2.8));
    let pulse = 1.0 + 0.030 * sin(arc * 0.85 - wormTime * 4.2)
        * (1.0 - saddleMask)
        * smoothstep(2.0, 7.0, arc)
        * smoothstep(63.0, 54.0, arc);

    let radScale = scale * flare * pulse;
    return centre + (right * localPos.x + up * localPos.y) * radScale + fwd * (localPos.z * scale);
}

fn wormSkinNormal(
    wormTex: texture_2d<f32>,
    wormCount: f32,
    wormData: vec4f,
    localN: vec3f
) -> vec3f {
    let spineT = wormData.x;
    let denom = max(wormCount - 1.0, 1.0);
    let fcol = clamp(spineT, 0.0, 1.0) * denom;
    let c0 = i32(floor(fcol));
    let c1 = min(c0 + 1, 95);
    let t = fcol - floor(fcol);
    let s0 = wormStation(wormTex, c0);
    let s1 = wormStation(wormTex, c1);
    let right = wormSafeAxis(mix(s0[1].xyz, s1[1].xyz, t), vec3f(1.0, 0.0, 0.0));
    let up = wormSafeAxis(mix(s0[2].xyz, s1[2].xyz, t), vec3f(0.0, 1.0, 0.0));
    let fwd = wormSafeAxis(cross(right, up), vec3f(0.0, 0.0, 1.0));
    let n = right * localN.x + up * localN.y + fwd * localN.z;
    return wormSafeAxis(n, vec3f(0.0, 1.0, 0.0));
}
