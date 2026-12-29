import html
import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
NEW_PROFILE_SLUGS = {
    "choi-deok-hyun",
    "dk-kwon",
    "do-gyun-kim",
    "june-ho-cho",
    "junseok-kwon",
    "lee-jong-beom",
    "simin-kim",
    "sunwoo-hoon",
}
PHONE_PATTERN = re.compile(
    r'(?:href=["\']tel:|(?:\+?82[- .]?)?01[016789][- .]?\d{3,4}[- .]?\d{4})',
    re.IGNORECASE,
)


class MemberProfileTests(unittest.TestCase):
    def test_english_report_titles_agree_on_cards_profiles_and_detail(self):
        def plain(markup):
            return " ".join(html.unescape(re.sub(r"<[^>]+>", "", markup)).split())

        titles = {}
        for page in (ROOT / "articles").glob("*.html"):
            heading = re.search(r'<h1\b[^>]*class="article__title"[^>]*>(.*?)</h1>',
                                page.read_text(encoding="utf-8"), re.S)
            if heading:
                titles[page.stem] = plain(heading.group(1))
        self.assertTrue(titles)
        for page in [ROOT / "publications.html", *(ROOT / "people").glob("*.html")]:
            listed = set()
            for slug, body in re.findall(
                r'<a class="(?:cat-card|profile__item)"[^>]*href="/articles/([^"]+)"[^>]*>(.*?)</a>',
                page.read_text(encoding="utf-8"), re.S
            ):
                label = re.search(r'<(h2|span) class="(?:cat-card__title|profile__item-title)">(.*?)</\1>',
                                  body, re.S)
                self.assertIsNotNone(label, (page, slug))
                self.assertIn(slug, titles, page)
                self.assertEqual(plain(label.group(2)), titles[slug], (page, slug))
                listed.add(slug)
            if page.name == "publications.html":
                self.assertEqual(listed, set(titles))

    def test_report_links_never_appear_with_a_no_reports_notice(self):
        for folder in (ROOT / "people", ROOT / "ko" / "people"):
            for page in folder.glob("*.html"):
                html = page.read_text(encoding="utf-8")
                if re.search(r'class="profile__item" href="/(?:ko/)?articles/', html):
                    self.assertNotIn('class="profile__empty"', html, page)

    def test_coauthors_link_to_the_report_in_their_language(self):
        for prefix, heading in (("ko/", "함께 쓴 보고서"), ("", "Co-authored reports")):
            for slug in ("daehan-seok", "minguk-seok"):
                page = ROOT / prefix / "people" / f"{slug}.html"
                html = page.read_text(encoding="utf-8")
                self.assertIn(f'<h2 class="profile__h">{heading}</h2>', html, page)
                link = f'href="/{prefix}articles/commuting-into-online-games"'
                self.assertEqual(html.count(link), 1, page)

    def test_new_profiles_exist_in_both_languages(self):
        for slug in NEW_PROFILE_SLUGS:
            self.assertTrue((ROOT / "people" / f"{slug}.html").is_file(), slug)
            self.assertTrue((ROOT / "ko" / "people" / f"{slug}.html").is_file(), slug)

    def test_every_member_card_links_to_a_profile(self):
        for page, prefix in ((ROOT / "members.html", "/people/"), (ROOT / "ko" / "members.html", "/ko/people/")):
            html = page.read_text(encoding="utf-8")
            links = re.findall(r'class="person__profile" href="([^"]+)"', html)
            cards = re.findall(r'<article class="person"[ >]', html)
            self.assertGreater(len(cards), 0, page)
            self.assertEqual(len(cards), len(links), page)
            for link in links:
                self.assertTrue(link.startswith(prefix), link)
                relative = link.removeprefix("/") + ".html"
                self.assertTrue((ROOT / relative).is_file(), link)

    def test_member_pages_do_not_publish_phone_numbers(self):
        pages = [ROOT / "members.html", ROOT / "ko" / "members.html"]
        pages.extend((ROOT / "people").glob("*.html"))
        pages.extend((ROOT / "ko" / "people").glob("*.html"))
        for page in pages:
            html = page.read_text(encoding="utf-8")
            self.assertIsNone(PHONE_PATTERN.search(html), page)

    def test_internal_roster_fields_are_not_labeled_on_profiles(self):
        pages = list((ROOT / "people").glob("*.html")) + list((ROOT / "ko" / "people").glob("*.html"))
        for page in pages:
            html = page.read_text(encoding="utf-8")
            self.assertNotIn("모빅 주소", html, page)
            self.assertNotIn("Mobick address", html, page)


if __name__ == "__main__":
    unittest.main()
