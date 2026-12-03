#!/usr/bin/env python3
"""Build archive.html and ko/archive.html from data/archive.json.

The page shell (head, header, footer) is taken from papers.html / ko/papers.html.
Run from anywhere:  python3 scripts/build-archive.py
"""
import datetime
import html
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://metanomia-site.vercel.app"

# Languages offered in the language filter: those with at least LANG_MIN papers.
LANG_MIN = 100
LANG_NAMES = {
    "en": ("English", "영어"), "ko": ("Korean", "한국어"), "zh": ("Chinese", "중국어"), "ja": ("Japanese", "일본어"),
    "ru": ("Russian", "러시아어"), "uk": ("Ukrainian", "우크라이나어"), "id": ("Indonesian", "인도네시아어"),
    "es": ("Spanish", "스페인어"), "pt": ("Portuguese", "포르투갈어"), "fr": ("French", "프랑스어"),
    "de": ("German", "독일어"), "it": ("Italian", "이탈리아어"), "tr": ("Turkish", "터키어"), "pl": ("Polish", "폴란드어"),
    "ar": ("Arabic", "아랍어"), "fa": ("Persian", "페르시아어"), "vi": ("Vietnamese", "베트남어"), "cs": ("Czech", "체코어"),
}

TEXT = {
    "en": {
        "title": "Archive | Metanomia",
        "desc": "Key works on money, finance, and crypto curated by Metanomia, with further research indexed by OpenAlex.",
        "h1": "ARCHIVE",
        "lead": "Explore the research behind crypto and the debates shaping it today. Browse papers, whitepapers, reports, and legal texts on money, finance, and crypto selected by Metanomia.",
        "topics_label": "Topics",
        "key_works": "Key works selected by Metanomia",
        "tab_count": "{topic} · {n} key works",
        "whitepapers": "Browse whitepapers",
        "browse": "Browse topics",
        "related": "Related key works",
        "indexed": "Explore more on OpenAlex",
        "indexed_count": "{n} indexed papers",
        "indexed_pages_label": "OpenAlex result pages",
        "search_ph": "Search {n} works by title, author, journal, or topic",
        "search_label": "Search the archive",
        "search_btn": "Search",
        "filters": "Filters",
        "sort": "Sort",
        "sort_rel": "Relevance",
        "sort_cites": "Most cited",
        "sort_date": "Newest",
        "period": "Period",
        "language": "Language",
        "any_lang": "All languages",
        "other_lang": "Other languages",
        "any_time": "Any time",
        "since": "Since {y}",
        "custom": "Custom range",
        "from": "From year",
        "to": "To year",
        "curated_only": "Key works only",
        "curated": "Key work",
        "whitepaper": "Whitepaper",
        "report": "Report",
        "legislation": "Legislation",
        "note": "Source: OpenAlex · updated weekly · last updated {date}",
        "empty": "No papers match your search.",
        "pages_label": "Archive pages",
    },
    "ko": {
        "title": "아카이브 | 메타노미아",
        "desc": "메타노미아가 고른 화폐·금융·크립토 핵심 문헌과 OpenAlex 색인 논문을 살펴봅니다.",
        "h1": 'ARCHIVE <span aria-hidden="true">|</span> 아카이브',
        "lead": "크립토는 어떤 연구 위에서 만들어졌고, 지금 무엇이 논의되고 있을까요? 메타노미아가 고른 화폐·금융·크립토 분야의 논문, 백서, 보고서, 법령을 주제별로 살펴봅니다.",
        "topics_label": "주제",
        "key_works": "메타노미아가 고른 핵심 문헌",
        "tab_count": "{topic} · 핵심 문헌 {n}편",
        "whitepapers": "백서 모아보기",
        "browse": "주제 둘러보기",
        "related": "관련 핵심 문헌",
        "indexed": "OpenAlex에서 더 찾아보기",
        "indexed_count": "색인 {n}편",
        "indexed_pages_label": "OpenAlex 색인 결과 페이지",
        "search_ph": "문헌 {n}편 검색 · 제목, 저자, 학술지, 주제",
        "search_label": "아카이브 검색",
        "search_btn": "검색",
        "filters": "상세 필터",
        "sort": "정렬",
        "sort_rel": "관련도순",
        "sort_cites": "인용 많은 순",
        "sort_date": "최신순",
        "period": "기간",
        "language": "언어",
        "any_lang": "모든 언어",
        "other_lang": "기타 언어",
        "any_time": "전체 기간",
        "since": "{y}년부터",
        "custom": "기간 지정",
        "from": "시작 연도",
        "to": "끝 연도",
        "curated_only": "핵심 문헌만",
        "curated": "핵심 문헌",
        "whitepaper": "백서",
        "report": "보고서",
        "legislation": "법령",
        "note": "출처: OpenAlex · 매주 업데이트 · 최근 업데이트 {date}",
        "empty": "검색 결과가 없습니다.",
        "pages_label": "아카이브 페이지",
    },
}


