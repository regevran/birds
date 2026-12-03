#!/usr/bin/env python3
"""Point a staged browser client at the Worker base URL.

The source ``index.html`` is local-friendly (localhost). The site build sets
``BIRDS_WEB_API`` to the deployed Worker and this tool rewrites the single
``birds-api`` meta tag in ``build/site/web/index.html``.
"""

from __future__ import annotations

import argparse
import html
import re
from pathlib import Path
from urllib.parse import urlparse

META = re.compile(r'(<meta name="birds-api" content=")([^"]*)(">)')


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=Path, required=True, help="staged index.html")
    parser.add_argument("--base", required=True, help="Worker base URL")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    parsed = urlparse(args.base)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise SystemExit(f"invalid Worker base URL: {args.base!r}")

    text = args.file.read_text(encoding="utf-8")
    matches = META.findall(text)
    if len(matches) != 1:
        raise SystemExit(
            f"expected one birds-api meta tag in {args.file}, found {len(matches)}"
        )
    base = html.escape(args.base, quote=True)
    text = META.sub(lambda match: f"{match.group(1)}{base}{match.group(3)}", text, count=1)
    args.file.write_text(text, encoding="utf-8")
    print(f"Set Worker API base to {args.base} in {args.file}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
