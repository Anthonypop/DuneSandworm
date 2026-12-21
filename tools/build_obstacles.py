#!/usr/bin/env python3
"""
Blender 5.3 Headless Asset Baker for SANDWORM WebGPU Obstacles & Debris Chunks.

Generates:
    src/world/obstacleMeshes.js

Usage:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python tools/build_obstacles.py

Design & Coordinate System:
    - Authored in Blender Right-Handed Z-up meters (1 unit = 1 m).
    - Exported to Babylon.js Left-Handed Y-up meters via:
          (x, y, z)_blender  ->  (x, z, y)_babylon
          (nx, ny, nz)_blend ->  (nx, nz, ny)_babylon
      Keeping triangle index order (i0, i1, i2) converts RH CCW outward winding
      into Babylon LH CW outward winding so every triangle satisfies:
          dot((v3 - v1) x (v2 - v1), N_out) > 0
    - Every closed sub-part is watertight manifold and verified for positive
      signed volume before merging.
    - Baking uses mathutils.bvhtree.BVHTree for true 32-ray hemisphere Ambient
      Occlusion, dihedral convex edge curvature wear, and normalized local height.
    - Material slots match src/world/props.js `propsAlbedo`:
          0: rock                  4: desert plant
          1: sandstone ruin        5: banner spice cloth
          2: dark wreck metal      6: glowing spice crystal
          3: rusted hull           7: pale bone and timber
"""

import base64
import json
import math
import os
import struct
import sys

import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


# ---------------------------------------------------------------------------
# Deterministic Noise & Math Helpers
# ---------------------------------------------------------------------------

def _hash3(ix, iy, iz, seed=0):
    n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1597334677) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return (n & 0xFFFFFF) / float(0x1000000)


def _fade(t):
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def _lerp(a, b, t):
    return a + (b - a) * t


def value_noise3(x, y, z, seed=0):
    ix, iy, iz = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = _fade(x - ix), _fade(y - iy), _fade(z - iz)
    c000 = _hash3(ix, iy, iz, seed)
    c100 = _hash3(ix + 1, iy, iz, seed)
    c010 = _hash3(ix, iy + 1, iz, seed)
    c110 = _hash3(ix + 1, iy + 1, iz, seed)
    c001 = _hash3(ix, iy, iz + 1, seed)
    c101 = _hash3(ix + 1, iy, iz + 1, seed)
    c011 = _hash3(ix, iy + 1, iz + 1, seed)
    c111 = _hash3(ix + 1, iy + 1, iz + 1, seed)
    x00 = _lerp(c000, c100, fx)
    x10 = _lerp(c010, c110, fx)
    x01 = _lerp(c001, c101, fx)
    x11 = _lerp(c011, c111, fx)
    y0 = _lerp(x00, x10, fy)
    y1 = _lerp(x01, x11, fy)
    return _lerp(y0, y1, fz) * 2.0 - 1.0


def fbm3(x, y, z, octaves=3, seed=0):
    amp = 0.5
    freq = 1.0
    total = 0.0
    norm = 0.0
    for o in range(octaves):
        total += amp * value_noise3(x * freq, y * freq, z * freq, seed + o * 31)
        norm += amp
        amp *= 0.5
        freq *= 2.07
    return total / max(norm, 1e-6)


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def _fib_hemisphere_dirs(n=32):
    """Deterministic cosine-weighted Fibonacci hemisphere directions (+Z up)."""
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        # Cosine-weighted elevation: sin^2(theta) = (i + 0.5) / n
        u = (i + 0.5) / float(n)
        r = math.sqrt(u)
        z = math.sqrt(max(1.0 - u, 1e-6))
        phi = golden * i
        dirs.append(Vector((r * math.cos(phi), r * math.sin(phi), z)))
    return dirs


HEMI_DIRS_32 = _fib_hemisphere_dirs(32)


def _tangent_basis(normal):
    """Build orthonormal basis (T, B, N) from unit normal."""
    n = normal.normalized()
    up = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    t = up.cross(n).normalized()
    b = n.cross(t).normalized()
    return t, b, n


# ---------------------------------------------------------------------------
# BMesh Assembly & Sculpting Helpers
# ---------------------------------------------------------------------------

