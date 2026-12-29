#!/usr/bin/env python3
"""Generate static, bilingual Crypto News detail pages from the approved manifests."""
from __future__ import annotations

import html
import json
import re
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://metanomia.org"

# Editor-selected news slug -> report slug. Never infer a match from keywords.
RELATED_REPORTS = {
    "2026-12-29-crypto-news-6de145b0d7": "bitcoin-quantum-computing",
}


def clean(value: object) -> str:
    return str(value or "").strip()


def excerpt(value: str, limit: int = 155) -> str:
    value = re.sub(r"\s+", " ", clean(value))
    return value if len(value) <= limit else value[: limit - 1].rstrip() + "…"


def paragraphs(value: str) -> str:
    chunks = [part.strip() for part in re.split(r"\r?\n\s*\r?\n|\r\n|\n", clean(value)) if part.strip()]
    return "\n".join("          <p>" + html.escape(part) + "</p>" for part in chunks)


def format_date(value: str, lang: str) -> str:
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        return value
    if lang == "ko":
        return f"{parsed.year}년 {parsed.month}월 {parsed.day}일"
    months = (
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December",
    )
    return f"{months[parsed.month - 1]} {parsed.day}, {parsed.year}"


def static_path(item: dict, lang: str) -> str:
    """Repo-relative file to write, e.g. ko/crypto-news-<slug>.html."""
    prefix = "ko/" if lang == "ko" else ""
    return prefix + "crypto-news-" + clean(item["slug"]) + ".html"


def static_url(item: dict, lang: str) -> str:
    """Served, extensionless URL, e.g. /ko/crypto-news-<slug>."""
    prefix = "/ko/" if lang == "ko" else "/"
    return prefix + "crypto-news-" + clean(item["slug"])


def source_rows(item: dict, lang: str) -> str:
    rows = []
    for source in item.get("sources") or []:
        title = clean(source.get("title"))
        url = clean(source.get("url"))
        if not title or not re.match(r"^https?://", url):
            continue
        rows.append(
            '            <li class="crypto-news-sources__item"><a class="crypto-news-sources__link" '
            'href="' + html.escape(url, quote=True) + '" target="_blank" rel="noopener noreferrer">'
            + html.escape(title) + "</a></li>"
        )
    if rows:
        return "\n".join(rows)
    fallback = "출처 정보 준비 중" if lang == "ko" else "Sources to follow"
    return '            <li class="crypto-news-sources__empty">' + fallback + "</li>"


def related_research(item: dict, lang: str) -> str:
    report = RELATED_REPORTS.get(clean(item["slug"]))
    if not report:
        return ""
    prefix = "/ko" if lang == "ko" else ""
    url = f"{prefix}/articles/{report}"
    # Reuse the localized display title, including the English editorial short title.
    page = (ROOT / (url.lstrip("/") + ".html")).read_text(encoding="utf-8")
    heading = re.search(r'<h1\b[^>]*\bclass="article__title"[^>]*>(.*?)</h1>', page, re.S)
    if not heading:
        raise ValueError(f"Missing report title at {url}")
    title = " ".join(html.unescape(re.sub(r"<[^>]*>", "", heading[1])).split())
    label = "함께 읽을 연구" if lang == "ko" else "Related research"
    return f'''
        <section class="crypto-news-research" aria-labelledby="newsResearch">
          <h2 id="newsResearch">{label}</h2>
          <a href="{url}">{html.escape(title)}<span aria-hidden="true">→</span></a>
        </section>'''


def navigation(items: list[dict], index: int, lang: str) -> str:
    previous = items[index + 1] if index + 1 < len(items) else None
    following = items[index - 1] if index > 0 else None
    previous_label = "이전 뉴스" if lang == "ko" else "Previous News"
    next_label = "다음 뉴스" if lang == "ko" else "Next News"
    aria = "이전 및 다음 뉴스" if lang == "ko" else "Previous and next news"

    def link(item: dict | None, kind: str, label: str) -> str:
        if not item:
            return ""
        arrow = "← " if kind == "previous" else ""
        tail = " →" if kind == "next" else ""
        return (
            '          <a class="crypto-news-pagination__link crypto-news-pagination__link--' + kind
            + '" href="' + static_url(item, lang) + '" aria-label="' + html.escape(label + ": " + clean(item["title"]), quote=True) + '">\n'
            + '            <span class="crypto-news-pagination__label">' + arrow + label + tail + "</span>\n"
            + '            <strong class="crypto-news-pagination__title">' + html.escape(clean(item["title"])) + "</strong>\n"
            + "          </a>"
        )

    return (
        '        <nav class="crypto-news-pagination" aria-label="' + aria + '">\n'
        + link(previous, "previous", previous_label) + "\n"
        + link(following, "next", next_label) + "\n"
        + "        </nav>"
    )


