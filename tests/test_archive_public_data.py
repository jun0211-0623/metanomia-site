import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
COLLECTOR_SPEC = importlib.util.spec_from_file_location(
    "archive_collector", ROOT / "scripts" / "fetch-openalex.py"
)
COLLECTOR = importlib.util.module_from_spec(COLLECTOR_SPEC)
COLLECTOR_SPEC.loader.exec_module(COLLECTOR)


class ArchivePublicDataTests(unittest.TestCase):
    def test_committed_openalex_rows_exclude_abstract_fields(self):
        paths = sorted((ROOT / "data" / "openalex").glob("works-*.jsonl"))
        self.assertTrue(paths)
        for path in paths:
            with path.open(encoding="utf-8") as handle:
                for line in handle:
                    if line.strip():
                        record = json.loads(line)
                        self.assertNotIn("abstract", record, record.get("id"))
                        self.assertNotIn("abstract_inverted_index", record, record.get("id"))

    def test_refresh_uses_abstract_for_classification_without_publishing_it(self):
        abstract_marker = "privateabstractmarker"
        work = {
            "id": "https://openalex.org/W123",
            "title": "A Study of Liquidity",
            "publication_year": 2026,
            "abstract_inverted_index": {"stablecoin": [0], abstract_marker: [1]},
            "language": "en",
            "keywords": [{"display_name": "Liquidity"}, {"display_name": "Liquidity"}],
            "topics": [{"display_name": "Monetary Policy"}],
        }
        response = {"results": [work], "meta": {"count": 1, "next_cursor": None}}
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            with (
                patch.object(COLLECTOR, "OUT_DIR", output),
                patch.object(COLLECTOR, "get", return_value=response),
                patch.object(COLLECTOR, "excluded_ids", return_value=set()),
            ):
                COLLECTOR.main()
            payload = (output / "works-2026.jsonl").read_text(encoding="utf-8")

        self.assertNotIn(abstract_marker, payload)
        record = json.loads(payload)
        self.assertNotIn("abstract", record)
        self.assertNotIn("abstract_inverted_index", record)
        self.assertEqual(record["tab"], "monetary")
        self.assertEqual(record["lang"], "en")
        self.assertEqual(record["keywords"], ["Liquidity"])
        self.assertEqual(record["topics"], ["Monetary Policy"])


if __name__ == "__main__":
    unittest.main()
