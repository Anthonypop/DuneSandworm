// Sand spray billboards.
//
// The mesh carries no geometry: `position` is (particle index, cornerX, cornerY)
// and every corner is placed here from the particle data texture. That keeps the
// vertex buffer static and the per-frame traffic down to eight floats per live
// grain.
//
// Kind rides in the state row: 0 fine dust, 1 coarse grain, 2 ambient mote.
// Dust and grains spin as they fly. Motes hold still and pulse gently, the
// way a speck catching the light brightens and dims while it drifts.

attribute position: vec3f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform camRight: vec3f;
uniform camUp: vec3f;

var sprayTex: texture_2d<f32>;
var sprayTexSampler: sampler;

varying vWorld: vec3f;
varying vCorner: vec2f;
varying vState: vec4f;   // (age01, seed, kind, alpha)
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let i = i32(vertexInputs.position.x);
    let corner = vertexInputs.position.yz;

    let a = textureLoad(sprayTex, vec2i(i, 0), 0);
    let b = textureLoad(sprayTex, vec2i(i, 1), 0);

    let grain01 = clamp(b.z, 0.0, 1.0);
    let mote = step(1.5, b.z);

    // A dead grain has size zero, which collapses all four corners onto one
    // point. The rasteriser then produces no fragments at all, which is a
    // cheaper way to skip a particle than any branch would be.
    let centreDist = distance(a.xyz, uniforms.cameraPos);

    // Angular size clamp. A dust puff drifting through the camera plane
    // would otherwise fill the screen with one flat disc for a frame.
    // Capping radius as a share of view distance keeps the curtain
    // enveloping when the camera rides inside it, with the disc edge
    // staying a shape instead of a wall. Motes are tiny already and keep
    // their true size, with a slow pulse hashed off the seed.
    let clampShare = mix(0.30, 0.18, grain01);
    var radius = min(a.w, max(0.02, centreDist * clampShare));
    let pulse = 1.0 + 0.30 * sin(b.x * 37.0 + b.y * 43.0);
    radius = mix(radius, a.w * pulse, mote);

    // Spin, hashed off the seed, so a burst is not four hundred identical
    // discs. Rotating the corner rather than the texture keeps the billboard
    // square-free. Dust turns slowly as it hangs and disperses. Coarse
    // grains tumble faster on their arc. Motes barely turn at all.
    let spin = mix(mix(1.1, 3.2, grain01), 0.15, mote);
    let ang = b.y * 6.28318530718 + b.x * (b.y - 0.5) * spin;
    let cs = cos(ang);
    let sn = sin(ang);
    let rc = vec2f(corner.x * cs - corner.y * sn, corner.x * sn + corner.y * cs);

    let world = a.xyz + (uniforms.camRight * rc.x + uniforms.camUp * rc.y) * radius;

    vertexOutputs.vWorld = world;
    vertexOutputs.vCorner = corner;
    vertexOutputs.vState = b;
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