def detail_main(item: dict, items: list[dict], index: int, lang: str) -> str:
    is_ko = lang == "ko"
    thought_label = "메타노미아 생각" if is_ko else "Metanomia View"
    sources_label = "출처" if is_ko else "Sources"
    title = html.escape(clean(item["title"]))
    return f'''<main class="crypto-news-article" id="main-content">
    <div class="container">
      <article class="crypto-news-article__inner">
        <header class="crypto-news-article__header">
          <time class="crypto-news-article__date" datetime="{html.escape(clean(item["date_kst"]), quote=True)}">{format_date(clean(item["date_kst"]), lang)}</time>
          <h1 class="crypto-news-article__title">{title}</h1>
        </header>
        <div class="crypto-news-article__body">
{paragraphs(clean(item["content"]))}
        </div>
        <section class="crypto-news-thought" aria-labelledby="metanomiaThought">
          <h2 class="crypto-news-thought__label" id="metanomiaThought">{thought_label}</h2>
          <div class="crypto-news-thought__body">
{paragraphs(clean(item.get("metanomia_thought")))}
          </div>
        </section>
        <section class="crypto-news-sources" aria-labelledby="newsSources">
          <h2 class="crypto-news-sources__title" id="newsSources">{sources_label}</h2>
          <ul class="crypto-news-sources__list">
{source_rows(item, lang)}
          </ul>
        </section>{related_research(item, lang)}
{navigation(items, index, lang)}
      </article>
    </div>
  </main>'''


def set_meta(page: str, item: dict, lang: str, counterpart_url: str, has_counterpart: bool) -> str:
    canonical = SITE + static_url(item, lang)
    title_suffix = " | 메타노미아 크립토 뉴스" if lang == "ko" else " | Metanomia Crypto News"
    page_title = clean(item["title"]) + title_suffix
    description = excerpt(clean(item["content"]))
    locale = "ko_KR" if lang == "ko" else "en_US"
    counterpart_absolute = SITE + counterpart_url

    replacements = [
        (r"<title>.*?</title>", "<title>" + html.escape(page_title) + "</title>"),
        (r'<meta name="robots" content="[^"]*" />', '<meta name="robots" content="index, follow" />'),
        (r'<meta name="description" content="[^"]*" />', '<meta name="description" content="' + html.escape(description, quote=True) + '" />'),
        (r'<link rel="canonical" href="[^"]*" />', '<link rel="canonical" href="' + canonical + '" />'),
        (r'<meta property="og:locale" content="[^"]*" />', '<meta property="og:locale" content="' + locale + '" />'),
        (r'<meta property="og:title" content="[^"]*" />', '<meta property="og:title" content="' + html.escape(page_title, quote=True) + '" />'),
        (r'<meta property="og:description" content="[^"]*" />', '<meta property="og:description" content="' + html.escape(description, quote=True) + '" />'),
        (r'<meta property="og:url" content="[^"]*" />', '<meta property="og:url" content="' + canonical + '" />'),
        (r'<meta name="twitter:title" content="[^"]*" />', '<meta name="twitter:title" content="' + html.escape(page_title, quote=True) + '" />'),
        (r'<meta name="twitter:description" content="[^"]*" />', '<meta name="twitter:description" content="' + html.escape(description, quote=True) + '" />'),
    ]
    for pattern, replacement in replacements:
        page = re.sub(pattern, replacement, page, count=1, flags=re.S)

    if has_counterpart:
        language_links = (
            '  <link rel="alternate" hreflang="ko" href="' + (canonical if lang == "ko" else counterpart_absolute) + '" />\n'
            '  <link rel="alternate" hreflang="en" href="' + (canonical if lang == "en" else counterpart_absolute) + '" />\n'
            '  <link rel="alternate" hreflang="x-default" href="' + (canonical if lang == "en" else counterpart_absolute) + '" />\n'
        )
    else:
        # The other language has not been translated yet. Claiming an alternate
        # that does not exist is worse than claiming none.
        language_links = (
            '  <link rel="alternate" hreflang="' + lang + '" href="' + canonical + '" />\n'
            '  <link rel="alternate" hreflang="x-default" href="' + canonical + '" />\n'
        )
    page = page.replace('  <link rel="icon" href="/favicon.svg"', language_links + '  <link rel="icon" href="/favicon.svg"', 1)

    schema = {
        "@context": "https://schema.org",
        "@type": "NewsArticle",
        "headline": clean(item["title"]),
        "description": description,
        "datePublished": clean(item["date_kst"]),
        "dateModified": clean(item["date_kst"]),
        "inLanguage": lang,
        "mainEntityOfPage": canonical,
        "url": canonical,
        "image": SITE + "/images/brand/og-default.png",
        "publisher": {
            "@type": "Organization",
            "name": "Metanomia",
            "url": SITE,
            "logo": {"@type": "ImageObject", "url": SITE + "/favicon-180.png"},
        },
    }
    page = page.replace("</head>", '  <script type="application/ld+json">' + json.dumps(schema, ensure_ascii=False) + "</script>\n</head>", 1)
    return page


