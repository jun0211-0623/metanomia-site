#!/usr/bin/env python3
"""Rebuild search-index.json from the pages themselves.

Run from the repository root:  python3 scripts/build-search-index.py
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Pages that get a plain "Page" entry, in the order they should appear.
PAGES = [
    'about.html', 'publications.html', 'members.html',
    'crypto-news.html', 'archive.html', 'contact.html', 'privacy.html', 'terms.html',
]

TYPES = {
    'report': ('Report', '보고서'),
    'paper': ('Paper', '논문'),
    'people': ('People', '사람'),
    'page': ('Page', '페이지'),
    'series': ('Series', '시리즈'),
}


def read(path):
    with open(os.path.join(ROOT, path), encoding='utf-8') as f:
        return f.read()


def clean(text):
    text = re.sub(r'<[^>]+>', '', text)
    text = text.replace('&ensp;', ' ').replace('&emsp;', ' ').replace('&nbsp;', ' ')
    text = text.replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
    text = text.replace('&quot;', '"').replace('&#39;', "'")
    return ' '.join(text.split())


def grab(html, pattern):
    match = re.search(pattern, html, re.S)
    return clean(match.group(1)) if match else ''


def description(html):
    return grab(html, r'<meta name="description" content="([^"]*)"')


def ko_path(path):
    return 'ko/' + path


def to_url(path):
    """Repo-relative html file -> served, extensionless URL."""
    return '/' + path[:-5] if path.endswith('.html') else '/' + path


def to_file(url):
    """Served URL -> repo-relative html file."""
    return url.lstrip('/') + '.html'


def entry(kind, lang, title, sub, meta, path):
    return {
        'lang': lang,
        'type': TYPES[kind][0 if lang == 'en' else 1],
        'title': title,
        'sub': sub,
        'meta': meta,
        'url': to_url(path),
    }


# Search aliases are supplementary. Article titles, authors, descriptions and
# introductions are read from the current publication, never from related cards.
REPORT_TOPICS = {
    'bitcoin-quantum-computing': '양자컴퓨팅 양자컴퓨터 quantum computing',
    'can-superintelligence-flatten-the-energy-slope': '양자컴퓨팅 양자컴퓨터 quantum computing 초지능 superintelligence',
    'what-decentralization-depends-on': '탈중앙화 코어위브 GPU CoreWeave decentralization',
    'p2p-payments-and-crypto-cards': '크립토 카드 과세 P2P crypto cards taxation',
    'bitcoin-self-custody-guide': '자기보관 셀프 커스터디 self-custody wallet',
    'crypto-prediction-markets': '예측시장 prediction markets',
    'legibility-exit-and-staying': '디파이 거버넌스 DeFi governance',
    'how-resistance-money-is-chosen': '저항의 화폐 resistance money',
    'where-is-ethereum-going': '이더리움 월드컴퓨터 Ethereum',
    'traceable-money': '블록체인 분석 blockchain analytics',
    'age-of-machine-payments': '기계 경제 x402 machine payments',
    'tokenizing-gangnam-apartments': '부동산 토큰화 real estate tokenization',
    'tokenization-attention-economy': '토큰화 관심경제 tokenization attention economy',
    'commuting-into-online-games': '메타버스 게임 metaverse games',
}


def paper_entries():
    for lang, path in (('ko', 'ko/papers.html'), ('en', 'papers.html')):
        for tag, body in re.findall(r'<article\b([^>]+)>(.*?)</article>', read(path), re.S):
            attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', tag))
            if attrs.get('data-paper-type') == 'conference':
                detail = grab(body, r'<a\b[^>]*\bhref="(/(?:ko/)?papers/[^"]+)"')
                title = grab(body, r'class="pickTitle">(.*?)</span>')
                subtitle = grab(body, r'class="sub">(.*?)</span>')
                author = grab(body, r'class="by">(.*?)</span>')
                # The event date is displayed in <time>; data-published may differ.
                date = grab(body, r'<time\b[^>]*datetime="([^"]+)"')
                prefix = '/ko/papers/' if lang == 'ko' else '/papers/'
                if not (title and author and date and detail.startswith(prefix)
                        and os.path.isfile(os.path.join(ROOT, to_file(detail)))):
                    raise ValueError(f'Incomplete conference entry in {path}: {attrs.get("id")}')
                kind = '학술대회 발표' if lang == 'ko' else 'Conference paper'
                paper = entry('paper', lang, title, subtitle, ' · '.join((author, kind, date)), to_file(detail))
                paper['published'] = date
                paper['keywords'] = grab(body, r'class="bookinfo"><strong>(.*?)</strong>')
                yield paper
                continue
            if attrs.get('data-paper-type') != 'journal':
                continue
            author = clean(attrs['data-author'])
            alias = grab(body, r'class="journal-profile-note">\((.*?)\)</span>')
            source = grab(body, r'class="journal-source">(.*?)</span>')
            date = attrs['data-published']
            paper = entry('paper', lang, clean(attrs['data-title']),
                          grab(body, r'class="journal-question">(.*?)</p>'),
                          ' · '.join((author, source, date)), path)
            paper['published'] = date
            paper['url'] += '?type=journal#' + attrs['id']
            paper['keywords'] = (('학술지 게재논문' if lang == 'ko' else 'Journal Article') + ' ' + alias).strip()
            if alias:
                paper['profileName'] = alias
            yield paper


def report_search_fields(row, article, block):
    body = re.search(r'<div class="article__body"[^>]*>(.*?)</div>', article, re.S)
    paragraphs = re.findall(r'<p\b[^>]*>(.*?)</p>', body.group(1), re.S) if body else []
    slug = row['url'].rsplit('/', 1)[-1]
    # Nested spans in a manually wrapped heading must not join adjacent words.
    row['title'] = grab(article, r'<h1[^>]*aria-label="([^"]+)"') or row['title']
    row['intro'] = ' '.join(filter(None, [
        grab(block, r'data-excerpt="([^"]*)"'), description(article),
        *(clean(p) for p in paragraphs),
    ]))
    row['keywords'] = ' '.join(filter(None, [
        grab(block, r'class="cat-card__tag"[^>]*>(.*?)</'),
        grab(block, r'data-keywords="([^"]*)"'),
        grab(article, r'<meta name="keywords" content="([^"]*)"'),
        REPORT_TOPICS.get(slug, ''),
    ]))
    row['published'] = grab(block, r'data-published="([^"]+)"') or grab(block, r'data-date="([^"]+)"')
    return row


def report_catalog(path):
    """Authors and date for each report, taken from the publications catalog."""
    html = read(path)
    out = {}
    for card in re.finditer(r'<a class="cat-card"(.*?)</a>\s*(?=<a class="cat-card"|</div>)', html, re.S):
        block = card.group(0)
        href = re.search(r'href="([^"]+)"', block)
        if not href:
            continue
        authors = grab(block, r'class="cat-card__authors"[^>]*>(.*?)</')
        date = grab(block, r'class="cat-card__date"[^>]*>(.*?)</')
        out[href.group(1)] = (authors.replace(' · ', ', '), date, block)
    return out


def build():
    index = []
    catalog = {'en': report_catalog('publications.html'), 'ko': report_catalog('ko/publications.html')}
    by_profile = {}

    # Reports, newest first, mirroring the catalog order.
    for lang, source in (('en', 'publications.html'), ('ko', 'ko/publications.html')):
        for href, (authors, date, block) in catalog[lang].items():
            report = to_file(href)
            html = read(report)
            row = report_search_fields(entry(
                'report', lang,
                grab(html, r'class="article__title[^"]*"[^>]*>(.*?)</h1>') or grab(html, r'<h1[^>]*>(.*?)</h1>'),
                grab(html, r'class="article__sub"[^>]*>(.*?)</p>'),
                ' · '.join(part for part in (authors, date) if part),
                report,
            ), html, block)
            index.append(row)
            # Bind a solo byline to its linked author, never the corresponding author.
            profile = grab(html, r'class="article__author-name">\s*<a\b[^>]*href="([^"]+)"[^>]*>[^<]+</a>\s*</div>')
            if profile and authors and ',' not in authors:
                by_profile.setdefault(profile, []).append((authors, row))

    index.extend(paper_entries())

    # Member profiles, alphabetical by file name.
    for name in sorted(os.listdir(os.path.join(ROOT, 'people'))):
        if not name.endswith('.html') or name.endswith('.ko.html'):
            continue
        path = 'people/' + name
        for lang, target in (('en', path), ('ko', ko_path(path))):
            html = read(target)
            org = 'Metanomia' if lang == 'en' else '메타노미아'
            role = grab(html, r'class="profile__role"[^>]*>(.*?)</p>')
            person = entry(
                'people', lang,
                grab(html, r'class="profile__name"[^>]*>(.*?)</h1>'),
                '',
                ' · '.join(part for part in (role, org) if part),
                target,
            )
            aliases = set()
            for byline, report in by_profile.get(person['url'], []):
                if person['title'] and byline != person['title']:
                    aliases.add(byline)
                    report['profileName'] = person['title']
                    if person['title'] not in report['keywords']:
                        report['keywords'] = (report['keywords'] + ' ' + person['title']).strip()
            if aliases:
                person['keywords'] = ' '.join(sorted(aliases))
            index.append(person)

    # Standalone pages.
    for path in PAGES:
        for lang, target in (('en', path), ('ko', ko_path(path))):
            html = read(target)
            index.append(entry(
                'page', lang,
                grab(html, r'<h1[^>]*>(.*?)</h1>') or grab(html, r'<title>(.*?)</title>').split('|')[0].strip(),
                description(html),
                '',
                target,
            ))

    # Report series.
    for name in sorted(os.listdir(os.path.join(ROOT, 'series'))):
        if not name.endswith('.html') or name.endswith('.ko.html'):
            continue
        path = 'series/' + name
        for lang, target in (('en', path), ('ko', ko_path(path))):
            html = read(target)
            index.append(entry(
                'series', lang,
                grab(html, r'<h1[^>]*class="cat-title[^"]*"[^>]*>(.*?)</h1>'),
                description(html),
                '',
                target,
            ))

    index.sort(key=lambda item: (item['lang'] != 'en', item['type'], item['title']))
    return index


if __name__ == '__main__':
    data = build()
    with open(os.path.join(ROOT, 'search-index.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print(f'search-index.json: {len(data)} entries '
          f"({sum(1 for i in data if i['lang'] == 'en')} en / {sum(1 for i in data if i['lang'] == 'ko')} ko)")
