#!/usr/bin/env python3
"""Build archive.html and ko/archive.html from data/archive.json.

The page shell (head, header, footer) is taken from papers.html / ko/papers.html.
Run from anywhere:  python3 scripts/build-archive.py
"""
import datetime
import html
import json
import re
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
        "desc": "Key papers for understanding money, finance, and crypto, organized by topic.",
        "h1": "ARCHIVE",
        "lead": "What research was crypto built on, and what is being debated now? Key papers for understanding money, finance, and crypto, organized by topic.",
        "topics_label": "Topics",
        "all": "All papers",
        "search_ph": "Search {n} papers by title, author, journal, abstract",
        "search_label": "Search the archive",
        "search_btn": "Search",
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
        "curated_only": "Key papers only",
        "curated": "Key paper",
        "note": "Source: OpenAlex · updated weekly · last updated {date}",
        "empty": "No papers match your search.",
        "pages_label": "Archive pages",
    },
    "ko": {
        "title": "아카이브 | 메타노미아",
        "desc": "화폐 · 금융 · 크립토를 이해하는 데 바탕이 되는 주요 논문을 주제별로 정리합니다.",
        "h1": 'ARCHIVE <span aria-hidden="true">|</span> 아카이브',
        "lead": "크립토는 어떤 연구 위에서 만들어졌고, 지금 무엇이 논의되고 있는가? 화폐&nbsp;·&nbsp;금융&nbsp;·&nbsp;크립토를 이해하는 데 바탕이 되는 주요 논문을 주제별로 정리합니다.",
        "topics_label": "주제",
        "all": "전체 논문",
        "search_ph": "논문 {n}편에서 검색: 제목, 저자, 학술지, 초록",
        "search_label": "아카이브 검색",
        "search_btn": "검색",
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
        "curated_only": "핵심 논문만",
        "curated": "핵심 논문",
        "note": "출처: OpenAlex · 매주 업데이트 · 최근 업데이트 {date}",
        "empty": "검색 결과가 없습니다.",
        "pages_label": "아카이브 페이지",
    },
}


