"""
Blender 5.3 headless baker for original SANDWORM 4-wing desert reconnaissance skimmers.

Outputs `src/world/skimmerMesh.js` containing base64-encoded interleaved float/index data
for a sleek dragonfly-inspired desert ornithopter (~750-1100 triangles, 100% outward
Babylon left-handed winding, BVH raycast AO):
  - Forward-facing along +Z, Up along +Y, Right along +X
  - uv.x = matId (0 dark carbon fuselage, 1 canopy glass, 2 bronze ribs/skids, 3 articulated wing)
  - uv.y = baked ambient occlusion (0.25..1.0)
  - uv2.x = signed wing span weight (-1 left tip .. 0 root .. +1 right tip, 0 for fuselage)
  - uv2.y = wing pair phase (+1 fore wing, -1 aft wing, 0 fuselage)

Run:
  "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python tools/build_skimmers.py
"""

import base64
import math
import os
import struct
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

OUT_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "world", "skimmerMesh.js")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def add_loft(bm, rings, mat_id, wing_side=0.0, wing_pair=0.0, span_weights=None, cap_start=True, cap_end=True):
    """Add a closed loft along rings of (x, y, z) in Babylon space (Z fwd, Y up, X right)."""
    # Store directly in Blender (X, Y, Z) == Babylon (X, Y, Z) and orient outward
    mat_layer = bm.verts.layers.float.get("mat_id") or bm.verts.layers.float.new("mat_id")
    ws_layer = bm.verts.layers.float.get("wing_span") or bm.verts.layers.float.new("wing_span")
    wp_layer = bm.verts.layers.float.get("wing_pair") or bm.verts.layers.float.new("wing_pair")

    n_rings = len(rings)
    n_seg = len(rings[0])
    v_rings = []
    for ri, ring in enumerate(rings):
        sw = span_weights[ri] if span_weights else 0.0
        vr = []
        for p in ring:
            v = bm.verts.new(Vector(p))
            v[mat_layer] = float(mat_id)
            v[ws_layer] = float(sw * wing_side)
            v[wp_layer] = float(wing_pair)
            vr.append(v)
        v_rings.append(vr)

    for ri in range(n_rings - 1):
        r0 = v_rings[ri]
        r1 = v_rings[ri + 1]
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            try:
                bm.faces.new((r0[si], r0[sj], r1[sj], r1[si]))
            except ValueError:
                pass

    if cap_start:
        c0 = Vector((0, 0, 0))
        for p in rings[0]:
            c0 += Vector(p)
        c0 /= n_seg
        vc = bm.verts.new(c0)
        vc[mat_layer] = float(mat_id)
        vc[ws_layer] = float((span_weights[0] if span_weights else 0.0) * wing_side)
        vc[wp_layer] = float(wing_pair)
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            try:
                bm.faces.new((vc, v_rings[0][sj], v_rings[0][si]))
            except ValueError:
                pass

    if cap_end:
        c1 = Vector((0, 0, 0))
        for p in rings[-1]:
            c1 += Vector(p)
        c1 /= n_seg
        vc = bm.verts.new(c1)
        vc[mat_layer] = float(mat_id)
        vc[ws_layer] = float((span_weights[-1] if span_weights else 0.0) * wing_side)
        vc[wp_layer] = float(wing_pair)
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            try:
                bm.faces.new((vc, v_rings[-1][si], v_rings[-1][sj]))
            except ValueError:
                pass


def ellipse_ring(cx, cy, cz, rx, ry, n_seg=8, top_pinch=0.0):
    pts = []
    for i in range(n_seg):
        a = (i / n_seg) * math.tau
        ca = math.cos(a)
        sa = math.sin(a)
        x = cx + ca * rx * (1.0 - top_pinch * max(0.0, sa))
        y = cy + sa * ry
        pts.append((x, y, cz))
    return pts


