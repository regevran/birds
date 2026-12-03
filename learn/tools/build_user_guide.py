#!/usr/bin/env python3
"""Render learn/USER-MANUAL.md into the browser's guide fragment.

The manual is the single source. The browser fetches the generated fragment
when the Guide modal is first opened; no copy of the text lives in the client.

Supported Markdown: headings, paragraphs, nested ordered and unordered lists,
pipe tables, inline code, bold and italic (``*``, ``**``, ``_``, ``__``),
strikethrough, links, and a small allowlist of raw inline tags — notably
``<mark>``. Other raw HTML is escaped.
"""

from __future__ import annotations

import argparse
import html
import re
from pathlib import Path

LEARN = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = LEARN / "USER-MANUAL.md"
DEFAULT_OUT = Path(__file__).resolve().parents[2] / "build" / "web" / "user-guide.html"

_SEPARATOR = re.compile(r":?-{3,}:?")
_CODE = re.compile(r"`([^`]+)`")
_LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")
_RAW_TAG = re.compile(
    r"</?(?:mark|strong|em|code|kbd|s|del|ins|br|sub|sup|small)\s*/?>",
    re.IGNORECASE,
)
_PLACEHOLDER = re.compile("\x00(\\d+)\x00")
_BOLD_STAR = re.compile(r"\*\*([^*\n]+)\*\*")
_BOLD_UNDER = re.compile(r"(?<![\w])__([^_\n]+)__(?![\w])")
_ITALIC_STAR = re.compile(r"(?<!\*)\*([^*\n]+)\*(?!\*)")
_ITALIC_UNDER = re.compile(r"(?<![\w])_([^_\n]+)_(?![\w])")
_STRIKE = re.compile(r"~~([^~\n]+)~~")
_UL = re.compile(r"^(\s*)[-*+]\s+(.*)$")
_OL = re.compile(r"^(\s*)\d+\.\s+(.*)$")


def inline(text: str) -> str:
    stash: list[str] = []

    def keep(fragment: str) -> str:
        stash.append(fragment)
        return f"\x00{len(stash) - 1}\x00"

    text = _CODE.sub(
        lambda match: keep(
            f"<code>{html.escape(match.group(1), quote=False)}</code>"
        ),
        text,
    )
    text = _RAW_TAG.sub(lambda match: keep(match.group(0)), text)
    text = _LINK.sub(
        lambda match: keep(
            f'<a href="{html.escape(match.group(2), quote=True)}">'
            f"{html.escape(match.group(1), quote=False)}</a>"
        ),
        text,
    )
    text = html.escape(text, quote=False)
    text = _BOLD_STAR.sub(r"<strong>\1</strong>", text)
    text = _BOLD_UNDER.sub(r"<strong>\1</strong>", text)
    text = _ITALIC_STAR.sub(r"<em>\1</em>", text)
    text = _ITALIC_UNDER.sub(r"<em>\1</em>", text)
    text = _STRIKE.sub(r"<del>\1</del>", text)
    return _PLACEHOLDER.sub(lambda match: stash[int(match.group(1))], text)


def _table_cells(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def _is_separator(cells: list[str]) -> bool:
    return bool(cells) and all(_SEPARATOR.fullmatch(cell) for cell in cells)


def _render_list(node: dict) -> str:
    body = []
    for item in node["items"]:
        children = "".join(_render_list(child) for child in item["children"])
        body.append(f"<li>{inline(item['text'])}{children}</li>")
    return f"<{node['tag']}>{''.join(body)}</{node['tag']}>"


def render_markdown(text: str) -> str:
    out: list[str] = []
    paragraph: list[str] = []
    items: list[tuple[int, str, str]] = []
    table: list[list[str]] = []

    def flush_paragraph() -> None:
        if paragraph:
            out.append(f"<p>{inline(' '.join(paragraph))}</p>")
            paragraph.clear()

    def flush_list() -> None:
        if not items:
            return
        root = {"tag": items[0][1], "indent": items[0][0], "items": []}
        stack = [root]
        for indent, tag, text in items:
            while len(stack) > 1 and indent < stack[-1]["indent"]:
                stack.pop()
            level = stack[-1]
            if indent > level["indent"] and level["items"]:
                child = {"tag": tag, "indent": indent, "items": []}
                level["items"][-1]["children"].append(child)
                stack.append(child)
                level = child
            level["items"].append({"text": text, "children": []})
        out.append(_render_list(root))
        items.clear()

    def flush_table() -> None:
        if not table:
            return
        rows = [row for row in table if not _is_separator(row)]
        if rows:
            header = "".join(f"<th>{inline(cell)}</th>" for cell in rows[0])
            out.append(f"<table><thead><tr>{header}</tr></thead><tbody>")
            for row in rows[1:]:
                cells = "".join(f"<td>{inline(cell)}</td>" for cell in row)
                out.append(f"<tr>{cells}</tr>")
            out.append("</tbody></table>")
        table.clear()

    for raw in text.splitlines():
        line = raw.rstrip()
        if not line.strip():
            flush_paragraph()
            flush_list()
            flush_table()
            continue
        if line.startswith("|"):
            flush_paragraph()
            flush_list()
            table.append(_table_cells(line))
            continue
        flush_table()
        if line.startswith("#"):
            flush_paragraph()
            flush_list()
            level = min(len(line) - len(line.lstrip("#")), 6)
            out.append(f"<h{level}>{inline(line[level:].strip())}</h{level}>")
            continue
        unordered = _UL.match(line)
        ordered = _OL.match(line)
        if unordered or ordered:
            flush_paragraph()
            match = ordered or unordered
            tag = "ol" if ordered else "ul"
            indent = len(match.group(1).replace("\t", "    "))
            items.append((indent, tag, match.group(2).strip()))
            continue
        flush_list()
        paragraph.append(line.strip())
    flush_paragraph()
    flush_list()
    flush_table()
    return "\n".join(out)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=DEFAULT_SOURCE,
        help=f"Markdown manual (default {DEFAULT_SOURCE})",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=DEFAULT_OUT,
        help=f"HTML fragment to write (default {DEFAULT_OUT})",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    fragment = render_markdown(args.source.read_text(encoding="utf-8"))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(fragment + "\n", encoding="utf-8")
    print(f"Wrote {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