def main_html(data, lang, works_count, updated, langs, tab_counts):
    t = TEXT[lang]
    prefix = "/ko" if lang == "ko" else ""
    names = {tp["id"]: tp[lang] for tp in data["topics"]}
    primary_counts = Counter(p["topic"] for p in data["papers"])
    tabs = []
    for topic_id, name in names.items():
        selected = topic_id == "foundations"
        active_class = " is-active" if selected else ""
        current = ' aria-current="page"' if selected else ""
        count = f"{primary_counts[topic_id]:,}"
        label = html.escape(t["tab_count"].format(topic=name, n=count))
        tabs.append(
            f'<a class="arc-tab{active_class}" href="?topic={topic_id}" '
            f'data-arc-tab="{topic_id}" data-index-count="{tab_counts.get(topic_id, 0)}"{current} aria-label="{label}">'
            f'<span class="arc-tab__name">{html.escape(name)}</span>'
            f'<span class="arc-tab__count">{count}</span></a>'
        )
    topic_order = {topic: i for i, topic in enumerate(names)}
    # Origins is chronological; all other curated lists browse newest first.
    papers = sorted(data["papers"], key=lambda p: (
        topic_order[p["topic"]], int(p["year"]) if p["topic"] == "foundations" else -int(p["year"])
    ))
    rows = []
    for p in papers:
        topic = p["topic"]
        related = p.get("relatedTopics", [])
        kind = p.get("type")
        title = p.get("titleEn", p["title"]) if lang == "en" else p["title"]
        href = html.escape(p["url"])
        hidden = " hidden" if topic != "foundations" else ""
        related_attr = f' data-related-topics="{" ".join(related)}"' if related else ""
        kind_attr = f' data-type="{kind}"' if kind else ""
        type_badge = f'<span class="arc-item__type">{t[kind]}</span>' if kind else ""
        tags = "".join(
            f'<a class="arc-item__tag" href="?topic={related_topic}" data-arc-topic-link="{related_topic}">'
            f'{html.escape(names[related_topic])}</a>'
            for related_topic in related
        )
        reprint = p.get("reprint", {}).get(lang)
        cite = f'{p["cite"]} {reprint}' if reprint else p["cite"]
        rows.append(
            f'          <article class="arc-item is-curated" data-topic="{topic}" data-url="{href}" '
            f'data-year="{p["year"]}"{related_attr}{kind_attr}{hidden}>\n'
            f'            <span class="arc-item__year">{p["year"]}</span>\n'
            f'            <div class="arc-item__body">\n'
            f'              <div class="arc-item__labels"><span class="arc-item__topic">{t["curated"]} · {html.escape(names[topic])}</span>'
            f'{type_badge}{tags}</div>\n'
            f'              <h3 class="arc-item__title"><a href="{href}" target="_blank" rel="noopener">{html.escape(title)}</a></h3>\n'
            f'              <p class="arc-item__desc">{html.escape(p[lang])}</p>\n'
            f'              <p class="arc-item__cite">{cite}</p>\n'
            f'            </div>\n'
            f'          </article>'
        )
    year = updated.year
    li = 0 if lang == "en" else 1
    # English first, then Korean, then the rest by paper count
    order = sorted(langs, key=lambda c: (c != "en", c != "ko", -langs[c]))
    lang_opts = "".join(f'<option value="{c}">{LANG_NAMES[c][li]}</option>' for c in order)
    year_opts = "".join(f'<option value="{y}">{t["since"].format(y=y)}</option>' for y in (year, year - 1, year - 4))
    count = f"{works_count + len(data['papers']):,}"
    first_year = min(int(p["year"]) for p in papers)
    stamp = f"{updated.year}년 {updated.month}월 {updated.day}일" if lang == "ko" else f"{updated:%B} {updated.day}, {updated.year}"
    initial_indexed_count = tab_counts.get("foundations", 0)
    index_hidden = "" if initial_indexed_count else " hidden"
    indexed_count = t["indexed_count"].format(n=f"{initial_indexed_count:,}")
    back = "← 연구·간행물로" if lang == "ko" else "← Back to Publications"
    apply_filters = "필터로 검색" if lang == "ko" else "Search with filters"
    read_bitcoin = "비트코인 백서 바로 읽기" if lang == "ko" else "Read the Bitcoin whitepaper"
    return (
        '<main id="main-content">\n'
        '    <section class="cat-hero about-hero about-hero--paper">\n'
        '      <div class="container cat-hero__title">\n'
        f'        <a class="cat-back" href="{prefix}/publications">{back}</a>\n'
        f'        <h1 class="cat-title arc-title">{t["h1"]}</h1>\n'
        f'        <p class="about-hero__lead">{t["lead"]}</p>\n'
        '      </div>\n'
        '    </section>\n'
        '    <section class="arc" data-archive>\n'
        '      <div class="arc-find">\n'
        '        <div class="container">\n'
        '          <form id="archive-search" class="arc-find__form" role="search" data-arc-form>\n'
        '            <label class="arc-find__box">\n'
        '              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>\n'
        f'              <input type="search" name="q" data-arc-q placeholder="{t["search_ph"].format(n=count)}" aria-label="{t["search_label"]}" autocomplete="off" />\n'
        '            </label>\n'
        f'            <button class="arc-find__btn" type="submit">{t["search_btn"]}</button>\n'
        '          </form>\n'
        '          <details class="arc-filters" data-arc-filters>\n'
        f'            <summary class="arc-filters__toggle">{t["filters"]} <span class="arc-filters__count" data-arc-filter-count hidden></span></summary>\n'
        '            <div class="arc-find__opts">\n'
        f'              <label class="arc-find__opt"><span>{t["sort"]}</span><select data-arc-sort><option value="" data-arc-default-sort>{t["sort_cites"]}</option><option value="cites">{t["sort_cites"]}</option><option value="date">{t["sort_date"]}</option></select></label>\n'
        f'              <label class="arc-find__opt"><span>{t["period"]}</span><select data-arc-years><option value="">{t["any_time"]}</option>{year_opts}<option value="custom">{t["custom"]}</option></select></label>\n'
        f'              <span class="arc-find__range" data-arc-range hidden><input type="number" inputmode="numeric" min="{first_year}" max="{year}" placeholder="{first_year}" aria-label="{t["from"]}" data-arc-from /><span aria-hidden="true">–</span><input type="number" inputmode="numeric" min="{first_year}" max="{year}" placeholder="{year}" aria-label="{t["to"]}" data-arc-to /></span>\n'
        f'              <label class="arc-find__opt"><span>{t["language"]}</span><select data-arc-lang><option value="">{t["any_lang"]}</option>{lang_opts}<option value="other">{t["other_lang"]}</option></select></label>\n'
        f'              <button class="arc-filters__apply" type="submit" form="archive-search">{apply_filters}</button>\n'
        '            </div>\n'
        '          </details>\n'
        '        </div>\n'
        '      </div>\n'
        '      <div data-arc-curated-view>\n'
        '        <div class="arc-tabs">\n'
        '          <div class="container">\n'
        f'            <nav class="arc-tabs__row" aria-label="{t["topics_label"]}">{"".join(tabs)}</nav>\n'
        f'            <div class="arc-tabs__actions"><a class="arc-type-link" href="?topic=whitepapers" data-arc-type-link>{t["whitepapers"]}</a>'
        f'<a href="https://bitcoin.org/bitcoin.pdf" target="_blank" rel="noopener noreferrer" data-arc-foundations-link>{read_bitcoin} ↗</a></div>\n'
        '          </div>\n'
        '        </div>\n'
        '        <div class="container">\n'
        '          <div data-arc-static>\n'
        '            <div class="arc-head">\n'
        f'              <h2 class="arc-head__title" data-arc-heading>{t["key_works"]}</h2>\n'
        '            </div>\n'
        '            <div class="arc-list" data-arc-list>\n' + "\n".join(rows) + "\n"
        '            </div>\n'
        '          </div>\n'
        '          <section class="arc-related" data-arc-related hidden>\n'
        f'            <h2 class="arc-related__title">{t["related"]}</h2>\n'
        '            <div class="arc-list" data-arc-related-list></div>\n'
        '          </section>\n'
        f'          <details class="arc-indexed" data-arc-indexed{index_hidden}>\n'
        f'            <summary class="arc-indexed__toggle">{t["indexed"]} <span class="arc-indexed__count" data-arc-indexed-count>{indexed_count}</span></summary>\n'
        '            <div class="arc-indexed__controls">\n'
        f'              <label class="arc-find__opt"><span>{t["sort"]}</span><select data-arc-indexed-sort><option value="cites">{t["sort_cites"]}</option><option value="date">{t["sort_date"]}</option></select></label>\n'
        f'              <span class="arc-find__note">{t["note"].format(date=stamp)}</span>\n'
        '            </div>\n'
        '            <p class="arc-indexed__status" data-arc-indexed-status role="status"></p>\n'
        '            <div class="arc-list" data-arc-indexed-list></div>\n'
        f'            <nav class="crypto-news-list-pagination" data-arc-indexed-pager aria-label="{t["indexed_pages_label"]}" hidden></nav>\n'
        '          </details>\n'
        '        </div>\n'
        '      </div>\n'
        '      <div class="container" data-arc-results-view hidden>\n'
        '        <div class="arc-head">\n'
        '          <h2 class="arc-head__title" data-arc-status aria-live="polite"></h2>\n'
        '          <div class="arc-results__controls">\n'
        f'            <label class="arc-find__check"><input type="checkbox" data-arc-curated /><span>{t["curated_only"]}</span></label>\n'
        f'            <a class="arc-return" href="?topic=foundations" data-arc-return>{t["browse"]}</a>\n'
        '          </div>\n'
        '        </div>\n'
        '        <div class="arc-list" data-arc-results></div>\n'
        f'        <p class="arc-empty" data-arc-empty hidden>{t["empty"]}</p>\n'
        f'        <nav class="crypto-news-list-pagination" data-arc-pagination aria-label="{t["pages_label"]}" hidden></nav>\n'
        '      </div>\n'
        '    </section>\n'
        "  </main>"
    )


