#!/usr/bin/env python3
"""Fetch every crypto paper from OpenAlex into data/openalex/works-YYYY.jsonl.

Scope: journal articles (type:article) published 2008 or later whose title or
abstract mentions bitcoin, cryptocurrency, stablecoin, or decentralized finance.
Retracted works and paratext (covers, tables of contents) are left out, and so
are works whose title and abstract contain no crypto term (see RELEVANT),
Zenodo uploads, and the ids listed in data/openalex/exclude.txt.

The whole set is fetched again on every run so citation counts stay current.
One file per publication year, one work per line, sorted by OpenAlex id, so
files stay well under GitHub's size limits and weekly git diffs stay small.
Abstracts are used in memory to check relevance and topic assignment. The
published records contain bibliographic data and OpenAlex subject metadata.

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
    "biblio", "language", "primary_topic", "keywords", "topics",
])
MAX_AUTHORS = 12

# OpenAlex's search also matches works whose visible title and abstract say
# nothing about crypto (poetry, medicine, local-government finance). Keep a work
# only if its title or abstract contains one of these terms, in any language.
RELEVANT = re.compile("|".join([
    r"bitcoin", r"bitcóin", r"\bbtc\b", r"crypto", r"krypto", r"kripto", r"cripto",
    r"stable ?coin", r"decentrali[sz]ed financ", r"\bdefi\b", r"blockchain", r"block chain",
    r"ethereum", r"distributed ledger", r"digital currenc", r"virtual currenc", r"\bcbdcs?\b",
    r"non-fungible", r"\bnfts?\b", r"\btoken", r"initial coin offering", r"\bicos?\b", r"altcoin",
    r"proof[- ]of[- ](?:work|stake)", r"smart contract", r"nakamoto", r"satoshi", r"lightning network",
    r"monero", r"tether", r"binance", r"coinbase", r"web3", r"silk road", r"darknet market", r"virtuelle? währung", r"digitale? währung",
    r"monnaie virtuelle", r"finanças descentralizadas", r"finanzas descentralizadas", r"finance décentralisée",
    r"биткоин", r"биткойн", r"біткоїн", r"криптовал", r"блокчейн",
    r"비트코인", r"암호화폐", r"가상화폐", r"가상자산", r"암호자산", r"스테이블", r"블록체인", r"디파이",
    r"比特币", r"比特幣", r"加密", r"区块链", r"區塊鏈", r"虚拟货币", r"虛擬貨幣", r"数字货币", r"數位貨幣",
    r"稳定币", r"穩定幣", r"ビットコイン", r"暗号資産", r"暗号通貨", r"仮想通貨", r"ブロックチェーン",
    r"tiền mã hóa", r"tiền ảo", r"tiền điện tử",
    r"بيتكوين", r"بتکوین", r"البتكوين", r"البتکوين", r"مشفرة", r"العملات الافتراضية", r"العملات الرقمية",
    r"رمزارز", r"ارز دیجیتال", r"بلاکچین", r"بلوكتشين",
]), re.I)


# Archive tab for each work, from OpenAlex's primary topic (or its subfield when the
# topic is not listed). Ids match the topics in data/archive.json. Works that mention
# stablecoins, DeFi or CBDCs go to "monetary" whatever their OpenAlex topic.
TAB_BY_TOPIC = {
'markets':['Stock Market Forecasting Methods','Financial Risk and Volatility Modeling','Financial Markets and Investment Strategies','Market Dynamics and Volatility','Complex Systems and Time Series Analysis','Risk and Portfolio Optimization','Sentiment Analysis and Opinion Mining','Stochastic processes and financial applications','Sustainable Finance and Green Bonds','COVID-19 Pandemic Impacts','Complex Network Analysis Techniques'],
'protocol':['Blockchain Technology Applications and Security','Cryptography and Data Security','Advanced Malware Detection Techniques','Information and Cyber Security','Network Security and Intrusion Detection','Cryptographic Implementations and Security','Distributed systems and fault tolerance','Privacy-Preserving Technologies in Data','Internet Traffic Analysis and Secure E-voting','User Authentication and Security Systems','Cryptography and Residue Arithmetic','Spam and Phishing Detection','Smart Grid Energy Management','Advanced Graph Neural Networks','Anomaly Detection Techniques and Applications'],
'economics':['FinTech, Crowdfunding, Digital Finance','Technology Adoption and User Behaviour','Financial Literacy and Behavior','Economic theories and models','Economic Theory and Institutions','Decision-Making and Behavioral Economics','Political Economy and Marxism','Energy, Environment, Economic Growth','Digital Economy and Transformation','Accounting Theory and Financial Reporting','Green IT and Sustainability','Financial Literacy, Pension, Retirement Analysis','Gambling Behavior and Treatments'],
'monetary':['Monetary Policy and Economic Impact','Islamic Finance and Banking Studies','Banking stability, regulation, efficiency','Global Financial Crisis and Policies','Digital Transformation in Financial Services'],
'law':['Digital Transformation in Law','Cybercrime and Law Enforcement Studies','Crime, Illicit Activities, and Governance','Taxation and Legal Issues','Indonesian Legal and Regulatory Studies','Terrorism, Counterterrorism, and Political Violence','Taxation and Compliance Studies','Digital and Cyber Forensics','Digitalization, Law, and Regulation','Family and Matrimonial Law','Criminal Law and Policy','Ukrainian Legal and Forensic Studies','Education, Law, and Society','Securities Regulation and Market Practices','Corporate Insolvency and Governance','Economic Sanctions and International Relations','Conflict of Laws and Jurisdiction','Legal principles and applications','Cybersecurity and Cyber Warfare Studies'],
}
TAB_BY_SUBFIELD = {'Finance':'markets','Statistical and Nonlinear Physics':'markets','Statistics and Probability':'markets',
'Information Systems':'protocol','Computer Networks and Communications':'protocol','Software':'protocol','Hardware and Architecture':'protocol','Artificial Intelligence':'protocol','Electrical and Electronic Engineering':'protocol','Computer Science Applications':'protocol','Signal Processing':'protocol','Computational Theory and Mathematics':'protocol',
'Economics and Econometrics':'economics','General Economics, Econometrics and Finance':'economics','Accounting':'economics','Management Science and Operations Research':'economics','Management Information Systems':'economics','Information Systems and Management':'economics','Marketing':'economics','Strategy and Management':'economics','Management of Technology and Innovation':'economics','General Decision Sciences':'economics',
'Law':'law','Sociology and Political Science':'law','Political Science and International Relations':'law'}
MONETARY_TERMS = re.compile(r'stable ?coin|\bdefi\b|decentrali[sz]ed financ|\bcbdcs?\b|central bank digital|automated market maker|uniswap|lending protocol',re.I)
TOPIC_TAB = {t: k for k, v in TAB_BY_TOPIC.items() for t in v}


def tab(r, abstract_text):
    if MONETARY_TERMS.search(r["title"] + " " + abstract_text):
        return "monetary"
    return TOPIC_TAB.get(r["oa_topic"]) or TAB_BY_SUBFIELD.get(r["oa_subfield"])


EXCLUDE_FILE = ROOT / "data/openalex/exclude.txt"


def excluded_ids():
    ids = set()
    for line in EXCLUDE_FILE.read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].strip()
        if line:
            ids.add(line)
    return ids


def is_zenodo(r):
    # Zenodo is an open upload repository, not a reviewed venue. Journal articles that
    # merely host a copy there keep their journal as venue and are not affected.
    zenodo_link = (r["doi"] or "").lower().startswith("10.5281/zenodo") or "zenodo.org" in (r["url"] or "")
    return r["venue"].startswith("Zenodo") or (not r["venue"] and zenodo_link)


def keep(r, abstract_text, exclude):
    return r["id"] not in exclude and not is_zenodo(r) and bool(RELEVANT.search(r["title"] + " " + abstract_text))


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


def subject_names(entries):
    return list(dict.fromkeys(
        name for entry in entries or [] if (name := clean(entry.get("display_name")))
    ))[:5]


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
        "oa_topic": ((w.get("primary_topic") or {}).get("display_name")),
        "oa_subfield": (((w.get("primary_topic") or {}).get("subfield") or {}).get("display_name")),
        "keywords": subject_names(w.get("keywords")),
        "topics": subject_names(w.get("topics")),
    }


def main():
    params = {"filter": FILTER, "select": SELECT, "per_page": 200, "cursor": "*"}
    works, total, skipped = {}, None, 0
    exclude = excluded_ids()
    while params["cursor"]:
        data = get(params)
        total = data["meta"]["count"]
        for w in data["results"]:
            if w.get("title"):
                r = record(w)
                abstract_text = abstract(w.get("abstract_inverted_index"))
                if keep(r, abstract_text, exclude):
                    r["tab"] = tab(r, abstract_text)
                    works[r["id"]] = r
                else:
                    skipped += 1
        params["cursor"] = data["meta"].get("next_cursor")
        print(f"  {len(works)}/{total}", file=sys.stderr, end="\r")
        if not data["results"]:
            break
    if total and len(works) + skipped < total * 0.95:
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
    print(f"\nwrote data/openalex/works-*.jsonl: {len(works)} works in {len(by_year)} files, {skipped} left out (no crypto terms, Zenodo, or exclude.txt) (OpenAlex count {total})")


if __name__ == "__main__":
    main()