def build_language(lang: str) -> list[tuple[str, str]]:
    is_ko = lang == "ko"
    manifest = ROOT / ("data/crypto-news.json" if is_ko else "data/crypto-news.en.json")
    template = ROOT / ("ko/crypto-news-detail.html" if is_ko else "crypto-news-detail.html")
    items = json.loads(manifest.read_text(encoding="utf-8")).get("items", [])
    items = [item for item in items if clean(item.get("slug")) and clean(item.get("title")) and clean(item.get("content"))]
    # Same as js/crypto-news.js. Keep pre-cutover navigation intact. A stable
    # date sort preserves the publisher's order for every newer edition.
    items.sort(key=lambda item: clean(item.get("slug")) if item["date_kst"] < "2026-12-29" else "")
    items.sort(key=lambda item: clean(item.get("date_kst")), reverse=True)
    other_items = json.loads((ROOT / ("data/crypto-news.en.json" if is_ko else "data/crypto-news.json")).read_text(encoding="utf-8")).get("items", [])
    counterpart_by_slug = {clean(item.get("slug")): item for item in other_items}
    base = template.read_text(encoding="utf-8")
    written = []

    for index, item in enumerate(items):
        counterpart_item = counterpart_by_slug.get(clean(item["slug"]))
        # Until the other language is translated its article does not exist, so
        # the switcher points at that language's news index instead of a 404.
        if counterpart_item:
            counterpart_url = static_url(counterpart_item, "en" if is_ko else "ko")
        else:
            counterpart_url = "/crypto-news" if is_ko else "/ko/crypto-news"
        page = set_meta(base, item, lang, counterpart_url, counterpart_item is not None)
        page, replaced = re.subn(
            r'<main class="crypto-news-article"[^>]*>[\s\S]*?</main>',
            detail_main(item, items, index, lang),
            page,
            count=1,
        )
        if replaced != 1:
            raise RuntimeError(f"Could not replace the news article body in {template.name}")
        page = re.sub(r'\s*<script src="/js/crypto-news\.js" defer></script>', "", page)
        # Quote-anchored: "/crypto-news-detail" also occurs inside "/ko/crypto-news-detail".
        generic_counterpart = '"/crypto-news-detail"' if is_ko else '"/ko/crypto-news-detail"'
        page = page.replace(generic_counterpart, '"' + counterpart_url + '"')
        output = ROOT / static_path(item, lang)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(page, encoding="utf-8", newline="\n")
        written.append((clean(item["slug"]), lang))
    return written


def update_sitemap(entries: list[tuple[str, str]]) -> None:
    path = ROOT / "sitemap.xml"
    content = path.read_text(encoding="utf-8")
    content = re.sub(r"\n?\s*<!-- GENERATED CRYPTO NEWS START -->[\s\S]*?<!-- GENERATED CRYPTO NEWS END -->", "", content)

    pairs: dict[str, dict[str, str]] = {}
    for slug, lang in entries:
        url = ("/ko/" if lang == "ko" else "/") + "crypto-news-" + slug
        pairs.setdefault(slug, {})[lang] = SITE + url

    blocks = ["  <!-- GENERATED CRYPTO NEWS START -->"]
    for slug in sorted(pairs, reverse=True):
        pair = pairs[slug]
        published_date = slug[:10] if re.fullmatch(r"\d{4}-\d{2}-\d{2}", slug[:10]) else date.today().isoformat()
        for lang in ("ko", "en"):
            loc = pair.get(lang)
            if not loc:
                continue
            block = [
                "  <url>",
                "    <loc>" + loc + "</loc>",
                "    <lastmod>" + published_date + "</lastmod>",
                "    <changefreq>weekly</changefreq>",
                "    <priority>0.70</priority>",
            ]
            for alternate_lang in ("ko", "en"):
                alternate_url = pair.get(alternate_lang)
                if alternate_url:
                    block.append(
                        "    <xhtml:link rel=\"alternate\" hreflang=\"" + alternate_lang
                        + "\" href=\"" + alternate_url + "\" />"
                    )
            block.append("  </url>")
            blocks.extend(block)
    blocks.append("  <!-- GENERATED CRYPTO NEWS END -->")
    content = content.replace("</urlset>", "\n" + "\n".join(blocks) + "\n</urlset>")
    path.write_text(content, encoding="utf-8", newline="\n")


def main() -> None:
    entries = build_language("ko") + build_language("en")
    update_sitemap(entries)
    print("Generated", len(entries), "Crypto News pages")


if __name__ == "__main__":
    main()
