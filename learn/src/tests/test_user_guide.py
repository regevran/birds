"""Tests for the browser user-guide renderer.

The guide is generated from ``learn/USER-MANUAL.md``; these tests keep the
small Markdown subset honest without requiring a Markdown dependency.
"""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
TOOL = ROOT / "learn" / "tools" / "build_user_guide.py"

spec = importlib.util.spec_from_file_location("build_user_guide", TOOL)
guide = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guide)


class UserGuideTests(unittest.TestCase):
    def test_headings_paragraphs_and_lists(self) -> None:
        fragment = guide.render_markdown(
            "# Title\n\nOne line\nAnother line.\n\n"
            "- `Acrocephalus` — the genus.\n"
            "- second\n"
        )
        self.assertIn("<h1>Title</h1>", fragment)
        self.assertIn("<p>One line Another line.</p>", fragment)
        self.assertIn("<li><code>Acrocephalus</code> — the genus.</li>", fragment)
        self.assertIn("<li>second</li>", fragment)

    def test_pipe_table(self) -> None:
        fragment = guide.render_markdown(
            "| | Card | What you do |\n"
            "|---|---|---|\n"
            "| (L) | Learn | Read. |\n"
        )
        self.assertIn("<th>Card</th>", fragment)
        self.assertIn("<td>(L)</td>", fragment)
        self.assertIn("<td>Learn</td>", fragment)
        self.assertNotIn("---", fragment)

    def test_content_is_escaped_before_inline_markup(self) -> None:
        fragment = guide.render_markdown("A <b> & `x<y` and **bold**")
        self.assertIn("&lt;b&gt;", fragment)
        self.assertIn("<code>x&lt;y</code>", fragment)
        self.assertIn("<strong>bold</strong>", fragment)
        self.assertNotIn("<b>", fragment)

    def test_regular_markdown_markers(self) -> None:
        fragment = guide.render_markdown(
            "A <mark>note</mark> with _emphasis_, *italic*, "
            "__strong__, ~~gone~~ and [a link](https://example.com)."
        )
        self.assertIn("<mark>note</mark>", fragment)
        self.assertIn("<em>emphasis</em>", fragment)
        self.assertIn("<em>italic</em>", fragment)
        self.assertIn("<strong>strong</strong>", fragment)
        self.assertIn("<del>gone</del>", fragment)
        self.assertIn('<a href="https://example.com">a link</a>', fragment)

    def test_ordered_and_unordered_lists(self) -> None:
        fragment = guide.render_markdown("- one\n- two\n\n1. first\n2. second\n")
        self.assertIn("<ul><li>one</li><li>two</li></ul>", fragment)
        self.assertIn("<ol><li>first</li><li>second</li></ol>", fragment)

    def test_nested_list_items(self) -> None:
        fragment = guide.render_markdown(
            "- parent\n    - child one\n    - child two\n- sibling\n"
        )
        self.assertIn(
            "<li>parent<ul><li>child one</li><li>child two</li></ul></li>",
            fragment,
        )
        self.assertIn("<li>sibling</li>", fragment)

    def test_subheadings(self) -> None:
        fragment = guide.render_markdown("### Controls\n")
        self.assertIn("<h3>Controls</h3>", fragment)

    def test_manual_renders_required_sections(self) -> None:
        source = (ROOT / "learn" / "USER-MANUAL.md").read_text(encoding="utf-8")
        fragment = guide.render_markdown(source)
        for heading in ("Sessions", "Search", "Practising", "Progress"):
            self.assertIn(f"<h2>{heading}</h2>", fragment)
        for heading in (
            "Default session",
            "Learning cards",
            "Learning flow",
            "Controls",
        ):
            self.assertIn(f"<h3>{heading}</h3>", fragment)
        self.assertIn("<table>", fragment)
