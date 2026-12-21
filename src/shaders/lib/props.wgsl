// snowProps: unified GPU-instanced obstacle & ballistic debris transforms
// shared by beauty, shadow cascades, and depth prepass.
//
// propTex layout (256 x 3 RGBA32F, NEAREST, CLAMP):
//   row 0 = (posX, posY, posZ, scale)        -- scale <= 0.0001 culls cleanly
//   row 1 = (qx, qy, qz, qw)                 -- unit quaternion rotation
//   row 2 = (slotOverride, seedVal, fractureTint, tintVar)

fn propLoadRows(propTex: texture_2d<f32>, col: i32) -> array<vec4f, 3> {
    let c = clamp(col, 0, 255);
    var rows: array<vec4f, 3>;
    rows[0] = textureLoad(propTex, vec2i(c, 0), 0);
    rows[1] = textureLoad(propTex, vec2i(c, 1), 0);
    rows[2] = textureLoad(propTex, vec2i(c, 2), 0);
    return rows;
}

fn propQrot(q: vec4f, v: vec3f) -> vec3f {
    let t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
}

fn propTransformPoint(
    propTex: texture_2d<f32>,
    propCol: i32,
    propsTime: f32,
    localPos: vec3f,
    aux: vec4f
) -> vec3f {
    let rows = propLoadRows(propTex, propCol);
    let scl = rows[0].w;
    if (scl <= 0.0001) {
        return vec3f(0.0, -1000.0, 0.0);
    }

    var p = localPos;
    let effSlot = select(aux.x, rows[2].x, rows[2].x >= 0.0);
    // Subtle desert wind flutter on spice cloth banners (slot 5, intact only).
    if (abs(effSlot - 5.0) < 0.5 && aux.w > 0.3 && rows[2].z < 0.05) {
        let seedVal = rows[2].y;
        let tipMask = clamp(abs(p.x) * 0.32, 0.0, 1.0) * smoothstep(0.3, 0.72, aux.w);
        let waveA = sin(propsTime * 3.8 + p.x * 1.45 + seedVal * 6.2831853);
        let waveB = sin(propsTime * 7.3 + p.y * 2.2 - p.x * 0.9 + seedVal * 11.7);
        p.z += (waveA * 0.16 + waveB * 0.055) * tipMask;
        p.y += (waveB * 0.045) * tipMask;
    }

    let rotated = propQrot(rows[1], p * scl);
    return rows[0].xyz + rotated;
}

fn propTransformNormal(
    propTex: texture_2d<f32>,
    propCol: i32,
    localN: vec3f
) -> vec3f {
    let c = clamp(propCol, 0, 255);
    let q = textureLoad(propTex, vec2i(c, 1), 0);
    let n = propQrot(q, localN);
    let l = length(n);
    if (l < 1e-7) {
        return vec3f(0.0, 1.0, 0.0);
    }
    return n / max(l, 1e-8);
}
