#!/usr/bin/env python3
"""Point staged browser clients at the Worker base URL.

The source client HTML files are local-friendly (localhost). The site build
sets ``BIRDS_WEB_API`` to the deployed Worker and this tool rewrites the
single ``birds-api`` meta tag in each staged client page (desktop.html and
mobile.html), not the root selector.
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
    parser.add_argument(
        "--file",
        type=Path,
        action="append",
        required=True,
        dest="files",
        help="staged client HTML file (repeatable)",
    )
    parser.add_argument("--base", required=True, help="Worker base URL")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    parsed = urlparse(args.base)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise SystemExit(f"invalid Worker base URL: {args.base!r}")

    base = html.escape(args.base, quote=True)
    for target in args.files:
        text = target.read_text(encoding="utf-8")
        matches = META.findall(text)
        if len(matches) != 1:
            raise SystemExit(
                f"expected one birds-api meta tag in {target}, found {len(matches)}"
            )
        text = META.sub(
            lambda match: f"{match.group(1)}{base}{match.group(3)}",
            text,
            count=1,
        )
        target.write_text(text, encoding="utf-8")
        print(f"Set Worker API base to {args.base} in {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
