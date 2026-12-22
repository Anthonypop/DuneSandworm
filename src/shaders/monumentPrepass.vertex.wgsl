attribute position: vec3f;
attribute uv: vec2f;
attribute aux: vec4f;

uniform viewProjection: mat4x4f;

var propTex: texture_2d<f32>;
var propTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

fn monQrot(q: vec4f, v: vec3f) -> vec3f {
    let t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var world = vertexInputs.position;
    if (vertexInputs.uv.x >= 0.0) {
        let col = clamp(i32(vertexInputs.uv.x + 0.5), 0, 63);
        let r0 = textureLoad(propTex, vec2i(col, 0), 0);
        let r1 = textureLoad(propTex, vec2i(col, 1), 0);
        let scl = r0.w;
        if (scl <= 0.0001) {
            world = vec3f(0.0, -1000.0, 0.0);
        } else {
            world = r0.xyz + monQrot(r1, vertexInputs.position * scl);
        }
    }
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
