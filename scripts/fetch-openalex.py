#!/usr/bin/env python3
"""Fetch every crypto paper from OpenAlex into data/openalex/works-YYYY.jsonl.

Scope: journal articles (type:article) published 2008 or later whose title or
abstract mentions bitcoin, cryptocurrency, stablecoin, or decentralized finance.
Retracted works and paratext (covers, tables of contents) are left out.

The whole set is fetched again on every run so citation counts stay current.
One file per publication year, one work per line, sorted by OpenAlex id, so
files stay well under GitHub's size limits and weekly git diffs stay small.

Needs a free OpenAlex API key in OPENALEX_API_KEY (cursor paging requires one).
Run:  OPENALEX_API_KEY=... python3 scripts/fetch-openalex.py
"""
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data/openalex"
API = "https://api.openalex.org/works"
FILTER = ",".join([
    'title_and_abstract.search:bitcoin|cryptocurrency|cryptocurrencies|stablecoin|stablecoins|"decentralized finance"',
    "type:article",
    "from_publication_date:2008-01-01",
    "is_paratext:false",
    "is_retracted:false",
])
SELECT = ",".join([
    "id", "doi", "title", "publication_year", "publication_date", "authorships",
    "primary_location", "best_oa_location", "cited_by_count", "abstract_inverted_index",
    "biblio", "language",
])
MAX_AUTHORS = 12


def get(params):
    url = API + "?" + urllib.parse.urlencode(params)
    key = os.environ.get("OPENALEX_API_KEY")
    for attempt in range(5):
        try:
            headers = {"User-Agent": "metanomia-archive/1.0"}
            if key:
                headers["Authorization"] = f"Bearer {key}"
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                raise SystemExit(f"OpenAlex refused the request ({e.code}): {e.read().decode()[:300]}")
            wait = 2 ** attempt * 3
            print(f"  retry in {wait}s ({e})", file=sys.stderr)
            time.sleep(wait)
        except Exception as e:  # network hiccup: back off and retry
            wait = 2 ** attempt * 3
            print(f"  retry in {wait}s ({e})", file=sys.stderr)
            time.sleep(wait)
    raise SystemExit("OpenAlex request failed 5 times: " + url)


def clean(text):
    text = re.sub(r"<[^>]+>", "", text or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def abstract(inv):
    if not inv:
        return ""
    words = {}
    for word, positions in inv.items():
        for p in positions:
            words[p] = word
    return clean(" ".join(words[i] for i in sorted(words)))


def record(w):
    loc = w.get("primary_location") or {}
    src = loc.get("source") or {}
    oa = w.get("best_oa_location") or {}
    authors = [a["author"]["display_name"] for a in w.get("authorships") or [] if a.get("author")]
    b = w.get("biblio") or {}
    return {
        "id": w["id"].rsplit("/", 1)[-1],
        "title": clean(w.get("title")),
        "authors": authors[:MAX_AUTHORS],
        "n_authors": len(authors),
        "year": w.get("publication_year"),
        "date": w.get("publication_date"),
        "venue": clean(src.get("display_name")),
        "volume": b.get("volume"),
        "issue": b.get("issue"),
        "pages": "–".join(p for p in (b.get("first_page"), b.get("last_page")) if p) or None,
        "doi": (w.get("doi") or "").replace("https://doi.org/", "") or None,
        "url": w.get("doi") or loc.get("landing_page_url"),
        "oa_url": oa.get("pdf_url") or oa.get("landing_page_url"),
        "cites": w.get("cited_by_count", 0),
        "lang": w.get("language"),
        "abstract": abstract(w.get("abstract_inverted_index")),
    }


def main():
    params = {"filter": FILTER, "select": SELECT, "per_page": 200, "cursor": "*"}
    works, total = {}, None
    while params["cursor"]:
        data = get(params)
        total = data["meta"]["count"]
        for w in data["results"]:
            if w.get("title"):
                r = record(w)
                works[r["id"]] = r
        params["cursor"] = data["meta"].get("next_cursor")
        print(f"  {len(works)}/{total}", file=sys.stderr, end="\r")
        if not data["results"]:
            break
    if total and len(works) < total * 0.95:
        raise SystemExit(f"Only {len(works)} of {total} works fetched; keeping the old file.")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    by_year = {}
    for key in sorted(works, key=lambda k: int(k[1:])):
        by_year.setdefault(works[key]["year"], []).append(works[key])
    for old in OUT_DIR.glob("works-*.jsonl"):
        if int(old.stem.split("-")[1]) not in by_year:
            old.unlink()
    for year, rows in by_year.items():
        tmp = OUT_DIR / f"works-{year}.tmp"
        with tmp.open("w", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n")
        tmp.replace(OUT_DIR / f"works-{year}.jsonl")
    (OUT_DIR / "updated.txt").write_text(time.strftime("%Y-%m-%d") + "\n")
    print(f"\nwrote data/openalex/works-*.jsonl: {len(works)} works in {len(by_year)} files (OpenAlex count {total})")


if __name__ == "__main__":
    main()
