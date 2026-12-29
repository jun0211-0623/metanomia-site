#!/usr/bin/env python3
"""Static integrity audit for the Metanomia site."""
from __future__ import annotations

import re
import runpy
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: list[str] = []
        self.refs: list[tuple[str, str]] = []
        self.images_without_alt = 0
        self.h1_count = 0
        self.has_title = False
        self.has_description = False
        self.has_canonical = False
        self.has_noindex = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if values.get("id"):
            self.ids.append(values["id"] or "")
        if tag == "img" and "alt" not in values:
            self.images_without_alt += 1
        if tag == "h1":
            self.h1_count += 1
        if tag == "title":
            self.has_title = True
        if tag == "meta" and values.get("name", "").lower() == "description" and values.get("content"):
            self.has_description = True
        if tag == "link" and values.get("rel", "").lower() == "canonical" and values.get("href"):
            self.has_canonical = True
        if tag == "meta" and values.get("name", "").lower() == "robots" and "noindex" in values.get("content", "").lower():
            self.has_noindex = True
        for attribute in ("href", "src"):
            value = values.get(attribute)
            if value:
                self.refs.append((attribute, value))


def resolve_local(page: Path, value: str) -> Path | None:
    if value.startswith(("#", "mailto:", "tel:", "javascript:", "data:")):
        return None
    parts = urlsplit(value)
    if parts.scheme or parts.netloc or value.startswith("/api/"):
        return None
    path = unquote(parts.path)
    if not path:
        return None
    base = ROOT / path.lstrip("/") if path.startswith("/") else (page.parent / path).resolve()
    return serve(base)


def serve(base: Path) -> Path:
    """Mirror Vercel cleanUrls: /about -> about.html, /ko -> ko/index.html."""
    if base.is_file():
        return base
    with_extension = base.with_name(base.name + ".html") if base.name else base
    if with_extension.is_file():
        return with_extension
    index = base / "index.html"
    if index.is_file():
        return index
    return base


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []
    # The publication commands already run this audit before staging files.
    # Reuse the CI transform in memory so validation never rewrites unrelated pages.
    prepare_html = runpy.run_path(str(ROOT / "scripts" / "prepare-site.py"))["prepare_html"]
    pages = sorted(ROOT.rglob("*.html"))
    for page in pages:
        if any(part in {".git", "node_modules"} for part in page.relative_to(ROOT).parts):
            continue
        relative = page.relative_to(ROOT).as_posix()
        source = page.read_text(encoding="utf-8")
        if prepare_html(page, source) != source:
            errors.append(f"{relative}: site preparation would change this page. "
                          "Run python -B scripts/prepare-site.py and review the diff before committing.")
        parser = PageParser()
        try:
            parser.feed(source)
        except Exception as exc:
            errors.append(f"{relative}: HTML parse error: {exc}")
            continue
        duplicates = sorted({value for value in parser.ids if parser.ids.count(value) > 1})
        if duplicates:
            errors.append(f"{relative}: duplicate ids: {', '.join(duplicates)}")
        if parser.images_without_alt:
            errors.append(f"{relative}: {parser.images_without_alt} image(s) missing alt")
        if not parser.has_title:
            errors.append(f"{relative}: missing title")
        if not parser.has_description:
            warnings.append(f"{relative}: missing meta description")
        if not parser.has_canonical and not parser.has_noindex:
            warnings.append(f"{relative}: missing canonical URL")
        if '<img' in source and re.search(r'<img[^>]*\s/\s+(?:loading|decoding)=', source):
            errors.append(f"{relative}: malformed image attribute placement")
        # Navigation also hides in meta refresh and inline location.replace, which the
        # parser's href/src sweep never sees.
        for pattern in (r'content="[^"]*url=([^"]+)"', r'location\.(?:replace|assign)\(\s*"([^"]+)"',
                        r'location\.href\s*=\s*"([^"]+)"'):
            for match in re.finditer(pattern, source, re.I):
                value = match.group(1).strip()
                if value.startswith(("http://", "https://", "#")):
                    continue
                if not value.startswith("/"):
                    errors.append(f"{relative}: navigation target must be root-absolute: {value}")
                elif value.endswith(".html"):
                    errors.append(f"{relative}: navigation target must drop the .html extension: {value}")
                elif not serve(ROOT / value.lstrip("/")).exists():
                    errors.append(f"{relative}: broken navigation target {value}")

        for attribute, value in parser.refs:
            target = resolve_local(page, value)
            if target is None:
                continue
            if not target.exists():
                errors.append(f"{relative}: broken {attribute} {value}")
            elif not value.startswith("/"):
                errors.append(f"{relative}: {attribute} must be root-absolute: {value}")
            elif urlsplit(value).path.endswith(".html"):
                errors.append(f"{relative}: {attribute} must drop the .html extension: {value}")

    for home in (ROOT / "index.html", ROOT / "ko" / "index.html"):
        parser = PageParser()
        parser.feed(home.read_text(encoding="utf-8"))
        if parser.h1_count != 1:
            errors.append(f"{home.relative_to(ROOT).as_posix()}: expected one h1, found {parser.h1_count}")

    news_pages = sorted(ROOT.glob("crypto-news-20*.html")) + sorted((ROOT / "ko").glob("crypto-news-20*.html"))
    for page in news_pages:
        name = page.relative_to(ROOT).as_posix()
        source = page.read_text(encoding="utf-8")
        if '"@type": "NewsArticle"' not in source:
            errors.append(f"{name}: missing NewsArticle JSON-LD")
        if "data-crypto-news-detail" in source:
            errors.append(f"{name}: generated page still contains the dynamic news placeholder")
        if "뉴스를 불러오는 중입니다." in source or "Loading news" in source:
            errors.append(f"{name}: generated page still contains loading copy")
        if '<article class="crypto-news-article__inner">' not in source:
            errors.append(f"{name}: missing static news article body")
        parser = PageParser()
        parser.feed(source)
        if parser.has_noindex:
            errors.append(f"{name}: static news page must be indexable")

    print(f"Audited {len(pages)} HTML files and {len(news_pages)} static news pages")
    for message in warnings[:30]:
        print("WARN:", message)
    if len(warnings) > 30:
        print(f"WARN: ... {len(warnings) - 30} more")
    for message in errors:
        print("ERROR:", message)
    print(f"Summary: {len(errors)} error(s), {len(warnings)} warning(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
