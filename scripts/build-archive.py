#!/usr/bin/env python3
"""Generate both archive pages. The weekly job writes HTML, not a client-side database."""
from collections import Counter
from datetime import date
from html import escape
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
LANGUAGES = ("en", "ko")
# Languages the previous site's "?lang=other" filter treated as individually listed.
LEGACY_LANGUAGES = frozenset("en ko zh ja ru uk id es pt de fr it tr ar fa cs".split())
MAIN_SLOT = "<!-- ARCHIVE_MAIN -->"
CONFIG_SLOT = "<!-- ARCHIVE_CONFIG -->"


def normalize(title):
    # Match the title deduplication in build-archive-index.mjs.
    return re.sub(r"[\W_]+", " ", unicodedata.normalize("NFKC", title).lower()).strip()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def config(root):
    data = read_json(root / "data/archive.json")
    papers = data["papers"]
    directory = root / "data/openalex"
    updated = date.fromisoformat((directory / "updated.txt").read_text(encoding="utf-8").strip())
    overrides = read_json(directory / "topic-overrides.json")
    excluded = {
        work_id for line in (directory / "exclude.txt").read_text(encoding="utf-8").splitlines()
        if (work_id := line.split("#", 1)[0].strip())
    }
    curated_titles = {normalize(p[k]) for p in papers for k in ("title", "titleEn") if p.get(k)}
    seen = {p["url"] for p in papers}
    if not papers or len(seen) != len(papers):
        raise ValueError("Expected a nonempty archive with distinct selection URLs")
    for paper in papers:
        for lang in ("ko", "en"):
            why = (paper.get("why") or {}).get(lang)
            note = paper.get(lang)
            if not all(isinstance(text, str) and text.strip() for text in (why, note)):
                raise ValueError(f"Missing {lang} reading text for {paper['url']}")
    for url in seen:
        parts = urlsplit(url)
        if parts.scheme not in {"https", "http"} or not parts.netloc:
            raise ValueError(f"Invalid selection URL: {url}")
    years = {int(p["year"]) for p in papers}
    languages = {p.get("language") or "en" for p in papers}
    counts = Counter()
    language_counts = Counter()
    for path in sorted(directory.glob("works-*.jsonl")):
        with path.open(encoding="utf-8") as source:
            for line in source:
                if not line.strip():
                    continue
                work = json.loads(line)
                if "abstract" in work or "abstract_inverted_index" in work:
                    raise ValueError(f"Unexpected abstract in public data: {work['id']}")
                if (work["id"] in excluded or not work.get("url") or work["url"] in seen
                        or normalize(work["title"]) in curated_titles):
                    continue
                seen.add(work["url"])
                topic = overrides.get(work["id"], work.get("tab"))
                counts[topic or "other"] += 1
                language_counts[work.get("lang") or "xx"] += 1
                if work.get("year"):
                    years.add(int(work["year"]))
    if not counts:
        raise ValueError("OpenAlex index is empty; refusing to publish a partial refresh")
    return {
        "total": len(seen),
        "curated": len(papers),
        "indexed": sum(counts.values()),
        "updated": updated.isoformat(),
        "topics": data["topics"],
        "topicCounts": dict(sorted(counts.items())),
        "years": sorted(years, reverse=True),
        "languages": sorted(languages | language_counts.keys()),
        "listedLanguages": sorted(code for code in LEGACY_LANGUAGES if language_counts[code] >= 100),
        "papers": papers,
        "synonyms": read_json(root / "js/archive-synonyms.json"),
    }


def citation(text):
    # Preserve journal italics without allowing arbitrary tags in the public HTML.
    return escape(text).replace("&lt;i&gt;", "<i>").replace("&lt;/i&gt;", "</i>")


