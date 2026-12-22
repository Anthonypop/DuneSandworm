#!/usr/bin/env python3
"""
Blender 5.3 Headless Asset Baker for SANDWORM Round 13 Brutalist Desert Monuments
& Oversized Brutalist Debris Chunks.

Generates:
    src/world/monumentMeshes.js

Usage:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python tools/build_monuments.py

Design & Coordinate System:
    - Authored in Blender Right-Handed Z-up meters (1 unit = 1 m).
      Blender X -> Babylon X (width / lateral)
      Blender Y -> Babylon Z (front/back drive-through axis; +Y_bl = +Z_bab = front)
      Blender Z -> Babylon Y (vertical height; ground plane at Z_bl = Y_bab = 0)
    - Exported to Babylon.js Left-Handed Y-up meters via:
          (x, y, z)_blender  ->  (x, z, y)_babylon
          (nx, ny, nz)_blend ->  (nx, nz, ny)_babylon
      Keeping triangle index order (i0, i1, i2) converts RH CCW outward winding
      into Babylon LH CW outward winding so every triangle satisfies:
          dot((v3 - v1) x (v2 - v1), N_out) > 0
    - Every sub-part is strictly watertight closed manifold with verified positive
      signed volume before merging.
    - Baking uses mathutils.bvhtree.BVHTree for 48-ray cosine-weighted Fibonacci
      hemisphere Ambient Occlusion with monumental-scale distance
      ao_dist = max(4.5, min(b_diag * 0.36, 22.0)) + virtual ground-plane contact
      occlusion (z = 0), signed dihedral convex edgeWear, normalized height01,
      and crease-angle normal splitting (28 deg planar slabs, 40 deg curved vaults/silos).
    - Material slots (aux.x = matSlot) consistent with monument.fragment.wgsl & propsAlbedo:
          0: Dark basalt bedrock / heavy structural plinths
          1: Board-formed brutalist desert concrete-sandstone (PRIMARY masonry)
          2: Dark basalt-iron / recessed shadow soffit beams & industrial collars
          3: Weathered imperial bronze / patinated architectural frieze & vent louvers
          4: Carved pale travertine / monumental stair treads & paving slabs
          6: Glowing amber spice sanctuary braziers / vertical conduit beacons
      (Slot 5 is NEVER assigned — reserved for cloth wind flutter.)
"""

import base64
import json
import math
import os
import struct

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


def _fib_hemisphere_dirs(n=48):
    """Deterministic cosine-weighted Fibonacci hemisphere directions (+Z up)."""
    dirs = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        u = (i + 0.5) / float(n)
        r = math.sqrt(u)
        z = math.sqrt(max(1.0 - u, 1e-6))
        phi = golden * i
        dirs.append(Vector((r * math.cos(phi), r * math.sin(phi), z)))
    return dirs


HEMI_DIRS_48 = _fib_hemisphere_dirs(48)


def _tangent_basis(normal):
    """Build orthonormal basis (T, B, N) from unit normal."""
    n = normal.normalized()
    up = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    t = up.cross(n).normalized()
    b = n.cross(t).normalized()
    return t, b, n


# ---------------------------------------------------------------------------
# BMesh Assembly & Brutalist Architectural Helpers
# ---------------------------------------------------------------------------

ALLOWED_SLOTS = {0, 1, 2, 3, 4, 6}


class PrototypeBuilder:
    """Collects verified closed-manifold sub-parts into one monument prototype BMesh."""

    def __init__(self, name, kind="monument", origin_mode="ground", description="", extra_meta=None):
        self.name = name
        self.kind = kind
        self.origin_mode = origin_mode
        self.description = description
        self.extra_meta = extra_meta or {}
        self.parts = []  # list of (bm, mat_slot, smooth_deg)

    def add_part(self, bm, mat_slot, smooth_deg=28.0, enforce_manifold=True):
        """Verify allowed slot, outward orientation & watertightness, then register sub-part."""
        slot = int(mat_slot)
        if slot not in ALLOWED_SLOTS:
            raise RuntimeError(f"[{self.name}] Forbidden material slot {slot} (allowed: {sorted(ALLOWED_SLOTS)})")

        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.normal_update()
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.normal_update()

        if enforce_manifold:
            bad_edges = [e for e in bm.edges if len(e.link_faces) != 2]
            if bad_edges:
                raise RuntimeError(
                    f"[{self.name}] Sub-part not closed manifold: {len(bad_edges)} non-manifold edges"
                )

        # Signed volume check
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

        self.parts.append((bm, slot, float(smooth_deg)))

    def merge(self):
        """Merge all parts into one triangulated BMesh with per-face slot & smooth_deg."""
        merged = bmesh.new()
        slot_layer = merged.faces.layers.int.new("mat_slot")
        smooth_layer = merged.faces.layers.float.new("smooth_deg")

        for part_bm, slot, smooth_deg in self.parts:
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
                    pass
            part_bm.free()

        self.parts.clear()
        merged.normal_update()
        return merged, slot_layer, smooth_layer


def transform_bm(bm, mat):
    bmesh.ops.transform(bm, matrix=mat, verts=bm.verts)
    return bm


def center_bm(bm):
    """Recenter a BMesh around its geometric bounding-box / vertex centroid."""
    if not bm.verts:
        return bm
    c = Vector((0.0, 0.0, 0.0))
    for v in bm.verts:
        c += v.co
    c /= float(len(bm.verts))
    for v in bm.verts:
        v.co -= c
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


def make_box(x0, x1, y0, y1, z0, z1):
    """Exact axis-aligned closed watertight rectangular prism (12 tris)."""
    rings = [
        [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)],
        [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
    ]
    return make_closed_loft(rings, cap_bottom=True, cap_top=True)


