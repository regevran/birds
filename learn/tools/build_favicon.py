#!/usr/bin/env python3
"""Build the browser-tab and home-screen icons from the Closing on Birds mark.

The source PNG (`book/data/assets/logo_circle.png`) is the existing circular
badge used on the book cover and the desktop podcast link. The browser build
stages resized PNGs under ``build/web/assets/icons/``; no new image binary is
kept in the web source tree. Favicons keep the badge's transparency; the
Apple touch icon sits on the badge's gold field.
"""

from __future__ import annotations

import argparse
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE = REPO_ROOT / "book" / "data" / "assets" / "logo_circle.png"
DEFAULT_OUT = REPO_ROOT / "build" / "web" / "assets" / "icons"

FAVICON_SIZES = (16, 32, 48)
APPLE_TOUCH_SIZE = 180
# The badge's own background, sampled from logo_circle.png (#ecb652).
APPLE_TOUCH_BACKGROUND = (236, 182, 82, 255)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=DEFAULT_SOURCE,
        help=f"closing-on-birds logo PNG (default {DEFAULT_SOURCE})",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=DEFAULT_OUT,
        help=f"icon output directory (default {DEFAULT_OUT})",
    )
    return parser.parse_args(argv)


def square_rgba(image):
    """Centre a transparent RGBA image on a transparent square canvas."""
    from PIL import Image

    width, height = image.size
    side = max(width, height)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.alpha_composite(image, ((side - width) // 2, (side - height) // 2))
    return canvas


def write_icons(source: Path, out_dir: Path) -> list[Path]:
    try:
        from PIL import Image
    except ImportError as exc:
        raise SystemExit(
            "build_favicon: Pillow is required "
            "(python3 -m pip install --user Pillow)"
        ) from exc

    if not source.is_file():
        raise SystemExit(f"build_favicon: source logo not found: {source}")

    with Image.open(source) as opened:
        logo = square_rgba(opened.convert("RGBA"))
    out_dir.mkdir(parents=True, exist_ok=True)

    written: list[Path] = []
    for size in FAVICON_SIZES:
        path = out_dir / f"favicon-{size}.png"
        icon = logo.resize((size, size), Image.Resampling.LANCZOS)
        icon.save(path, "PNG", optimize=True)
        written.append(path)

    touch = Image.new("RGBA", logo.size, APPLE_TOUCH_BACKGROUND)
    touch.alpha_composite(logo)
    touch_path = out_dir / "apple-touch-icon.png"
    touch.resize(
        (APPLE_TOUCH_SIZE, APPLE_TOUCH_SIZE), Image.Resampling.LANCZOS
    ).convert("RGB").save(touch_path, "PNG", optimize=True)
    written.append(touch_path)
    return written


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    for path in write_icons(args.source, args.out_dir):
        print(f"Wrote {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