def build(lang):
    data = json.loads((ROOT / "data/archive.json").read_text(encoding="utf-8"))
    # Editorial topic decisions take precedence over the refreshed OpenAlex snapshot.
    overrides = json.loads((ROOT / "data/openalex/topic-overrides.json").read_text(encoding="utf-8"))
    excluded = {
        work_id for line in (ROOT / "data/openalex/exclude.txt").read_text(encoding="utf-8").splitlines()
        if (work_id := line.split("#", 1)[0].strip())
    }
    # Count what the search index holds: works with a link that are not already curated
    # and not a repeat of a link already counted (same rule as scripts/build-archive-index.mjs).
    def norm(title):
        return re.sub(r"[\W_]+", " ", unicodedata.normalize("NFKC", title).lower()).strip()

    curated = {norm(p[key]) for p in data["papers"] for key in ("title", "titleEn") if p.get(key)}
    seen_urls = {p["url"] for p in data["papers"]}
    counts, tab_counts = {}, {}
    for f in sorted((ROOT / "data/openalex").glob("works-*.jsonl")):
        for line in f.open(encoding="utf-8"):
            if line.strip():
                w = json.loads(line)
                if w["id"] in excluded or not w.get("url") or norm(w["title"]) in curated or w["url"] in seen_urls:
                    continue
                seen_urls.add(w["url"])
                tab = overrides.get(w["id"], w.get("tab"))
                tab_counts[tab] = tab_counts.get(tab, 0) + 1
                code = w.get("lang") or "xx"
                counts[code] = counts.get(code, 0) + 1
    works_count = sum(counts.values())
    langs = {c: n for c, n in counts.items() if n >= LANG_MIN and c in LANG_NAMES}
    updated = datetime.date.fromisoformat((ROOT / "data/openalex/updated.txt").read_text().strip())
    src = ROOT / ("ko/papers.html" if lang == "ko" else "papers.html")
    out = ROOT / ("ko/archive.html" if lang == "ko" else "archive.html")
    page = src.read_text(encoding="utf-8")
    t = TEXT[lang]
    old_title = re.search(r"<title>(.*?)</title>", page).group(1)
    old_desc = re.search(r'<meta name="description" content="([^"]*)"', page).group(1)
    page = page.replace(old_title, t["title"]).replace(old_desc, t["desc"])
    page = page.replace(f"{SITE}/ko/papers\"", f"{SITE}/ko/archive\"").replace(f"{SITE}/papers\"", f"{SITE}/archive\"")
    page = re.sub(r'\s*<meta property="og:image"[^>]*>', "", page)
    page = page.replace('<meta name="twitter:card" content="summary_large_image" />', '<meta name="twitter:card" content="summary" />')
    # language switch links in header and drawer
    if lang == "en":
        page = re.sub(r'(<a class="nav__lang" href=")/ko/papers(")', r"\1/ko/archive\2", page)
        page = re.sub(r'(<a class="nav__drawer-link" href=")/ko/papers(">한국어)', r"\1/ko/archive\2", page)
    else:
        page = re.sub(r'(<a class="nav__lang" href=")/papers(")', r"\1/archive\2", page)
        page = re.sub(r'(<a class="nav__drawer-link" href=")/papers(">EN)', r"\1/archive\2", page)
    page = re.sub(r"<main id=\"main-content\">.*?</main>", lambda m: main_html(data, lang, works_count, updated, langs, tab_counts), page, flags=re.S)
    page = page.replace('  <script src="/js/papers-filter.js" defer></script>\n', '  <script src="/js/archive.js?v=20261203-archive9" defer></script>\n')
    page = re.sub(r'(<a class="nav__(?:link|drawer-link)" href="(?:/ko)?/archive")>(Archive|아카이브)<', r'\1 aria-current="page">\2<', page)
    page = re.sub(r"/style\.css\?v=[0-9a-z-]+", "/style.css?v=20261203-archive4", page)
    out.write_text(page, encoding="utf-8")
    print("wrote", out.relative_to(ROOT), len(data["papers"]), "papers")


if __name__ == "__main__":
    build("en")
    build("ko")
