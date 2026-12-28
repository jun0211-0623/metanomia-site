"""Offline checks for the two files produced by update-archive.yml."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
import re
import runpy
import shutil
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
generate = runpy.run_path(str(ROOT / "scripts/build-archive.py"))["generate"]


class ArchiveBuildTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.templates = self.root / "scripts/archive-templates"
        shutil.copytree(ROOT / "scripts/archive-templates", self.templates)
        # No papers page. Its presence or markup must never affect the archive.
        (self.root / "ko").mkdir()
        self.outputs = [self.root / "archive.html", self.root / "ko/archive.html"]
        for output in self.outputs:
            output.write_text("previous version", encoding="utf-8")
        (self.root / "js").mkdir()
        shutil.copyfile(ROOT / "js/archive-synonyms.json", self.root / "js/archive-synonyms.json")
        self.directory = self.root / "data/openalex"
        self.directory.mkdir(parents=True)
        self.paper = {
            "year": "2008", "title": "Original: paper", "url": "https://example.org/paper",
            "topic": "foundations", "cite": "Author, <i>Title</i>",
            "why": {"ko": "선정 이유", "en": "Test rationale <sample>"},
            "ko": "문헌 해설", "en": "Notes with a literal </script><b>text</b>",
        }
        archive = {"papers": [self.paper], "topics": [{"id": "foundations", "ko": "기원", "en": "Origins"}]}
        (self.root / "data/archive.json").write_text(json.dumps(archive), encoding="utf-8")
        (self.directory / "updated.txt").write_text("2026-12-28\n", encoding="utf-8")
        (self.directory / "topic-overrides.json").write_text('{"W1":"protocol"}', encoding="utf-8")
        (self.directory / "exclude.txt").write_text("W2 # removed\n", encoding="utf-8")
        self.work = {"id": "W1", "title": "Other", "url": "https://example.org/one",
                     "tab": "markets", "year": 2026, "lang": "ko"}
        self.works = self.directory / "works-2026.jsonl"
        self.works.write_text("\n".join(json.dumps(record) for record in (
            self.work,
            dict(self.work, id="W2", url="https://example.org/two"),
            dict(self.work, id="W3", title="ORIGINAL paper", url="https://example.org/three"),
            dict(self.work, id="W4", title="Duplicate URL"),
        )), encoding="utf-8")

    def build(self):
        with redirect_stdout(io.StringIO()):
            generate(self.root)
        return [output.read_text(encoding="utf-8") for output in self.outputs]

    def load_config(self, page):
        match = re.search(r'<script type="application/json" id="arc-config">(.*?)</script>', page, re.S)
        self.assertIsNotNone(match)
        self.assertLess(page.index("</main>"), match.start())
        self.assertNotIn("<", match[1])
        return json.loads(match[1])

    def test_missing_translation_preserves_existing_pages(self):
        self.paper["why"]["en"] = "  "
        (self.root / "data/archive.json").write_text(json.dumps({"papers": [self.paper]}), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "Missing en reading text"):
            self.build()
        for page in self.outputs:
            self.assertEqual(page.read_text(encoding="utf-8"), "previous version")

    def test_independent_bilingual_build_and_refresh(self):
        pages = self.build()
        self.assertEqual(pages, self.build())
        for page, lang in zip(pages, ("en", "ko")):
            self.assertIn(f'<html lang="{lang}">', page)
            self.assertIn('<main id="main-content" class="arc-b"', page)
            self.assertIn('href="https://example.org/paper"', page)
            self.assertEqual(page.count('src="/js/archive.js?'), 1)
            self.assertEqual(page.count('src="/js/search.js'), 1)
            self.assertNotIn("/js/papers-", page)
            self.assertNotIn("</script><b>", page)
            why = "선정 이유" if lang == "ko" else "Test rationale &lt;sample&gt;"
            self.assertIn(f"</h4><p>{why}</p>", page)
            self.assertIn("<h4>문헌 해설</h4>" if lang == "ko" else "<h4>Reading note</h4>", page)
            config = self.load_config(page)
            self.assertEqual(config["papers"], [self.paper])
            self.assertEqual((config["total"], config["curated"], config["indexed"]), (2, 1, 1))
            self.assertEqual(config["topicCounts"], {"protocol": 1})
        # The next weekly fetch changes counts, date, years and languages together.
        new = dict(self.work, id="W5", url="https://example.org/five", year=2027, lang=None, tab=None)
        (self.directory / "works-2027.jsonl").write_text(json.dumps(new), encoding="utf-8")
        (self.directory / "updated.txt").write_text("2027-01-04\n", encoding="utf-8")
        for page in self.build():
            config = self.load_config(page)
            self.assertEqual(config["total"], 3)
            self.assertEqual(config["indexed"], 2)
            self.assertEqual(config["updated"], "2027-01-04")
            self.assertEqual(config["topicCounts"], {"protocol": 1, "other": 1})
            self.assertEqual(config["years"], [2027, 2026, 2008])
            self.assertEqual(config["languages"], ["en", "ko", "xx"])

    def assert_unchanged(self):
        for output in self.outputs:
            self.assertEqual(output.read_text(encoding="utf-8"), "previous version")

    def test_broken_second_template_prevents_both_writes(self):
        template = self.templates / "ko.html.in"
        html = template.read_text(encoding="utf-8")
        for marker in ("<!-- ARCHIVE_MAIN -->", "<!-- ARCHIVE_CONFIG -->", 'src="/js/archive.js?'):
            with self.subTest(marker=marker):
                template.write_text(html.replace(marker, ""), encoding="utf-8")
                with self.assertRaises(ValueError):
                    self.build()
                self.assert_unchanged()

    def test_empty_index_prevents_both_writes(self):
        self.works.write_text("", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "OpenAlex index is empty"):
            self.build()
        self.assert_unchanged()


if __name__ == "__main__":
    unittest.main()