def build_skimmer():
    bm = bmesh.new()

    # 1. Fuselage hull (sleek faceted insectoid hull + long tapered tail boom, length ~11.4 m)
    hull_specs = [
        # (z, cy, rx, ry, top_pinch)
        ( 4.10, -0.08, 0.22, 0.16, 0.15),  # nose tip
        ( 3.45, -0.02, 0.62, 0.42, 0.20),  # forward nose chin
        ( 2.25,  0.04, 1.04, 0.66, 0.18),  # cockpit widest
        ( 0.85,  0.14, 1.12, 0.78, 0.14),  # wing-root thorax
        (-0.85,  0.12, 0.96, 0.68, 0.16),  # rear engine bay
        (-2.45,  0.10, 0.56, 0.42, 0.20),  # aft fuselage taper
        (-4.60,  0.18, 0.28, 0.24, 0.15),  # slender tail boom
        (-7.15,  0.28, 0.14, 0.15, 0.10),  # tail tip
    ]
    hull_rings = [ellipse_ring(0.0, cy, z, rx, ry, 8, tp) for (z, cy, rx, ry, tp) in hull_specs]
    add_loft(bm, hull_rings, mat_id=0)

    # 2. Faceted forward canopy dome (mat_id = 1 reflective obsidian-gold glass)
    canopy_specs = [
        (3.55, 0.14, 0.42, 0.18, 0.25),
        (2.55, 0.34, 0.88, 0.42, 0.22),
        (1.45, 0.50, 0.92, 0.44, 0.18),
        (0.45, 0.46, 0.68, 0.30, 0.20),
    ]
    canopy_rings = [ellipse_ring(0.0, cy, z, rx, ry, 8, tp) for (z, cy, rx, ry, tp) in canopy_specs]
    add_loft(bm, canopy_rings, mat_id=1)

    # 3. Dorsal bronze spine ridge & twin ventral skids + twin V-tail stabilizers (mat_id = 2)
    spine_specs = [
        ( 0.80, 0.78, 0.24, 0.16, 0.3),
        (-0.80, 0.72, 0.30, 0.18, 0.3),
        (-2.60, 0.52, 0.18, 0.14, 0.3),
        (-5.80, 0.42, 0.08, 0.08, 0.2),
    ]
    add_loft(bm, [ellipse_ring(0.0, cy, z, rx, ry, 6, tp) for (z, cy, rx, ry, tp) in spine_specs], mat_id=2)

    # Twin ventral landing skids
    for side in (-1.0, 1.0):
        skid_rings = [
            ellipse_ring(side * 0.72, -0.78,  2.20, 0.07, 0.06, 6),
            ellipse_ring(side * 0.78, -0.82,  0.40, 0.08, 0.07, 6),
            ellipse_ring(side * 0.76, -0.78, -1.65, 0.07, 0.06, 6),
        ]
        add_loft(bm, skid_rings, mat_id=2)

    # Twin V-tail fins at the end of the tail boom
    for side in (-1.0, 1.0):
        fin_rings = []
        for fi, (span, chord, thick, dz, dy) in enumerate([
            (0.10, 0.85, 0.08, -6.25, 0.30),
            (0.95, 0.58, 0.05, -6.70, 0.86),
            (1.95, 0.26, 0.025, -7.25, 1.48),
        ]):
            x = side * span
            ring = [
                (x, dy, dz + chord * 0.5),
                (x, dy + thick, dz),
                (x, dy, dz - chord * 0.5),
                (x, dy - thick, dz),
            ]
            fin_rings.append(ring)
        add_loft(bm, fin_rings, mat_id=2)

    # 4. Four articulated slender dragonfly wings (2 fore + 2 aft, wingspan ~17.6 m!)
    # Swept airfoil cross-sections with smooth span weights (0 at root -> 1 at tip)
    wing_pairs = [
        # (z_root, y_root, pair_sign, span_len, sweep_back, root_chord, tip_chord)
        ( 0.82, 0.38,  1.0, 8.80, -1.10, 0.78, 0.14),  # Fore wings
        (-0.55, 0.32, -1.0, 7.60, -1.65, 0.68, 0.12),  # Aft wings
    ]
    for z_root, y_root, pair_sign, span_len, sweep, r_chord, t_chord in wing_pairs:
        for side in (-1.0, 1.0):
            rings = []
            weights = []
            stations = [0.0, 0.16, 0.38, 0.64, 0.86, 1.0]
            for st in stations:
                x = side * (0.85 + st * span_len)
                z = z_root + st * sweep
                y = y_root + st * 0.22 - st * st * 0.12
                chord = r_chord * (1.0 - st * 0.68) + t_chord * st * 0.68
                if st > 0.12 and st < 0.70:
                    chord *= 1.12  # slight dragonfly paddle swell mid-wing
                thick = 0.055 * (1.0 - st * 0.72) + 0.012
                ring = [
                    (x, y, z + chord * 0.44),
                    (x, y + thick, z + chord * 0.08),
                    (x, y + thick * 0.45, z - chord * 0.32),
                    (x, y, z - chord * 0.56),
                    (x, y - thick * 0.55, z - chord * 0.15),
                    (x, y - thick * 0.85, z + chord * 0.15),
                ]
                rings.append(ring)
                weights.append(st)
            add_loft(bm, rings, mat_id=3, wing_side=side, wing_pair=pair_sign, span_weights=weights)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bm.normal_update()

    # Verify outward winding via signed volume of closed shells
    signed_vol = 0.0
    for f in bm.faces:
        v0, v1, v2 = f.verts[0].co, f.verts[1].co, f.verts[2].co
        signed_vol += v0.dot(v1.cross(v2)) / 6.0
    if signed_vol < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.normal_update()

    # Bake 24-ray hemisphere BVH AO
    bvh = BVHTree.FromBMesh(bm)
    hemi_dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for k in range(24):
        y = 1.0 - (k + 0.5) / 24.0
        r = math.sqrt(max(0.0, 1.0 - y * y))
        th = golden * k
        hemi_dirs.append(Vector((math.cos(th) * r, y, math.sin(th) * r)))

    mat_layer = bm.verts.layers.float["mat_id"]
    ws_layer = bm.verts.layers.float["wing_span"]
    wp_layer = bm.verts.layers.float["wing_pair"]

    positions = []
    normals = []
    uvs = []
    uvs2 = []
    indices = []

    for vi, v in enumerate(bm.verts):
        p = v.co
        n = v.normal.normalized() if v.normal.length > 1e-6 else Vector((0, 1, 0))
        # Build tangent basis for hemisphere AO
        up = Vector((1, 0, 0)) if abs(n.y) > 0.92 else Vector((0, 1, 0))
        t = up.cross(n).normalized()
        b = n.cross(t).normalized()
        hits = 0
        origin = p + n * 0.03
        for d in hemi_dirs:
            wd = (t * d.x + n * d.y + b * d.z).normalized()
            hit = bvh.ray_cast(origin, wd, 4.5)
            if hit[0] is not None:
                hits += 1
        ao = max(0.28, 1.0 - (hits / len(hemi_dirs)) * 0.72)

        positions.extend((p.x, p.y, p.z))
        normals.extend((n.x, n.y, n.z))
        uvs.extend((v[mat_layer], ao))
        uvs2.extend((v[ws_layer], v[wp_layer]))

    # Convert right-handed Blender CCW outward winding to Babylon LH outward winding:
    # In Babylon LH (front-face = CW in LH = swapped pair (i0, i2, i1))
    for f in bm.faces:
        i0, i1, i2 = f.verts[0].index, f.verts[1].index, f.verts[2].index
        indices.extend((i0, i2, i1))

    tri_count = len(indices) // 3
    vert_count = len(positions) // 3
    print(f"[skimmer] baked {vert_count} verts, {tri_count} tris, signedVol={signed_vol:.3f}")

    def b64_f32(arr):
        return base64.b64encode(struct.pack(f"<{len(arr)}f", *arr)).decode("ascii")

    def b64_u16(arr):
        return base64.b64encode(struct.pack(f"<{len(arr)}H", *arr)).decode("ascii")

    js = f"""// Auto-generated by tools/build_skimmers.py (Blender 5.3 headless).
// Original 4-wing dragonfly-inspired desert reconnaissance skimmer ({tri_count} tris).
// Outward Babylon LH winding; uv=(matId, ao), uv2=(signedWingSpan, wingPairPhase).

export const SKIMMER_META = {{
    vertices: {vert_count},
    triangles: {tri_count},
}};

const RAW = {{
    pos: "{b64_f32(positions)}",
    nrm: "{b64_f32(normals)}",
    uv: "{b64_f32(uvs)}",
    uv2: "{b64_f32(uvs2)}",
    idx: "{b64_u16(indices)}",
}};

function decodeF32(b64) {{
    const bin = typeof Buffer !== "undefined"
        ? Buffer.from(b64, "base64")
        : Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const copy = new Uint8Array(bin.length);
    copy.set(bin);
    return new Float32Array(copy.buffer);
}}

function decodeU16(b64) {{
    const bin = typeof Buffer !== "undefined"
        ? Buffer.from(b64, "base64")
        : Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const copy = new Uint8Array(bin.length);
    copy.set(bin);
    return new Uint16Array(copy.buffer);
}}

export function decodeSkimmerMesh() {{
    return {{
        positions: decodeF32(RAW.pos),
        normals: decodeF32(RAW.nrm),
        uvs: decodeF32(RAW.uv),
        uvs2: decodeF32(RAW.uv2),
        indices: new Uint32Array(decodeU16(RAW.idx)),
        triangles: SKIMMER_META.triangles,
        vertices: SKIMMER_META.vertices,
    }};
}}
"""
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write(js)
    print(f"[skimmer] wrote {OUT_PATH} ({len(js)} bytes)")
    bm.free()


if __name__ == "__main__":
    clear_scene()
    build_skimmer()
