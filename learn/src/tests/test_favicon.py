"""Tests for the browser-tab icon generator and its HTML links.

The Closing on Birds badge is the existing book logo
(``book/data/assets/logo_circle.png``); staging builds small PNG icons from it
without committing new binaries under ``learn/web``.
"""

from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
TOOL = ROOT / "learn" / "tools" / "build_favicon.py"

spec = importlib.util.spec_from_file_location("build_favicon", TOOL)
favicon = importlib.util.module_from_spec(spec)
spec.loader.exec_module(favicon)

try:
    from PIL import Image
except ImportError:  # pragma: no cover - Pillow is a build dependency
    Image = None


class FaviconTests(unittest.TestCase):
    def test_source_logo_exists(self) -> None:
        self.assertTrue(favicon.DEFAULT_SOURCE.is_file())

    def test_pages_link_the_generated_icons(self) -> None:
        for page in ("index.html", "desktop.html", "mobile.html"):
            text = (ROOT / "learn" / "web" / page).read_text(encoding="utf-8")
            for size in favicon.FAVICON_SIZES:
                self.assertIn(
                    f'href="assets/icons/favicon-{size}.png"', text, page
                )
            self.assertIn(
                'href="assets/icons/apple-touch-icon.png"', text, page
            )

    @unittest.skipUnless(Image is not None, "Pillow is not installed")
    def test_write_icons_pads_to_square(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "logo.png"
            Image.new("RGBA", (20, 10), (255, 0, 0, 255)).save(source)
            out_dir = Path(tmp) / "icons"
            written = favicon.write_icons(source, out_dir)

            names = {path.name for path in written}
            expected = {f"favicon-{size}.png" for size in favicon.FAVICON_SIZES}
            expected.add("apple-touch-icon.png")
            self.assertEqual(names, expected)

            for size in favicon.FAVICON_SIZES:
                with Image.open(out_dir / f"favicon-{size}.png") as icon:
                    self.assertEqual(icon.size, (size, size))
                    self.assertEqual(icon.mode, "RGBA")
                    self.assertEqual(icon.getpixel((size - 1, size - 1))[3], 0)

            with Image.open(out_dir / "apple-touch-icon.png") as touch:
                self.assertEqual(touch.size, (180, 180))
                self.assertEqual(touch.mode, "RGB")
                self.assertEqual(
                    touch.getpixel((0, 0)),
                    favicon.APPLE_TOUCH_BACKGROUND[:3],
                )
