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
// localPos: x,y around body, z along body (mouth 0, tail -63 encoded in spineT)
fn wormSkinPoint(wormTex: texture_2d<f32>, wormCount: f32, spineT: f32, localPos: vec3f) -> vec3f {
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
    // local z only carries mouth and teeth depth near the head
    let zLocal = clamp(localPos.z, -6.0, 0.5);
    return centre + right * localPos.x * scale + up * localPos.y * scale + fwd * zLocal * step(spineT, 0.12);
}
fn wormSkinNormal(wormTex: texture_2d<f32>, wormCount: f32, spineT: f32, localN: vec3f) -> vec3f {
    let denom = max(wormCount - 1.0, 1.0);
    let col = i32(clamp(spineT, 0.0, 1.0) * denom + 0.5);
    let s = wormStation(wormTex, col);
    let right = wormSafeAxis(s[1].xyz, vec3f(1.0, 0.0, 0.0));
    let up = wormSafeAxis(s[2].xyz, vec3f(0.0, 1.0, 0.0));
    let fwd = wormSafeAxis(cross(right, up), vec3f(0.0, 0.0, 1.0));
    let n = right * localN.x + up * localN.y + fwd * localN.z;
    return wormSafeAxis(n, vec3f(0.0, 1.0, 0.0));
}