def main_html(data, lang, works_count, updated, langs, tab_counts):
    t = TEXT[lang]
    prefix = "/ko" if lang == "ko" else ""
    names = {tp["id"]: tp[lang] for tp in data["topics"]}
    tabs = "".join(
        f'<a class="arc-tab" href="?topic={tp["id"]}" data-arc-tab="{tp["id"]}" role="tab">'
        f'<span class="arc-tab__name">{html.escape(tp[lang])}</span>'
        f'<span class="arc-tab__count">{sum(1 for p in data["papers"] if p["topic"] == tp["id"]) + tab_counts.get(tp["id"], 0):,}</span></a>'
        for tp in data["topics"]
    )
    rows = []
    for p in data["papers"]:
        rows.append(
            f'          <article class="arc-item" data-topic="{p["topic"]}" data-url="{html.escape(p["url"])}">\n'
            f'            <span class="arc-item__year">{p["year"]}</span>\n'
            f'            <div class="arc-item__body">\n'
            f'              <span class="arc-item__topic">{html.escape(t["curated"])} · {html.escape(names[p["topic"]])}</span>\n'
            f'              <h3 class="arc-item__title"><a href="{html.escape(p["url"])}" target="_blank" rel="noopener">{html.escape(p["title"])}</a></h3>\n'
            f'              <p class="arc-item__desc">{html.escape(p[lang])}</p>\n'
            f'              <p class="arc-item__cite">{p["cite"]}</p>\n'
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
    stamp = f"{updated.year}년 {updated.month}월 {updated.day}일" if lang == "ko" else updated.strftime("%B %-d, %Y")
    back = "← 연구·간행물로" if lang == "ko" else "← Back to Publications"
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
        '          <form class="arc-find__form" role="search" data-arc-form>\n'
        '            <label class="arc-find__box">\n'
        '              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>\n'
        f'              <input type="search" name="q" data-arc-q placeholder="{t["search_ph"].format(n=count)}" aria-label="{t["search_label"]}" autocomplete="off" />\n'
        '            </label>\n'
        f'            <button class="arc-find__btn" type="submit">{t["search_btn"]}</button>\n'
        '          </form>\n'
        '          <div class="arc-find__opts">\n'
        f'            <label class="arc-find__opt"><span>{t["sort"]}</span><select data-arc-sort><option value="">{t["sort_rel"]}</option><option value="cites">{t["sort_cites"]}</option><option value="date">{t["sort_date"]}</option></select></label>\n'
        f'            <label class="arc-find__opt"><span>{t["period"]}</span><select data-arc-years><option value="">{t["any_time"]}</option>{year_opts}<option value="custom">{t["custom"]}</option></select></label>\n'
        f'            <span class="arc-find__range" data-arc-range hidden><input type="number" inputmode="numeric" min="2008" max="{year}" placeholder="2008" aria-label="{t["from"]}" data-arc-from /><span aria-hidden="true">–</span><input type="number" inputmode="numeric" min="2008" max="{year}" placeholder="{year}" aria-label="{t["to"]}" data-arc-to /></span>\n'
        f'            <label class="arc-find__opt"><span>{t["language"]}</span><select data-arc-lang><option value="">{t["any_lang"]}</option>{lang_opts}<option value="other">{t["other_lang"]}</option></select></label>\n'
        f'            <label class="arc-find__check"><input type="checkbox" data-arc-curated /><span>{t["curated_only"]}</span></label>\n'
        f'            <span class="arc-find__note">{t["note"].format(date=stamp)}</span>\n'
        '          </div>\n'
        '        </div>\n'
        '      </div>\n'
        '      <div data-arc-curated-view>\n'
        '        <div class="arc-tabs">\n'
        f'          <div class="container"><nav class="arc-tabs__row" role="tablist" aria-label="{t["topics_label"]}">{tabs}</nav></div>\n'
        '        </div>\n'
        '        <div class="container">\n'
        '          <div data-arc-static>\n'
        '          <div class="arc-head">\n'
        f'            <h2 class="arc-head__title" data-arc-heading>{t["all"]}</h2>\n'
        '          </div>\n'
        '          <div class="arc-list" data-arc-list>\n' + "\n".join(rows) + "\n"
        '          </div>\n'
        '          </div>\n'
        '        </div>\n'
        '      </div>\n'
        '      <div class="container" data-arc-results-view hidden>\n'
        '        <div class="arc-head">\n'
        '          <h2 class="arc-head__title" data-arc-status aria-live="polite"></h2>\n'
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
    # Count what the search index holds: works with a link that are not already curated
    # and not a repeat of a link already counted (same rule as scripts/build-archive-index.mjs).
    norm = lambda t: re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()
    curated = {norm(p["title"]) for p in data["papers"]}
    seen_urls = {p["url"] for p in data["papers"]}
    counts, tab_counts = {}, {}
    for f in sorted((ROOT / "data/openalex").glob("works-*.jsonl")):
        for line in f.open(encoding="utf-8"):
            if line.strip():
                w = json.loads(line)
                if not w.get("url") or norm(w["title"]) in curated or w["url"] in seen_urls:
                    continue
                seen_urls.add(w["url"])
                tab_counts[w.get("tab")] = tab_counts.get(w.get("tab"), 0) + 1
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
    page = page.replace('  <script src="/js/papers-filter.js" defer></script>\n', '  <script src="/js/archive.js?v=20261202d" defer></script>\n')
    page = re.sub(r'(<a class="nav__(?:link|drawer-link)" href="(?:/ko)?/archive")>(Archive|아카이브)<', r'\1 aria-current="page">\2<', page)
    page = re.sub(r"/style\.css\?v=[0-9a-z-]+", "/style.css?v=20261202-archive2", page)
    out.write_text(page, encoding="utf-8")
    print("wrote", out.relative_to(ROOT), len(data["papers"]), "papers")


if __name__ == "__main__":
    build("en")
    build("ko")
