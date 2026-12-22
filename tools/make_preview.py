#!/usr/bin/env python3
"""Render docs/mesh-preview.png: what watertight, open and non-manifold mean.

    python tools/make_preview.py

Needs numpy and matplotlib. The geometry is the same as examples/*.stl.
"""
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from mpl_toolkits.mplot3d.art3d import Line3DCollection, Poly3DCollection

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "mesh-preview.png"

CUBE_VERTS = np.array(
    [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ],
    dtype=float,
)
CUBE_FACES = {
    "bottom": [[0, 2, 1], [0, 3, 2]],
    "top": [[4, 5, 6], [4, 6, 7]],
    "front": [[0, 1, 5], [0, 5, 4]],
    "back": [[3, 7, 6], [3, 6, 2]],
    "left": [[0, 4, 7], [0, 7, 3]],
    "right": [[1, 2, 6], [1, 6, 5]],
}


def cube(size, skip=None):
    v = CUBE_VERTS * (size / 2.0)
    tris = []
    for name, face in CUBE_FACES.items():
        if name != skip:
            tris.extend(face)
    return v, np.array(tris)


def style_axis(ax, title, subtitle, limit=19):
    ax.set_xlim(-limit, limit)
    ax.set_ylim(-limit, limit)
    ax.set_zlim(-limit, limit)
    ax.set_box_aspect((1, 1, 1))
    ax.view_init(elev=20, azim=-52)
    ax.set_axis_off()
    ax.set_title(title, fontsize=14, fontweight="bold", color="#0b1220", pad=6)
    ax.text2D(0.5, 0.005, subtitle, transform=ax.transAxes, ha="center", va="bottom", fontsize=11, color="#57606a")


def main():
    fig = plt.figure(figsize=(15, 5.4), dpi=150, facecolor="white")

    # 1. Closed 20 mm cube: watertight.
    ax = fig.add_subplot(1, 3, 1, projection="3d")
    v, tris = cube(20)
    ax.add_collection3d(Poly3DCollection(v[tris], facecolor="#99f6e4", edgecolor="#0f766e", linewidths=0.9, alpha=0.95))
    style_axis(ax, "Closed cube · watertight: yes", "20 × 20 × 20 mm · every edge shared by exactly 2 faces")

    # 2. Open box 30 mm: top face missing, four boundary edges in red.
    ax = fig.add_subplot(1, 3, 2, projection="3d")
    v, tris = cube(30, skip="top")
    ax.add_collection3d(Poly3DCollection(v[tris], facecolor="#fde68a", edgecolor="#b45309", linewidths=0.9, alpha=0.95))
    top_loop = v[[4, 5, 6, 7, 4]]
    ax.add_collection3d(Line3DCollection([top_loop], colors="#dc2626", linewidths=3.2))
    style_axis(ax, "Open box (no top) · watertight: no", "4 open edges (red) · volume is not physically meaningful")

    # 3. Cube + fin triangle on a shared edge: that edge has 3 faces.
    ax = fig.add_subplot(1, 3, 3, projection="3d")
    v, tris = cube(20)
    ax.add_collection3d(Poly3DCollection(v[tris], facecolor="#bfdbfe", edgecolor="#1d4ed8", linewidths=0.8, alpha=0.4))
    tip = np.array([0.0, 6.0, -26.0])
    vv = np.vstack([v, tip])
    fin = np.array([[1, 2, 8]])  # edge 1-2 (back-right edge) + tip sticking out behind
    ax.add_collection3d(Poly3DCollection(vv[fin], facecolor="#fb923c", edgecolor="#c2410c", linewidths=1.2, alpha=0.9))
    shared = vv[[1, 2]]
    ax.add_collection3d(Line3DCollection([shared], colors="#dc2626", linewidths=3.4))
    style_axis(ax, "Fin on a shared edge · non-manifold", "the orange fin shares one edge with the cube → 3 faces on that edge, 2 open edges")

    fig.subplots_adjust(left=0.01, right=0.99, top=0.9, bottom=0.03, wspace=0.02)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(OUT, dpi=150, facecolor="white")
    print("wrote", OUT)


if __name__ == "__main__":
    main()