class PrototypeBuilder:
    """Collects verified closed-manifold sub-parts into one prototype BMesh."""

    def __init__(self, name, kind="obstacle", origin_mode="ground", description="", extra_meta=None):
        self.name = name
        self.kind = kind
        self.origin_mode = origin_mode
        self.description = description
        self.extra_meta = extra_meta or {}
        self.parts = []  # list of (bm, mat_slot, smooth_deg)

    def add_part(self, bm, mat_slot, smooth_deg=34.0, enforce_manifold=True):
        """Verify outward orientation & watertightness, then register sub-part."""
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.normal_update()

        # Triangulate copy temporarily if needed to check signed volume
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.normal_update()

        if enforce_manifold:
            bad_edges = [e for e in bm.edges if len(e.link_faces) != 2]
            if bad_edges:
                raise RuntimeError(
                    f"[{self.name}] Sub-part not closed manifold: {len(bad_edges)} non-manifold edges"
                )

        # Signed volume check (triangulated fans per face)
        vol = 0.0
        for f in bm.faces:
            verts = f.verts
            v0 = verts[0].co
            for i in range(1, len(verts) - 1):
                v1 = verts[i].co
                v2 = verts[i + 1].co
                vol += v0.dot(v1.cross(v2))
        vol /= 6.0
        if vol < 0.0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.normal_update()

        self.parts.append((bm, int(mat_slot), float(smooth_deg)))

    def merge(self):
        """Merge all parts into one triangulated BMesh with per-face slot & smooth_deg."""
        merged = bmesh.new()
        slot_layer = merged.faces.layers.int.new("mat_slot")
        smooth_layer = merged.faces.layers.float.new("smooth_deg")

        for part_bm, slot, smooth_deg in self.parts:
            # Triangulate each part before merging so face attributes stay exact
            bmesh.ops.triangulate(part_bm, faces=part_bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")
            part_bm.normal_update()
            vmap = {}
            for v in part_bm.verts:
                vmap[v.index] = merged.verts.new(v.co.copy())
            merged.verts.ensure_lookup_table()
            for f in part_bm.faces:
                if f.calc_area() < 1e-7:
                    continue
                try:
                    nf = merged.faces.new([vmap[v.index] for v in f.verts])
                    nf[slot_layer] = slot
                    nf[smooth_layer] = smooth_deg
                except ValueError:
                    # Skip duplicate degenerate faces
                    pass
            part_bm.free()

        self.parts.clear()
        merged.normal_update()
        return merged, slot_layer, smooth_layer


def transform_bm(bm, mat):
    bmesh.ops.transform(bm, matrix=mat, verts=bm.verts)
    return bm


def make_closed_loft(rings, cap_bottom=True, cap_top=True, cap_bottom_pt=None, cap_top_pt=None):
    """
    Create a guaranteed watertight closed BMesh from a list of 3D vertex rings.
    Each ring must have the same number of points (>= 3), ordered CCW viewed from +Z.
    """
    bm = bmesh.new()
    n_seg = len(rings[0])
    bm_rings = []
    for ring in rings:
        assert len(ring) == n_seg
        bm_rings.append([bm.verts.new(Vector(p)) for p in ring])

    for r_idx in range(len(bm_rings) - 1):
        r0 = bm_rings[r_idx]
        r1 = bm_rings[r_idx + 1]
        for i in range(n_seg):
            inext = (i + 1) % n_seg
            bm.faces.new((r0[i], r0[inext], r1[inext], r1[i]))

    if cap_bottom:
        r0 = bm_rings[0]
        if cap_bottom_pt is not None:
            vc = bm.verts.new(Vector(cap_bottom_pt))
            for i in range(n_seg):
                inext = (i + 1) % n_seg
                bm.faces.new((r0[inext], r0[i], vc))
        else:
            bm.faces.new(list(reversed(r0)))

    if cap_top:
        rt = bm_rings[-1]
        if cap_top_pt is not None:
            vc = bm.verts.new(Vector(cap_top_pt))
            for i in range(n_seg):
                inext = (i + 1) % n_seg
                bm.faces.new((rt[i], rt[inext], vc))
        else:
            bm.faces.new(rt)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def make_swept_tube(
    points,
    profile_2d,
    scales=None,
    twists=None,
    cap_start=True,
    cap_end=True,
    end_tip_offset=0.0,
    start_tip_offset=0.0,
):
    """
    Sweep a closed 2D profile (list of (u, v) tuples) along a 3D centerline
    using parallel transport frames so there are no Frenet flip glitches.
    """
    n = len(points)
    pts = [Vector(p) for p in points]
    if scales is None:
        scales = [(1.0, 1.0)] * n
    if twists is None:
        twists = [0.0] * n

    # Compute tangents
    tangents = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        tangents.append(t.normalized())

    # Initial frame
    t0 = tangents[0]
    ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    u_vec = ref.cross(t0).normalized()
    v_vec = t0.cross(u_vec).normalized()

    rings = []
    for i in range(n):
        if i > 0:
            rot = tangents[i - 1].rotation_difference(tangents[i])
            u_vec = (rot @ u_vec).normalized()
            v_vec = tangents[i].cross(u_vec).normalized()
            u_vec = v_vec.cross(tangents[i]).normalized()

        sx, sy = scales[i] if isinstance(scales[i], (tuple, list)) else (scales[i], scales[i])
        tw = twists[i]
        ct, st = math.cos(tw), math.sin(tw)
        ring = []
        for px, py in profile_2d:
            rx = (px * ct - py * st) * sx
            ry = (px * st + py * ct) * sy
            ring.append(pts[i] + u_vec * rx + v_vec * ry)
        rings.append(ring)

    cap_bot_pt = pts[0] - tangents[0] * start_tip_offset if start_tip_offset > 0 else None
    cap_top_pt = pts[-1] + tangents[-1] * end_tip_offset if end_tip_offset > 0 else None
    return make_closed_loft(rings, cap_bottom=cap_start, cap_top=cap_end,
                            cap_bottom_pt=cap_bot_pt, cap_top_pt=cap_top_pt)


def make_beveled_block(sx, sy, sz, bevel_w=0.12, bevel_segs=1, noise_amp=0.0, seed=0):
    """Create a beveled solid block centered at origin with optional erosion noise."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel_w > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_w,
            offset_type="OFFSET",
            segments=bevel_segs,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    if noise_amp > 0.0:
        for v in bm.verts:
            p = v.co
            v.co += Vector((
                fbm3(p.x * 0.9, p.y * 0.9, p.z * 0.9, 2, seed + 1),
                fbm3(p.x * 0.9, p.y * 0.9, p.z * 0.9, 2, seed + 7),
                fbm3(p.x * 0.9, p.y * 0.9, p.z * 0.9, 2, seed + 13),
            )) * noise_amp
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bisect_fracture(bm, plane_co, plane_no, rough_amp=0.0, seed=0):
    """Slice a closed BMesh along a fracture plane and cap cleanly (watertight)."""
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    res = bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        dist=1e-4,
        plane_co=Vector(plane_co),
        plane_no=Vector(plane_no).normalized(),
        use_snap_center=False,
        clear_outer=True,
        clear_inner=False,
    )
    cut_edges = [g for g in res["geom_cut"] if isinstance(g, bmesh.types.BMEdge)]
    if cut_edges:
        bmesh.ops.contextual_create(bm, geom=cut_edges)
        # Optionally perturb cut boundary slightly along normal for jagged stone break
        if rough_amp > 0.0:
            cut_verts = [g for g in res["geom_cut"] if isinstance(g, bmesh.types.BMVert)]
            nrm = Vector(plane_no).normalized()
            for v in cut_verts:
                d = fbm3(v.co.x * 2.1, v.co.y * 2.1, v.co.z * 2.1, 2, seed)
                v.co += nrm * (d * rough_amp)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def make_faceted_boulder(rx, ry, rz, subdiv=1, seed=0, strata=0.18, flatten_planes=None):
    """Create a cleaved angular desert rock boulder (watertight)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    for v in bm.verts:
        p = v.co.copy()
        # Directional angular noise + strata step
        n1 = fbm3(p.x * 1.4, p.y * 1.4, p.z * 1.4, 3, seed)
        n2 = fbm3(p.x * 2.7 + 4.1, p.y * 2.7, p.z * 2.7, 2, seed + 17)
        step = math.sin(p.z * 7.5 + n1 * 1.2)
        step_ledge = clamp(step * 1.8, -1.0, 1.0) * strata
        rad = 1.0 + 0.28 * n1 + 0.12 * n2 + step_ledge
        v.co = Vector((p.x * rx * rad, p.y * ry * rad, p.z * rz * (1.0 + 0.20 * n1)))

    if flatten_planes:
        for plane_co, plane_no in flatten_planes:
            n = Vector(plane_no).normalized()
            c = Vector(plane_co)
            for v in bm.verts:
                d = (v.co - c).dot(n)
                if d > 0.0:
                    v.co -= n * (d * 0.88)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def make_hex_crystal(radius_base, radius_top, height, tip_height, seed=0):
    """Sharp asymmetric hexagonal spice crystal spire (24 tris)."""
    bm = bmesh.new()
    n_sides = 6
    # Asymmetric radii per hex face for authentic mineral habit
    face_scale = [1.0 + 0.14 * math.sin(i * 1.9 + seed) for i in range(n_sides)]

    bot_ring = []
    top_ring = []
    for i in range(n_sides):
        a = (i / float(n_sides)) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        fs = face_scale[i]
        # Asymmetric bevel height at the crown
        z_crown = height + 0.14 * tip_height * math.sin(i * 2.1 + seed * 1.7)
        bot_ring.append(bm.verts.new(Vector((ca * radius_base * fs, sa * radius_base * fs, 0.0))))
        top_ring.append(bm.verts.new(Vector((ca * radius_top * fs, sa * radius_top * fs, z_crown))))

    # Slight tip offset for natural chisel peak
    tip_v = bm.verts.new(Vector((
        0.18 * radius_top * math.cos(seed),
        0.18 * radius_top * math.sin(seed),
        height + tip_height,
    )))

    for i in range(n_sides):
        inext = (i + 1) % n_sides
        bm.faces.new((bot_ring[i], bot_ring[inext], top_ring[inext], top_ring[i]))
        bm.faces.new((top_ring[i], top_ring[inext], tip_v))
    bm.faces.new(list(reversed(bot_ring)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def make_cloth_banner(length, height, thickness=0.05, segs_u=4, segs_v=2, wave_amp=0.35, sag=0.45, seed=0):
    """
    Create a watertight solid billowing tattered cloth pennant extending along +X,
    hanging from z = 0 down to z = -height with a swallowtail notch at the tip.
    """
    bm = bmesh.new()
    front = []
    back = []
    for iu in range(segs_u + 1):
        u = iu / float(segs_u)
        col_f = []
        col_b = []
        for iv in range(segs_v + 1):
            v = iv / float(segs_v)
            # Taper height slightly and carve swallowtail notch at trailing edge (u=1, v=0.5)
            notch = 0.0
            if iu == segs_u and abs(v - 0.5) < 0.35:
                notch = -length * 0.24
            x = u * length + notch
            # Wind wave displacement in Y + subtle flutter
            wave = math.sin(u * 4.6 + v * 1.1 + seed) * wave_amp * (u ** 1.15)
            wave += math.sin(u * 9.0 - v * 2.3 + seed) * (wave_amp * 0.22) * u
            # Gravity sag and tattered bottom fringe
            taper_h = height * (1.0 - 0.18 * u)
            z = -v * taper_h - sag * (u ** 1.4) + 0.08 * math.sin(u * 7.5 + seed) * v
            half_t = thickness * 0.5 * (1.0 - 0.35 * u)
            col_f.append(bm.verts.new(Vector((x, wave + half_t, z))))
            col_b.append(bm.verts.new(Vector((x, wave - half_t, z))))
        front.append(col_f)
        back.append(col_b)

    # Front & back faces
    for iu in range(segs_u):
        for iv in range(segs_v):
            bm.faces.new((front[iu][iv], front[iu + 1][iv], front[iu + 1][iv + 1], front[iu][iv + 1]))
            bm.faces.new((back[iu][iv], back[iu][iv + 1], back[iu + 1][iv + 1], back[iu + 1][iv]))

    # Perimeter rim walls to make cloth strictly closed manifold
    for iu in range(segs_u):
        # Top edge (iv = 0)
        bm.faces.new((front[iu][0], back[iu][0], back[iu + 1][0], front[iu + 1][0]))
        # Bottom edge (iv = segs_v)
        bm.faces.new((front[iu][segs_v], front[iu + 1][segs_v], back[iu + 1][segs_v], back[iu][segs_v]))
    for iv in range(segs_v):
        # Pole edge (iu = 0)
        bm.faces.new((front[0][iv], front[0][iv + 1], back[0][iv + 1], back[0][iv]))
        # Trailing edge (iu = segs_u)
        bm.faces.new((front[segs_u][iv], back[segs_u][iv], back[segs_u][iv + 1], front[segs_u][iv + 1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# ---------------------------------------------------------------------------
# 10 HERO OBSTACLE PROTOTYPES
# ---------------------------------------------------------------------------

def build_rock_monolith_a():
    """
    Tall wind-carved stratified sandstone/basalt hoodoo monolith (~16.5 m tall),
    undercut waist, cantilevered horizontal strata ledges, vertical fissures,
    and 3 angular talus boulders around the base. Target: 380-440 tris. Slot 0.
    """
    pb = PrototypeBuilder(
        "rockMonolithA",
        kind="obstacle",
        origin_mode="ground",
        description="Tall 16.5 m wind-carved stratified sandstone hoodoo monolith with undercut base, ledges, fissures, and talus boulders.",
    )

    # Main hoodoo column: 12 radial x 12 vertical rings (11 quad bands + caps = 288 tris)
    n_seg = 12
    # (z, base_radius_x, base_radius_y, offset_x, offset_y, ledge_sharpness)
    profile_levels = [
        (-0.85, 3.60, 3.15,  0.00,  0.00, 0.0),  # Buried foundation flare
        ( 0.35, 3.15, 2.75,  0.08, -0.05, 0.2),  # Ground apron
        ( 1.90, 2.15, 1.90,  0.18, -0.10, 0.0),  # Wind-scoured undercut begins
        ( 3.50, 1.65, 1.50,  0.26, -0.12, 0.0),  # Deepest undercut waist
        ( 4.90, 2.55, 2.20,  0.12,  0.05, 1.0),  # Lower jutting strata shelf
        ( 6.20, 2.78, 2.35,  0.04,  0.10, 1.0),  # Broad sandstone cap ledge
        ( 7.35, 2.02, 1.78, -0.06,  0.12, 0.0),  # Recessed shale seam
        ( 9.10, 2.52, 2.12, -0.18,  0.16, 1.0),  # Mid overhanging bench
        (10.65, 1.85, 1.58, -0.25,  0.14, 0.0),  # Upper eroded notch
        (12.35, 2.10, 1.72, -0.32,  0.08, 0.9),  # High cantilevered cap
        (14.20, 1.28, 1.06, -0.44,  0.02, 0.4),  # Narrowing fractured spire
        (15.65, 0.62, 0.50, -0.56, -0.04, 0.2),  # Jagged crown collar
    ]

    rings = []
    for li, (z, rx, ry, ox, oy, ledge) in enumerate(profile_levels):
        ring = []
        for i in range(n_seg):
            a = (i / float(n_seg)) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # Angular strata crags + 2 deep vertical fissure cracks at ~0.9 rad and ~3.8 rad
            fissure1 = math.exp(-((math.sin((a - 0.92) * 0.5)) ** 2) / 0.022)
            fissure2 = math.exp(-((math.sin((a - 3.85) * 0.5)) ** 2) / 0.028)
            fissure = (fissure1 * 0.34 + fissure2 * 0.28) * clamp((z - 1.0) / 10.0, 0.15, 1.0)
            n = fbm3(ca * 1.6 + 2.3, sa * 1.6, z * 0.26, 3, seed=101)
            crag = 1.0 + 0.18 * n + 0.07 * math.cos(a * 3.0 + li * 0.25) - fissure
            # Subtle sedimentary dip tilt across X
            z_mod = z + ca * (0.28 if ledge > 0.5 else 0.12) + 0.14 * n
            ring.append((ox + ca * rx * crag, oy + sa * ry * crag, z_mod))
        rings.append(ring)

    hoodoo = make_closed_loft(
        rings,
        cap_bottom=True,
        cap_top=True,
        cap_bottom_pt=(0.0, 0.0, -1.05),
        cap_top_pt=(-0.64, -0.08, 16.55),
    )
    pb.add_part(hoodoo, mat_slot=0, smooth_deg=44.0)

    # 3 angular talus boulders resting around the undercut foot (each subdiv=1 icosphere -> 80 tris? No, let's build 18-32 tri rocks!)
    # Wait: subdiv=1 icosphere has 80 faces! For 3 boulders that's 240 tris (too much).
    # Instead, build crisp 8-seg x 3-ring cleaved talus boulders (~40 tris each -> 120 tris total)!
    talus_specs = [
        (( 2.45, -1.45, 0.45), (1.35, 1.05, 0.95),  0.4,  0.18, 201),
        ((-2.35,  1.20, 0.35), (1.20, 0.95, 0.85), -0.9, -0.15, 207),
        ((-1.15, -2.25, 0.25), (1.05, 0.82, 0.72),  1.8,  0.22, 213),
    ]
    for pos, sc, yaw, pitch, sd in talus_specs:
        # 6-seg x 3-ring closed cleaved boulder = 6*2*2 + 12 = 36 tris (40 with caps) -> wait: 6*2*2 + 2*(6-2) = 24+8 = 32 tris!
        # Let's make 7-seg x 3-ring = 7*2*2 + 2*5 = 38 tris each -> 3 * 38 = 114 tris!
        # Total = 288 + 114 = 402 tris!
        b_rings = []
        for zi, (z_f, r_f) in enumerate([(-0.9, 0.72), (0.05, 1.05), (0.85, 0.58)]):
            br = []
            for i in range(7):
                a = (i / 7.0) * math.tau + zi * 0.22
                n = fbm3(math.cos(a) * 1.5, math.sin(a) * 1.5, z_f * 1.5, 2, sd)
                r = r_f * (1.0 + 0.26 * n)
                br.append((math.cos(a) * sc[0] * r, math.sin(a) * sc[1] * r, z_f * sc[2] + 0.14 * n * sc[2]))
            b_rings.append(br)
        b_bm = make_closed_loft(b_rings, cap_bottom=True, cap_top=True)
        mat = Matrix.Translation(pos) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(pitch, 4, "X")
        transform_bm(b_bm, mat)
        pb.add_part(b_bm, mat_slot=0, smooth_deg=40.0)

    return pb


def build_rock_outcrop_b():
    """
    Broad weathered layered boulder tor / jagged sandstone outcrop cluster
    (~7.6 m tall, ~11.5 m wide) with dipping sedimentary strata ledges and
    flanking angular boulders. Target: 320-360 tris. Slot 0.
    """
    pb = PrototypeBuilder(
        "rockOutcropB",
        kind="obstacle",
        origin_mode="ground",
        description="Broad 7.6 m weathered layered sandstone tor and jagged boulder outcrop cluster with dipping strata.",
    )

    # Primary dipping strata tor: 10 segs x 8 rings -> 10*7*2 + 20 = 160 tris
    n_seg = 10
    tor_levels = [
        (-0.65, 4.40, 3.30,  0.00,  0.00),
        ( 0.45, 4.10, 3.05,  0.15,  0.05),
        ( 1.65, 3.55, 2.55,  0.42,  0.10),
        ( 2.85, 3.85, 2.70,  0.55,  0.12),  # Protruding strata overhang
        ( 4.05, 2.95, 2.15,  0.88,  0.18),  # Stepped shelf recess
        ( 5.25, 3.05, 2.10,  1.05,  0.20),  # Upper cuesta slab
        ( 6.45, 1.95, 1.35,  1.35,  0.22),  # Wind-sculpted ridge crest
        ( 7.25, 0.95, 0.65,  1.55,  0.24),
    ]
    rings = []
    for li, (z, rx, ry, ox, oy) in enumerate(tor_levels):
        ring = []
        for i in range(n_seg):
            a = (i / float(n_seg)) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            n = fbm3(ca * 1.4, sa * 1.4, z * 0.42, 3, seed=303)
            # Cuesta dip: higher on +X lee side, lower on -X windward side
            z_dip = z + ca * 0.55 + 0.16 * n
            rad = 1.0 + 0.20 * n - 0.14 * max(0.0, math.sin(a * 2.0 + 0.8))
            ring.append((ox + ca * rx * rad, oy + sa * ry * rad, z_dip))
        rings.append(ring)
    tor = make_closed_loft(rings, cap_bottom=True, cap_top=True, cap_top_pt=(1.75, 0.25, 7.65))
    pb.add_part(tor, mat_slot=0, smooth_deg=44.0)

    # Secondary leaning shoulder crag on -X/-Y side: 8 segs x 5 rings -> 8*4*2 + 14 = 78 tris
    sec_levels = [
        (-0.55, 2.45, 2.05, -2.95, -1.35),
        ( 0.85, 2.25, 1.85, -3.15, -1.45),
        ( 2.15, 2.40, 1.90, -3.35, -1.50),  # Strata ledge
        ( 3.45, 1.55, 1.28, -3.60, -1.58),
        ( 4.55, 0.78, 0.62, -3.85, -1.62),
    ]
    s_rings = []
    for z, rx, ry, ox, oy in sec_levels:
        sr = []
        for i in range(8):
            a = (i / 8.0) * math.tau + 0.3
            ca, sa = math.cos(a), math.sin(a)
            n = fbm3(ca * 1.5, sa * 1.5, z * 0.5, 2, seed=317)
            r = 1.0 + 0.22 * n
            sr.append((ox + ca * rx * r, oy + sa * ry * r, z - ca * 0.35 + 0.12 * n))
        s_rings.append(sr)
    sec = make_closed_loft(s_rings, cap_bottom=True, cap_top=True, cap_top_pt=(-4.05, -1.65, 5.10))
    pb.add_part(sec, mat_slot=0, smooth_deg=42.0)

    # 3 angular flanking boulders around the cluster (~34 tris each -> ~102 tris)
    flank_specs = [
        (( 3.85, -1.75, 0.60), (1.75, 1.35, 1.10),  0.55,  0.14, 331),
        ((-1.25,  2.85, 0.50), (1.60, 1.25, 1.00), -0.75, -0.18, 347),
        (( 1.95,  2.40, 0.35), (1.25, 0.95, 0.80),  1.45,  0.20, 359),
    ]
    for pos, sc, yaw, tilt, sd in flank_specs:
        b_rings = []
        for zi, (zf, rf) in enumerate([(-0.85, 0.75), (0.05, 1.06), (0.82, 0.54)]):
            br = []
            for i in range(6):
                a = (i / 6.0) * math.tau + zi * 0.25
                n = fbm3(math.cos(a) * 1.4, math.sin(a) * 1.4, zf * 1.6, 2, sd)
                r = rf * (1.0 + 0.24 * n)
                br.append((math.cos(a) * sc[0] * r, math.sin(a) * sc[1] * r, zf * sc[2] + 0.15 * n * sc[2]))
            b_rings.append(br)
        bm = make_closed_loft(b_rings, cap_bottom=True, cap_top=True)
        transform_bm(bm, Matrix.Translation(pos) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(tilt, 4, "Y"))
        pb.add_part(bm, mat_slot=0, smooth_deg=40.0)

    return pb


def build_eroded_arch():
    """
    Monumental weathered sandstone arch (~13.5 m tall, ~16.6 m wide) with
    buttressed twin piers, eroded cornice corbels, partially crumbled stepped
    capstone lintel, and a clear central walk-through gap (>= 6.0 m; actual 7.6 m).
    Target: 440-500 tris. Slot 1 (sandstone ruin).
    """
    pb = PrototypeBuilder(
        "erodedArch",
        kind="obstacle",
        origin_mode="ground",
        description="Monumental 13.5 m weathered sandstone arch with buttressed twin piers, eroded cornices, crumbled lintel, and 7.6 m clear walk-through gap.",
        extra_meta={"groundClearanceWidth": 7.6, "groundClearanceHeight": 9.1},
    )

    # Clear walk-through gap: inner pier faces at x = -3.8 and x = +3.8 -> 7.6 m clear!
    # Pier centers at x = -5.65 and x = +5.65 (pier width 3.7 m at plinth, 3.1 m at shaft)
    def make_pier(side_sign, seed_base):
        cx = side_sign * 5.65
        # Stepped buttressed pier shaft as a closed multi-tier loft with chamfered octagonal cross-section
        # 8 vertices per ring x 8 vertical tiers -> 8*7*2 + 12 = 124 tris per pier!
        # Wait: 2 piers * 124 = 248 tris. Let's use 8 segs x 7 rings -> 8*6*2 + 12 = 108 tris per pier (216 total).
        chamfer_2d = [
            (-1.0, -0.62), (-0.62, -1.0), ( 0.62, -1.0), ( 1.0, -0.62),
            ( 1.0,  0.62), ( 0.62,  1.0), (-0.62,  1.0), (-1.0,  0.62),
        ]
        # (z, half_w_x, half_d_y, x_shift)
        # Keep inner edge |cx + x_shift - side_sign * half_w_x| >= 3.80 m for z <= 7.0 m!
        tiers = [
            (-0.80, 1.85, 2.15,  0.00),  # Buried footing (inner face at 3.80 m)
            ( 1.10, 1.82, 2.08,  0.02 * side_sign),  # Plinth ledge top
            ( 1.45, 1.52, 1.75,  0.14 * side_sign),  # Step-in above plinth
            ( 4.10, 1.36, 1.55,  0.22 * side_sign),  # Wind-scoured waist
            ( 6.85, 1.44, 1.64,  0.16 * side_sign),  # Upper pier shaft
            ( 8.20, 1.78, 1.92, -0.10 * side_sign),  # Corbelled cornice flare inward
            ( 9.25, 1.96, 2.05, -0.22 * side_sign),  # Capital bearing shelf
        ]
        rings = []
        for ti, (z, hx, hy, xsh) in enumerate(tiers):
            ring = []
            for pi, (ux, uy) in enumerate(chamfer_2d):
                n = fbm3(ux * 1.4 + cx * 0.3, uy * 1.4, z * 0.45, 2, seed_base + ti * 3)
                # Subtle wind erosion, zero inward protrusion below z = 7.0
                wx = cx + xsh + ux * hx * (1.0 + 0.055 * n)
                wy = uy * hy * (1.0 + 0.065 * n)
                if z < 7.5:
                    if side_sign > 0:
                        wx = max(wx, 3.82)
                    else:
                        wx = min(wx, -3.82)
                wz = z + 0.07 * n
                ring.append((wx, wy, wz))
            rings.append(ring)
        pier_bm = make_closed_loft(rings, cap_bottom=True, cap_top=True)
        pb.add_part(pier_bm, mat_slot=1, smooth_deg=48.0)

        # Outer tapered buttress fin leaning against the outer face of each pier (12 tris each)
        bx0 = cx + side_sign * 1.15
        bx1 = cx + side_sign * 2.38
        bx1_top = cx + side_sign * 1.72
        b_rings = [
            [(bx0, -1.12, -0.60), (bx1, -0.92, -0.60), (bx1, 0.92, -0.60), (bx0, 1.12, -0.60)],
            [(bx0, -1.04,  4.85), (bx1_top, -0.78, 4.45), (bx1_top, 0.78, 4.45), (bx0, 1.04, 4.85)],
        ]
        b_bm = make_closed_loft(b_rings, cap_bottom=True, cap_top=True)
        pb.add_part(b_bm, mat_slot=1, smooth_deg=38.0)

    make_pier(-1.0, 401)
    make_pier( 1.0, 457)

    # Segmented weathered lintel & partially crumbled capstone spanning x = -7.6 .. +7.6, z = 9.15 .. 13.4
    # Left lintel span (intact heavy beveled architrave block, fractured at right end x = +1.35)
    lintel_l = make_beveled_block(9.0, 3.55, 2.25, bevel_w=0.18, bevel_segs=1, noise_amp=0.09, seed=501)
    transform_bm(lintel_l, Matrix.Translation((-3.15, 0.0, 10.35)))
    bisect_fracture(lintel_l, (1.15, 0.0, 10.35), (0.92, 0.14, 0.36), rough_amp=0.12, seed=509)
    pb.add_part(lintel_l, mat_slot=1, smooth_deg=48.0)

    # Right lintel span (shorter & chipped, meeting at a jagged keystone seam with slight sag)
    lintel_r = make_beveled_block(6.8, 3.45, 2.15, bevel_w=0.18, bevel_segs=1, noise_amp=0.09, seed=521)
    transform_bm(lintel_r, Matrix.Translation((4.15, 0.0, 10.30)) @ Matrix.Rotation(-0.04, 4, "Y"))
    bisect_fracture(lintel_r, (0.95, 0.0, 10.30), (-0.90, -0.15, 0.40), rough_amp=0.12, seed=527)
    pb.add_part(lintel_r, mat_slot=1, smooth_deg=48.0)

    # Partially crumbled upper cornice capstone courses (left crown intact, right crown missing a dramatic gap!)
    cap_l = make_beveled_block(7.4, 3.95, 1.65, bevel_w=0.16, bevel_segs=1, noise_amp=0.08, seed=541)
    transform_bm(cap_l, Matrix.Translation((-3.75, 0.05, 12.20)))
    bisect_fracture(cap_l, (-0.25, 0.0, 12.20), (0.84, -0.18, 0.51), rough_amp=0.14, seed=547)
    pb.add_part(cap_l, mat_slot=1, smooth_deg=48.0)

    cap_r = make_beveled_block(3.8, 3.80, 1.45, bevel_w=0.16, bevel_segs=1, noise_amp=0.08, seed=563)
    transform_bm(cap_r, Matrix.Translation((5.55, -0.04, 12.05)))
    bisect_fracture(cap_r, (3.85, 0.0, 12.05), (-0.78, 0.22, 0.58), rough_amp=0.12, seed=569)
    pb.add_part(cap_r, mat_slot=1, smooth_deg=48.0)

    # Fallen broken capstone block resting half-buried outside the right pier (keeps central gap 100% clear!)
    fallen = make_beveled_block(3.1, 2.2, 1.45, bevel_w=0.14, bevel_segs=1, noise_amp=0.08, seed=577)
    bisect_fracture(fallen, (0.85, 0.1, 0.1), (0.82, 0.28, 0.50), rough_amp=0.11, seed=587)
    transform_bm(
        fallen,
        Matrix.Translation((7.95, 2.35, 0.42))
        @ Matrix.Rotation(0.58, 4, "Z")
        @ Matrix.Rotation(0.24, 4, "X"),
    )
    pb.add_part(fallen, mat_slot=1, smooth_deg=48.0)

    return pb


def build_ancient_obelisk():
    """
    Stepped 3-tier weathered plinth + tapered chamfered desert monolith shaft
    with 3 recessed carved bands, weathered bevels, diagonally fractured
    shattered apex, and fallen apex tip. Target: 300-350 tris. Slot 1.
    """
    pb = PrototypeBuilder(
        "ancientObelisk",
        kind="obstacle",
        origin_mode="ground",
        description="14.5 m ancient desert obelisk with 3-tier stepped plinth, chamfered shaft, 3 recessed carved frieze bands, shattered diagonal apex, and fallen tip.",
    )

    # 8-sided chamfered square profile
    chamfer = [
        (-1.0, -0.74), (-0.74, -1.0), ( 0.74, -1.0), ( 1.0, -0.74),
        ( 1.0,  0.74), ( 0.74,  1.0), (-0.74,  1.0), (-1.0,  0.74),
    ]

    # Single unified closed loft for the 3-tier plinth + shaft + 3 recessed carved bands!
    # 8 segs x 16 rings -> 8*15*2 + 12 = 252 tris!
    # Wait: let's count carefully!
    # Plinth (4 rings) + Shaft with 3 recessed carved bands (3*3 + 3 = 12 rings) = 16 rings -> 252 tris + fallen tip (56 tris) = 308 tris!
    # Let's include 17 rings so after diagonal bisect fracture we land cleanly at ~315-340 tris!
    levels = [
        (-0.65, 2.48),  # Buried foundation
        ( 0.55, 2.40),  # Tier 1 top
        ( 0.72, 1.98),  # Tier 2 base
        ( 1.38, 1.92),  # Tier 2 top
        ( 1.56, 1.54),  # Tier 3 collar
        ( 2.10, 1.48),  # Shaft base
        ( 4.15, 1.32),  # Before Band 1
        ( 4.30, 1.18),  # Band 1 recess bottom
        ( 4.65, 1.16),  # Band 1 recess top
        ( 4.80, 1.28),  # Above Band 1
        ( 7.60, 1.08),  # Before Band 2
        ( 7.75, 0.94),  # Band 2 recess bottom
        ( 8.10, 0.92),  # Band 2 recess top
        ( 8.25, 1.04),  # Above Band 2
        (10.85, 0.86),  # Before Band 3
        (11.00, 0.74),  # Band 3 recess
        (11.35, 0.82),  # Above Band 3
        (14.90, 0.62),  # Top before diagonal shatter cut
    ]

    rings = []
    for li, (z, r) in enumerate(levels):
        ring = []
        for ux, uy in chamfer:
            n = fbm3(ux * 1.3, uy * 1.3, z * 0.45, 2, seed=601)
            # Subtle weathering chips along edges
            w = 1.0 + 0.035 * n
            ring.append((ux * r * w, uy * r * w, z + 0.03 * n))
        rings.append(ring)

    shaft = make_closed_loft(rings, cap_bottom=True, cap_top=True)
    # Diagonally fractured shattered apex cut around z = 13.7 m!
    bisect_fracture(shaft, (0.0, 0.0, 13.75), (0.56, 0.24, 0.79), rough_amp=0.14, seed=619)
    # Secondary small shoulder chip on upper left corner
    bisect_fracture(shaft, (-0.52, -0.35, 13.25), (-0.72, -0.45, 0.53), rough_amp=0.06, seed=631)
    pb.add_part(shaft, mat_slot=1, smooth_deg=48.0)

    # Shattered pyramidion apex lying half-buried beside the plinth (~42 tris)
    tip_rings = []
    for z, r in [(0.0, 0.68), (0.85, 0.56), (1.75, 0.36)]:
        tip_rings.append([(ux * r, uy * r, z) for ux, uy in chamfer])
    tip = make_closed_loft(tip_rings, cap_bottom=True, cap_top=True, cap_top_pt=(0.0, 0.0, 2.55))
    bisect_fracture(tip, (0.0, 0.0, 0.32), (-0.42, -0.22, -0.88), rough_amp=0.08, seed=641)
    transform_bm(
        tip,
        Matrix.Translation((2.85, -1.65, 0.22))
        @ Matrix.Rotation(0.85, 4, "Z")
        @ Matrix.Rotation(1.18, 4, "Y"),
    )
    pb.add_part(tip, mat_slot=1, smooth_deg=48.0)

    return pb


def build_ruined_pillar():
    """
    Fluted/faceted weathered ancient sandstone column (~9.4 m tall) on a stepped
    plinth with a jagged broken crown + tilted fallen column drum half-buried
    beside its plinth. Target: 280-340 tris. Slot 1.
    """
    pb = PrototypeBuilder(
        "ruinedPillar",
        kind="obstacle",
        origin_mode="ground",
        description="9.4 m weathered fluted ancient sandstone pillar with stepped plinth, broken jagged crown, and half-buried fallen column drum.",
    )

    # Stepped beveled square plinth (~44 tris)
    plinth = make_beveled_block(3.55, 3.55, 1.65, bevel_w=0.14, bevel_segs=1, noise_amp=0.05, seed=701)
    transform_bm(plinth, Matrix.Translation((0.0, 0.0, 0.20)))
    pb.add_part(plinth, mat_slot=1, smooth_deg=48.0)

    # 12-faceted fluted column profile (alternating slight flute indents for classic architectural silhouette)
    n_flute = 12
    def flute_ring(z, radius, flute_depth, seed, jagged_top=False):
        pts = []
        for i in range(n_flute):
            a = (i / float(n_flute)) * math.tau
            indent = -flute_depth if (i % 2 == 1) else 0.0
            n = fbm3(math.cos(a) * 1.4, math.sin(a) * 1.4, z * 0.5, 2, seed)
            r = radius * (1.0 + indent + 0.03 * n)
            zz = z + (0.38 * math.sin(a * 2.0 + 0.7) + 0.25 * n if jagged_top else 0.03 * n)
            pts.append((math.cos(a) * r, math.sin(a) * r, zz))
        return pts

    # Standing column: torus base + entasis shaft (7 rings x 12 segs -> 12*6*2 + 20 = 164 tris)
    col_levels = [
        (0.95, 1.38, 0.00, False),  # Base torus lower
        (1.38, 1.48, 0.00, False),  # Base torus bulge
        (1.75, 1.18, 0.05, False),  # Shaft neck
        (3.80, 1.14, 0.08, False),  # Lower entasis swell
        (6.00, 1.06, 0.08, False),  # Mid shaft
        (7.95, 0.98, 0.08, False),  # Upper shaft
        (9.20, 0.94, 0.08, True),   # Jagged crown before diagonal fracture
    ]
    col_rings = [flute_ring(z, r, fd, 719, jt) for (z, r, fd, jt) in col_levels]
    col_bm = make_closed_loft(col_rings, cap_bottom=True, cap_top=True)
    # Diagonal weathered fracture at the crown
    bisect_fracture(col_bm, (0.0, 0.0, 8.75), (0.48, -0.32, 0.82), rough_amp=0.14, seed=733)
    pb.add_part(col_bm, mat_slot=1, smooth_deg=44.0)

    # Fallen fluted column drum half-buried beside the plinth (12 segs x 4 rings -> 12*3*2 + 20 = 92 tris)
    drum_rings = [
        flute_ring(-1.65, 0.96, 0.08, 751, True),
        flute_ring(-0.55, 0.98, 0.08, 751, False),
        flute_ring( 0.65, 1.00, 0.08, 751, False),
        flute_ring( 1.75, 0.97, 0.08, 751, True),
    ]
    drum_bm = make_closed_loft(drum_rings, cap_bottom=True, cap_top=True)
    transform_bm(
        drum_bm,
        Matrix.Translation((2.85, 1.15, 0.58))
        @ Matrix.Rotation(0.42, 4, "Z")
        @ Matrix.Rotation(1.26, 4, "Y"),  # Tilted ~18 deg from horizontal, half-buried!
    )
    pb.add_part(drum_bm, mat_slot=1, smooth_deg=44.0)

    return pb


def build_wreck_hull():
    """
    Half-buried rusted industrial desert crawler/ornithopter hull wreckage
    (~15.5 m long, ~6.2 m tall): bent armor plating (slot 3), exposed structural
    ribs & torn cowling frame (slot 2), broken turbine shroud (slot 2), and
    tilted antenna/mast (slot 2). Target: 400-460 tris.
    """
    pb = PrototypeBuilder(
        "wreckHull",
        kind="obstacle",
        origin_mode="ground",
        description="15.5 m half-buried rusted desert crawler/ornithopter hull wreck with bent armor plating, exposed structural ribs, broken turbine shroud, and tilted mast.",
    )

    hull_tilt = Matrix.Rotation(0.22, 4, "Y") @ Matrix.Rotation(0.16, 4, "X")

    # 1. Main bent armored fuselage shell (forward-to-mid section, slot 3, ~124 tris)
    # 8-vertex armored chine cross-section lofted over 7 stations, jagged torn open rear
    chine = [
        (-0.85, -0.52), ( 0.00, -0.68), ( 0.85, -0.52), ( 1.05,  0.08),
        ( 0.72,  0.72), ( 0.00,  0.90), (-0.72,  0.72), (-1.05,  0.08),
    ]
    stations = [
        (-6.8, 0.65, 0.55,  0.00,  0.10),  # Armored nose prow
        (-5.2, 1.75, 1.25,  0.00,  0.05),  # Forward cockpit chine
        (-3.2, 2.45, 1.68,  0.05,  0.00),  # Wide forward hull
        (-1.2, 2.65, 1.82,  0.08, -0.04),  # Mid fuselage before tear
        ( 0.8, 2.52, 1.72, -0.05, -0.10),  # Torn jagged armor lip
    ]
    h_rings = []
    for si, (x, sy, sz, dy, dz) in enumerate(stations):
        ring = []
        for ci, (uy, uz) in enumerate(chine):
            warp = 0.22 * math.sin(ci * 1.7 + si * 0.9) if si == len(stations) - 1 else 0.0
            n = fbm3(x * 0.35, uy * 1.2, uz * 1.2, 2, seed=801)
            ring.append((x + warp, dy + uy * sy * (1.0 + 0.06 * n), dz + uz * sz * (1.0 + 0.06 * n)))
        h_rings.append(ring)
    hull_fwd = make_closed_loft(h_rings, cap_bottom=True, cap_top=True)
    # Fracture diagonal tear across the back of the forward hull
    bisect_fracture(hull_fwd, (0.45, 0.0, 0.25), (0.86, 0.24, 0.45), rough_amp=0.14, seed=811)
    transform_bm(hull_fwd, Matrix.Translation((0.0, 0.0, 1.65)) @ hull_tilt)
    pb.add_part(hull_fwd, mat_slot=3, smooth_deg=48.0)

    # 2. Rear broken hull tail cowling section tilted separately (slot 3, ~68 tris)
    rear_stations = [
        ( 2.8, 2.15, 1.48),
        ( 4.9, 1.82, 1.24),
        ( 6.8, 1.15, 0.85),
    ]
    r_rings = []
    for x, sy, sz in rear_stations:
        r_rings.append([(x, uy * sy, uz * sz) for uy, uz in chine])
    hull_aft = make_closed_loft(r_rings, cap_bottom=True, cap_top=True)
    bisect_fracture(hull_aft, (3.15, 0.0, 0.0), (-0.88, 0.25, 0.40), rough_amp=0.12, seed=823)
    transform_bm(
        hull_aft,
        Matrix.Translation((0.4, -0.35, 0.95))
        @ Matrix.Rotation(-0.14, 4, "Z")
        @ Matrix.Rotation(-0.18, 4, "Y"),
    )
    pb.add_part(hull_aft, mat_slot=3, smooth_deg=48.0)

    # 3. 5 Exposed curved structural fuselage ribs arching across the torn gap (slot 2, ~120 tris total)
    # Each rib: 4-vertex rectangular box section swept over 4 arc points -> 4*3*2 + 4 = 28 tris?
    # Wait: 5 * 28 = 140 tris. Let's use 4 ribs * 28 = 112 tris, or 5 ribs * 24 (triangle-bevel 3-seg? No, 4-pt section x 3 segments = 24+4=28).
    # Let's check total: hull_fwd (~100) + hull_aft (~56) + 5 ribs (5*28=140) + turbine (~68) + armor plate (~24) + mast (~36) = ~424 tris! Perfect!
    rib_prof = [(-0.14, -0.18), (0.14, -0.18), (0.14, 0.18), (-0.14, 0.18)]
    for ri in range(5):
        rx = -0.3 + ri * 0.92
        arc_h = 2.65 - abs(ri - 2) * 0.22
        arc_w = 2.35 - abs(ri - 2) * 0.16
        # Slightly bent/damaged upper rib tips
        lean = 0.28 * math.sin(ri * 1.9 + 0.5)
        pts = [
            (rx, -arc_w, -0.75),
            (rx + lean * 0.4, -arc_w * 0.72, arc_h * 0.65),
            (rx + lean, 0.10 * math.cos(ri), arc_h),
            (rx + lean * 0.5, arc_w * 0.76, arc_h * 0.58),
            (rx, arc_w * 0.95, -0.65),
        ]
        # 5 pts -> 4 segs -> 4*4*2 + 4 = 36 tris. Let's use 4 pts (3 segs) -> 28 tris each!
        pts4 = [
            (rx, -arc_w, -0.70),
            (rx + lean * 0.6, -arc_w * 0.45, arc_h * 0.86),
            (rx + lean * 0.8,  arc_w * 0.42, arc_h * 0.82),
            (rx,  arc_w * 0.92, -0.65),
        ]
        rib_bm = make_swept_tube(pts4, rib_prof, scales=[1.1, 0.92, 0.88, 1.05])
        transform_bm(rib_bm, Matrix.Translation((0.0, 0.0, 1.35)) @ hull_tilt)
        pb.add_part(rib_bm, mat_slot=2, smooth_deg=38.0)

    # 4. Broken cylindrical turbine intake shroud & central rotor hub on port flank (slot 2, ~68 tris)
    # 8-sided thick-walled shroud cylinder (outer + inner cavity? No, 8-seg x 4-ring stepped nacelle = 8*3*2 + 12 = 60 tris!)
    turb_rings = []
    for x, r in [(-1.35, 1.05), (-0.95, 1.24), (0.85, 1.18), (1.35, 0.86)]:
        turb_rings.append([(x, math.cos(i * math.tau / 8.0) * r, math.sin(i * math.tau / 8.0) * r) for i in range(8)])
    turb = make_closed_loft(turb_rings, cap_bottom=True, cap_top=True, cap_bottom_pt=(-0.75, 0.0, 0.0))  # Recessed intake cone!
    transform_bm(
        turb,
        Matrix.Translation((-2.35, 2.55, 1.55))
        @ Matrix.Rotation(0.32, 4, "Z")
        @ Matrix.Rotation(0.28, 4, "Y"),
    )
    pb.add_part(turb, mat_slot=2, smooth_deg=48.0)

    # 5. Bent exterior hull armor plate ripped loose on starboard sand (slot 3, ~24 tris)
    plate = make_beveled_block(3.4, 2.1, 0.22, bevel_w=0.04, bevel_segs=1, noise_amp=0.05, seed=853)
    for v in plate.verts:
        v.co.z += 0.22 * (v.co.x * 0.45) ** 2  # Bent curved armor warp
    transform_bm(
        plate,
        Matrix.Translation((0.8, -3.45, 0.55))
        @ Matrix.Rotation(-0.48, 4, "Z")
        @ Matrix.Rotation(0.38, 4, "X"),
    )
    pb.add_part(plate, mat_slot=3, smooth_deg=48.0)

    # 6. Tilted communications mast & cross-arm rising from stern (slot 2, ~36 tris)
    mast_prof = [(math.cos(i * math.tau / 5.0), math.sin(i * math.tau / 5.0)) for i in range(5)]
    mast = make_swept_tube(
        [(0.0, 0.0, 0.0), (0.25, 0.15, 2.3), (0.65, 0.35, 4.4)],
        mast_prof,
        scales=[0.20, 0.13, 0.07],
        end_tip_offset=0.22,
    )
    transform_bm(mast, Matrix.Translation((3.8, -0.25, 1.85)) @ Matrix.Rotation(0.24, 4, "Y"))
    pb.add_part(mast, mat_slot=2, smooth_deg=48.0)

    # Crossbar on mast
    xbar = make_beveled_block(0.14, 1.95, 0.14, bevel_w=0.02, bevel_segs=1)
    transform_bm(xbar, Matrix.Translation((4.75, 0.05, 5.25)) @ Matrix.Rotation(0.35, 4, "Z") @ Matrix.Rotation(0.24, 4, "Y"))
    pb.add_part(xbar, mat_slot=2, smooth_deg=48.0)

    return pb


def build_spice_cluster():
    """
    8 dramatic sharply-faceted hexagonal spice crystal spires (slot 6) erupting
    at varied angles from a dark crusty basalt/caliche mineral mound (slot 0).
    Target: 240-290 tris.
    """
    pb = PrototypeBuilder(
        "spiceCluster",
        kind="obstacle",
        origin_mode="ground",
        description="4.8 m glowing hexagonal spice crystal cluster (8 spires) erupting from a dark crusty basalt/caliche mineral mound.",
    )

    # Crusty dark basalt/caliche mound: 10 segs x 4 rings -> 10*3*2 + 16 = 76 tris (slot 0)
    m_rings = []
    for zi, (z, rx, ry) in enumerate([(-0.45, 2.75, 2.45), (0.15, 2.35, 2.10), (0.62, 1.65, 1.48), (0.95, 0.85, 0.72)]):
        ring = []
        for i in range(10):
            a = (i / 10.0) * math.tau + zi * 0.18
            n = fbm3(math.cos(a) * 1.8, math.sin(a) * 1.8, z * 1.6, 2, seed=901)
            r = 1.0 + 0.24 * n
            ring.append((math.cos(a) * rx * r, math.sin(a) * ry * r, z + 0.14 * n))
        m_rings.append(ring)
    mound = make_closed_loft(m_rings, cap_bottom=True, cap_top=True)
    pb.add_part(mound, mat_slot=0, smooth_deg=42.0)

    # 8 hexagonal crystal spires (each 24 tris -> 8 * 24 = 192 tris! Total = 76 + 192 = 268 tris!)
    # (pos, r_base, r_top, height, tip_h, yaw, tilt_x, seed)
    spires = [
        (( 0.05,  0.00, 0.35), 0.56, 0.42, 3.65, 0.92,  0.20,  0.11, 911),  # Hero tall central spire
        ((-0.68,  0.42, 0.30), 0.44, 0.32, 2.85, 0.74,  2.40,  0.34, 919),  # Tall leaning flank
        (( 0.72, -0.38, 0.28), 0.42, 0.30, 2.55, 0.68, -0.75,  0.38, 929),  # Opposite dramatic spire
        (( 0.28,  0.88, 0.22), 0.36, 0.24, 2.05, 0.58,  1.25,  0.48, 937),  # Mid angled crystal
        ((-0.82, -0.64, 0.20), 0.38, 0.26, 2.15, 0.56, -2.35,  0.44, 947),  # Mid opposing crystal
        (( 1.25,  0.32, 0.14), 0.28, 0.19, 1.55, 0.44,  0.22,  0.58, 953),  # Low outer crystal
        ((-0.18, -1.18, 0.12), 0.30, 0.20, 1.48, 0.42, -1.68,  0.55, 967),  # Low outer crystal
        ((-1.32,  0.15, 0.10), 0.25, 0.16, 1.22, 0.36,  3.02,  0.64, 977),  # Small satellite shard
    ]
    for pos, rb, rt, h, th, yaw, tilt, sd in spires:
        c_bm = make_hex_crystal(rb, rt, h, th, seed=sd)
        mat = Matrix.Translation(pos) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(tilt, 4, "Y")
        transform_bm(c_bm, mat)
        pb.add_part(c_bm, mat_slot=6, smooth_deg=18.0)  # Razor-sharp crystal facets!

    return pb


def build_worm_ribs():
    """
    5 massive bleached curved leviathan rib arcs erupting from the sand with
    organic grooved cross-sections, natural taper, and fractured bone tips.
    Target: 320-380 tris. Slot 7 (pale bone).
    """
    pb = PrototypeBuilder(
        "wormRibs",
        kind="obstacle",
        origin_mode="ground",
        description="5 massive curved bleached leviathan rib arcs (~17 m spine length, up to 7.6 m tall) with grooved organic bone cross-sections and fractured tips.",
    )

    # 6-point grooved bone cross-section (flattened oval with medial longitudinal groove)
    bone_prof = [
        ( 0.00,  0.58),  # Outer dorsal crest
        ( 0.48,  0.22),  # Side flank
        ( 0.34, -0.45),  # Inner curve
        ( 0.00, -0.30),  # Concave vascular groove!
        (-0.34, -0.45),
        (-0.48,  0.22),
    ]

    # 5 ribs along a gently curving buried spine (y = -7.6 .. +7.6)
    # Each rib: 6 points (5 segs) x 6-pt profile -> 6*5*2 + 6 + 4 = 70 tris -> 5 * 70 = 350 tris!
    rib_specs = [
        # (spine_y, base_x, side_sign, height, arch_reach, base_thick, yaw_splay, frac_len)
        (-7.4, -2.55,  1.0, 4.9, 3.6, 0.62,  0.22, 0.78),
        (-3.6,  2.85, -1.0, 6.7, 4.5, 0.74, -0.14, 0.92),
        ( 0.2, -3.10,  1.0, 7.6, 5.1, 0.82,  0.08, 1.00),  # Hero tallest rib
        ( 4.0,  2.70, -1.0, 6.3, 4.3, 0.72, -0.18, 0.88),
        ( 7.6, -2.30,  1.0, 4.5, 3.3, 0.58,  0.26, 0.74),
    ]

    for idx, (sy, bx, sgn, h, reach, thick, yaw, flen) in enumerate(rib_specs):
        pts = []
        scales = []
        twists = []
        n_pts = 6
        for k in range(n_pts):
            t = (k / float(n_pts - 1)) * flen
            # Organic sweeping rib curve: erupts steep from sand, curves gracefully inward over spine
            theta = t * 1.88
            px = bx + sgn * (reach * (1.0 - math.cos(theta)) * 0.78)
            py = sy + math.sin(t * 2.4 + idx) * 0.42 + sgn * t * 0.35
            pz = -0.85 + h * math.sin(min(theta * 0.74, 1.52)) + 0.45 * t
            pts.append((px, py, pz))
            # Thick root tapering smoothly to splintered tip
            sc = thick * (1.18 - 0.78 * (t / flen) ** 1.15)
            scales.append((sc, sc * (1.0 + 0.18 * math.sin(t * 3.0))))
            twists.append(0.35 * t * sgn)

        rib_bm = make_swept_tube(
            pts,
            bone_prof,
            scales=scales,
            twists=twists,
            cap_start=True,
            cap_end=True,
            end_tip_offset=0.38 * thick,
        )
        # Apply slight fracture bevel at tip by twisting end vertex
        transform_bm(rib_bm, Matrix.Translation((0.0, sy, 0.0)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Translation((0.0, -sy, 0.0)))
        pb.add_part(rib_bm, mat_slot=7, smooth_deg=48.0)

    return pb


def build_banner_shrine():
    """
    Stacked weathered cairn stones (slot 1) + weathered desert waymarker pole
    with iron cross-arm & rings (slots 7 & 2) + draped tattered spice cloth
    pennant with wave folds (slot 5). Target: 180-230 tris.
    """
    pb = PrototypeBuilder(
        "bannerShrine",
        kind="obstacle",
        origin_mode="ground",
        description="9.8 m desert waymarker banner shrine with stacked sandstone cairn, timber/iron mast, cross-arm rings, and billowing tattered spice cloth pennant.",
    )

    # 4 stacked weathered cairn stones (5-seg x 3-ring each -> ~26 tris? Wait: 5*2*2 + 2*3 = 26 tris! 4 * 26 = 104? Let's make 3 interlocking stones = ~78 tris!)
    cairn_specs = [
        (( 0.00,  0.00, 0.15), (1.42, 1.28, 0.58), 0.25, 1001),  # Broad base slab
        (( 0.12, -0.08, 0.82), (1.05, 0.94, 0.46), 1.15, 1009),  # Mid cairn stone
        ((-0.06,  0.06, 1.38), (0.72, 0.65, 0.36), 2.05, 1019),  # Capstone collar
    ]
    for pos, sc, yaw, sd in cairn_specs:
        c_rings = []
        for zi, (zf, rf) in enumerate([(-0.85, 0.82), (0.05, 1.04), (0.85, 0.66)]):
            ring = []
            for i in range(5):
                a = (i / 5.0) * math.tau + zi * 0.22
                n = fbm3(math.cos(a) * 1.4, math.sin(a) * 1.4, zf * 1.5, 2, sd)
                r = rf * (1.0 + 0.18 * n)
                ring.append((math.cos(a) * sc[0] * r, math.sin(a) * sc[1] * r, zf * sc[2]))
            c_rings.append(ring)
        st = make_closed_loft(c_rings, cap_bottom=True, cap_top=True)
        transform_bm(st, Matrix.Translation(pos) @ Matrix.Rotation(yaw, 4, "Z"))
        pb.add_part(st, mat_slot=1, smooth_deg=42.0)

    # Desert waymarker timber pole (5-sided tapered slightly leaning mast, slot 7, ~38 tris)
    pole_prof = [(math.cos(i * math.tau / 5.0), math.sin(i * math.tau / 5.0)) for i in range(5)]
    pole = make_swept_tube(
        [(0.0, 0.0, 0.55), (0.06, 0.02, 4.2), (0.14, 0.05, 7.6), (0.20, 0.07, 9.55)],
        pole_prof,
        scales=[0.22, 0.17, 0.13, 0.09],
        end_tip_offset=0.28,
    )
    pb.add_part(pole, mat_slot=7, smooth_deg=42.0)

    # Iron cross-arm yard & finial ring (slot 2, ~32 tris)
    arm_prof = [(-0.07, -0.07), (0.07, -0.07), (0.07, 0.07), (-0.07, 0.07)]
    arm = make_swept_tube([(-0.55, 0.06, 8.92), (0.18, 0.06, 8.95), (3.85, 0.08, 8.84)], arm_prof)
    pb.add_part(arm, mat_slot=2, smooth_deg=22.0)

    # Iron mounting collar ring around pole below cross-arm (slot 2, ~18 tris)
    ring_bm = make_closed_loft(
        [
            [(0.18 + math.cos(i * math.tau / 6.0) * 0.24, 0.06 + math.sin(i * math.tau / 6.0) * 0.24, 8.65) for i in range(6)],
            [(0.18 + math.cos(i * math.tau / 6.0) * 0.24, 0.06 + math.sin(i * math.tau / 6.0) * 0.24, 9.10) for i in range(6)],
        ],
        cap_bottom=True,
        cap_top=True,
    )
    pb.add_part(ring_bm, mat_slot=2, smooth_deg=35.0)

    # Draped tattered spice cloth pennant (slot 5, segs_u=4, segs_v=1 -> 2*4*2 + 2*(4+1)*2 = 36? Let's use segs_u=4, segs_v=2 -> 64 tris!)
    # Wait: let's check total: 3*26 (78) + pole (38) + arm (20) + collar (20) + banner (segs_u=3, segs_v=2 -> 2*6*2 + 2*5*2 = 44 tris!)
    # Total = 78 + 38 + 20 + 20 + 44 = 200 tris! Right in the dead center of 180-230!
    banner = make_cloth_banner(length=3.55, height=1.65, thickness=0.06, segs_u=3, segs_v=2, wave_amp=0.38, sag=0.42, seed=1031)
    transform_bm(banner, Matrix.Translation((0.26, 0.07, 8.86)))
    pb.add_part(banner, mat_slot=5, smooth_deg=55.0)

    return pb


def build_harvester_landmark():
    """
    Monumental hero derelict spice harvester silhouette (~44 m long, ~22 m wide,
    ~28 m tall):
    - Massive terraced beveled hull chassis (slot 3)
    - Upper command bridge superstructure & twin exhaust stacks (slot 2)
    - Angled front intake scoop & flanking crawler tread pods (slots 2 & 3)
    - 6 articulated hydraulic landing struts planted into the sand (slot 2)
    - Tall communications tower mast (slot 2) + billowing spice banner (slot 5)
    Target: 700-850 tris.
    """
    pb = PrototypeBuilder(
        "harvesterLandmark",
        kind="obstacle",
        origin_mode="ground",
        description="Monumental 44 m x 22 m x 28 m derelict spice harvester landmark with terraced hull, command bridge, exhaust stacks, front intake scoop, 6 articulated hydraulic landing struts, comm tower, and spice banner.",
    )

    # 1. Massive terraced armored hull chassis (slot 3, ~124 tris)
    # 8-vertex industrial beveled chine section lofted along length X = -17 .. +17 m, sitting at Z = 6.8 .. 15.2 m
    hull_sec = [
        (-0.82, -1.00), ( 0.82, -1.00),  # Flat armored belly
        ( 1.08, -0.45), ( 1.02,  0.35),  # Slanted armored side chines
        ( 0.78,  0.96), (-0.78,  0.96),  # Upper deck terrace
        (-1.02,  0.35), (-1.08, -0.45),
    ]
    hull_stations = [
        (-17.5, 4.8, 2.5, 11.2),  # Rear engine transom
        (-14.5, 7.0, 4.1, 11.4),  # Aft hull flare
        ( -6.5, 7.6, 4.4, 11.4),  # Mid main spice silo bay
        (  5.5, 7.4, 4.3, 11.3),  # Forward main deck
        ( 13.5, 6.2, 3.6, 10.6),  # Forward armored nose shoulder
        ( 17.2, 4.6, 2.4,  9.8),  # Nose prow above intake
    ]
    h_rings = []
    for x, sy, sz, cz in hull_stations:
        h_rings.append([(x, uy * sy, cz + uz * sz) for uy, uz in hull_sec])
    hull_bm = make_closed_loft(h_rings, cap_bottom=True, cap_top=True)
    pb.add_part(hull_bm, mat_slot=3, smooth_deg=48.0)

    # Side armored sponsons / ballast bays hugging port & starboard flanks (slot 3, 2 * 44 = 88 tris)
    for sgn in (-1.0, 1.0):
        sponson = make_beveled_block(18.5, 2.4, 3.4, bevel_w=0.35, bevel_segs=1)
        transform_bm(sponson, Matrix.Translation((-1.5, sgn * 7.8, 10.2)))
        pb.add_part(sponson, mat_slot=3, smooth_deg=48.0)

    # 2. Upper tiered command bridge superstructure (slot 2, ~84 tris)
    # Lower equipment deck housing
    deck_house = make_beveled_block(16.0, 9.2, 3.2, bevel_w=0.35, bevel_segs=1)
    transform_bm(deck_house, Matrix.Translation((-2.0, 0.0, 16.8)))
    pb.add_part(deck_house, mat_slot=2, smooth_deg=48.0)

    # Slanted forward command bridge tower with overhanging visor brow
    bridge = make_beveled_block(8.8, 7.2, 3.4, bevel_w=0.28, bevel_segs=1)
    for v in bridge.verts:
        if v.co.x > 0.0 and v.co.z > 0.0:
            v.co.x += 1.35  # Aggressive forward-raked bridge visor overhang
        if v.co.z > 0.0:
            v.co.y *= 0.86
    transform_bm(bridge, Matrix.Translation((2.8, 0.0, 19.8)))
    pb.add_part(bridge, mat_slot=2, smooth_deg=48.0)

    # Twin angled industrial exhaust stacks with flared cowls on rear deck (slot 2, 2 * 36 = 72 tris)
    stack_prof = [(math.cos(i * math.tau / 6.0), math.sin(i * math.tau / 6.0)) for i in range(6)]
    for sgn in (-1.0, 1.0):
        stack = make_swept_tube(
            [(-11.2, sgn * 3.1, 15.6), (-12.0, sgn * 3.2, 20.2), (-12.6, sgn * 3.3, 22.8)],
            stack_prof,
            scales=[1.05, 0.92, 1.18],
        )
        pb.add_part(stack, mat_slot=2, smooth_deg=52.0)

    # 3. Heavy angled front spice intake scoop & twin crawler tread pods (slots 2 & 3, ~128 tris)
    # Scoop main chute angled downward from nose prow into the desert sand
    scoop = make_beveled_block(11.5, 9.8, 3.6, bevel_w=0.32, bevel_segs=1)
    for v in scoop.verts:
        if v.co.x > 0.0:
            v.co.y *= 1.16  # Flared wide intake mouth at front
            v.co.z *= 0.78
    transform_bm(scoop, Matrix.Translation((19.5, 0.0, 5.2)) @ Matrix.Rotation(0.46, 4, "Y"))
    pb.add_part(scoop, mat_slot=2, smooth_deg=48.0)

    # Twin heavy armored intake cheek / tread pods flanking the front scoop (slot 3, 2 * 44 = 88 tris)
    for sgn in (-1.0, 1.0):
        pod = make_beveled_block(10.2, 2.5, 3.8, bevel_w=0.35, bevel_segs=1)
        transform_bm(pod, Matrix.Translation((18.2, sgn * 6.5, 2.2)) @ Matrix.Rotation(0.18, 4, "Y"))
        pb.add_part(pod, mat_slot=3, smooth_deg=48.0)

    # 4. 6 Articulated hydraulic landing struts (3 port, 3 starboard) grounded into z = -0.9..0 (slot 2)
    # Each strut: single continuous swept 5-sided articulated leg (shoulder -> elbow -> ankle -> foot flare -> buried pad)
    # 5 segs x 5 rings -> 5*4*2 + 6 = 46 tris? Wait: 6 * 46 = 276 tris! Let's check total!
    # Hull (92) + sponsons (88) + deck (44) + bridge (44) + stacks (64) + scoop (44) + pods (88) + 6 struts (276) + mast (36) + banner (44)
    # = 820 tris! Let's keep it right around 760-800 tris by using crisp 4-sided chamfer/octagonal or 5-sided 4-ring struts!
    # With 5-sided x 4 rings = 5*3*2 + 6 = 36 tris per strut -> 6 * 36 = 216 tris -> total ~760 tris!
    strut_prof = [(math.cos(i * math.tau / 5.0), math.sin(i * math.tau / 5.0)) for i in range(5)]
    strut_x_stations = [-11.5, -1.5, 8.5]
    for sx in strut_x_stations:
        for sgn in (-1.0, 1.0):
            # Articulated knee bends outward from hull belly, then plants heavy foot pad into sand
            pts = [
                (sx, sgn * 6.8, 9.6),   # Upper hull shoulder mount
                (sx, sgn * 9.8, 6.2),   # Articulated hydraulic knee joint
                (sx, sgn * 10.6, 0.7),  # Lower ankle piston
                (sx, sgn * 10.8, -0.9), # Heavy flared desert foot pad embedded in sand
            ]
            strut = make_swept_tube(pts, strut_prof, scales=[1.15, 0.98, 0.74, 1.65])
            pb.add_part(strut, mat_slot=2, smooth_deg=52.0)

    # 5. Tall communications tower mast with cross-yard (slot 2, ~42 tris)
    mast_prof = [(math.cos(i * math.tau / 4.0), math.sin(i * math.tau / 4.0)) for i in range(4)]
    mast = make_swept_tube(
        [(0.5, 0.0, 21.0), (0.5, 0.0, 24.8), (0.5, 0.0, 28.2)],
        mast_prof,
        scales=[0.52, 0.34, 0.16],
        end_tip_offset=0.45,
    )
    pb.add_part(mast, mat_slot=2, smooth_deg=38.0)

    yard = make_beveled_block(0.32, 4.6, 0.32, bevel_w=0.04, bevel_segs=1)
    transform_bm(yard, Matrix.Translation((0.5, 0.0, 26.6)))
    pb.add_part(yard, mat_slot=2, smooth_deg=48.0)

    # 6. Large billowing tattered spice faction banner flying from upper mast (slot 5, ~44 tris)
    banner = make_cloth_banner(length=6.8, height=2.5, thickness=0.10, segs_u=3, segs_v=2, wave_amp=0.62, sag=0.55, seed=1103)
    transform_bm(banner, Matrix.Translation((0.75, 0.0, 27.6)) @ Matrix.Rotation(math.pi, 4, "Z"))
    pb.add_part(banner, mat_slot=5, smooth_deg=55.0)

    return pb


# ---------------------------------------------------------------------------
# 6 PRE-FRACTURED DEBRIS CHUNK PROTOTYPES (40-65 tris each, watertight, centered)
# ---------------------------------------------------------------------------

def _center_bm(bm):
    """Recenter a BMesh so its bounding-box / vertex centroid sits at (0, 0, 0)."""
    centroid = Vector((0.0, 0.0, 0.0))
    for v in bm.verts:
        centroid += v.co
    centroid /= max(len(bm.verts), 1)
    bmesh.ops.translate(bm, vec=-centroid, verts=bm.verts)
    return bm


def build_chunk_rock_a():
    """Jagged stratified rock boulder shard (~1.1 m, centered). Target: 40-65 tris. Slot 0."""
    pb = PrototypeBuilder(
        "chunkRockA",
        kind="chunk",
        origin_mode="center",
        description="Pre-fractured jagged stratified rock boulder shard (~1.1 m, centroid origin).",
    )
    # 7 segs x 4 rings -> 7*3*2 + 10 = 52 tris!
    rings = []
    for zi, (z, rx, ry) in enumerate([(-0.46, 0.42, 0.34), (-0.12, 0.64, 0.52), (0.18, 0.58, 0.48), (0.48, 0.30, 0.24)]):
        ring = []
        for i in range(7):
            a = (i / 7.0) * math.tau + zi * 0.28
            n = fbm3(math.cos(a) * 1.9, math.sin(a) * 1.9, z * 2.2, 2, seed=2001)
            r = 1.0 + 0.28 * n + (0.14 if zi == 2 else 0.0)
            ring.append((math.cos(a) * rx * r, math.sin(a) * ry * r, z + 0.08 * n))
        rings.append(ring)
    bm = make_closed_loft(rings, cap_bottom=True, cap_top=True)
    bisect_fracture(bm, (0.28, 0.16, 0.18), (0.72, 0.48, 0.50), rough_amp=0.05, seed=2011)
    _center_bm(bm)
    pb.add_part(bm, mat_slot=0, smooth_deg=22.0)
    return pb


def build_chunk_rock_b():
    """Angular cleaved sandstone slab (~1.25 m x 0.44 m x 0.90 m, centered). Target: 40-65 tris. Slot 0."""
    pb = PrototypeBuilder(
        "chunkRockB",
        kind="chunk",
        origin_mode="center",
        description="Pre-fractured angular cleaved sandstone slab (~1.25 m, centroid origin).",
    )
    # 8 segs x 3 rings -> 8*2*2 + 12 = 44 tris + fracture -> ~48-56 tris!
    rings = []
    for zi, (z, rx, ry) in enumerate([(-0.22, 0.60, 0.44), (0.02, 0.66, 0.48), (0.22, 0.54, 0.40)]):
        ring = []
        for i in range(8):
            a = (i / 8.0) * math.tau + zi * 0.14
            n = fbm3(math.cos(a) * 2.1, math.sin(a) * 2.1, z * 3.0, 2, seed=2101)
            r = 1.0 + 0.22 * n
            ring.append((math.cos(a) * rx * r, math.sin(a) * ry * r, z + 0.03 * n))
        rings.append(ring)
    bm = make_closed_loft(rings, cap_bottom=True, cap_top=True)
    bisect_fracture(bm, (-0.36, 0.22, 0.04), (-0.82, 0.52, 0.24), rough_amp=0.04, seed=2113)
    _center_bm(bm)
    pb.add_part(bm, mat_slot=0, smooth_deg=20.0)
    return pb


def build_chunk_block():
    """Chipped ruined sandstone masonry block with fractured corner (~1.0 m). Target: 40-65 tris. Slot 1."""
    pb = PrototypeBuilder(
        "chunkBlock",
        kind="chunk",
        origin_mode="center",
        description="Pre-fractured chipped ruined sandstone masonry block with beveled ashlar edges and sheared break (~1.0 m, centroid origin).",
    )
    bm = make_beveled_block(1.05, 0.78, 0.68, bevel_w=0.07, bevel_segs=1, noise_amp=0.03, seed=2203)
    bisect_fracture(bm, (0.24, 0.16, 0.10), (0.76, 0.46, 0.46), rough_amp=0.05, seed=2213)
    bisect_fracture(bm, (-0.38, -0.24, -0.18), (-0.70, -0.58, -0.42), rough_amp=0.03, seed=2221)
    _center_bm(bm)
    pb.add_part(bm, mat_slot=1, smooth_deg=48.0)
    return pb


def build_chunk_scrap():
    """Twisted bent rusted hull plate with torn flange & metal stiffener rib (~1.2 m). Target: 40-65 tris. Slots 3 & 2."""
    pb = PrototypeBuilder(
        "chunkScrap",
        kind="chunk",
        origin_mode="center",
        description="Pre-fractured twisted bent rusted hull plate with torn flange and dark metal stiffener rib (~1.2 m, centroid origin).",
    )
    # Bent solid hull plate: 3x2 grid slab -> 2*(3*2*2) + 2*(3+2)*2 = 24 + 20 = 44 tris (slot 3)
    bm = bmesh.new()
    top, bot = [], []
    nu, nv = 3, 2
    for iu in range(nu + 1):
        u = iu / float(nu) - 0.5
        col_t, col_b = [], []
        for iv in range(nv + 1):
            v = iv / float(nv) - 0.5
            # Torn irregular silhouette + S-twist bend
            jag_x = 0.08 * math.sin(iv * 2.5 + iu * 1.4)
            jag_y = 0.10 * math.cos(iu * 2.1 + iv * 1.7)
            x = u * 1.24 + jag_x
            y = v * 0.84 + jag_y
            z = 0.24 * (u ** 2) + 0.18 * u * v - 0.08 * (v ** 2)
            # Bent torn flange lip at u = +0.5
            if iu == nu:
                z += 0.14
            col_t.append(bm.verts.new(Vector((x, y, z + 0.045))))
            col_b.append(bm.verts.new(Vector((x, y, z - 0.045))))
        top.append(col_t)
        bot.append(col_b)

    for iu in range(nu):
        for iv in range(nv):
            bm.faces.new((top[iu][iv], top[iu + 1][iv], top[iu + 1][iv + 1], top[iu][iv + 1]))
            bm.faces.new((bot[iu][iv], bot[iu][iv + 1], bot[iu + 1][iv + 1], bot[iu + 1][iv]))
    for iu in range(nu):
        bm.faces.new((top[iu][0], bot[iu][0], bot[iu + 1][0], top[iu + 1][0]))
        bm.faces.new((top[iu][nv], top[iu + 1][nv], bot[iu + 1][nv], bot[iu][nv]))
    for iv in range(nv):
        bm.faces.new((top[0][iv], top[0][iv + 1], bot[0][iv + 1], bot[0][iv]))
        bm.faces.new((top[nu][iv], bot[nu][iv], bot[nu][iv + 1], top[nu][iv + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    pb.add_part(bm, mat_slot=3, smooth_deg=24.0)

    # Welded dark metal stiffener rib across the plate (12 tris, slot 2 -> total 56 tris!)
    rib = bmesh.new()
    bmesh.ops.create_cube(rib, size=1.0)
    bmesh.ops.scale(rib, vec=(0.92, 0.10, 0.13), verts=rib.verts)
    for v in rib.verts:
        u = v.co.x / 1.24
        v.co.z += 0.24 * (u ** 2) + 0.06
    bmesh.ops.recalc_face_normals(rib, faces=rib.faces)
    pb.add_part(rib, mat_slot=2, smooth_deg=20.0)

    return pb


def build_chunk_crystal():
    """Broken sharp hexagonal spice crystal shard (~1.15 m). Target: 40-65 tris. Slot 6."""
    pb = PrototypeBuilder(
        "chunkCrystal",
        kind="chunk",
        origin_mode="center",
        description="Pre-fractured sharp hexagonal glowing spice crystal shard (~1.15 m, centroid origin).",
    )
    # 6-sided crystal with mid fracture bevel ring: 6*3*2 + 6 + 6 = 48 tris!
    n_sides = 6
    face_sc = [1.0 + 0.15 * math.sin(i * 1.8 + 0.4) for i in range(n_sides)]
    rings = []
    # Fractured base -> lower prism -> upper prism -> crown shoulder
    spec = [(-0.46, 0.24), (-0.28, 0.34), (0.18, 0.30), (0.36, 0.24)]
    for zi, (z, r) in enumerate(spec):
        ring = []
        for i in range(n_sides):
            a = (i / float(n_sides)) * math.tau
            fs = face_sc[i]
            # Oblique fractured base on zi=0
            z_off = (0.14 * math.cos(a + 0.6) if zi == 0 else (0.06 * math.sin(i * 2.2) if zi == 3 else 0.0))
            ring.append((math.cos(a) * r * fs, math.sin(a) * r * fs, z + z_off))
        rings.append(ring)
    bm = make_closed_loft(rings, cap_bottom=True, cap_top=True, cap_top_pt=(0.04, -0.03, 0.62))
    _center_bm(bm)
    pb.add_part(bm, mat_slot=6, smooth_deg=16.0)
    return pb


def build_chunk_bone():
    """Splintered curved leviathan rib fragment (~1.25 m). Target: 40-65 tris. Slot 7."""
    pb = PrototypeBuilder(
        "chunkBone",
        kind="chunk",
        origin_mode="center",
        description="Pre-fractured splintered curved leviathan rib bone fragment (~1.25 m, centroid origin).",
    )
    bone_prof = [
        ( 0.00,  0.22), ( 0.19,  0.08), ( 0.13, -0.17),
        ( 0.00, -0.11), (-0.13, -0.17), (-0.19,  0.08),
    ]
    # 4 pts (3 segs) x 6-pt grooved bone profile -> 6*3*2 + 6 + 6 = 48 tris!
    pts = [
        (-0.56, -0.14, -0.10),
        (-0.18,  0.05,  0.08),
        ( 0.22,  0.09,  0.10),
        ( 0.58, -0.08, -0.06),
    ]
    bm = make_swept_tube(
        pts,
        bone_prof,
        scales=[1.12, 1.04, 0.94, 0.78],
        twists=[0.0, 0.12, 0.24, 0.36],
        cap_start=True,
        cap_end=True,
        start_tip_offset=0.14,
        end_tip_offset=0.18,
    )
    _center_bm(bm)
    pb.add_part(bm, mat_slot=7, smooth_deg=44.0)
    return pb


# ---------------------------------------------------------------------------
# Baking: Crease Normal Splitting, Convex Edge Wear, 32-Ray Hemisphere AO
# ---------------------------------------------------------------------------

def compute_vertex_convex_wear(bm):
    """
    Compute per-BMVert convex edge curvature wear in [0, 1].
    Convex exposed ridges get high wear (wind-polished rock / bare metal glint),
    flat faces and concave crevices get low wear.
    """
    wear = {}
    for v in bm.verts:
        convex_vals = []
        for e in v.link_edges:
            if len(e.link_faces) != 2:
                continue
            f0, f1 = e.link_faces[0], e.link_faces[1]
            n0, n1 = f0.normal, f1.normal
            c0, c1 = f0.calc_center_median(), f1.calc_center_median()
            # Outward normals: convex when neighbor center lies behind plane of f0
            if (c1 - c0).dot(n0) < -1e-5 and (c0 - c1).dot(n1) < -1e-5:
                ang = math.acos(clamp(n0.dot(n1), -1.0, 1.0))
                convex_vals.append(ang / math.pi)
        if not convex_vals:
            wear[v.index] = 0.0
        else:
            raw = 0.65 * max(convex_vals) + 0.35 * (sum(convex_vals) / len(convex_vals))
            w = clamp((raw - 0.06) / 0.50, 0.0, 1.0) ** 0.85
            wear[v.index] = w
    return wear


def bake_and_extract(pb):
    """
    Merge prototype parts, compute smart crease-split vertices & normals,
    raycast 32-ray hemisphere AO via BVHTree, compute convex edge wear & height01,
    convert to Babylon LH (x, z, y), verify outward winding, and return raw arrays.
    """
    bm, slot_layer, smooth_layer = pb.merge()
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bm.verts.index_update()
    bm.faces.index_update()

    # Build BVH over the complete merged watertight prototype in Blender space
    bvh = BVHTree.FromBMesh(bm)

    # Bounding box in Blender space (Z-up)
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    b_diag = math.sqrt((max(xs) - min(xs)) ** 2 + (max(ys) - min(ys)) ** 2 + (max(zs) - min(zs)) ** 2)
    ao_dist = max(1.2, min(b_diag * 0.42, 8.5))
    ray_eps = max(0.008, b_diag * 0.0018)

    # Convex edge curvature per original vertex
    vert_wear = compute_vertex_convex_wear(bm)

    # Smart crease-angle smoothing groups per vertex:
    # Two faces sharing vertex v merge into the same exported vertex if they have the
    # same mat_slot and their face normals differ by <= min(smooth_deg0, smooth_deg1).
    exported_verts = []  # list of (co_blender, nrm_blender, mat_slot, wear)
    face_vert_map = {}   # (face_idx, bm_vert_idx) -> exported_vert_idx

    for v in bm.verts:
        link_faces = list(v.link_faces)
        if not link_faces:
            continue
        # Partition incident faces into smooth clusters
        clusters = []  # each cluster: list of faces
        for f in link_faces:
            f_slot = f[slot_layer]
            f_deg = f[smooth_layer]
            placed = False
            for cl in clusters:
                ref = cl[0]
                if ref[slot_layer] != f_slot:
                    continue
                thresh = math.radians(min(ref[smooth_layer], f_deg))
                ang = math.acos(clamp(ref.normal.dot(f.normal), -1.0, 1.0))
                if ang <= thresh:
                    cl.append(f)
                    placed = True
                    break
            if not placed:
                clusters.append([f])

        for cl in clusters:
            n_acc = Vector((0.0, 0.0, 0.0))
            for f in cl:
                n_acc += f.normal * max(f.calc_area(), 1e-6)
            if n_acc.length < 1e-8:
                n_acc = cl[0].normal.copy()
            else:
                n_acc.normalize()
            ev_idx = len(exported_verts)
            exported_verts.append((v.co.copy(), n_acc, cl[0][slot_layer], vert_wear[v.index]))
            for f in cl:
                face_vert_map[(f.index, v.index)] = ev_idx

    # Build triangles (indices) in original Blender order -> converts to Babylon LH CW
    indices = []
    for f in bm.faces:
        if len(f.verts) != 3:
            continue
        i0 = face_vert_map[(f.index, f.verts[0].index)]
        i1 = face_vert_map[(f.index, f.verts[1].index)]
        i2 = face_vert_map[(f.index, f.verts[2].index)]
        if i0 == i1 or i1 == i2 or i2 == i0:
            continue
        indices.append((i0, i1, i2))

    # Raycast 32-ray cosine-weighted hemisphere Ambient Occlusion per exported vertex
    is_ground = pb.origin_mode == "ground"
    pos_bab = []
    nrm_bab = []
    aux_list = []

    z_min, z_max = min(zs), max(zs)
    z_span = max(z_max - z_min, 1e-4)

    for co, nrm, mat_slot, wear in exported_verts:
        t_vec, b_vec, n_vec = _tangent_basis(nrm)
        origin = co + n_vec * ray_eps
        occ = 0.0
        for d_local in HEMI_DIRS_32:
            ray_dir = (t_vec * d_local.x + b_vec * d_local.y + n_vec * d_local.z).normalized()
            hit_loc, _hit_n, _hit_idx, hit_dist = bvh.ray_cast(origin, ray_dir, ao_dist)
            ray_occ = 0.0
            if hit_loc is not None and hit_dist > ray_eps * 0.5:
                ray_occ = (1.0 - clamp(hit_dist / ao_dist, 0.0, 1.0)) ** 1.15
            # Virtual ground-plane contact occlusion for ground-seated obstacles
            if is_ground and origin.z > 0.015 and ray_dir.z < -0.02:
                t_g = -origin.z / ray_dir.z
                if 0.0 < t_g < ao_dist:
                    g_occ = 0.72 * ((1.0 - t_g / ao_dist) ** 1.25)
                    if g_occ > ray_occ:
                        ray_occ = g_occ
            occ += ray_occ

        ao = clamp(1.0 - (occ / float(len(HEMI_DIRS_32))) * 1.12, 0.16, 1.0)
        if is_ground and co.z < 0.0:
            # Soft sand-buried seam darkening below nominal ground plane
            ao = min(ao, clamp(0.42 + co.z * 0.25, 0.18, 0.42))

        # Modulate edge wear lightly by AO so deep crevices aren't overly bright
        final_wear = clamp(wear * (0.35 + 0.65 * ao), 0.0, 1.0)

        # Normalized local height (Babylon Y = Blender Z)
        if is_ground:
            h01 = clamp(co.z / max(z_max, 1e-4), 0.0, 1.0)
        else:
            h01 = clamp((co.z - z_min) / z_span, 0.0, 1.0)

        # Coordinate conversion: Blender RH (x, y, z) -> Babylon LH (x, z, y)
        pos_bab.append((co.x, co.z, co.y))
        nrm_bab.append((n_vec.x, n_vec.z, n_vec.y))
        aux_list.append((mat_slot, ao, final_wear, h01))

    # Verify outward winding in Babylon LH: dot((v3 - v1) x (v2 - v1), N_out) > 0
    outward_ok = 0
    total_tris = len(indices)
    fixed_indices = []
    for i0, i1, i2 in indices:
        v1 = Vector(pos_bab[i0])
        v2 = Vector(pos_bab[i1])
        v3 = Vector(pos_bab[i2])
        g = (v3 - v1).cross(v2 - v1)
        if g.length < 1e-8:
            total_tris -= 1
            continue
        n_avg = Vector(nrm_bab[i0]) + Vector(nrm_bab[i1]) + Vector(nrm_bab[i2])
        if g.dot(n_avg) > 0.0:
            outward_ok += 1
            fixed_indices.append((i0, i1, i2))
        else:
            # Flip winding if a local sliver disagreed with outward normal
            fixed_indices.append((i0, i2, i1))
            # Check again
            g2 = (v2 - v1).cross(v3 - v1)
            if g2.dot(n_avg) > 0.0:
                outward_ok += 1

    winding_ratio = outward_ok / max(len(fixed_indices), 1)

    bm.free()

    # Compute exact Babylon LH bounding box
    bxs = [p[0] for p in pos_bab]
    bys = [p[1] for p in pos_bab]
    bzs = [p[2] for p in pos_bab]
    bounds = [min(bxs), min(bys), min(bzs), max(bxs), max(bys), max(bzs)]

    # Quantize to compact little-endian binary buffers -> base64
    sx = max(bounds[3] - bounds[0], 1e-6)
    sy = max(bounds[4] - bounds[1], 1e-6)
    sz = max(bounds[5] - bounds[2], 1e-6)

    pos_bytes = bytearray()
    for x, y, z in pos_bab:
        qx = int(clamp(round((((x - bounds[0]) / sx) * 2.0 - 1.0) * 32767.0), -32767, 32767))
        qy = int(clamp(round((((y - bounds[1]) / sy) * 2.0 - 1.0) * 32767.0), -32767, 32767))
        qz = int(clamp(round((((z - bounds[2]) / sz) * 2.0 - 1.0) * 32767.0), -32767, 32767))
        pos_bytes += struct.pack("<hhh", qx, qy, qz)

    nrm_bytes = bytearray()
    for nx, ny, nz in nrm_bab:
        qnx = int(clamp(round(nx * 127.0), -127, 127))
        qny = int(clamp(round(ny * 127.0), -127, 127))
        qnz = int(clamp(round(nz * 127.0), -127, 127))
        nrm_bytes += struct.pack("<bbb", qnx, qny, qnz)

    aux_bytes = bytearray()
    slots_used = sorted({a[0] for a in aux_list})
    slot_counts = {}
    for s, ao, ew, h01 in aux_list:
        slot_counts[s] = slot_counts.get(s, 0) + 1
        aux_bytes += struct.pack(
            "<BBBB",
            int(clamp(s, 0, 7)),
            int(clamp(round(ao * 255.0), 0, 255)),
            int(clamp(round(ew * 255.0), 0, 255)),
            int(clamp(round(h01 * 255.0), 0, 255)),
        )
    primary_slot = max(slot_counts.items(), key=lambda kv: kv[1])[0]

    idx_bytes = bytearray()
    for i0, i1, i2 in fixed_indices:
        idx_bytes += struct.pack("<HHH", i0, i1, i2)

    size_vec = [round(bounds[3] - bounds[0], 3), round(bounds[4] - bounds[1], 3), round(bounds[5] - bounds[2], 3)]
    if pb.origin_mode == "ground":
        horiz_r = max(math.hypot(p[0], p[2]) for p in pos_bab)
        height_val = bounds[4]
    else:
        horiz_r = max(math.sqrt(p[0] ** 2 + p[1] ** 2 + p[2] ** 2) for p in pos_bab)
        height_val = bounds[4] - bounds[1]

    meta = {
        "name": pb.name,
        "kind": pb.kind,
        "originMode": pb.origin_mode,
        "bounds": [round(v, 4) for v in bounds],
        "size": size_vec,
        "radius": round(horiz_r, 3),
        "height": round(height_val, 3),
        "primarySlot": primary_slot,
        "slots": slots_used,
        "vertCount": len(pos_bab),
        "triCount": len(fixed_indices),
        "description": pb.description,
    }
    meta.update(pb.extra_meta)

    packed = {
        "bounds": [round(v, 4) for v in bounds],
        "vertCount": len(pos_bab),
        "triCount": len(fixed_indices),
        "posB64": base64.b64encode(pos_bytes).decode("ascii"),
        "nrmB64": base64.b64encode(nrm_bytes).decode("ascii"),
        "auxB64": base64.b64encode(aux_bytes).decode("ascii"),
        "idxB64": base64.b64encode(idx_bytes).decode("ascii"),
    }

    return meta, packed, winding_ratio


# ---------------------------------------------------------------------------
# JS Module Emitter
# ---------------------------------------------------------------------------

def emit_js_module(out_path, metas, packed_map):
    obstacle_names = [m["name"] for m in metas.values() if m["kind"] == "obstacle"]
    chunk_names = [m["name"] for m in metas.values() if m["kind"] == "chunk"]
    all_names = obstacle_names + chunk_names

    lines = [
        "// AUTO-GENERATED by tools/build_obstacles.py via Blender 5.3 headless.",
        "// Do not hand-edit; re-run tools/build_obstacles.py to regenerate.",
        "//",
        "// Coordinate system: Babylon.js Left-Handed Y-up, real-world meters (1 unit = 1 m).",
        "// Winding: LH CW outward-facing triangles (dot((v3 - v1) x (v2 - v1), N_out) > 0).",
        "// Vertex aux layout (4 floats per vertex): [matSlot (0..7), ao (0..1), edgeWear (0..1), height01 (0..1)].",
        "// Hero obstacles use ground-plane origin (y = 0 at nominal sand level, skirt below y = 0).",
        "// Pre-fractured debris chunks use geometric centroid origin (0, 0, 0).",
        "",
        f"export const OBSTACLE_NAMES = {json.dumps(obstacle_names)};",
        f"export const CHUNK_NAMES = {json.dumps(chunk_names)};",
        f"export const PROTOTYPE_NAMES = {json.dumps(all_names)};",
        "",
        "export const OBSTACLE_META = {",
    ]
    for name in all_names:
        lines.append(f"  {json.dumps(name)}: {json.dumps(metas[name], separators=(',', ':'))},")
    lines.extend([
        "};",
        "",
        "const RAW_PROTOTYPES = {",
    ])

    for name in all_names:
        p = packed_map[name]
        lines.append(
            f"  {json.dumps(name)}: {{"
            f" bounds: {json.dumps(p['bounds'])},"
            f" vertCount: {p['vertCount']},"
            f" triCount: {p['triCount']},"
            f" posB64: {json.dumps(p['posB64'])},"
            f" nrmB64: {json.dumps(p['nrmB64'])},"
            f" auxB64: {json.dumps(p['auxB64'])},"
            f" idxB64: {json.dumps(p['idxB64'])}"
            f" }},"
        )

    lines.extend([
        "};",
        "",
        "const _B64_LUT = new Uint8Array(128);",
        "(() => {",
        "  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';",
        "  for (let i = 0; i < chars.length; i++) _B64_LUT[chars.charCodeAt(i)] = i;",
        "})();",
        "",
        "function decodeB64(b64) {",
        "  const len = b64.length;",
        "  let pad = 0;",
        "  if (len > 0 && b64.charCodeAt(len - 1) === 61) pad++;",
        "  if (len > 1 && b64.charCodeAt(len - 2) === 61) pad++;",
        "  const outLen = ((len * 3) >> 2) - pad;",
        "  const out = new Uint8Array(outLen);",
        "  let o = 0;",
        "  for (let i = 0; i < len; i += 4) {",
        "    const a = _B64_LUT[b64.charCodeAt(i)];",
        "    const b = _B64_LUT[b64.charCodeAt(i + 1)];",
        "    const c = _B64_LUT[b64.charCodeAt(i + 2)];",
        "    const d = _B64_LUT[b64.charCodeAt(i + 3)];",
        "    const n = (a << 18) | (b << 12) | (c << 6) | d;",
        "    if (o < outLen) out[o++] = (n >> 16) & 255;",
        "    if (o < outLen) out[o++] = (n >> 8) & 255;",
        "    if (o < outLen) out[o++] = n & 255;",
        "  }",
        "  return out;",
        "}",
        "",
        "export function hasPrototype(name) {",
        "  return Object.prototype.hasOwnProperty.call(RAW_PROTOTYPES, name);",
        "}",
        "",
        "/**",
        " * Decode a baked obstacle or debris chunk prototype into ready-to-upload",
        " * Babylon.js / WebGPU typed arrays.",
        " * @param {string} name",
        " * @returns {{ positions: Float32Array, normals: Float32Array, aux: Float32Array, indices: Uint16Array, bounds: number[], triCount: number, vertCount: number }}",
        " */",
        "export function decodePrototype(name) {",
        "  const raw = RAW_PROTOTYPES[name];",
        "  if (!raw) throw new Error(`Unknown obstacle prototype: ${name}`);",
        "  const { bounds, vertCount, triCount } = raw;",
        "  const minX = bounds[0], minY = bounds[1], minZ = bounds[2];",
        "  const spanX = bounds[3] - minX;",
        "  const spanY = bounds[4] - minY;",
        "  const spanZ = bounds[5] - minZ;",
        "",
        "  const posU8 = decodeB64(raw.posB64);",
        "  const posDV = new DataView(posU8.buffer, posU8.byteOffset, posU8.byteLength);",
        "  const positions = new Float32Array(vertCount * 3);",
        "  const inv32767 = 0.5 / 32767;",
        "  for (let i = 0; i < vertCount; i++) {",
        "    const o = i * 6;",
        "    const qx = posDV.getInt16(o, true);",
        "    const qy = posDV.getInt16(o + 2, true);",
        "    const qz = posDV.getInt16(o + 4, true);",
        "    positions[i * 3]     = minX + (qx * inv32767 + 0.5) * spanX;",
        "    positions[i * 3 + 1] = minY + (qy * inv32767 + 0.5) * spanY;",
        "    positions[i * 3 + 2] = minZ + (qz * inv32767 + 0.5) * spanZ;",
        "  }",
        "",
        "  const nrmU8 = decodeB64(raw.nrmB64);",
        "  const nrmI8 = new Int8Array(nrmU8.buffer, nrmU8.byteOffset, nrmU8.byteLength);",
        "  const normals = new Float32Array(vertCount * 3);",
        "  for (let i = 0; i < vertCount; i++) {",
        "    const nx = nrmI8[i * 3] / 127;",
        "    const ny = nrmI8[i * 3 + 1] / 127;",
        "    const nz = nrmI8[i * 3 + 2] / 127;",
        "    const invL = 1 / Math.max(Math.hypot(nx, ny, nz), 1e-6);",
        "    normals[i * 3]     = nx * invL;",
        "    normals[i * 3 + 1] = ny * invL;",
        "    normals[i * 3 + 2] = nz * invL;",
        "  }",
        "",
        "  const auxU8 = decodeB64(raw.auxB64);",
        "  const aux = new Float32Array(vertCount * 4);",
        "  const inv255 = 1 / 255;",
        "  for (let i = 0; i < vertCount; i++) {",
        "    const o = i * 4;",
        "    aux[o]     = auxU8[o];",
        "    aux[o + 1] = auxU8[o + 1] * inv255;",
        "    aux[o + 2] = auxU8[o + 2] * inv255;",
        "    aux[o + 3] = auxU8[o + 3] * inv255;",
        "  }",
        "",
        "  const idxU8 = decodeB64(raw.idxB64);",
        "  const idxDV = new DataView(idxU8.buffer, idxU8.byteOffset, idxU8.byteLength);",
        "  const indices = new Uint16Array(triCount * 3);",
        "  for (let i = 0; i < triCount * 3; i++) {",
        "    indices[i] = idxDV.getUint16(i * 2, true);",
        "  }",
        "",
        "  return {",
        "    positions,",
        "    normals,",
        "    aux,",
        "    indices,",
        "    bounds: bounds.slice(),",
        "    triCount,",
        "    vertCount,",
        "  };",
        "}",
        "",
    ])

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))


# ---------------------------------------------------------------------------
# Main Entry
# ---------------------------------------------------------------------------

def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    repo_root = os.path.dirname(script_dir)
    out_path = os.path.join(repo_root, "src", "world", "obstacleMeshes.js")

    builders = [
        # 10 Hero Obstacles
        build_rock_monolith_a,
        build_rock_outcrop_b,
        build_eroded_arch,
        build_ancient_obelisk,
        build_ruined_pillar,
        build_wreck_hull,
        build_spice_cluster,
        build_worm_ribs,
        build_banner_shrine,
        build_harvester_landmark,
        # 6 Pre-Fractured Debris Chunks
        build_chunk_rock_a,
        build_chunk_rock_b,
        build_chunk_block,
        build_chunk_scrap,
        build_chunk_crystal,
        build_chunk_bone,
    ]

    metas = {}
    packed_map = {}
    total_verts = 0
    total_tris = 0

    print("=== SANDWORM Blender 5.3 Obstacle Baker ===")
    for fn in builders:
        pb = fn()
        meta, packed, winding_ratio = bake_and_extract(pb)
        metas[pb.name] = meta
        packed_map[pb.name] = packed
        total_verts += meta["vertCount"]
        total_tris += meta["triCount"]
        print(
            f"  {pb.name:18s} | {meta['kind']:8s} | verts={meta['vertCount']:4d} | "
            f"tris={meta['triCount']:4d} | size={meta['size']} | slots={meta['slots']} | "
            f"outward={winding_ratio * 100.0:5.1f}%"
        )

    emit_js_module(out_path, metas, packed_map)
    file_bytes = os.path.getsize(out_path)
    print(f"------------------------------------------------------------")
    print(f"  TOTAL: {len(builders)} prototypes | verts={total_verts} | tris={total_tris}")
    print(f"  OUTPUT: {out_path} ({file_bytes:,} bytes = {file_bytes / 1024.0:.2f} KB)")


if __name__ == "__main__":
    main()
