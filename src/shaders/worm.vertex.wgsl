#include<snowWorm>
attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;
attribute aux: vec2f;
attribute wormData: vec4f;
uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform wormCount: f32;
uniform wormTime: f32;
var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;
varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vWorm: vec4f;
varying vViewDist: f32;
@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormSkinPoint(wormTex, uniforms.wormCount, uniforms.wormTime, vertexInputs.wormData, vertexInputs.position);
    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = wormSkinNormal(wormTex, uniforms.wormCount, vertexInputs.wormData, vertexInputs.normal);
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vAux = vertexInputs.aux;
    vertexOutputs.vWorm = vertexInputs.wormData;
    vertexOutputs.vViewDist = length(uniforms.cameraPos - world);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
