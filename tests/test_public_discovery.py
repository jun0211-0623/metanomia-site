"""Guard the bilingual routes a reader can reach from navigation and search."""
import json
from pathlib import Path
import re
import runpy
import unittest
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]


class PublicDiscoveryTests(unittest.TestCase):
    def test_member_landmarks(self):
        for prefix in ("", "ko/"):
            roster = (ROOT / prefix / "members.html").read_text(encoding="utf-8")
            self.assertIn('href="#main-content"', roster)
            self.assertEqual(roster.count('id="main-content"'), 1)
            main = re.search(r'<main\b([^>]*)>(.*?)</main>', roster, re.S)
            self.assertIsNotNone(main)
            self.assertIn('id="main-content"', main[1])
            self.assertIn('tabindex="-1"', main[1])
            self.assertLess(main[2].index("<h1"), main[2].index('<article class="person"'))

    def test_search_and_sitemap(self):
        live = json.loads((ROOT / "search-index.json").read_text(encoding="utf-8"))
        rebuilt = runpy.run_path(str(ROOT / "scripts/build-search-index.py"))["build"]()
        locations = [node.text for node in ET.parse(ROOT / "sitemap.xml").iterfind(".//{*}loc")]
        for base in ("/papers", "/ko/papers"):
            for path in [base] + [f"{base}/{f.stem}" for f in (ROOT / base[1:]).glob("*.html")]:
                self.assertEqual(locations.count("https://metanomia.org" + path), 1, path)
                if path != base:
                    for index in (live, rebuilt):
                        self.assertEqual(sum(r["url"] == path for r in index), 1, path)
        for index in (live, rebuilt):
            by_url = {r["url"]: r for r in index}
            profile = by_url["/people/mingu-park"]
            report = by_url["/articles/p2p-payments-and-crypto-cards"]
            self.assertEqual(report["profileName"], profile["title"])
            self.assertIn(profile["title"], report["keywords"])
            self.assertIn("Mingu Park", profile["keywords"])
