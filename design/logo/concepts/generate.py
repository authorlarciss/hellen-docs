#!/usr/bin/env python3
"""Генератор H-node SVG по математическим правилам (см. README)."""
from __future__ import annotations

import math
from pathlib import Path

CENTER = 128.0
R = 42.0
SQRT2 = math.sqrt(2.0)


def diamond_points() -> str:
    return f"128,86 170,128 128,170 86,128"


def triangle_points(g: float, outer_dx: float, outer_y: float) -> list[tuple[float, float]]:
    """Top-right triangle; mirror for the other three.

    R = (128+r, 128), T = (128, 128-r).
    n = (1,-1)/sqrt(2) — outward normal to upper-right side / continuation
    of right-lower side beyond R.
    E = R + g*n  (external base vertex, distance g from diamond side)
    u = (1,1)/sqrt(2) — direction along upper-right side.
    L = r*sqrt(2) - g  => A_y = T_y = 86  (vertex opposite outer side).
    A = E - L*u
    O = (E.x + outer_dx, outer_y)
    """
    rx, ry = CENTER + R, CENTER
    tx, ty = CENTER, CENTER - R
    n = (1.0 / SQRT2, -1.0 / SQRT2)
    u = (1.0 / SQRT2, 1.0 / SQRT2)
    e = (rx + g * n[0], ry + g * n[1])
    length = R * SQRT2 - g
    a = (e[0] - length * u[0], e[1] - length * u[1])
    o = (e[0] + outer_dx, outer_y)
    # assert base inner vertex is level with T; outer normal
    _ = (tx, ty)
    return [o, e, a]


def mirror(p: tuple[float, float], *, mx: bool = False, my: bool = False) -> tuple[float, float]:
    x, y = p
    if mx:
        x = 2 * CENTER - x
    if my:
        y = 2 * CENTER - y
    return x, y


def build_svg(g: float, outer_dx: float, outer_y: float) -> str:
    tr = triangle_points(g, outer_dx, outer_y)
    variants = [
        tr,
        [mirror(p, mx=True) for p in tr],
        [mirror(p, my=True) for p in tr],
        [mirror(p, mx=True, my=True) for p in tr],
    ]
    polygons = "\n".join(
        '  <polygon points="%s"/>'
        % " ".join(f"{x:.2f},{y:.2f}" for x, y in points)
        for points in variants
    )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="#0d1014"/>
  <g fill="#74b9ff">
{polygons}
  </g>
  <polygon points="{diamond_points()}" fill="#e9eef6"/>
</svg>
"""


def main() -> None:
    root = Path(__file__).resolve().parent
    specs = {
        "s1a": (8.0, 16.0, 4.0),
        "s1b": (12.0, 16.0, 4.0),
        "s1c": (16.0, 16.0, 4.0),
        "s4a": (8.0, 24.0, 2.0),
        "s4b": (12.0, 24.0, 2.0),
        "s4c": (16.0, 24.0, 2.0),
    }
    for name, (g, dx, oy) in specs.items():
        (root / f"{name}.svg").write_text(build_svg(g, dx, oy), encoding="utf-8")


if __name__ == "__main__":
    main()
