#!/usr/bin/env python3
"""Prepare generated Agent Command images for the Phaser runtime.

The local image queue emits square PNGs with dark painted backgrounds. This
script creates smaller transparent runtime cutouts so the game can composite
them over the tactical map without visible image tiles.
"""

from __future__ import annotations

from pathlib import Path
from collections import deque

from PIL import Image, ImageDraw, ImageFilter, ImageOps


ROOT = Path(__file__).resolve().parents[1]
GENERATED = ROOT / "assets" / "generated"
RUNTIME = GENERATED / "runtime"


def alpha_cutout(source: Path, destination: Path, crop: tuple[int, int, int, int], size: int, threshold: int) -> None:
    image = Image.open(source).convert("RGBA").crop(crop)
    luma = ImageOps.grayscale(image.convert("RGB"))
    alpha = luma.point(lambda value: 0 if value < threshold else max(0, min(255, int((value - threshold) * 7.0))))
    alpha = alpha.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(0.7))
    image.putalpha(alpha)
    image.thumbnail((size, size), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(image, ((size - image.width) // 2, (size - image.height) // 2))
    destination.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(destination, optimize=True)


def circular_cutout(source: Path, destination: Path, size: int = 512) -> None:
    image = Image.open(source).convert("RGBA")
    side = min(image.size)
    left = (image.width - side) // 2
    top = (image.height - side) // 2
    image = image.crop((left, top, left + side, top + side)).resize((size, size), Image.Resampling.LANCZOS)

    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((14, 14, size - 14, size - 14), fill=255)
    image.putalpha(mask.filter(ImageFilter.GaussianBlur(3)))
    destination.parent.mkdir(parents=True, exist_ok=True)
    image.save(destination, optimize=True)


def command_icon(source: Path, destination: Path, size: int = 256) -> None:
    image = Image.open(source).convert("RGBA")
    # Keep the symbolic center of the generated icon and drop common bottom text.
    image = image.crop((100, 70, 924, 760)).resize((size, size), Image.Resampling.LANCZOS)
    destination.parent.mkdir(parents=True, exist_ok=True)
    image.save(destination, optimize=True)


def terrain_cutout(source: Path, destination: Path, size: int = 512) -> None:
    image = Image.open(source).convert("RGBA")
    width, height = image.size
    luma = ImageOps.grayscale(image.convert("RGB"))
    boundary = luma.point(lambda value: 255 if value > 92 else 0)

    outside = Image.new("L", image.size, 0)
    boundary_pixels = boundary.load()
    outside_pixels = outside.load()
    queue: deque[tuple[int, int]] = deque()
    for x in range(width):
        queue.append((x, 0))
        queue.append((x, height - 1))
    for y in range(height):
        queue.append((0, y))
        queue.append((width - 1, y))

    while queue:
        x, y = queue.popleft()
        if x < 0 or y < 0 or x >= width or y >= height:
            continue
        if outside_pixels[x, y] or boundary_pixels[x, y]:
            continue
        outside_pixels[x, y] = 255
        queue.append((x + 1, y))
        queue.append((x - 1, y))
        queue.append((x, y + 1))
        queue.append((x, y - 1))

    alpha = ImageOps.invert(outside)
    draw = ImageDraw.Draw(alpha)
    if source.stem in {"terrain-collision-warning", "terrain-online-upgrade-ring", "terrain-review-bundle-crate"}:
        draw.rectangle((0, 0, width, 175), fill=0)
    elif source.stem == "terrain-folder-region":
        draw.rectangle((700, 38, 1000, 180), fill=0)
    bbox = alpha.getbbox() or (0, 0, width, height)
    padding = 22
    bbox = (
        max(0, bbox[0] - padding),
        max(0, bbox[1] - padding),
        min(width, bbox[2] + padding),
        min(height, bbox[3] + padding),
    )
    alpha = alpha.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(0.8))
    image.putalpha(alpha)
    image = image.crop(bbox)
    image.thumbnail((size, size), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(image, ((size - image.width) // 2, (size - image.height) // 2))
    destination.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(destination, optimize=True)


def main() -> None:
    for source in sorted((GENERATED / "buildings").glob("*.png")):
        alpha_cutout(source, RUNTIME / "buildings" / source.name, (80, 60, 944, 910), 512, 58)

    for source in sorted((GENERATED / "agents").glob("*.png")):
        alpha_cutout(source, RUNTIME / "agents" / source.name, (90, 350, 910, 990), 384, 42)

    for source in sorted((GENERATED / "project-planets").glob("*.png")):
        circular_cutout(source, RUNTIME / "project-planets" / source.name)

    for source in sorted((GENERATED / "command-icons").glob("*.png")):
        command_icon(source, RUNTIME / "command-icons" / source.name)

    for source in sorted((GENERATED / "map-terrain").glob("*.png")):
        terrain_cutout(source, RUNTIME / "map-terrain" / source.name)


if __name__ == "__main__":
    main()
