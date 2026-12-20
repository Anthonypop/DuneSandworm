// The garments: surface reconstructed from the simulated node grid.
//
// `position` carries no position at all. It is `(u, v, panelIndex)`.
// Everything spatial comes out of `sampleCloth`, which is why a coarse
// verlet solve can be drawn as a smooth surface with no visible faceting.
// Panels: robe train, cloak, two sleeves, and the long scarf.
//
// Emits the same varyings as char.vertex.wgsl so both share one fragment
// shader. Colour lives in the fragment palette by material slot. Slot 5 is
// the trim and scarf slot, recoloured spice orange in the palette.
//
// Round 2 scarf work lives here because the fragment path is shared with
// the whole rider. Three cheap vertex terms carry it:
//
//   backlit glow  sunDir is already bound to the cloth material every
//                 frame, so the vertex stage can measure how directly
//                 the camera looks through the scarf toward the sun and
//                 lift the occlusion channel where thin cloth would
//                 transmit. The fragment ambient and spell terms read
//                 that channel, so the scarf warms up against the sun
//                 with zero fragment changes.
//   weave ribs    the normal tilts in fine ribs along the scarf length,
//                 and the weave UV stretches so weft rows run denser
//                 than warp columns. Together they read as coarse
//                 hand-woven cloth at chase camera distance.
//   woven border  pinstripes near the ribbon edges and a band near the
//                 tip ride in the same occlusion channel, the way a
//                 darker dyed border thread would sit in the weave.

#include<snowCharSkin>

attribute position: vec3f;   // (u, v, panel index)
attribute uv: vec2f;         // weave coordinates
attribute aux: vec2f;        // (material id, baked occlusion)

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform sunDir: vec3f;
/// Per panel: (first row in the transform texture, cols, rows, unused).
uniform panelParams: array<vec4f, 6>;

var charTex: texture_2d<f32>;
var charTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let pp = uniforms.panelParams[i32(vertexInputs.position.z)];
    let u = vertexInputs.position.x;
    let v = vertexInputs.position.y;
    let s = sampleCloth(
        charTex, i32(pp.x), i32(pp.y), i32(pp.z), u, v
    );

    // A collapsed ring can hand back a zero or NaN normal for a frame.
    // Guard it here so one bad node never blacks out a whole panel.
    var nrm = s.nrm;
    if (!(dot(nrm, nrm) > 1e-6)) {
        nrm = vec3f(0.0, 1.0, 0.0);
    }
    nrm = normalize(nrm);

    var aux = vertexInputs.aux;
    var weaveUV = vertexInputs.uv;
    var pos = s.pos;

    let isScarf = aux.x > 4.5 && aux.x < 5.5;
    let isCloak = aux.x > 0.5 && aux.x < 1.5;

    if (isScarf) {
        // Face factor: 1 at the middle of each wide face (u 0 and 0.5),
        // 0 at the thin ribbon edges (u 0.25 and 0.75). Edges and tip
        // are the thinnest cloth, so they transmit the most.
        let face = abs(cos(6.28318530718 * u));
        let thin = mix(1.0, 0.45, face);

        // Backlit measure: high when the view ray runs toward the sun
        // through the cloth. The grazing term adds the bright edge a
        // thin sheet shows when it turns side-on to the light.
        let viewRay = normalize(pos - uniforms.cameraPos);
        let toSun = clamp(dot(viewRay, uniforms.sunDir), 0.0, 1.0);
        let backlit = pow(toSun, 3.0);
        let graze = 1.0 - abs(dot(nrm, viewRay));

        // Length gradient first: a gentle darken toward the tip sells
        // streaming length from the chase camera. Then the transmission
        // lift, strongest at the tip and the edges, capped so ambient
        // never blows past the sun term.
        aux.y *= mix(1.0, 0.84, pow(v, 1.5));
        let transmit = backlit * (0.35 + 0.85 * v) * (0.55 + 0.45 * thin)
                     + backlit * graze * 0.35;
        aux.y *= 1.0 + transmit;

        // Woven border: two dark pinstripes just inside each edge and
        // one band above the tip, dyed-thread style. Smoothsteps keep
        // the stripes soft at render grid resolution.
        let stripe = smoothstep(0.10, 0.20, face) * (1.0 - smoothstep(0.30, 0.42, face));
        aux.y *= 1.0 - 0.22 * stripe;
        let tipBand = smoothstep(0.86, 0.90, v) * (1.0 - smoothstep(0.94, 0.98, v));
        aux.y *= 1.0 - 0.18 * tipBand;
        aux.y = min(aux.y, 2.1);

        // Weave ribs: tilt the normal across fine ribs running along
        // the length, and stretch the weave UV so weft rows pack
        // denser than warp columns. Rib phase follows v, so the ribs
        // travel with the cloth and never swim.
        var tanV = cross(nrm, s.tanU);
        if (!(dot(tanV, tanV) > 1e-6)) { tanV = vec3f(0.0, 0.0, 1.0); }
        tanV = normalize(tanV);
        let rib = sin(v * 110.0) * 0.10 * (0.4 + 0.6 * face);
        nrm = normalize(nrm + tanV * rib);
        // A whisper of real displacement keeps the silhouette alive at
        // the edges, where the normal tilt alone goes quiet.
        pos += nrm * (sin(v * 110.0 + 1.5707963) * 0.0012 * thin);
        weaveUV = vec2f(weaveUV.x * 0.85, weaveUV.y * 1.30);
    }

    if (isCloak) {
        // The cloak shares the backlit lift at a whisper of the scarf
        // strength. It is heavier cloth, and the hem catching sun from
        // behind is enough to separate it from the robe train.
        let viewRay = normalize(pos - uniforms.cameraPos);
        let toSun = clamp(dot(viewRay, uniforms.sunDir), 0.0, 1.0);
        aux.y *= 1.0 + pow(toSun, 3.0) * 0.30 * v;
        aux.y = min(aux.y, 1.6);
    }

    vertexOutputs.vWorld = pos;
    vertexOutputs.vNormal = nrm;
    vertexOutputs.vUV = weaveUV;
    vertexOutputs.vAux = aux;
    vertexOutputs.vViewDist = distance(pos, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(pos, 1.0);
}
