#!/usr/bin/env python3
"""Build archive.html and ko/archive.html from data/archive.json.

The page shell (head, header, footer) is taken from papers.html / ko/papers.html.
Run from anywhere:  python3 scripts/build-archive.py
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://metanomia-site.vercel.app"

TEXT = {
    "en": {
        "title": "Archive | Metanomia",
        "desc": "Key papers for understanding money, finance, and crypto, organized by topic.",
        "h1": "ARCHIVE",
        "lead": "What research was crypto built on, and what is being debated now? Key papers for understanding money, finance, and crypto, organized by topic.",
        "topics_label": "Topics",
        "all": "All papers",
        "search_ph": "Search title, author, journal",
        "search_label": "Search the archive",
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
        "search_ph": "제목, 저자, 학술지로 검색",
        "search_label": "아카이브 검색",
        "empty": "검색 결과가 없습니다.",
        "pages_label": "아카이브 페이지",
    },
}


def main_html(data, lang):
    t = TEXT[lang]
    prefix = "/ko" if lang == "ko" else ""
    names = {tp["id"]: tp[lang] for tp in data["topics"]}
    tabs = "".join(
        f'<a class="arc-tab" href="?topic={tp["id"]}" data-arc-tab="{tp["id"]}" role="tab">'
        f'<span class="arc-tab__name">{html.escape(tp[lang])}</span>'
        f'<span class="arc-tab__count">{sum(1 for p in data["papers"] if p["topic"] == tp["id"])}</span></a>'
        for tp in data["topics"]
    )
    rows = []
    for p in data["papers"]:
        rows.append(
            f'          <article class="arc-item" data-topic="{p["topic"]}">\n'
            f'            <span class="arc-item__year">{p["year"]}</span>\n'
            f'            <div class="arc-item__body">\n'
            f'              <span class="arc-item__topic">{html.escape(names[p["topic"]])}</span>\n'
            f'              <h3 class="arc-item__title"><a href="{html.escape(p["url"])}" target="_blank" rel="noopener">{html.escape(p["title"])}</a></h3>\n'
            f'              <p class="arc-item__desc">{html.escape(p[lang])}</p>\n'
            f'              <p class="arc-item__cite">{p["cite"]}</p>\n'
            f'            </div>\n'
            f'          </article>'
        )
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
        '      <div class="arc-tabs">\n'
        f'        <div class="container"><nav class="arc-tabs__row" role="tablist" aria-label="{t["topics_label"]}">{tabs}</nav></div>\n'
        '      </div>\n'
        '      <div class="container">\n'
        '        <div class="arc-head">\n'
        f'          <h2 class="arc-head__title" data-arc-heading>{t["all"]}</h2>\n'
        '          <label class="arc-search">\n'
        '            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>\n'
        f'            <input type="search" data-arc-search placeholder="{t["search_ph"]}" aria-label="{t["search_label"]}" autocomplete="off" />\n'
        '          </label>\n'
        '        </div>\n'
        '        <div class="arc-list" data-arc-list>\n' + "\n".join(rows) + "\n"
        '        </div>\n'
        f'        <p class="arc-empty" data-arc-empty hidden>{t["empty"]}</p>\n'
        f'        <nav class="crypto-news-list-pagination" data-arc-pagination aria-label="{t["pages_label"]}" hidden></nav>\n'
        '      </div>\n'
        '    </section>\n'
        "  </main>"
    )


def build(lang):
    data = json.loads((ROOT / "data/archive.json").read_text(encoding="utf-8"))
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
    page = re.sub(r"<main id=\"main-content\">.*?</main>", lambda m: main_html(data, lang), page, flags=re.S)
    page = page.replace('  <script src="/js/papers-filter.js" defer></script>\n', '  <script src="/js/archive.js?v=20261202" defer></script>\n')
    page = re.sub(r'(<a class="nav__(?:link|drawer-link)" href="(?:/ko)?/archive")>(Archive|아카이브)<', r'\1 aria-current="page">\2<', page)
    page = re.sub(r"/style\.css\?v=[0-9a-z-]+", "/style.css?v=20261202-archive", page)
    out.write_text(page, encoding="utf-8")
    print("wrote", out.relative_to(ROOT), len(data["papers"]), "papers")


if __name__ == "__main__":
    build("en")
    build("ko")
