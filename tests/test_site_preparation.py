"""Catch preparation drift before publication, while the source is still untouched."""
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def run_script(root, script, *arguments):
    return subprocess.run(
        [sys.executable, "-B", "-X", "utf8", f"scripts/{script}.py", *arguments],
        cwd=root, capture_output=True, encoding="utf-8",
    )


class SitePreparationTests(unittest.TestCase):
    def test_checked_in_html_is_ready_before_regeneration(self):
        result = run_script(ROOT, "prepare-site", "--check")
        self.assertEqual(result.returncode, 0, result.stderr or result.stdout)

    def test_publication_detects_drift_without_writing_and_one_pass_fixes_it(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "scripts").mkdir()
            for script in ("audit-site.py", "prepare-site.py"):
                shutil.copyfile(ROOT / "scripts" / script, root / "scripts" / script)
            for prefix in ("", "ko/"):
                (root / prefix / "articles").mkdir(parents=True)
                (root / prefix / "index.html").write_text(
                    '<html><head><title>Home</title></head><body><main></main></body></html>',
                    encoding="utf-8",
                )
            run_script(root, "prepare-site").check_returncode()
            (root / "portrait.webp").touch()
            paths = ["articles/new.html", "ko/articles/new.html", "store-test.html"]
            for relative in paths:
                body = '<h1>Payment test</h1>' if relative == "store-test.html" else (
                    '<h1 class="article__title">Report</h1>'
                    '<div class="rb-author"><img src="/portrait.webp" alt="" width="49" height="49" '
                    'decoding="async" class="rb-portrait"></div>'
                )
                (root / relative).write_text(
                    '<html><head><meta charset="UTF-8" /><title>Test</title>'
                    '<link rel="canonical" href="https://metanomia.org/test"></head>'
                    f'<body><main>{body}</main></body></html>', encoding="utf-8",
                )

            def snapshot():
                return {p: p.read_bytes() for p in root.rglob("*.html")}

            original = snapshot()
            for result in (run_script(root, "prepare-site", "--check"), run_script(root, "audit-site")):
                self.assertEqual(result.returncode, 1, result.stderr)
                for relative in paths:
                    self.assertIn(relative, result.stdout)
                self.assertEqual(original, snapshot())

            run_script(root, "prepare-site").check_returncode()
            fixed = snapshot()
            for relative in paths[:2]:
                report = fixed[root / relative].decode()
                self.assertIn('class="rb-portrait" loading="lazy" decoding="async"', report)
                self.assertEqual(report.count('type="application/ld+json"'), 1)
            self.assertIn(b'name="description"', fixed[root / "store-test.html"])
            for result in (run_script(root, "audit-site"), run_script(root, "prepare-site", "--check"),
                           run_script(root, "prepare-site")):
                self.assertEqual(result.returncode, 0, result.stderr or result.stdout)
            self.assertEqual(fixed, snapshot())