def main_html(data, lang):
    """Keep all selected readings usable even before the interactive interface starts."""
    ko = lang == "ko"
    name = "아카이브" if ko else "Archive"
    intro = ("연구진이 고른 문헌을 읽거나, 더 넓은 학술 자료를 검색하세요."
             if ko else "Read our selections or search the wider literature.")
    selected = "메타노미아 선정 문헌" if ko else "Metanomia selections"
    indexed = "OpenAlex 색인" if ko else "OpenAlex index"
    note = ("검색하려면 자바스크립트를 켜 주세요. 아래에서 선정 문헌 전체를 읽을 수 있습니다."
            if ko else "Enable JavaScript for search. All selections are available below.")
    why_label = "왜 읽을까" if ko else "Why read this?"
    summary_label = "문헌 해설" if ko else "Reading note"
    names = {topic["id"]: escape(topic[lang]) for topic in data["topics"]}
    rows = []
    for paper in data["papers"]:
        title = paper["title"] if ko else paper.get("titleEn", paper["title"])
        url = escape(paper["url"])
        cite = citation(paper["cite"])
        reprint = paper.get("reprint", {}).get(lang)
        if reprint:
            cite += " " + citation(reprint)
        rows.append(
            f'        <article class="entry chosen" data-topic="{escape(paper["topic"])}">\n'
            f'          <div class="rowMeta"><span class="label">{names[paper["topic"]]}</span>'
            f'<span>{int(paper["year"])}</span></div>\n'
            f'          <div class="bodyText"><h3><a class="firstTitle" href="{url}" target="_blank" '
            f'rel="noopener noreferrer">{escape(title)} ↗</a></h3><p class="by">{cite}</p></div>\n'
            f'          <div class="detail"><div class="expandedText">\n'
            f'            <h4>{why_label}</h4><p>{escape(paper["why"][lang])}</p>\n'
            f'            <h4>{summary_label}</h4><p>{escape(paper[lang])}</p>\n'
            f'          </div></div>\n'
            '        </article>'
        )
    return (
        '<main id="main-content" class="arc-b" tabindex="-1" data-archive '
        f'data-arc-total="{data["total"]}" data-arc-curated-count="{data["curated"]}" '
        f'data-arc-indexed-count="{data["indexed"]}">\n'
        '    <div class="bound root">\n'
        f'      <div class="topline"><h1><span>{name}</span></h1><p>{intro}</p></div>\n'
        f'      <p class="by">{selected} {data["curated"]:,} · {indexed} {data["indexed"]:,} '
        f'· <time datetime="{data["updated"]}">{data["updated"]}</time></p>\n'
        f'      <noscript><p>{note}</p></noscript>\n'
        f'      <section id="list"><div class="resultTop"><h2>{selected}</h2></div>\n'
        + "\n".join(rows) + '\n'
        '      </section>\n'
        '    </div>\n'
        '  </main>'
    )


def render(root, lang, data, payload):
    template = root / "scripts/archive-templates" / f"{lang}.html.in"
    shell = template.read_text(encoding="utf-8")
    route = "/ko/archive" if lang == "ko" else "/archive"
    other = "/archive" if lang == "ko" else "/ko/archive"
    required = (
        MAIN_SLOT, CONFIG_SLOT, f'<html lang="{lang}">',
        f'<link rel="canonical" href="https://metanomia.org{route}"',
        f'class="nav__lang" href="{other}"', 'id="siteNav"', 'src="/js/search.js"',
        'href="/css/archive-b.css?', 'src="/js/archive.js?',
    )
    for token in required:
        if shell.count(token) != 1:
            raise ValueError(f"{template.name}: expected exactly one {token}")
    if any(x in shell for x in ("<main", "mn-papers", "/js/papers-", "/css/papers-")):
        raise ValueError(f"{template.name}: unexpected page-specific content")
    config_script = f'<script type="application/json" id="arc-config">{payload}</script>'
    page = shell.replace(MAIN_SLOT, main_html(data, lang)).replace(CONFIG_SLOT, config_script)
    for token in ('<main id="main-content" class="arc-b"', '<h1>', 'id="arc-config"'):
        if page.count(token) != 1:
            raise ValueError(f"{template.name}: invalid archive markup at {token}")
    if page.count('<article class="entry chosen"') != data["curated"]:
        raise ValueError(f"{template.name}: incomplete selected reading list")
    return root / (route.lstrip("/") + ".html"), page


def generate(root=ROOT):
    data = config(root)
    # Literal '<' can end a script element even when its MIME type is application/json.
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    # Validate both pages before updating either. The workflow publishes them together.
    pages = [render(root, lang, data, payload) for lang in LANGUAGES]
    for path, page in pages:
        path.write_text(page, encoding="utf-8", newline="\n")
        print("wrote", path.relative_to(root), data["curated"], "selections +", data["indexed"], "indexed")


if __name__ == "__main__":
    generate()
