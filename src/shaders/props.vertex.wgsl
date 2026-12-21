#include<snowProps>
attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute aux: vec4f;
uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform propsTime: f32;
var propTex: texture_2d<f32>;
var propTexSampler: sampler;
varying vWorld: vec3f;
varying vNormal: vec3f;
varying vAux: vec4f;
varying vPropMeta: vec4f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let col = clamp(i32(vertexInputs.uv.x + 0.5), 0, 255);
    let rows = propLoadRows(propTex, col);
    let world = propTransformPoint(
        propTex, col, uniforms.propsTime, vertexInputs.position, vertexInputs.aux
    );
    let worldN = propTransformNormal(propTex, col, vertexInputs.normal);
    let effSlot = select(vertexInputs.aux.x, rows[2].x, rows[2].x >= 0.0);

    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = worldN;
    vertexOutputs.vAux = vec4f(effSlot, vertexInputs.aux.y, vertexInputs.aux.z, vertexInputs.aux.w);
    vertexOutputs.vPropMeta = vec4f(rows[2].y, rows[2].z, rows[2].w, vertexInputs.uv.y);
    vertexOutputs.vViewDist = length(uniforms.cameraPos - world);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