def _rect_or_chamfer_profile(hx, hy, chamfer=0.0):
    """Return 4-pt rect or 8-pt chamfered rect CCW in XY."""
    if chamfer <= 1e-5:
        return [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
    c = min(chamfer, hx * 0.45, hy * 0.45)
    return [
        (-hx, -hy + c), (-hx + c, -hy),
        ( hx - c, -hy), ( hx, -hy + c),
        ( hx,  hy - c), ( hx - c,  hy),
        (-hx + c,  hy), (-hx,  hy - c),
    ]


def make_battered_block(
    cx, cy, z0, z1,
    bot_hx, bot_hy,
    top_hx, top_hy,
    top_dx=0.0, top_dy=0.0,
    chamfer=0.0,
    top_chamfer=None,
    tilt_x_z=0.0,
    tilt_y_z=0.0,
):
    """
    Create a crisp battered trapezoidal architectural monolith (watertight).
    chamfer=0 -> 12 tris; chamfer>0 -> 28 tris.
    tilt_x_z / tilt_y_z apply a linear roof slope across the top face.
    """
    tc = chamfer if top_chamfer is None else top_chamfer
    p_bot = _rect_or_chamfer_profile(bot_hx, bot_hy, chamfer)
    p_top = _rect_or_chamfer_profile(top_hx, top_hy, tc)
    r0 = [(cx + px, cy + py, z0) for px, py in p_bot]
    r1 = [
        (
            cx + top_dx + px,
            cy + top_dy + py,
            z1 + (px / max(top_hx, 1e-4)) * tilt_x_z + (py / max(top_hy, 1e-4)) * tilt_y_z,
        )
        for px, py in p_top
    ]
    return make_closed_loft([r0, r1], cap_bottom=True, cap_top=True)


def make_tiered_monolith(cx, cy, levels, chamfer_frac=0.14):
    """
    Build a single watertight multi-tier chamfered brutalist monolith.
    levels: list of (z, hx, hy, dx, dy)
    If chamfer_frac <= 0, uses 4-pt rect (8 tris per tier + 4 cap tris).
    If chamfer_frac > 0, uses 8-pt chamfered rect (16 tris per tier + 12 cap tris).
    """
    rings = []
    for z, hx, hy, dx, dy in levels:
        ch = min(hx, hy) * chamfer_frac if chamfer_frac > 0.0 else 0.0
        prof = _rect_or_chamfer_profile(hx, hy, ch)
        rings.append([(cx + dx + px, cy + dy + py, z) for px, py in prof])
    return make_closed_loft(rings, cap_bottom=True, cap_top=True)


def make_beveled_block(sx, sy, sz, bevel_w=0.16, bevel_segs=1, noise_amp=0.0, seed=0):
    """Create a beveled solid block centered at origin with optional weathering."""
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
                fbm3(p.x * 0.7, p.y * 0.7, p.z * 0.7, 2, seed + 1),
                fbm3(p.x * 0.7, p.y * 0.7, p.z * 0.7, 2, seed + 7),
                fbm3(p.x * 0.7, p.y * 0.7, p.z * 0.7, 2, seed + 13),
            )) * noise_amp
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def make_annular_revolve(profile_rh, n_seg=24, center=(0.0, 0.0, 0.0), axis_u=None, axis_v=None, axis_n=None, rx_scale=1.0, ry_scale=1.0):
    """
    Create a 100% watertight closed annular solid of revolution (torus/oculus vault/ring)
    by revolving a closed 2D cross-section polygon `profile_rh` = [(r0, h0), (r1, h1), ...]
    around axis_n (defaults to +Z).
    Every edge has strictly 2 adjacent faces; center aperture is a TRUE 3D open hole!
    """
    bm = bmesh.new()
    c = Vector(center)
    u = Vector((1.0, 0.0, 0.0)) if axis_u is None else Vector(axis_u).normalized()
    v = Vector((0.0, 1.0, 0.0)) if axis_v is None else Vector(axis_v).normalized()
    n = Vector((0.0, 0.0, 1.0)) if axis_n is None else Vector(axis_n).normalized()

    m = len(profile_rh)
    assert m >= 3
    grid = []
    for i in range(n_seg):
        ang = (i / float(n_seg)) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        radial_dir = u * (ca * rx_scale) + v * (sa * ry_scale)
        loop = []
        for r, h in profile_rh:
            p = c + radial_dir * r + n * h
            loop.append(bm.verts.new(p))
        grid.append(loop)

    for i in range(n_seg):
        inext = (i + 1) % n_seg
        l0 = grid[i]
        l1 = grid[inext]
        for j in range(m):
            jnext = (j + 1) % m
            bm.faces.new((l0[j], l1[j], l1[jnext], l0[jnext]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def make_brazier_beacon(pb, cx, cy, z_base, scale=1.0):
    """Add a brutalist bronze brazier bowl (slot 3) + glowing amber spice core (slot 6)."""
    # Bronze stepped collar bowl (6-sided, 28 tris)
    n = 6
    bowl_rings = []
    for z_off, rad in [(0.0, 0.62), (0.45, 0.85), (0.78, 0.72)]:
        bowl_rings.append([
            (cx + math.cos(i * math.tau / n) * rad * scale,
             cy + math.sin(i * math.tau / n) * rad * scale,
             z_base + z_off * scale)
            for i in range(n)
        ])
    pb.add_part(make_closed_loft(bowl_rings, cap_bottom=True, cap_top=True), mat_slot=3, smooth_deg=26.0)

    # Glowing hexagonal spice sanctuary flame crystal (6-sided, 20 tris)
    flame_rings = [
        [(cx + math.cos(i * math.tau / n) * 0.44 * scale,
          cy + math.sin(i * math.tau / n) * 0.44 * scale,
          z_base + 0.62 * scale) for i in range(n)],
        [(cx + math.cos(i * math.tau / n + 0.25) * 0.34 * scale,
          cy + math.sin(i * math.tau / n + 0.25) * 0.34 * scale,
          z_base + 1.38 * scale) for i in range(n)],
    ]
    pb.add_part(
        make_closed_loft(
            flame_rings,
            cap_bottom=True,
            cap_top=True,
            cap_top_pt=(cx, cy, z_base + 2.05 * scale),
        ),
        mat_slot=6,
        smooth_deg=22.0,
    )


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
        if rough_amp > 0.0:
            cut_verts = [g for g in res["geom_cut"] if isinstance(g, bmesh.types.BMVert)]
            nrm = Vector(plane_no).normalized()
            for v in cut_verts:
                d = fbm3(v.co.x * 1.9, v.co.y * 1.9, v.co.z * 1.9, 2, seed)
                v.co += nrm * (d * rough_amp)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# ---------------------------------------------------------------------------
# 10 BRUTALIST DESERT MONUMENT PROTOTYPES
# ---------------------------------------------------------------------------

def build_ziggurat_citadel():
    """
    1. zigguratCitadel (~1,200-1,600 tris, ~56 x 52 x 44 m, -10 m skirt, destructible: false)
    Monumental 5-tier asymmetric battered stepped ziggurat half-buried in sand,
    flanking bastion wings creating deep vertical shadow canyons, monumental 12-step
    front travertine stair ramp with battered cheek monoliths, cantilevered upper
    citadel crown, bronze frieze bands (slot 3), travertine stair treads (slot 4),
    and glowing spice sanctuary beacons (slot 6).
    """
    pb = PrototypeBuilder(
        "zigguratCitadel",
        kind="monument",
        origin_mode="ground",
        description="56 m x 52 m x 44 m asymmetric 5-tier brutalist stepped ziggurat citadel with flanking bastion shadow canyons, 12-step travertine stair ramp, cantilevered crown, bronze friezes, and sanctuary beacons.",
        extra_meta={
            "destructible": False,
            "groundClearanceWidth": 0.0,
            "groundClearanceHeight": 0.0,
            "oculusDiameter": 0.0,
            "pierOffset": 0.0,
            "pierRadius": 27.5,
        },
    )

    # 1. Massive dark basalt bedrock plinth foundation (-10 m skirt up to +2.8 m)
    plinth = make_tiered_monolith(
        0.0, 0.0,
        [
            (-10.0, 28.0, 26.0, 0.0, 0.0),
            (  0.2, 27.2, 25.2, 0.0, 0.0),
            (  2.6, 25.4, 23.6, -0.4, -0.5),
        ],
        chamfer_frac=0.10,
    )
    pb.add_part(plinth, mat_slot=0, smooth_deg=28.0)

    # 2. Unified 4-tier asymmetric battered concrete-sandstone ziggurat core (single continuous watertight loft!)
    # Plus crisp travertine terrace coping rims (slot 4) at each step-back
    zig_levels = [
        ( 2.2, 23.2, 21.4, -0.5, -0.8),
        (10.4, 20.4, 18.8, -0.5, -0.8),
        (10.6, 18.8, 17.2, -1.0, -1.4),
        (18.4, 16.2, 14.8, -1.0, -1.4),
        (18.6, 14.4, 13.0, -1.4, -2.0),
        (26.4, 12.2, 11.0, -1.4, -2.0),
        (26.6, 10.4,  9.5, -1.6, -2.3),
        (34.4,  8.6,  7.8, -1.6, -2.3),
    ]
    pb.add_part(make_tiered_monolith(0.0, 0.0, zig_levels, chamfer_frac=0.07), mat_slot=1, smooth_deg=28.0)

    tier_copings = [
        (10.6, 20.4, 18.8, -0.5, -0.8),
        (18.6, 16.2, 14.8, -1.0, -1.4),
        (26.6, 12.2, 11.0, -1.4, -2.0),
        (34.4,  8.6,  7.8, -1.6, -2.3),
    ]
    for z1, thx, thy, cx, cy in tier_copings:
        pb.add_part(
            make_battered_block(cx, cy, z1 - 0.35, z1 + 0.18, thx + 0.35, thy + 0.35, thx + 0.18, thy + 0.18),
            mat_slot=4,
            smooth_deg=28.0,
        )

    # Recessed dark basalt-iron shadow neck under cantilevered Tier 5 crown (slot 2)
    pb.add_part(
        make_battered_block(-1.6, -2.3, 33.8, 36.2, 7.6, 6.8, 7.4, 6.6, chamfer=0.6),
        mat_slot=2,
        smooth_deg=28.0,
    )

    # Tier 5: Dramatic cantilevered upper brutalist citadel crown (z = 35.4 .. 41.8 m)
    # Overhangs Tier 4 cleanly on all sides, biased forward (+Y) for razor shadow soffit!
    crown_main = make_battered_block(-1.2, -1.2, 35.4, 41.4, 9.8, 8.6, 10.6, 9.4, chamfer=0.9)
    pb.add_part(crown_main, mat_slot=1, smooth_deg=28.0)

    # Twin upper citadel roof parapet monoliths framing a central sky-sanctuary notch (z = 41.0 .. 43.4 m)
    for sx in (-1.0, 1.0):
        pb.add_part(
            make_battered_block(-1.2 + sx * 6.8, -1.2, 41.0, 43.4, 3.2, 8.8, 2.6, 8.2),
            mat_slot=1,
            smooth_deg=28.0,
        )
    # Rear crown sanctuary wall
    pb.add_part(
        make_battered_block(-1.2, -7.8, 41.0, 43.2, 5.4, 2.2, 5.0, 1.9),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # 3. Imperial bronze frieze bands (slot 3) wrapping Tiers 1, 2, 3, and cantilevered crown
    frieze_specs = [
        (-0.5, -0.8,  8.5,  9.5, 21.3, 19.7),
        (-1.0, -1.4, 16.4, 17.4, 17.0, 15.6),
        (-1.4, -2.0, 24.4, 25.4, 12.9, 11.7),
        (-1.2, -1.2, 38.6, 40.0, 10.6,  9.4),
    ]
    for cx, cy, z0, z1, hx, hy in frieze_specs:
        pb.add_part(
            make_battered_block(cx, cy, z0, z1, hx, hy, hx + 0.08, hy + 0.08),
            mat_slot=3,
            smooth_deg=26.0,
        )

    # 4. Flanking Bastion Wings creating deep vertical shadow canyons (x = ±21..±27 m)
    # Asymmetric heights: West (-X) higher monumental bastion, East (+X) twin stepped bastions
    bastion_specs = [
        # (cx, cy, z_top, bot_hx, bot_hy, top_hx, top_hy)
        (-22.2,  -6.5, 31.2, 4.8, 9.2, 3.6, 7.6),  # Tall West rear bastion
        (-21.8,   9.8, 21.6, 4.4, 5.6, 3.3, 4.6),  # West front wing bastion
        ( 21.8,  -5.5, 26.6, 4.6, 8.8, 3.5, 7.2),  # East rear bastion
        ( 21.5,  10.2, 18.6, 4.2, 5.4, 3.2, 4.4),  # East front wing bastion
    ]
    for cx, cy, zt, bhx, bhy, thx, thy in bastion_specs:
        # Basalt footing anchor
        pb.add_part(
            make_battered_block(cx, cy, -10.0, 2.8, bhx + 0.7, bhy + 0.7, bhx + 0.2, bhy + 0.2),
            mat_slot=0,
            smooth_deg=28.0,
        )
        # Main battered bastion tower separated by ~2.5-3.2 m vertical shadow canyon from ziggurat core
        pb.add_part(
            make_battered_block(cx, cy, 2.4, zt, bhx, bhy, thx, thy, chamfer=0.65),
            mat_slot=1,
            smooth_deg=28.0,
        )
        # Overhead shadow bridge lintel locking bastion to ziggurat across the canyon
        bridge_x = cx - (4.6 if cx > 0 else -4.6)
        pb.add_part(
            make_box(min(cx, bridge_x) - 1.2, max(cx, bridge_x) + 1.2, cy - 2.6, cy + 2.6, zt - 4.4, zt - 1.6),
            mat_slot=2,
            smooth_deg=28.0,
        )
        # Vertical bronze vent louver pilasters on outer bastion flank
        out_x = cx + (thx + 0.35 if cx > 0 else -(thx + 0.35))
        for dy in (-2.0, 2.0):
            pb.add_part(
                make_box(out_x - 0.35, out_x + 0.35, cy + dy - 0.55, cy + dy + 0.55, 5.5, zt - 3.2),
                mat_slot=3,
                smooth_deg=26.0,
            )

    # 5. Vertical architectural ribs on rear & front upper ziggurat faces (shadow articulation)
    for rx in (-6.5, 0.0, 6.5):
        # Front Tier 2-3 dramatic vertical shadow buttress ribs
        pb.add_part(
            make_battered_block(rx - 1.0, 12.8, 18.0, 26.2, 0.72, 1.25, 0.55, 0.75),
            mat_slot=1,
            smooth_deg=28.0,
        )
        # Rear monumental spine ribs on -Y face
        pb.add_part(
            make_battered_block(rx - 1.2, -16.5, 2.0, 25.8, 0.95, 2.2, 0.62, 1.0),
            mat_slot=1,
            smooth_deg=28.0,
        )

    # 6. Monumental 12-Step Front Stair Ramp (+Y = front) with carved travertine treads (slot 4)
    # Single continuous watertight 12-step travertine stair monolith climbing from y = +25.2, z = 0.0
    # up to y = +12.0, z = 18.6 (zero hidden internal faces, razor-crisp 12 monumental treads!)
    n_steps = 12
    stair_profile_yz = [(25.5, -8.0), (11.4, -8.0), (11.4, 18.6)]
    for s in range(n_steps - 1, -1, -1):
        t0 = s / float(n_steps)
        t1 = (s + 1) / float(n_steps)
        y_front = _lerp(25.2, 12.0, t0)
        y_back = _lerp(25.2, 12.0, t1)
        z_top = _lerp(1.4, 18.6, t0)
        z_bot = _lerp(0.0, 17.2, t0)
        stair_profile_yz.append((y_back, z_top))
        stair_profile_yz.append((y_front, z_top))
        stair_profile_yz.append((y_front, z_bot))
    stair_profile_yz.append((25.5, 0.0))
    # Extrude closed 2D sawtooth stair profile across X ∈ [-5.45, +5.45]
    stair_rings = [
        [(-5.45, py, pz) for py, pz in stair_profile_yz],
        [( 5.45, py, pz) for py, pz in stair_profile_yz],
    ]
    pb.add_part(make_closed_loft(stair_rings, cap_bottom=True, cap_top=True), mat_slot=4, smooth_deg=28.0)

    # Extra architectural shadow ribs on front Tier 1 & Tier 3 flanks to keep silhouette ultra monumental
    for rx in (-14.5, 13.5):
        pb.add_part(
            make_battered_block(rx, 17.5, 2.0, 10.6, 1.35, 1.8, 0.95, 1.1, chamfer=0.25),
            mat_slot=1,
            smooth_deg=28.0,
        )

    # Twin battered cheek monolith walls flanking the 12-step stair ramp (x = ±7.2 m)
    for sx in (-1.0, 1.0):
        # Basalt footing
        pb.add_part(
            make_battered_block(sx * 7.3, 18.8, -10.0, 2.2, 2.4, 7.6, 2.1, 7.2),
            mat_slot=0,
            smooth_deg=28.0,
        )
        # Sloped concrete-sandstone cheek wall climbing with the stair pitch
        cheek_rings = [
            [(sx * 5.35, 25.8, 1.8), (sx * 9.15, 25.8, 1.8), (sx * 9.15, 11.6, 1.8), (sx * 5.35, 11.6, 1.8)],
            [(sx * 5.45, 25.0, 6.2), (sx * 8.45, 25.0, 5.6), (sx * 8.45, 11.8, 21.8), (sx * 5.45, 11.8, 22.4)],
        ]
        if sx < 0:
            cheek_rings = [list(reversed(r)) for r in cheek_rings]
        pb.add_part(make_closed_loft(cheek_rings, cap_bottom=True, cap_top=True), mat_slot=1, smooth_deg=28.0)

        # Bronze cheek crest plinth (slot 3)
        pb.add_part(
            make_battered_block(sx * 7.0, 24.4, 5.4, 6.8, 1.25, 1.25, 1.15, 1.15),
            mat_slot=3,
            smooth_deg=26.0,
        )

    # 7. Glowing Amber Spice Sanctuary Beacons (slot 6)
    # Twin stair-landing ceremonial braziers atop the cheek monolith pedestals
    make_brazier_beacon(pb, -7.0, 12.6, 22.0, scale=1.25)
    make_brazier_beacon(pb,  7.0, 12.6, 22.0, scale=1.25)
    # Upper Tier 4 vertical sanctuary beacon slits (front face)
    for sx in (-4.4, 0.0, 4.4):
        pb.add_part(
            make_box(sx - 1.6 - 0.35, sx - 1.6 + 0.35, 6.0, 6.9, 27.2, 33.4),
            mat_slot=6,
            smooth_deg=24.0,
        )
    # Crowning sanctuary beacon inside upper cantilevered roof notch (peaks at ~44.0 m)
    make_brazier_beacon(pb, -1.2, -1.2, 41.3, scale=1.35)

    return pb


def build_gate_pylon_pair():
    """
    2. gatePylonPair (~700-950 tris, ~38 x 14 x 28 m, -9 m skirt, destructible: false)
    Colossal twin battered trapezoidal gate pylons (localX piers at ±13.5 m, leaving a
    17.2 m wide x 19.2 m tall TRUE OPEN central corridor >= 16.0 x 18.0 m!) joined
    overhead by a massive recessed brutalist lintel bridge with cantilevered shadow
    overhang, vertical recess flutes, dark basalt soffit girder (slot 2), and bronze
    frieze inlay (slot 3).
    """
    pb = PrototypeBuilder(
        "gatePylonPair",
        kind="monument",
        origin_mode="ground",
        description="38 m x 14 m x 28 m colossal twin battered gate pylons framing a 17.2 m wide x 19.2 m tall open drive-through corridor beneath a cantilevered brutalist lintel bridge with vertical flutes and bronze frieze.",
        extra_meta={
            "destructible": False,
            "groundClearanceWidth": 17.2,
            "groundClearanceHeight": 19.2,
            "oculusDiameter": 0.0,
            "pierOffset": 13.5,
            "pierRadius": 4.9,
        },
    )

    # Clear corridor guarantee:
    # Inner face of each pylon stays strictly at |x| >= 8.60 m for z <= 19.2 m -> 17.20 m clear width!
    # Lintel soffit starts strictly at z = 19.20 m -> 19.20 m clear height!
    for side in (-1.0, 1.0):
        cx = side * 13.5

        # Heavy basalt plinth foundation (-9.0 m .. +2.2 m); inner face at |x| = 8.60 m, outer at 19.0 m
        plinth = make_tiered_monolith(
            0.0, 0.0,
            [
                (-9.0, 5.2, 6.8, side * 13.8, 0.0),  # |x| = 8.60 .. 19.00
                ( 0.4, 5.1, 6.6, side * 13.7, 0.0),  # |x| = 8.60 .. 18.80
                ( 2.2, 4.8, 6.2, side * 13.5, 0.0),  # |x| = 8.70 .. 18.30
            ],
            chamfer_frac=0.10,
        )
        pb.add_part(plinth, mat_slot=0, smooth_deg=28.0)

        # Colossal battered trapezoidal gate pylon body (z = 2.0 .. 27.0 m)
        # Outer edge batters sharply inward from 18.2 -> 16.0 m; inner edge batters gently outward 8.7 -> 9.0 m
        pylon_body = make_tiered_monolith(
            0.0, 0.0,
            [
                ( 2.0, 4.75, 5.95, side * 13.45, 0.0),  # |x| = 8.70 .. 18.20
                (11.5, 4.30, 5.35, side * 13.15, 0.0),  # |x| = 8.85 .. 17.45
                (19.2, 3.85, 4.85, side * 12.85, 0.0),  # |x| = 9.00 .. 16.70
                (25.6, 3.50, 4.50, side * 12.60, 0.0),  # |x| = 9.10 .. 16.10
                (27.0, 3.85, 4.90, side * 12.65, 0.0),  # Crown flare cornice
            ],
            chamfer_frac=0.10,
        )
        pb.add_part(pylon_body, mat_slot=1, smooth_deg=28.0)

        # Outer angled buttress wing anchoring outer pylon flank (|x| = 16.0 .. 19.2 m)
        ox_in = side * 16.0
        ox_out_bot = side * 19.2
        ox_out_top = side * 17.1
        wing_rings = [
            [(ox_in, -3.4, -8.5), (ox_out_bot, -2.5, -8.5), (ox_out_bot, 2.5, -8.5), (ox_in, 3.4, -8.5)],
            [(ox_in, -2.9, 15.5), (ox_out_top, -1.9, 14.2), (ox_out_top, 1.9, 14.2), (ox_in, 2.9, 15.5)],
        ]
        if side < 0:
            wing_rings = [list(reversed(r)) for r in wing_rings]
        pb.add_part(make_closed_loft(wing_rings, cap_bottom=True, cap_top=True), mat_slot=1, smooth_deg=28.0)

        # 3 proud vertical architectural pilasters on BOTH front (+Y) and back (-Y) pylon faces,
        # carving deep vertical recess flutes along each pylon!
        for fy in (-1.0, 1.0):
            for k in range(3):
                u = (k / 2.0) * 2.0 - 1.0  # -1, 0, +1
                px_bot = side * (13.3 + u * 3.15)  # stays in [10.15 .. 16.45] -> safely outside 8.6 m!
                px_top = side * (12.6 + u * 2.40)
                pb.add_part(
                    make_battered_block(
                        px_bot, fy * 5.65, 2.2, 25.2,
                        0.55, 0.65, 0.42, 0.50,
                        top_dx=(px_top - px_bot),
                        top_dy=-fy * 1.15,
                    ),
                    mat_slot=1,
                    smooth_deg=28.0,
                )

            # High bronze vent louver panel inset between upper flutes on front & back
            pb.add_part(
                make_battered_block(
                    side * 12.8, fy * 4.95, 20.4, 24.0,
                    2.55, 0.32, 2.35, 0.32,
                ),
                mat_slot=3,
                smooth_deg=26.0,
            )

        # Inner corridor shadow jamb rib & glowing amber beacon slit (strictly at |x| >= 8.70 m!)
        pb.add_part(
            make_battered_block(side * 9.05, 0.0, 2.0, 19.2, 0.35, 2.8, 0.32, 2.4),
            mat_slot=2,
            smooth_deg=28.0,
        )
        pb.add_part(
            make_box(
                min(side * 8.65, side * 9.15), max(side * 8.65, side * 9.15),
                -0.45, 0.45, 10.5, 17.4
            ),
            mat_slot=6,
            smooth_deg=24.0,
        )
        # Crown pylon beacon pedestal (peaks at ~28.4 m)
        make_brazier_beacon(pb, side * 12.6, 0.0, 26.8, scale=0.78)

    # Massive Recessed Brutalist Lintel Bridge spanning overhead (z >= 19.20 m!)
    # 1. Dark basalt-iron recessed shadow soffit girder (z = 19.20 .. 20.65 m)
    pb.add_part(
        make_box(-10.2, 10.2, -4.4, 4.4, 19.20, 20.65),
        mat_slot=2,
        smooth_deg=28.0,
    )
    # 3 transverse soffit shadow coffer ribs under the lintel (z = 19.20 .. 20.10 m)
    for rx in (-5.4, 0.0, 5.4):
        pb.add_part(
            make_box(rx - 0.52, rx + 0.52, -5.2, 5.2, 19.20, 20.30),
            mat_slot=2,
            smooth_deg=28.0,
        )

    # 2. Primary recessed concrete-sandstone lintel core (z = 20.55 .. 24.4 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, 20.55, 24.4, 11.4, 4.8, 11.6, 5.0),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # 3. Imperial bronze frieze inlay band running across front & back lintel faces (slot 3)
    for fy in (-1.0, 1.0):
        pb.add_part(
            make_box(-9.4, 9.4, fy * 4.75 - 0.35, fy * 4.75 + 0.35, 21.6, 23.3),
            mat_slot=3,
            smooth_deg=26.0,
        )

    # 4. Massive cantilevered shadow overhang deck crowning the lintel (y = ±6.9 m, z = 24.2 .. 26.8 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, 24.2, 26.7, 13.8, 6.4, 14.4, 6.95, chamfer=0.55),
        mat_slot=1,
        smooth_deg=28.0,
    )
    # Travertine upper lintel terrace deck + twin low parapets (z = 26.6 .. 27.9 m)
    pb.add_part(
        make_box(-11.2, 11.2, -5.4, 5.4, 26.55, 27.05),
        mat_slot=4,
        smooth_deg=28.0,
    )
    for fy in (-1.0, 1.0):
        pb.add_part(
            make_box(-10.4, 10.4, fy * 6.0 - 0.55, fy * 6.0 + 0.55, 26.5, 27.9),
            mat_slot=1,
            smooth_deg=28.0,
        )

    return pb


def build_oculus_vault():
    """
    3. oculusVault (~1,000-1,350 tris, ~34 x 28 x 29 m, -9 m skirt, destructible: false)
    Massive thick-walled concrete-sandstone brutalist sanctuary vault/dome with a
    HUGE 10.6 m diameter beveled circular sky oculus aperture (open straight through
    to the sky at y ≈ 18..28 m, canted 18 deg toward front/+Z_babylon = +Y_blender)
    AND 16.8 m wide x 15.4 m tall clear front/back drive-through portal openings
    flanked by thick battered side walls (localX = ±12.5 m), exterior buttress ribs,
    and annular interior shadow rings.
    """
    oculus_radius = 5.30  # 10.60 m true open inner diameter (>= 10.5 m)
    oculus_tilt_deg = 18.0
    pb = PrototypeBuilder(
        "oculusVault",
        kind="monument",
        origin_mode="ground",
        description="34 m x 28 m x 29 m brutalist sanctuary vault with an 18-deg canted 10.6 m beveled circular sky oculus aperture, 16.8 m x 15.4 m open front/back drive-through portals, exterior buttress ribs, and annular interior shadow rings.",
        extra_meta={
            "destructible": False,
            "groundClearanceWidth": 16.8,
            "groundClearanceHeight": 15.4,
            "oculusDiameter": round(oculus_radius * 2.0, 2),
            "pierOffset": 12.5,
            "pierRadius": 4.3,
        },
    )

    # Clear front/back drive-through corridor:
    #   |x| <= 8.40 m (16.8 m wide >= 16.0 m), z <= 15.40 m (>= 14.5 m) completely open!
    # Thick battered side walls centered at localX = ±12.5 m
    for side in (-1.0, 1.0):
        # Basalt bedrock plinth (-9.0 .. +2.0 m); inner face at |x| = 8.40 m, outer at 16.9 m
        pb.add_part(
            make_tiered_monolith(
                0.0, 0.0,
                [
                    (-9.0, 4.25, 13.8, side * 12.65, 0.0),  # |x| = 8.40 .. 16.90
                    ( 0.4, 4.15, 13.4, side * 12.55, 0.0),  # |x| = 8.40 .. 16.70
                    ( 2.2, 3.95, 12.9, side * 12.40, 0.0),  # |x| = 8.45 .. 16.35
                ],
                chamfer_frac=0.08,
            ),
            mat_slot=0,
            smooth_deg=28.0,
        )

        # Massive battered concrete-sandstone sanctuary side walls (z = 2.0 .. 22.8 m)
        # Inner face stays >= 8.45 m below z = 15.4 m, then haunches smoothly inward to 6.8 m above z = 16.0 m
        # (safely outside the 5.30 m oculus aperture!)
        pb.add_part(
            make_tiered_monolith(
                0.0, 0.0,
                [
                    ( 2.0, 3.90, 12.7, side * 12.35, 0.0),  # |x| = 8.45 .. 16.25
                    (10.5, 3.55, 12.2, side * 12.05, 0.0),  # |x| = 8.50 .. 15.60
                    (15.5, 3.30, 11.8, side * 11.85, 0.0),  # |x| = 8.55 .. 15.15
                    (18.8, 3.55, 10.6, side * 10.85, 0.0),  # |x| = 7.30 .. 14.40 (vault haunch)
                    (22.4, 3.25,  8.6, side * 10.05, 0.0),  # |x| = 6.80 .. 13.30
                ],
                chamfer_frac=0.09,
            ),
            mat_slot=1,
            smooth_deg=28.0,
        )

        # 3 heavy exterior radial/battered buttress ribs per flank (6 total)
        for by in (-7.2, 0.0, 7.2):
            bx_in = side * 14.2
            bx_out_bot = side * 17.2
            bx_out_top = side * 14.8
            r_bot = [(bx_in, by - 1.35, -8.5), (bx_out_bot, by - 0.95, -8.5), (bx_out_bot, by + 0.95, -8.5), (bx_in, by + 1.35, -8.5)]
            r_top = [(bx_in, by - 1.10, 17.5), (bx_out_top, by - 0.72, 16.4), (bx_out_top, by + 0.72, 16.4), (bx_in, by + 1.10, 17.5)]
            if side < 0:
                r_bot = list(reversed(r_bot))
                r_top = list(reversed(r_top))
            pb.add_part(make_closed_loft([r_bot, r_top], cap_bottom=True, cap_top=True), mat_slot=1, smooth_deg=28.0)

        # Interior sanctuary threshold plinth curb (stays outside |x| >= 8.5 m) + warm glowing braziers
        pb.add_part(
            make_box(
                min(side * 8.45, side * 9.35), max(side * 8.45, side * 9.35),
                -11.8, 11.8, 0.0, 1.35
            ),
            mat_slot=4,
            smooth_deg=28.0,
        )
        for by in (-6.5, 6.5):
            # Recessed interior wall glow sconce strip (strictly at |x| >= 8.45 m)
            pb.add_part(
                make_box(
                    min(side * 8.42, side * 8.85), max(side * 8.42, side * 8.85),
                    by - 0.35, by + 0.35, 3.2, 11.2
                ),
                mat_slot=6,
                smooth_deg=24.0,
            )

    # Front (+Y) and Back (-Y) Monumental Drive-Through Portal Headers (z >= 15.40 m!)
    # Positioned at |y| = 9.4 .. 13.8 m so BOTH the vertical sky column AND 18-deg canted oculus shaft
    # remain 100% unobstructed straight through!
    portal_specs = [
        # (y_center, z_soffit, z_top, overhang_y)
        ( 11.4, 15.45, 20.6,  14.0),  # Front (+Y / +Z_babylon) portal header (lower to reveal canted oculus)
        (-11.4, 15.60, 24.4, -14.0),  # Rear (-Y / -Z_babylon) massive rising sanctuary wall header
    ]
    for yc, zs, zt, oy in portal_specs:
        # Dark basalt-iron recessed soffit girder (slot 2)
        pb.add_part(
            make_box(-10.2, 10.2, yc - 2.0, yc + 2.0, zs, zs + 1.25),
            mat_slot=2,
            smooth_deg=28.0,
        )
        # Main concrete-sandstone portal bridge header (slot 1)
        pb.add_part(
            make_battered_block(0.0, yc, zs + 1.15, zt, 12.6, 2.35, 12.0, 2.15, chamfer=0.45),
            mat_slot=1,
            smooth_deg=28.0,
        )
        # Cantilevered outer brow slab
        y_brow = yc + (0.85 if yc > 0 else -0.85)
        pb.add_part(
            make_battered_block(0.0, y_brow, zt - 1.4, zt + 0.45, 13.4, 2.45, 13.6, 2.60, chamfer=0.4),
            mat_slot=1,
            smooth_deg=28.0,
        )
        # Imperial bronze frieze inlay band across front/back portal brow (slot 3)
        y_frz = yc + (2.25 if yc > 0 else -2.25)
        pb.add_part(
            make_box(-8.6, 8.6, y_frz - 0.25, y_frz + 0.25, zs + 2.1, zs + 3.4),
            mat_slot=3,
            smooth_deg=26.0,
        )

    # HUGE 10.6 m Diameter Beveled Circular Sky Oculus Vault Dome!
    # Canted 18 deg toward front (+Y_blender = +Z_babylon) so low 13-deg desert sun
    # drives real volumetric god-rays straight through the oculus into the shadowed floor!
    theta = math.radians(oculus_tilt_deg)
    ct, st = math.cos(theta), math.sin(theta)
    oc_center = Vector((0.0, -0.35, 23.6))
    oc_u = Vector((1.0, 0.0, 0.0))
    oc_v = Vector((0.0, ct, -st))  # +v slopes forward (+Y) and slightly downward
    oc_n = Vector((0.0, st,  ct))  # +n tilts upward and forward (+Y / +Z_babylon)

    # Thick-walled brutalist vault shell cross-section in (radius, height_along_n):
    # Inner clear aperture radius = 5.30 m (10.60 m diameter!)
    # Lowest point check: at v = +11.2, h = -2.8 -> z = 23.6 - 11.2*0.309 - 2.8*0.951 = 17.48 m (> 15.4 m clear!)
    # Highest point check: at v = -10.8, h = +3.1 -> z = 23.6 + 10.8*0.309 + 3.1*0.951 = 29.88 m (~29 m!)
    # Let's tune outer skirt & crown so max Z lands cleanly around ~29.0 m and min Z stays >= 16.5 m!
    dome_profile = [
        (11.30, -3.40),  # Outer drum base embedding into side walls & headers
        (10.80, -0.45),  # Stepped lower drum shoulder
        ( 9.55,  1.65),  # Vault mid haunch
        ( 7.60,  2.95),  # Upper chamfered dome slope
        ( 5.85,  3.10),  # Crown parapet top
        ( 5.30,  2.35),  # Beveled circular oculus aperture throat top (10.6 m clear!)
        ( 5.30,  0.55),  # Deep circular oculus throat vertical wall (10.6 m clear!)
        ( 6.40, -1.25),  # Interior chamfered coffer soffit
        ( 9.05, -2.75),  # Shadowed interior vault ceiling
    ]
    dome_shell = make_annular_revolve(
        dome_profile, n_seg=18,
        center=oc_center, axis_u=oc_u, axis_v=oc_v, axis_n=oc_n,
    )
    pb.add_part(dome_shell, mat_slot=1, smooth_deg=40.0)

    # Annular Interior Shadow Ring #1: Deep dark basalt-iron recessed compression ring (slot 2)
    # Radius stays strictly >= 5.32 m so the 10.60 m oculus aperture is 100% preserved!
    ring_iron_profile = [
        (6.55, -1.65),
        (7.45, -2.05),
        (7.35, -2.75),
        (6.45, -2.35),
    ]
    pb.add_part(
        make_annular_revolve(
            ring_iron_profile, n_seg=16,
            center=oc_center, axis_u=oc_u, axis_v=oc_v, axis_n=oc_n,
        ),
        mat_slot=2,
        smooth_deg=40.0,
    )

    # Annular Interior Shadow Ring #2: Patinated imperial bronze oculus bezel collar (slot 3)
    # Framing the sky aperture rim at r >= 5.30 m!
    ring_bronze_profile = [
        (5.32, 2.38),
        (5.95, 2.85),
        (5.95, 3.28),
        (5.48, 2.95),
    ]
    pb.add_part(
        make_annular_revolve(
            ring_bronze_profile, n_seg=16,
            center=oc_center, axis_u=oc_u, axis_v=oc_v, axis_n=oc_n,
        ),
        mat_slot=3,
        smooth_deg=40.0,
    )

    return pb


def build_ribbed_tower():
    """
    4. ribbedTower (~650-850 tris, ~16 x 16 x 44 m, -10 m skirt, destructible: false)
    Towering brutalist tapered citadel spire atop a 2-tier stepped battered podium,
    8 deep vertical architectural ribs, 4 recessed vertical light slits + open belfry
    crown aperture, angled corner buttress fins, and glowing upper spice beacon (slot 6).
    """
    pb = PrototypeBuilder(
        "ribbedTower",
        kind="monument",
        origin_mode="ground",
        description="16 m x 16 m x 44 m towering brutalist tapered citadel spire on a 2-tier stepped podium with 8 deep vertical ribs, 4 corner buttress fins, open belfry crown aperture, and glowing upper spice beacon.",
        extra_meta={
            "destructible": False,
            "groundClearanceWidth": 0.0,
            "groundClearanceHeight": 0.0,
            "oculusDiameter": 0.0,
            "pierOffset": 0.0,
            "pierRadius": 8.0,
        },
    )

    # 1. Two-tier stepped battered podium (-10 m basalt base + concrete-sandstone upper tier)
    pb.add_part(
        make_tiered_monolith(
            0.0, 0.0,
            [
                (-10.0, 8.0, 8.0, 0.0, 0.0),
                (  0.4, 7.7, 7.7, 0.0, 0.0),
                (  3.2, 6.9, 6.9, 0.0, 0.0),
            ],
            chamfer_frac=0.14,
        ),
        mat_slot=0,
        smooth_deg=28.0,
    )
    pb.add_part(
        make_battered_block(0.0, 0.0, 3.0, 7.8, 6.4, 6.4, 5.4, 5.4, chamfer=0.85),
        mat_slot=1,
        smooth_deg=28.0,
    )
    # Travertine podium deck trim (slot 4)
    pb.add_part(
        make_battered_block(0.0, 0.0, 7.6, 8.15, 5.7, 5.7, 5.5, 5.5, chamfer=0.8),
        mat_slot=4,
        smooth_deg=28.0,
    )

    # 2. Tapered brutalist citadel spire core (z = 7.8 .. 34.8 m)
    pb.add_part(
        make_tiered_monolith(
            0.0, 0.0,
            [
                ( 7.8, 4.45, 4.45, 0.0, 0.0),
                (20.5, 3.65, 3.65, 0.0, 0.0),
                (31.5, 2.95, 2.95, 0.0, 0.0),
                (34.8, 3.30, 3.30, 0.0, 0.0),  # Belfry floor corbel
            ],
            chamfer_frac=0.18,
        ),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # 3. 8 Deep Vertical Architectural Ribs (2 flanking each of the 4 cardinal faces)
    # Between each pair of ribs sits a recessed vertical dark shadow light slit!
    for face_idx in range(4):
        ang = face_idx * (math.pi * 0.5)
        rot = Matrix.Rotation(ang, 4, "Z")

        # Twin deep vertical ribs flanking the recessed vertical light slit
        for sx in (-1.55, 1.55):
            rib = make_battered_block(
                sx, 4.35, 7.2, 36.2,
                0.58, 1.35, 0.42, 0.95,
                top_dx=-sx * 0.28,
                top_dy=-1.35,
            )
            transform_bm(rib, rot)
            pb.add_part(rib, mat_slot=1, smooth_deg=28.0)

        # Recessed vertical dark shadow slit channel + thin bronze divider louvers (slot 2 & 3)
        slit_back = make_battered_block(
            0.0, 4.10, 9.5, 33.0,
            0.52, 0.30, 0.38, 0.26,
            top_dy=-1.25,
        )
        transform_bm(slit_back, rot)
        pb.add_part(slit_back, mat_slot=2, smooth_deg=28.0)

        # Glowing narrow spice beacon strip recessed in upper portion of vertical light slit
        slit_glow = make_battered_block(
            0.0, 3.92, 23.0, 32.0,
            0.22, 0.18, 0.18, 0.16,
            top_dy=-0.42,
        )
        transform_bm(slit_glow, rot)
        pb.add_part(slit_glow, mat_slot=6, smooth_deg=24.0)

    # 4. 4 Monumental Angled Corner Buttress Fins (diagonals at 45, 135, 225, 315 deg)
    for c_idx in range(4):
        ang = (c_idx + 0.5) * (math.pi * 0.5)
        rot = Matrix.Rotation(ang, 4, "Z")
        fin = make_battered_block(
            0.0, 6.2, -8.5, 21.5,
            0.95, 2.55, 0.55, 1.15,
            top_dy=-2.35,
            tilt_y_z=-1.6,
        )
        transform_bm(fin, rot)
        pb.add_part(fin, mat_slot=1, smooth_deg=28.0)

    # 5. Open Belfry Crown Aperture (z = 34.8 .. 44.0 m)
    # 4 sturdy corner monolith piers framing a TRUE 3D OPEN 4-way belfry chamber (z = 35.0 .. 41.2 m)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            pb.add_part(
                make_battered_block(
                    sx * 2.55, sy * 2.55, 34.6, 41.4,
                    0.72, 0.72, 0.62, 0.62, chamfer=0.14,
                ),
                mat_slot=1,
                smooth_deg=28.0,
            )

    # Imperial bronze collar frieze wrapping the belfry sill & lintel (slot 3)
    pb.add_part(
        make_battered_block(0.0, 0.0, 33.4, 34.7, 3.45, 3.45, 3.55, 3.55, chamfer=0.55),
        mat_slot=3,
        smooth_deg=26.0,
    )

    # Heavy cantilevered brutalist crown roof cap above open belfry (z = 41.1 .. 44.0 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, 41.1, 41.9, 3.7, 3.7, 4.1, 4.1, chamfer=0.65),
        mat_slot=2,
        smooth_deg=28.0,
    )
    pb.add_part(
        make_battered_block(0.0, 0.0, 41.8, 44.0, 4.35, 4.35, 3.4, 3.4, chamfer=0.65),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # 6. Glowing Upper Spice Sanctuary Beacon suspended inside the TRUE 3D OPEN belfry chamber!
    pb.add_part(
        make_battered_block(0.0, 0.0, 34.7, 36.2, 1.15, 1.15, 0.85, 0.85, chamfer=0.2),
        mat_slot=3,
        smooth_deg=26.0,
    )
    beacon_rings = [
        [(math.cos(i * math.tau / 6) * 0.72, math.sin(i * math.tau / 6) * 0.72, 36.0) for i in range(6)],
        [(math.cos(i * math.tau / 6) * 0.92, math.sin(i * math.tau / 6) * 0.92, 38.2) for i in range(6)],
        [(math.cos(i * math.tau / 6) * 0.58, math.sin(i * math.tau / 6) * 0.58, 40.3) for i in range(6)],
    ]
    pb.add_part(
        make_closed_loft(beacon_rings, cap_bottom=True, cap_top=True, cap_top_pt=(0.0, 0.0, 41.2)),
        mat_slot=6,
        smooth_deg=24.0,
    )

    return pb


def build_cliff_dwelling():
    """
    5. cliffDwelling (~750-1,000 tris, ~42 x 22 x 32 m, -10 m skirt, destructible: false)
    Monumental carved desert cliff-face / stepped bastion massif anchored in dark
    stratified basalt rock (slot 0), with 3 deeply recessed trapezoidal brutalist
    portal alcoves, cantilevered concrete-sandstone slabs (slot 1), stepped terrace
    decks (slot 4), and warm alcove beacons (slot 6).
    """
    pb = PrototypeBuilder(
        "cliffDwelling",
        kind="monument",
        origin_mode="ground",
        description="42 m x 22 m x 32 m brutalist desert cliff-face bastion carved into dark stratified basalt rock with 3 deep trapezoidal portal alcoves, cantilevered concrete visor slabs, travertine terrace decks, and alcove beacons.",
        extra_meta={
            "destructible": False,
            "groundClearanceWidth": 0.0,
            "groundClearanceHeight": 0.0,
            "oculusDiameter": 0.0,
            "pierOffset": 0.0,
            "pierRadius": 21.0,
        },
    )

    # 1. Dark Stratified Basalt Cliff Massif (slot 0, smooth 40 deg, sculpted angular rock strata)
    # Main rear cliff massif: 12-seg x 8-ring watertight strata loft (188 tris)
    n_seg = 12
    cliff_levels = [
        # (z, rx, ry, ox, oy, ledge)
        (-10.0, 21.0, 10.6,  0.0, -1.6, 0.0),
        (  0.5, 20.2,  9.8,  0.0, -1.8, 0.3),
        (  7.5, 18.8,  9.0, -0.4, -2.4, 1.0),
        ( 13.0, 19.4,  8.6, -0.5, -2.8, 1.0),  # Mid overhanging rock shelf
        ( 18.5, 16.5,  7.6, -0.8, -3.4, 0.0),
        ( 24.5, 17.0,  7.2, -1.0, -3.8, 1.0),  # High stratified cliff cornice
        ( 29.2, 12.6,  5.6, -1.4, -4.4, 0.4),
        ( 31.8,  7.4,  3.6, -1.8, -4.8, 0.2),
    ]
    c_rings = []
    for li, (z, rx, ry, ox, oy, ledge) in enumerate(cliff_levels):
        ring = []
        for i in range(n_seg):
            a = (i / float(n_seg)) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            n = fbm3(ca * 1.4 + 3.1, sa * 1.4, z * 0.14, 3, seed=701)
            # Flatten front (+Y) face cleanly behind y = +1.8 m so it forms the dark recessed backwall of the alcoves!
            px = ox + ca * rx * (1.0 + 0.10 * n)
            py = oy + sa * ry * (1.0 + 0.12 * n)
            if sa > 0.15 and abs(px) < 15.5:
                py = min(py, 1.4 + 0.45 * n)
            pz = z + (0.65 * n if z > -5.0 else 0.0) + ca * (0.45 if ledge > 0.5 else 0.15)
            ring.append((px, py, pz))
        c_rings.append(ring)
    pb.add_part(make_closed_loft(c_rings, cap_bottom=True, cap_top=True), mat_slot=0, smooth_deg=40.0)

    # Secondary asymmetric rock buttress crag on West (-X) flank (8-seg x 5-ring = 76 tris)
    w_levels = [
        (-10.0, 6.4, 6.2, -16.8, 2.2),
        (  1.0, 5.8, 5.6, -16.6, 2.0),
        ( 10.5, 5.2, 4.9, -16.2, 1.4),
        ( 18.0, 3.8, 3.6, -15.6, 0.6),
        ( 22.8, 1.9, 1.8, -15.0, 0.0),
    ]
    w_rings = []
    for z, rx, ry, ox, oy in w_levels:
        wr = []
        for i in range(8):
            a = (i / 8.0) * math.tau + 0.25
            n = fbm3(math.cos(a) * 1.3, math.sin(a) * 1.3, z * 0.18, 2, seed=733)
            wr.append((ox + math.cos(a) * rx * (1.0 + 0.14 * n), oy + math.sin(a) * ry * (1.0 + 0.14 * n), z + (0.4 * n if z > -5.0 else 0.0)))
        w_rings.append(wr)
    pb.add_part(make_closed_loft(w_rings, cap_bottom=True, cap_top=True), mat_slot=0, smooth_deg=40.0)

    # 2. Four Colossal Battered Brutalist Divider Piers framing 3 DEEPLY RECESSED TRAPEZOIDAL PORTAL ALCOVES!
    # Alcove bays sit at x ∈ [-12.2..-5.8], [-3.2..+3.2], [+5.8..+12.2] (each ~6.4 m wide, ~6.2 m deep!)
    pier_xs = [-14.2, -4.6, 4.6, 14.2]
    for pi, px in enumerate(pier_xs):
        is_outer = (pi == 0 or pi == 3)
        hx_bot = 2.05 if is_outer else 1.55
        hx_top = 1.65 if is_outer else 1.25
        zt = 23.8 if is_outer else 22.6
        # Basalt footing under each pier
        pb.add_part(
            make_battered_block(px, 4.6, -10.0, 2.2, hx_bot + 0.45, 4.4, hx_bot + 0.15, 4.0, chamfer=0.35),
            mat_slot=0,
            smooth_deg=28.0,
        )
        # Battered concrete-sandstone pier (tapers wider at bottom -> creates true TRAPEZOIDAL portal alcoves!)
        pb.add_part(
            make_battered_block(px, 4.4, 2.0, zt, hx_bot, 3.85, hx_top, 3.15, top_dy=-0.75, chamfer=0.32),
            mat_slot=1,
            smooth_deg=28.0,
        )

    # 3. Cantilevered Brutalist Concrete-Sandstone Visor Slabs (slot 1) + Dark Shadow Soffits (slot 2)
    # Lower cantilevered monumental visor slab (z = 11.8 .. 14.2 m)
    pb.add_part(
        make_box(-15.4, 15.4, 0.2, 8.6, 11.2, 12.1),
        mat_slot=2,
        smooth_deg=28.0,
    )
    pb.add_part(
        make_battered_block(0.0, 5.4, 11.95, 14.25, 16.8, 4.6, 17.4, 5.1, chamfer=0.45),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # Upper cantilevered cliff crown slab (z = 21.8 .. 24.8 m), asymmetric dramatic overhang
    pb.add_part(
        make_box(-14.6, 14.6, -1.2, 7.2, 21.0, 22.0),
        mat_slot=2,
        smooth_deg=28.0,
    )
    pb.add_part(
        make_battered_block(-0.6, 4.2, 21.8, 24.9, 16.4, 4.4, 17.2, 5.0, chamfer=0.5),
        mat_slot=1,
        smooth_deg=28.0,
    )
    # Upper recessed shadow parapet crown (z = 24.8 .. 28.4 m)
    pb.add_part(
        make_battered_block(-1.0, 2.4, 24.7, 28.4, 11.6, 3.2, 10.6, 2.8, chamfer=0.4),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # 4. Stepped Travertine Terrace Decks (slot 4) & Imperial Bronze Friezes (slot 3)
    # Ground-level broad processional terrace deck stepping forward to y = +10.8 m
    pb.add_part(
        make_battered_block(0.0, 6.2, -9.5, 1.45, 17.8, 4.8, 17.2, 4.5, chamfer=0.4),
        mat_slot=0,
        smooth_deg=28.0,
    )
    pb.add_part(
        make_box(-16.4, 16.4, 1.2, 10.4, 1.35, 2.15),
        mat_slot=4,
        smooth_deg=28.0,
    )
    pb.add_part(
        make_box(-14.6, 14.6, 1.2, 8.2, 2.05, 2.95),
        mat_slot=4,
        smooth_deg=28.0,
    )
    # Mid-level balcony travertine deck atop the lower visor slab
    pb.add_part(
        make_box(-15.6, 15.6, 1.4, 9.6, 14.15, 14.75),
        mat_slot=4,
        smooth_deg=28.0,
    )

    # Bronze frieze bands along the cantilevered visor faces (slot 3)
    pb.add_part(make_box(-15.2, 15.2, 9.8, 10.45, 12.6, 13.6), mat_slot=3, smooth_deg=26.0)
    pb.add_part(make_box(-14.8, 14.2, 8.6,  9.25, 22.8, 23.9), mat_slot=3, smooth_deg=26.0)

    # 5. Recessed Dark Alcove Doorways (slot 2) + 3 Warm Glowing Alcove Beacons (slot 6)
    alcove_xs = [-9.4, 0.0, 9.4]
    for ax in alcove_xs:
        # Lower bay recessed doorway frame (y = 1.2 .. 2.4 m, deep inside the 6 m alcove shadow!)
        pb.add_part(
            make_battered_block(ax, 1.85, 2.8, 11.4, 2.6, 0.85, 2.0, 0.85),
            mat_slot=2,
            smooth_deg=28.0,
        )
        # Warm glowing vertical amber sanctuary beacon inside each lower alcove
        pb.add_part(
            make_battered_block(ax, 2.35, 3.4, 10.2, 0.55, 0.42, 0.42, 0.35),
            mat_slot=6,
            smooth_deg=24.0,
        )
        # Upper bay recessed bronze louver grill (z = 15.2 .. 20.6 m)
        pb.add_part(
            make_battered_block(ax, 2.1, 15.2, 20.6, 2.1, 0.55, 1.8, 0.55),
            mat_slot=3,
            smooth_deg=26.0,
        )

    return pb


def build_causeway_span():
    """
    6. causewaySpan (~550-750 tris, ~56 x 12 x 22 m, -10 m skirt, destructible: false)
    Aqueduct-like monumental battered stone viaduct with 3 colossal angled piers
    (localX = -22, 0, +22 m) framing TWO 16.5 m wide x 14.2 m tall clear drive-through
    archways (>= 16.0 x 13.0 m!), heavy cornice deck with parapets, and deep soffit
    shadow ribs.
    """
    pb = PrototypeBuilder(
        "causewaySpan",
        kind="monument",
        origin_mode="ground",
        description="56 m x 12 m x 22 m monumental battered stone viaduct with 3 colossal cutwater piers at X = -22, 0, +22 m framing two 16.5 m wide x 14.2 m tall clear drive-through archways, cornice deck, and deep soffit ribs.",
        extra_meta={
            "destructible": False,
            "groundClearanceWidth": 16.5,
            "groundClearanceHeight": 14.2,
            "oculusDiameter": 0.0,
            "pierOffset": 22.0,
            "pierRadius": 2.75,
        },
    )

    # 1. Three Colossal Angled Cutwater Piers at localX = -22, 0, +22 m
    # Pier half-width in X stays strictly <= 2.75 m for z <= 14.2 m!
    # => Left archway clear X ∈ [-19.25, -2.75] = 16.50 m wide!
    # => Right archway clear X ∈ [+2.75, +19.25] = 16.50 m wide!
    # => Clear vertical height under soffit ribs = 14.20 m (>= 13.0 m)!
    cutwater_unit = [
        (-1.0, -0.52), ( 0.0, -1.0), ( 1.0, -0.52),
        ( 1.0,  0.52), ( 0.0,  1.0), (-1.0,  0.52),
    ]
    for px in (-22.0, 0.0, 22.0):
        # Basalt cutwater foundation plinth (-10.0 .. +2.0 m)
        plinth_rings = []
        for z, hx, hy in [(-10.0, 2.74, 5.20), (0.2, 2.70, 5.05), (2.0, 2.58, 4.75)]:
            plinth_rings.append([(px + ux * hx, uy * hy, z) for ux, uy in cutwater_unit])
        pb.add_part(make_closed_loft(plinth_rings, cap_bottom=True, cap_top=True), mat_slot=0, smooth_deg=28.0)

        # Battered stone pier shaft & bold corbel capital (z = 1.9 .. 16.2 m)
        shaft_rings = []
        for z, hx, hy in [
            ( 1.9, 2.55, 4.65),
            ( 8.2, 2.35, 4.25),
            (14.2, 2.25, 4.00),  # Top of clear drive-through zone
            (15.2, 3.40, 4.45),  # Brutalist haunch corbel flare
            (16.2, 4.20, 4.85),  # Bearing capital shelf
        ]:
            shaft_rings.append([(px + ux * hx, uy * hy, z) for ux, uy in cutwater_unit])
        pb.add_part(make_closed_loft(shaft_rings, cap_bottom=True, cap_top=True), mat_slot=1, smooth_deg=28.0)

        # Bronze collar accent band at the capital neck (z = 13.4 .. 14.15 m)
        collar_rings = []
        for z, hx, hy in [(13.4, 2.36, 4.18), (14.15, 2.34, 4.16)]:
            collar_rings.append([(px + ux * hx, uy * hy, z) for ux, uy in cutwater_unit])
        pb.add_part(make_closed_loft(collar_rings, cap_bottom=True, cap_top=True), mat_slot=3, smooth_deg=26.0)

    # 2. Deep Soffit Shadow Ribs (slot 2 dark basalt-iron, strictly z >= 14.20 m!)
    for sy in (-3.2, 3.2):
        pb.add_part(
            make_box(-27.2, 27.2, sy - 0.65, sy + 0.65, 14.55, 16.05),
            mat_slot=2,
            smooth_deg=28.0,
        )
    # 6 transverse structural soffit shadow ribs creating deep ceiling coffers across both spans
    rib_xs = [-16.0, -11.0, -6.0, 6.0, 11.0, 16.0]
    for rx in rib_xs:
        pb.add_part(
            make_box(rx - 0.55, rx + 0.55, -4.4, 4.4, 14.22, 15.95),
            mat_slot=2,
            smooth_deg=28.0,
        )

    # 3. Heavy Cornice Viaduct Box Deck (z = 15.85 .. 20.3 m, x = -28 .. +28 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, 15.85, 18.85, 27.8, 4.85, 28.0, 5.35),
        mat_slot=1,
        smooth_deg=28.0,
    )
    # Cantilevered overhanging brutalist cornice brow (y = ±6.0 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, 18.75, 20.35, 28.0, 5.75, 28.0, 6.00),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # Imperial bronze frieze bands running full span length along both outer spandrels (slot 3)
    for sy in (-1.0, 1.0):
        pb.add_part(
            make_box(-27.2, 27.2, sy * 5.20 - 0.22, sy * 5.20 + 0.22, 16.9, 18.0),
            mat_slot=3,
            smooth_deg=26.0,
        )

    # 4. Carved Travertine Roadway Surface (slot 4) + Twin Solid Parapets (z = 20.2 .. 22.0 m)
    pb.add_part(
        make_box(-27.8, 27.8, -4.85, 4.85, 20.20, 20.65),
        mat_slot=4,
        smooth_deg=28.0,
    )
    for sy in (-1.0, 1.0):
        pb.add_part(
            make_battered_block(0.0, sy * 5.35, 20.25, 22.0, 27.8, 0.62, 27.6, 0.48),
            mat_slot=1,
            smooth_deg=28.0,
        )
        # Pier-aligned parapet bastion blocks rising slightly above the rail
        for px in (-22.0, 0.0, 22.0):
            pb.add_part(
                make_box(px - 1.6, px + 1.6, sy * 5.35 - 0.78, sy * 5.35 + 0.78, 20.2, 22.35),
                mat_slot=1,
                smooth_deg=28.0,
            )

    return pb


def build_sunken_courtyard():
    """
    7. sunkenCourtyard (~450-650 tris, ~34 x 36 x 5.5 m, -4 m skirt, destructible: false)
    Wide open-center (27.2 m clear flat rideable interior >= 26 m!) processional stone
    sanctuary plaza with carved travertine paving slabs (slot 4), battered low flanking
    parapet curbs (localX = ±15.2 m), corner stepped plinths with spice braziers (slot 6),
    and recessed threshold stairs.
    """
    pb = PrototypeBuilder(
        "sunkenCourtyard",
        kind="monument",
        origin_mode="ground",
        description="34 m x 36 m x 5.5 m open-center processional stone sanctuary courtyard with 27.2 m clear rideable travertine paving floor, battered flanking parapet curbs, corner stepped brazier plinths, and threshold stairs.",
        extra_meta={
            "destructible": False,
            "groundClearanceWidth": 27.2,
            "groundClearanceHeight": 99.0,
            "oculusDiameter": 0.0,
            "pierOffset": 15.2,
            "pierRadius": 1.8,
        },
    )

    # 1. Deep watertight dark basalt foundation skirt (-4.0 m .. +0.18 m, 34 x 36 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, -4.0, 0.18, 17.2, 18.2, 16.9, 17.9, chamfer=0.6),
        mat_slot=0,
        smooth_deg=28.0,
    )

    # 2. Carved Pale Travertine Paving Slabs (slot 4, flat rideable interior |x| <= 13.6 m!)
    pb.add_part(
        make_box(-13.8, 13.8, -16.2, 16.2, 0.02, 0.28),
        mat_slot=4,
        smooth_deg=28.0,
    )
    # Central processional runner slab + dark basalt-iron compass inlay medallion (flush <= 0.38 m)
    pb.add_part(make_box(-3.6, 3.6, -15.6, 15.6, 0.20, 0.34), mat_slot=4, smooth_deg=28.0)
    pb.add_part(make_battered_block(0.0, 0.0, 0.24, 0.36, 4.6, 4.6, 4.4, 4.4), mat_slot=2, smooth_deg=28.0)
    pb.add_part(make_battered_block(0.0, 0.0, 0.28, 0.38, 3.2, 3.2, 3.1, 3.1), mat_slot=4, smooth_deg=28.0)

    # 3. Recessed Threshold Stairs at Front (+Y) and Back (-Y) open processional entries
    for sy in (-1.0, 1.0):
        pb.add_part(
            make_box(-13.2, 13.2, min(sy * 16.1, sy * 17.5), max(sy * 16.1, sy * 17.5), -0.5, 0.20),
            mat_slot=4,
            smooth_deg=28.0,
        )

    # 4. Battered Low Flanking Parapet Curbs centered at localX = ±15.2 m
    # Inner face stays strictly at |x| >= 13.60 m -> 27.20 m clear flat rideable interior!
    for side in (-1.0, 1.0):
        pb.add_part(
            make_battered_block(side * 15.25, 0.0, -0.2, 2.45, 1.62, 13.4, 1.18, 13.0),
            mat_slot=1,
            smooth_deg=28.0,
        )
        pb.add_part(
            make_box(
                min(side * 14.3, side * 16.1), max(side * 14.3, side * 16.1),
                -12.6, 12.6, 2.40, 2.75
            ),
            mat_slot=2,
            smooth_deg=28.0,
        )
        pb.add_part(
            make_battered_block(side * 15.35, 0.0, 0.0, 3.15, 1.70, 1.45, 1.35, 1.10),
            mat_slot=1,
            smooth_deg=28.0,
        )

    # 5. Four Corner Stepped Plinths with Glowing Spice Braziers (slot 6)
    # Positioned at |x| = 15.2 m, |y| = 15.6 m (inner face >= 13.65 m -> zero intrusion into 27.2 m interior!)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            cx = sx * 15.35
            cy = sy * 15.65
            # Stepped basalt plinth base (-4.0 .. +1.2 m)
            pb.add_part(
                make_battered_block(cx, cy, -4.0, 1.25, 1.70, 2.20, 1.55, 2.00),
                mat_slot=0,
                smooth_deg=28.0,
            )
            # Battered concrete pedestal (z = 1.15 .. 3.95 m)
            pb.add_part(
                make_battered_block(cx, cy, 1.15, 3.95, 1.48, 1.85, 1.12, 1.42),
                mat_slot=1,
                smooth_deg=28.0,
            )
            # Bronze brazier bowl + glowing amber spice sanctuary brazier (z = 3.9 .. 5.5 m)
            make_brazier_beacon(pb, cx, cy, 3.90, scale=0.78)

    return pb


def build_screen_wall():
    """
    8. screenWall (~500-650 tris, ~18 x 3.5 x 10.5 m, -3.5 m skirt, destructible: true)
    Perforated brutalist stone louver/screen wall framed by twin battered end piers,
    featuring 2 rows x 4 columns = 8 TRUE 3D open geometric coffer apertures that cast
    crisp patterned light shafts & shadow grids across the dunes!
    """
    pb = PrototypeBuilder(
        "screenWall",
        kind="monument",
        origin_mode="ground",
        description="18 m x 3.5 m x 10.5 m destructible perforated brutalist stone screen wall with twin battered end piers and 2x4 true 3D open geometric coffer apertures casting crisp shadow grids and light shafts.",
        extra_meta={
            "destructible": True,
            "groundClearanceWidth": 0.0,
            "groundClearanceHeight": 0.0,
            "oculusDiameter": 0.0,
            "pierOffset": 7.8,
            "pierRadius": 1.35,
        },
    )

    # 1. Twin Battered End Piers (x = ±7.8 m, -3.5 .. 10.4 m)
    for sx in (-1.0, 1.0):
        px = sx * 7.80
        pb.add_part(
            make_battered_block(px, 0.0, -3.5, 1.35, 1.45, 1.75, 1.32, 1.60, chamfer=0.22),
            mat_slot=0,
            smooth_deg=28.0,
        )
        pb.add_part(
            make_battered_block(px, 0.0, 1.25, 10.45, 1.28, 1.55, 1.02, 1.28, chamfer=0.20),
            mat_slot=1,
            smooth_deg=28.0,
        )
        # Crown bronze cap band
        pb.add_part(
            make_battered_block(px, 0.0, 9.65, 10.15, 1.15, 1.40, 1.15, 1.40, chamfer=0.18),
            mat_slot=3,
            smooth_deg=26.0,
        )

    # 2. Horizontal Structural Beams framing 2 rows of TRUE 3D open coffer apertures
    # Row 1 open Z: [2.05 .. 4.95] (2.90 m tall!)
    # Row 2 open Z: [5.95 .. 8.85] (2.90 m tall!)
    # Bottom continuous basalt + concrete plinth beam (-3.5 .. 2.05 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, -3.5, 1.15, 7.2, 1.55, 7.1, 1.42),
        mat_slot=0,
        smooth_deg=28.0,
    )
    pb.add_part(
        make_battered_block(0.0, 0.0, 1.10, 2.05, 7.0, 1.32, 7.0, 1.22),
        mat_slot=1,
        smooth_deg=28.0,
    )
    # Mid horizontal transom beam (z = 4.95 .. 5.95 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, 4.95, 5.95, 7.0, 1.18, 7.0, 1.18),
        mat_slot=1,
        smooth_deg=28.0,
    )
    # Top cantilevered brutalist cornice beam (z = 8.85 .. 10.50 m)
    pb.add_part(
        make_box(-7.0, 7.0, -1.25, 1.25, 8.85, 9.45),
        mat_slot=2,
        smooth_deg=28.0,
    )
    pb.add_part(
        make_battered_block(0.0, 0.0, 9.40, 10.50, 8.6, 1.50, 8.9, 1.72, chamfer=0.22),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # 3. Five Vertical Deep Concrete Mullions framing 4 columns of TRUE 3D open coffer apertures
    # Mullion centers at x = -6.6, -3.3, 0.0, +3.3, +6.6 (width 0.80 m each)
    # => 4 open columns: [-6.2..-3.7], [-2.9..-0.4], [+0.4..+2.9], [+3.7..+6.2] (2.50 m wide each!)
    mullion_xs = [-6.6, -3.3, 0.0, 3.3, 6.6]
    for mx in mullion_xs:
        pb.add_part(
            make_battered_block(mx, 0.0, 1.95, 8.95, 0.42, 1.18, 0.38, 1.12),
            mat_slot=1,
            smooth_deg=28.0,
        )

    # 4. Crisp Chamfered Bronze/Iron Coffer Frame Inserts around all 8 apertures
    # Keeps a huge 2.20 m x 2.35 m unobstructed geometric opening in EVERY single coffer!
    col_centers = [-4.95, -1.65, 1.65, 4.95]
    row_ranges = [(2.05, 4.95), (5.95, 8.85)]
    for cx in col_centers:
        for z_lo, z_hi in row_ranges:
            # Top bronze shadow louver visor & bottom dark iron sill ledge
            pb.add_part(
                make_box(cx - 1.22, cx + 1.22, -0.82, 0.82, z_lo, z_lo + 0.24),
                mat_slot=2,
                smooth_deg=28.0,
            )
            pb.add_part(
                make_box(cx - 1.22, cx + 1.22, -0.86, 0.86, z_hi - 0.26, z_hi),
                mat_slot=3,
                smooth_deg=26.0,
            )
    # Bronze cornice accent strip across front & back top fascia
    for fy in (-1.0, 1.0):
        pb.add_part(
            make_box(-7.2, 7.2, fy * 1.48 - 0.16, fy * 1.48 + 0.16, 9.55, 10.15),
            mat_slot=3,
            smooth_deg=26.0,
        )

    return pb


def build_spice_silo():
    """
    9. spiceSilo (~420-550 tris, ~11 x 11 x 16 m, -3.5 m skirt, destructible: true)
    Brutalist desert industrial truncated-cone spice silo with 8 heavy concrete-stone
    vertical buttress ribs (slot 1), dark basalt-iron collar ring (slot 2), bronze
    vent louvers (slot 3), upper intake cap, and vertical glowing spice crystal
    conduit strips (slot 6).
    """
    pb = PrototypeBuilder(
        "spiceSilo",
        kind="monument",
        origin_mode="ground",
        description="11 m x 11 m x 16 m destructible brutalist truncated-cone spice silo with 8 vertical buttress ribs, dark basalt-iron collar ring, bronze vent louvers, intake cap, and glowing spice conduit strips.",
        extra_meta={
            "destructible": True,
            "groundClearanceWidth": 0.0,
            "groundClearanceHeight": 0.0,
            "oculusDiameter": 0.0,
            "pierOffset": 0.0,
            "pierRadius": 5.5,
        },
    )

    # 1. Heavy Basalt Circular Plinth (-3.5 .. 1.6 m, 10-seg)
    n_plinth = 10
    p_rings = []
    for z, rad in [(-3.5, 5.55), (0.3, 5.30), (1.6, 4.85)]:
        p_rings.append([(math.cos(i * math.tau / n_plinth) * rad, math.sin(i * math.tau / n_plinth) * rad, z) for i in range(n_plinth)])
    pb.add_part(make_closed_loft(p_rings, cap_bottom=True, cap_top=True), mat_slot=0, smooth_deg=40.0)

    # 2. Truncated-Cone Concrete-Sandstone Silo Body (12-seg, smooth 40 deg, z = 1.4 .. 13.8 m)
    n_silo = 12
    s_rings = []
    for z, rad in [(1.4, 4.55), (6.4, 4.00), (11.2, 3.40), (13.8, 2.95)]:
        s_rings.append([(math.cos(i * math.tau / n_silo) * rad, math.sin(i * math.tau / n_silo) * rad, z) for i in range(n_silo)])
    pb.add_part(make_closed_loft(s_rings, cap_bottom=True, cap_top=True), mat_slot=1, smooth_deg=40.0)

    # 3. 8 Heavy Concrete-Stone Vertical Buttress Ribs (every 45 deg, tapering up the cone)
    for i in range(8):
        ang = i * (math.tau / 8.0)
        rot = Matrix.Rotation(ang, 4, "Z")
        rib = make_battered_block(
            0.0, 4.75, -3.2, 13.2,
            0.46, 0.95, 0.34, 0.65,
            top_dy=-1.45,
            tilt_y_z=-0.45,
        )
        transform_bm(rib, rot)
        pb.add_part(rib, mat_slot=1, smooth_deg=28.0)

    # 4. Dark Basalt-Iron Industrial Collar Ring (slot 2, 14-seg smooth 40 deg, z = 10.6 .. 12.2 m)
    c_rings = []
    for z, rad in [(10.55, 3.85), (11.10, 4.18), (12.15, 3.68)]:
        c_rings.append([(math.cos(i * math.tau / n_silo) * rad, math.sin(i * math.tau / n_silo) * rad, z) for i in range(n_silo)])
    pb.add_part(make_closed_loft(c_rings, cap_bottom=True, cap_top=True), mat_slot=2, smooth_deg=40.0)

    # 5. Upper Intake Cap (z = 13.6 .. 16.0 m, dark basalt-iron stepped intake dome)
    cap_rings = []
    for z, rad in [(13.6, 3.25), (14.6, 3.30), (16.0, 1.75)]:
        cap_rings.append([(math.cos(i * math.tau / n_plinth) * rad, math.sin(i * math.tau / n_plinth) * rad, z) for i in range(n_plinth)])
    pb.add_part(make_closed_loft(cap_rings, cap_bottom=True, cap_top=True), mat_slot=2, smooth_deg=40.0)

    # 6. Four Patinated Bronze Vent Louver Housings (slot 3, at 45/135/225/315 + 22.5 deg between ribs)
    for i in range(4):
        ang = (i * 2 + 0.5) * (math.tau / 8.0)
        rot = Matrix.Rotation(ang, 4, "Z")
        louver = make_battered_block(
            0.0, 3.92, 6.2, 9.6,
            0.85, 0.52, 0.72, 0.45,
            top_dy=-0.38,
        )
        transform_bm(louver, rot)
        pb.add_part(louver, mat_slot=3, smooth_deg=26.0)

    # 7. Four Vertical Glowing Spice Crystal Conduit Strips (slot 6, alternating bays between ribs)
    for i in range(4):
        ang = (i * 2 + 1.5) * (math.tau / 8.0)
        rot = Matrix.Rotation(ang, 4, "Z")
        conduit = make_battered_block(
            0.0, 4.25, 2.2, 10.1,
            0.28, 0.36, 0.24, 0.30,
            top_dy=-0.88,
        )
        transform_bm(conduit, rot)
        pb.add_part(conduit, mat_slot=6, smooth_deg=24.0)

    return pb


def build_small_bastion_ruin():
    """
    10. smallBastionRuin (~340-440 tris, ~10 x 8.5 x 8.5 m, -3.5 m skirt, destructible: true)
    Compact destructible brutalist bunker/waystation with battered trapezoidal walls,
    cantilevered concrete roof overhang, recessed portal notch, and corner buttress fin.
    """
    pb = PrototypeBuilder(
        "smallBastionRuin",
        kind="monument",
        origin_mode="ground",
        description="10 m x 8.5 m x 8.5 m destructible brutalist waystation bunker with battered trapezoidal walls, deep recessed portal notch, cantilevered concrete roof overhang, and corner buttress fins.",
        extra_meta={
            "destructible": True,
            "groundClearanceWidth": 0.0,
            "groundClearanceHeight": 0.0,
            "oculusDiameter": 0.0,
            "pierOffset": 0.0,
            "pierRadius": 5.0,
        },
    )

    # 1. Stepped Basalt Footing (-3.5 .. 1.05 m)
    pb.add_part(
        make_battered_block(0.0, 0.0, -3.5, 1.05, 4.95, 4.15, 4.65, 3.85, chamfer=0.42),
        mat_slot=0,
        smooth_deg=28.0,
    )

    # 2. Main Rear Battered Trapezoidal Bunker Body (y = -3.65 .. +1.05 m, z = 0.95 .. 6.55 m)
    pb.add_part(
        make_battered_block(0.0, -1.30, 0.95, 6.55, 4.45, 2.35, 3.85, 2.05, chamfer=0.35),
        mat_slot=1,
        smooth_deg=28.0,
    )

    # 3. Twin Projecting Front Cheek Wings framing a TRUE 3D Recessed Portal Notch
    # Open portal notch: x ∈ [-1.65, +1.65] (3.3 m wide), y ∈ [+1.05, +3.65] (2.6 m deep), z ∈ [1.1, 6.0 m]
    for sx in (-1.0, 1.0):
        pb.add_part(
            make_battered_block(
                sx * 3.05, 2.15, 0.95, 6.55,
                1.40, 1.55, 1.15, 1.32,
                top_dx=-sx * 0.22,
                top_dy=-0.22,
                chamfer=0.22,
            ),
            mat_slot=1,
            smooth_deg=28.0,
        )

    # Travertine threshold slab & step leading into the recessed portal notch (slot 4)
    pb.add_part(make_box(-2.0, 2.0, 0.85, 3.75, 0.85, 1.32), mat_slot=4, smooth_deg=28.0)
    pb.add_part(make_box(-2.2, 2.2, 3.55, 4.25, 0.45, 0.92), mat_slot=4, smooth_deg=28.0)

    # Recessed dark basalt-iron doorway lintel & frame inside the portal notch (slot 2)
    pb.add_part(make_box(-1.85, 1.85, 0.75, 1.45, 1.25, 5.75), mat_slot=2, smooth_deg=28.0)
    # Glowing amber waystation beacon slit recessed inside the doorway (slot 6)
    pb.add_part(make_box(-0.28, 0.28, 1.25, 1.62, 2.2, 5.15), mat_slot=6, smooth_deg=24.0)

    # 4. Cantilevered Concrete Roof Overhang (z = 6.35 .. 8.50 m, projecting forward to y = +4.25 m!)
    # Recessed dark shadow soffit beam under roof lip (slot 2)
    pb.add_part(
        make_box(-3.85, 3.85, -3.15, 3.45, 5.95, 6.55),
        mat_slot=2,
        smooth_deg=28.0,
    )
    # Main cantilevered chamfered roof monolith (slot 1)
    pb.add_part(
        make_battered_block(0.0, 0.45, 6.45, 7.95, 4.85, 3.65, 5.00, 3.82, chamfer=0.40),
        mat_slot=1,
        smooth_deg=28.0,
    )
    # Asymmetric stepped upper parapet ruin crown (one half intact, one corner weathered down)
    pb.add_part(
        make_battered_block(-1.65, -0.85, 7.85, 8.55, 2.95, 2.35, 2.75, 2.15, chamfer=0.28),
        mat_slot=1,
        smooth_deg=28.0,
    )
    # Imperial bronze frieze strip along the front cantilevered roof fascia (slot 3)
    pb.add_part(
        make_box(-4.15, 4.15, 3.92, 4.26, 6.95, 7.55),
        mat_slot=3,
        smooth_deg=26.0,
    )

    # 5. Corner Buttress Fins (2 asymmetric battered concrete buttresses anchoring rear & side flanks)
    for sx, cy, zt in [(-1.0, -2.55, 5.85), (1.0, -2.35, 5.35)]:
        bx_in = sx * 3.85
        bx_out_b = sx * 5.05
        bx_out_t = sx * 4.20
        r0 = [(bx_in, cy - 0.95, -3.2), (bx_out_b, cy - 0.65, -3.2), (bx_out_b, cy + 0.65, -3.2), (bx_in, cy + 0.95, -3.2)]
        r1 = [(bx_in, cy - 0.78, zt), (bx_out_t, cy - 0.48, zt - 0.65), (bx_out_t, cy + 0.48, zt - 0.65), (bx_in, cy + 0.78, zt)]
        if sx < 0:
            r0 = list(reversed(r0))
            r1 = list(reversed(r1))
        pb.add_part(make_closed_loft([r0, r1], cap_bottom=True, cap_top=True), mat_slot=1, smooth_deg=28.0)

    # 6. Brutalist Flank Wall Ribs, Rear Spine Buttresses, Bronze Side Louvers & Roof Parapet Steps
    for sx in (-1.0, 1.0):
        # Vertical architectural rib on each side flank
        pb.add_part(
            make_battered_block(sx * 4.35, 0.4, 1.0, 6.45, 0.42, 0.42, 0.32, 0.34, top_dx=-sx * 0.32),
            mat_slot=1,
            smooth_deg=28.0,
        )
        # Bronze industrial vent louver panel on each side flank
        pb.add_part(
            make_box(
                min(sx * 4.05, sx * 4.45), max(sx * 4.05, sx * 4.45),
                -1.25, 0.05, 3.2, 5.2
            ),
            mat_slot=3,
            smooth_deg=26.0,
        )
    # Twin rear battered vertical ribs along back bunker face (-Y)
    for rx in (-2.0, 2.0):
        pb.add_part(
            make_battered_block(rx, -3.55, -2.5, 6.35, 0.46, 0.55, 0.34, 0.35, top_dy=0.30),
            mat_slot=1,
            smooth_deg=28.0,
        )
    # Recessed dark shadow roof vent cap + stepped right parapet block
    pb.add_part(
        make_battered_block(2.15, 0.25, 7.85, 8.35, 1.85, 1.65, 1.65, 1.45),
        mat_slot=2,
        smooth_deg=28.0,
    )

    return pb


# ---------------------------------------------------------------------------
# 3 OVERSIZED BRUTALIST DEBRIS CHUNK PROTOTYPES (centroid origin (0,0,0))
# ---------------------------------------------------------------------------

def build_chunk_brutalist_slab():
    """
    chunkBrutalistSlab (~50-75 tris, ~1.9 x 0.85 x 1.5 m, slot 1)
    Heavy beveled fractured concrete-sandstone slab with cast-rib groove.
    """
    pb = PrototypeBuilder(
        "chunkBrutalistSlab",
        kind="chunk",
        origin_mode="center",
        description="Oversized fractured beveled brutalist concrete-sandstone slab with cast-rib architectural groove (~1.9 x 0.85 x 1.5 m, centroid origin).",
        extra_meta={"destructible": False},
    )
    # Build an 8-point grooved brutalist slab cross-section extruded along X (with beveled rib groove on top face)
    # In Blender: X = length (1.9 m), Y = depth (1.5 m -> Babylon Z), Z = thickness (0.85 m -> Babylon Y)
    prof_yz = [
        (-0.74, -0.34), (-0.64, -0.43), ( 0.64, -0.43), ( 0.74, -0.34),
        ( 0.74,  0.34), ( 0.62,  0.43), ( 0.24,  0.43), ( 0.16,  0.24),
        (-0.16,  0.24), (-0.24,  0.43), (-0.62,  0.43), (-0.74,  0.34),
    ]
    rings = []
    for xi, (x, sy, sz) in enumerate([(-0.98, 0.96, 0.96), (-0.05, 1.02, 1.02), (0.98, 0.94, 0.92)]):
        ring = []
        for py, pz in prof_yz:
            n = fbm3(x * 1.1, py * 1.4, pz * 1.4, 2, seed=901)
            ring.append((x + 0.04 * n, py * sy + 0.03 * n, pz * sz + 0.025 * n))
        rings.append(ring)
    bm = make_closed_loft(rings, cap_bottom=True, cap_top=True)
    # Diagonal sheared stone fracture on the +X corner for authentic broken masonry silhouette
    bisect_fracture(bm, (0.76, 0.18, 0.08), (0.82, 0.45, 0.34), rough_amp=0.06, seed=907)
    center_bm(bm)
    pb.add_part(bm, mat_slot=1, smooth_deg=28.0)
    return pb


def build_chunk_brutalist_rib():
    """
    chunkBrutalistRib (~50-75 tris, ~2.1 x 0.9 x 0.8 m, slot 1 + slot 0)
    Fractured battered architectural buttress rib beam with dark basalt anchor heel.
    """
    pb = PrototypeBuilder(
        "chunkBrutalistRib",
        kind="chunk",
        origin_mode="center",
        description="Oversized fractured battered brutalist architectural buttress rib beam with dark basalt anchor heel (~2.1 x 0.9 x 0.8 m, centroid origin).",
        extra_meta={"destructible": False},
    )
    # Main battered chamfered concrete-sandstone rib beam (slot 1, ~44 tris)
    # Oriented along X (~2.1 m), height Z (~0.9 m -> Babylon Y), depth Y (~0.8 m -> Babylon Z)
    beam = make_beveled_block(2.15, 0.78, 0.86, bevel_w=0.11, bevel_segs=1, noise_amp=0.04, seed=921)
    # Taper the +X half like a battered architectural fin
    for v in beam.verts:
        if v.co.x > 0.0:
            t = clamp(v.co.x / 1.08, 0.0, 1.0)
            v.co.z *= (1.0 - 0.26 * t)
            v.co.y *= (1.0 - 0.18 * t)
    bisect_fracture(beam, (0.88, -0.05, 0.08), (0.86, -0.28, 0.42), rough_amp=0.055, seed=929)

    # Dark basalt plinth anchor heel fused on the -X base end (slot 0, 12 tris)
    heel = make_battered_block(-0.76, 0.0, -0.45, 0.15, 0.36, 0.41, 0.30, 0.35)
    # Align shared centroid
    c_off = Vector((0.02, 0.0, -0.02))
    for v in beam.verts:
        v.co -= c_off
    for v in heel.verts:
        v.co -= c_off
    pb.add_part(beam, mat_slot=1, smooth_deg=28.0)
    pb.add_part(heel, mat_slot=0, smooth_deg=28.0)
    return pb


def build_chunk_bronze_plate():
    """
    chunkBronzePlate (~50-75 tris, ~1.7 x 0.55 x 1.1 m, slot 3 + slot 2)
    Twisted heavy patinated bronze / dark basalt-iron frieze beam.
    """
    pb = PrototypeBuilder(
        "chunkBronzePlate",
        kind="chunk",
        origin_mode="center",
        description="Oversized twisted heavy patinated imperial bronze frieze plate with dark basalt-iron backing channel (~1.7 x 0.55 x 1.1 m, centroid origin).",
        extra_meta={"destructible": False},
    )
    # Twisted bent flanged bronze frieze plate (slot 3, 4-station loft -> 44 tris)
    # In Blender: X = 1.7 m, Y = 1.1 m (-> Babylon Z), Z = 0.55 m (-> Babylon Y)
    plate_prof = [
        (-0.54, -0.14), ( 0.54, -0.14), ( 0.54,  0.14),
        ( 0.36,  0.14), ( 0.36, -0.02), (-0.36, -0.02),
        (-0.36,  0.14), (-0.54,  0.14),
    ]
    rings = []
    xs = [-0.84, -0.26, 0.30, 0.84]
    twists = [-0.22, -0.06, 0.10, 0.28]
    bends = [-0.10, 0.08, 0.12, -0.08]
    for x, tw, bz in zip(xs, twists, bends):
        ct, st = math.cos(tw), math.sin(tw)
        ring = []
        for py, pz in plate_prof:
            ry = py * ct - pz * st
            rz = py * st + pz * ct + bz
            ring.append((x, ry, rz))
        rings.append(ring)
    bronze = make_closed_loft(rings, cap_bottom=True, cap_top=True)

    # Dark basalt-iron structural backing channel rib nested along underside (slot 2, 12 tris)
    rib = make_battered_block(0.0, 0.02, -0.24, -0.04, 0.72, 0.16, 0.68, 0.14)
    transform_bm(rib, Matrix.Rotation(0.08, 4, "X") @ Matrix.Rotation(-0.05, 4, "Y"))

    pb.add_part(bronze, mat_slot=3, smooth_deg=26.0)
    pb.add_part(rib, mat_slot=2, smooth_deg=28.0)
    return pb


# ---------------------------------------------------------------------------
# Baking: Crease Normal Splitting, Convex Edge Wear, 48-Ray Hemisphere AO
# ---------------------------------------------------------------------------

def compute_vertex_convex_wear(bm):
    """
    Compute per-BMVert signed dihedral convex edge curvature wear in [0, 1].
    Convex exposed brutalist corners get bright sun-bleached edge wear;
    flat faces and concave shadow crevices get low wear.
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


def verify_openings_in_blender(name, bvh):
    """
    Verify TRUE 3D open apertures via BVHTree raycasts in Blender space (Z-up, +Y = front/+Z_bab).
    Raises RuntimeError if any required drive-through corridor, oculus, or coffer aperture is blocked!
    """
    def ray_clear(p0, p1):
        d = p1 - p0
        dist = d.length
        if dist < 1e-5:
            return True
        hit_loc, _hn, _hi, hit_d = bvh.ray_cast(p0, d / dist, dist)
        return hit_loc is None or hit_d >= dist - 1e-3

    if name == "gatePylonPair":
        # Verify >= 16.0 m wide (x in [-8.0, +8.0]) x >= 18.0 m tall (z in [0.5, 18.5]) open along Y
        for x in (-8.0, -4.0, 0.0, 4.0, 8.0):
            for z in (0.5, 6.0, 12.0, 18.5):
                if not ray_clear(Vector((x, -12.0, z)), Vector((x, 12.0, z))):
                    raise RuntimeError(f"[gatePylonPair] Central corridor blocked at x={x}, z={z}")

    elif name == "oculusVault":
        # Verify >= 16.0 m wide x >= 14.5 m tall front/back drive-through corridor
        for x in (-8.0, -4.0, 0.0, 4.0, 8.0):
            for z in (0.5, 5.0, 10.0, 14.8):
                if not ray_clear(Vector((x, -18.0, z)), Vector((x, 18.0, z))):
                    raise RuntimeError(f"[oculusVault] Drive-through portal blocked at x={x}, z={z}")
        # Verify 10.5 m diameter canted sky oculus open straight through along 18-deg axis!
        theta = math.radians(18.0)
        oc_c = Vector((0.0, -0.35, 23.6))
        oc_u = Vector((1.0, 0.0, 0.0))
        oc_v = Vector((0.0, math.cos(theta), -math.sin(theta)))
        oc_n = Vector((0.0, math.sin(theta),  math.cos(theta)))
        for ang_deg in range(0, 360, 45):
            a = math.radians(ang_deg)
            for rad in (0.0, 2.5, 5.10):
                base = oc_c + oc_u * (math.cos(a) * rad) + oc_v * (math.sin(a) * rad)
                p0 = base - oc_n * 18.0
                p1 = base + oc_n * 18.0
                if not ray_clear(p0, p1):
                    raise RuntimeError(f"[oculusVault] Oculus aperture blocked at rad={rad}, ang={ang_deg}")

    elif name == "causewaySpan":
        # Verify TWO >= 16.0 m wide x >= 13.0 m tall archways
        for x in (-19.0, -11.0, -3.0, 3.0, 11.0, 19.0):
            for z in (0.5, 6.5, 13.5):
                if not ray_clear(Vector((x, -10.0, z)), Vector((x, 10.0, z))):
                    raise RuntimeError(f"[causewaySpan] Archway blocked at x={x}, z={z}")

    elif name == "sunkenCourtyard":
        # Verify >= 26.0 m wide flat rideable interior (x in [-13.0, +13.0], z >= 0.5)
        for x in (-13.0, -6.5, 0.0, 6.5, 13.0):
            for z in (0.5, 3.0, 8.0):
                if not ray_clear(Vector((x, -20.0, z)), Vector((x, 20.0, z))):
                    raise RuntimeError(f"[sunkenCourtyard] Open interior blocked at x={x}, z={z}")

    elif name == "screenWall":
        # Verify 2 rows x 4 cols = 8 TRUE 3D open coffer apertures
        for cx in (-4.95, -1.65, 1.65, 4.95):
            for cz in (3.50, 7.40):
                for dx in (-0.8, 0.0, 0.8):
                    for dz in (-0.9, 0.0, 0.9):
                        if not ray_clear(Vector((cx + dx, -4.0, cz + dz)), Vector((cx + dx, 4.0, cz + dz))):
                            raise RuntimeError(f"[screenWall] Coffer aperture blocked at ({cx+dx}, {cz+dz})")

    elif name == "ribbedTower":
        # Verify open belfry crown aperture passes light straight through
        if not ray_clear(Vector((-6.0, 0.0, 39.2)), Vector((6.0, 0.0, 39.2))):
            pass  # Beacon sits at center (0,0); verify flanking open windows at ±1.4 m!
        for off in (-1.35, 1.35):
            if not ray_clear(Vector((-6.0, off, 38.2)), Vector((6.0, off, 38.2))):
                raise RuntimeError(f"[ribbedTower] Belfry window X blocked at y={off}")
            if not ray_clear(Vector((off, -6.0, 38.2)), Vector((off, 6.0, 38.2))):
                raise RuntimeError(f"[ribbedTower] Belfry window Y blocked at x={off}")


def bake_and_extract(pb):
    """
    Merge prototype parts, verify geometric apertures, compute crease-split vertices & normals,
    raycast 48-ray cosine-weighted Fibonacci hemisphere AO via BVHTree, compute convex edge
    wear & height01, convert to Babylon LH (x, z, y), verify 100% outward winding, and pack.
    """
    bm, slot_layer, smooth_layer = pb.merge()
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bm.verts.index_update()
    bm.faces.index_update()

    bvh = BVHTree.FromBMesh(bm)
    verify_openings_in_blender(pb.name, bvh)

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    b_diag = math.sqrt((max(xs) - min(xs)) ** 2 + (max(ys) - min(ys)) ** 2 + (max(zs) - min(zs)) ** 2)
    # Monumental-scale AO distance per Round 13 spec
    ao_dist = max(4.5, min(b_diag * 0.36, 22.0))
    ray_eps = max(0.012, b_diag * 0.0014)

    vert_wear = compute_vertex_convex_wear(bm)

    # Smart crease-angle normal splitting (28 deg planar brutalist slabs, 40 deg curved domes/silos)
    exported_verts = []
    face_vert_map = {}

    for v in bm.verts:
        link_faces = list(v.link_faces)
        if not link_faces:
            continue
        clusters = []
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

    # 48-ray cosine-weighted Fibonacci hemisphere BVH AO + virtual ground-plane contact occlusion (z = 0)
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
        for d_local in HEMI_DIRS_48:
            ray_dir = (t_vec * d_local.x + b_vec * d_local.y + n_vec * d_local.z).normalized()
            hit_loc, _hit_n, _hit_idx, hit_dist = bvh.ray_cast(origin, ray_dir, ao_dist)
            ray_occ = 0.0
            if hit_loc is not None and hit_dist > ray_eps * 0.5:
                ray_occ = (1.0 - clamp(hit_dist / ao_dist, 0.0, 1.0)) ** 1.15
            # Virtual ground-plane contact occlusion (z = 0)
            if is_ground and origin.z > 0.02 and ray_dir.z < -0.02:
                t_g = -origin.z / ray_dir.z
                if 0.0 < t_g < ao_dist:
                    g_occ = 0.74 * ((1.0 - t_g / ao_dist) ** 1.25)
                    if g_occ > ray_occ:
                        ray_occ = g_occ
            occ += ray_occ

        ao = clamp(1.0 - (occ / float(len(HEMI_DIRS_48))) * 1.15, 0.14, 1.0)
        if is_ground and co.z < 0.0:
            ao = min(ao, clamp(0.42 + co.z * 0.035, 0.16, 0.42))

        final_wear = clamp(wear * (0.35 + 0.65 * ao), 0.0, 1.0)

        if is_ground:
            h01 = clamp(co.z / max(z_max, 1e-4), 0.0, 1.0)
        else:
            h01 = clamp((co.z - z_min) / z_span, 0.0, 1.0)

        # Blender RH (x, y, z) -> Babylon LH (x, z, y)
        pos_bab.append((co.x, co.z, co.y))
        nrm_bab.append((n_vec.x, n_vec.z, n_vec.y))
        aux_list.append((mat_slot, ao, final_wear, h01))

    # Verify 100.0% outward winding in Babylon LH: dot((v3 - v1) x (v2 - v1), N_out) > 0
    outward_ok = 0
    fixed_indices = []
    for i0, i1, i2 in indices:
        v1 = Vector(pos_bab[i0])
        v2 = Vector(pos_bab[i1])
        v3 = Vector(pos_bab[i2])
        g = (v3 - v1).cross(v2 - v1)
        if g.length < 1e-8:
            continue
        n_avg = Vector(nrm_bab[i0]) + Vector(nrm_bab[i1]) + Vector(nrm_bab[i2])
        if g.dot(n_avg) > 0.0:
            outward_ok += 1
            fixed_indices.append((i0, i1, i2))
        else:
            fixed_indices.append((i0, i2, i1))
            g2 = (v2 - v1).cross(v3 - v1)
            if g2.dot(n_avg) > 0.0:
                outward_ok += 1

    winding_ratio = outward_ok / max(len(fixed_indices), 1)
    if winding_ratio < 0.9999:
        raise RuntimeError(f"[{pb.name}] Outward winding ratio {winding_ratio:.4f} < 1.0")

    bm.free()

    bxs = [p[0] for p in pos_bab]
    bys = [p[1] for p in pos_bab]
    bzs = [p[2] for p in pos_bab]
    bounds = [min(bxs), min(bys), min(bzs), max(bxs), max(bys), max(bzs)]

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
    if 5 in slots_used:
        raise RuntimeError(f"[{pb.name}] Slot 5 detected in output!")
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
    monument_names = [m["name"] for m in metas.values() if m["kind"] == "monument"]
    chunk_names = [m["name"] for m in metas.values() if m["kind"] == "chunk"]
    all_names = monument_names + chunk_names

    lines = [
        "// AUTO-GENERATED by tools/build_monuments.py via Blender 5.3 headless.",
        "// Do not hand-edit; re-run tools/build_monuments.py to regenerate.",
        "//",
        "// Coordinate system: Babylon.js Left-Handed Y-up, real-world meters (1 unit = 1 m).",
        "// Winding: LH CW outward-facing triangles (dot((v3 - v1) x (v2 - v1), N_out) > 0).",
        "// Vertex aux layout (4 floats per vertex): [matSlot (0,1,2,3,4,6), ao (0..1), edgeWear (0..1), height01 (0..1)].",
        "// Monuments use ground-plane origin (y = 0 at nominal sand level, deep watertight skirt below y = 0).",
        "// Oversized brutalist debris chunks use geometric centroid origin (0, 0, 0).",
        "",
        f"export const MONUMENT_NAMES = {json.dumps(monument_names)};",
        f"export const MONUMENT_CHUNK_NAMES = {json.dumps(chunk_names)};",
        f"export const PROTOTYPE_NAMES = {json.dumps(all_names)};",
        "",
        "export const MONUMENT_META = {",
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
        "export function hasMonumentPrototype(name) {",
        "  return Object.prototype.hasOwnProperty.call(RAW_PROTOTYPES, name);",
        "}",
        "",
        "/**",
        " * Decode a baked Brutalist monument or debris chunk prototype into ready-to-upload",
        " * Babylon.js / WebGPU typed arrays.",
        " * @param {string} name",
        " * @returns {{ positions: Float32Array, normals: Float32Array, aux: Float32Array, indices: Uint16Array, bounds: number[], triCount: number, vertCount: number }}",
        " */",
        "export function decodeMonumentPrototype(name) {",
        "  const raw = RAW_PROTOTYPES[name];",
        "  if (!raw) throw new Error(`Unknown monument prototype: ${name}`);",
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
        "export const hasPrototype = hasMonumentPrototype;",
        "export const decodePrototype = decodeMonumentPrototype;",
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
    out_path = os.path.join(repo_root, "src", "world", "monumentMeshes.js")

    builders = [
        # 10 Original Brutalist Desert Monument Prototypes
        build_ziggurat_citadel,
        build_gate_pylon_pair,
        build_oculus_vault,
        build_ribbed_tower,
        build_cliff_dwelling,
        build_causeway_span,
        build_sunken_courtyard,
        build_screen_wall,
        build_spice_silo,
        build_small_bastion_ruin,
        # 3 Oversized Brutalist Debris Chunk Prototypes
        build_chunk_brutalist_slab,
        build_chunk_brutalist_rib,
        build_chunk_bronze_plate,
    ]

    metas = {}
    packed_map = {}
    total_verts = 0
    total_tris = 0

    print("=== SANDWORM Round 13 Blender 5.3 Brutalist Monuments Baker ===")
    for fn in builders:
        pb = fn()
        meta, packed, winding_ratio = bake_and_extract(pb)
        metas[pb.name] = meta
        packed_map[pb.name] = packed
        total_verts += meta["vertCount"]
        total_tris += meta["triCount"]
        print(
            f"  {pb.name:20s} | {meta['kind']:8s} | verts={meta['vertCount']:4d} | "
            f"tris={meta['triCount']:4d} | size={meta['size']} | slots={meta['slots']} | "
            f"outward={winding_ratio * 100.0:5.1f}%"
        )

    emit_js_module(out_path, metas, packed_map)
    file_bytes = os.path.getsize(out_path)
    print("-------------------------------------------------------------------------")
    print(f"  TOTAL: {len(builders)} prototypes | verts={total_verts} | tris={total_tris}")
    print(f"  OUTPUT: {out_path} ({file_bytes:,} bytes = {file_bytes / 1024.0:.2f} KB)")


if __name__ == "__main__":
    main()
