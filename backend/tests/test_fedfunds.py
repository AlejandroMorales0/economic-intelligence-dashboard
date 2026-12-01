import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

from economic_dashboard.api import dispatch
from economic_dashboard.catalog import metadata
from economic_dashboard.cli import main
from economic_dashboard.fred import FredClient, IngestionError
from economic_dashboard.ingestion import ingest_series, normalize
from test_ingestion import page, response, row


class FedFundsTests(unittest.TestCase):
    def test_metadata_is_monthly_percent_and_not_seasonally_adjusted(self):
        contract = metadata("FEDFUNDS")
        self.assertEqual(contract["title"], "Federal Funds Effective Rate")
        self.assertEqual(contract["units"], "Percent")
        self.assertEqual(contract["frequency"], "Monthly")
        self.assertEqual(contract["seasonal_adjustment"], "Not Seasonally Adjusted")
        # Existing snapshots continue to use their original adjustment metadata.
        self.assertEqual(metadata("UNRATE")["seasonal_adjustment"], "Seasonally Adjusted")
        self.assertEqual(metadata("CPIAUCSL")["seasonal_adjustment"], "Seasonally Adjusted")

    def test_http_ingestion_archive_snapshot_and_filtered_api(self):
        rows = [row("2024-01-01", "5.33"), row("2024-02-01", "."), row("2024-03-01", "0.00")]
        opener = Mock(return_value=response(page(rows)))
        client = FredClient("test-secret", opener=opener)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            result = ingest_series(client, root, "FEDFUNDS", "2024-01-01", "2024-03-01")
            query = parse_qs(urlparse(opener.call_args.args[0]).query)
            self.assertEqual(query["series_id"], ["FEDFUNDS"])
            self.assertEqual(query["observation_start"], ["2024-01-01"])
            self.assertEqual(query["observation_end"], ["2024-03-01"])
            self.assertEqual(query["units"], ["lin"])
            self.assertNotIn("frequency", query)
            raw = json.loads(Path(result["raw_path"]).read_text())
            stored = json.loads(Path(result["processed_path"]).read_text())
            self.assertEqual(raw["pages"][0]["observations"][0]["value"], "5.33")
            self.assertEqual(stored["observations"][0]["value"], 5.33)
            self.assertEqual(stored["requested_start"], stored["display_start"])
            self.assertNotIn("test-secret", Path(result["raw_path"]).read_text())
            with patch("economic_dashboard.fred.FredClient.fetch_series", side_effect=AssertionError("No FRED on read")):
                status, data = dispatch(root, "/api/series/FEDFUNDS?start=2024-02-01&end=2024-03-01")
            self.assertEqual(status, 200)
            self.assertEqual(data["observation_count"], 2)
            self.assertIsNone(data["observations"][0]["value"])
            self.assertEqual(data["observations"][1]["value"], 0)
            self.assertEqual(data["available_start"], "2024-01-01")
            self.assertEqual(data["seasonal_adjustment"], "Not Seasonally Adjusted")
            self.assertNotIn("transformation", data)
            self.assertEqual(dispatch(root, "/api/series/FEDFUNDS?start=2025-01-01")[1]["observations"], [])
            self.assertEqual(dispatch(root, "/api/series/FEDFUNDS?start=bad")[0], 400)

    def test_zero_negative_and_missing_rates_are_preserved(self):
        rows = normalize([page([row("2024-01-01", "0"), row("2024-02-01", "-0.25"),
                                row("2024-03-01", ".")])], "2024-01-01", None, "FEDFUNDS")
        self.assertEqual([item["value"] for item in rows], [0, -0.25, None])
        for value in ["NaN", "Infinity", "bad"]:
            with self.subTest(value=value), self.assertRaises(IngestionError):
                normalize([page([row(value=value)])], "2024-01-01", None, "FEDFUNDS")

    def test_refresh_archives_and_failure_preserves_latest_snapshot(self):
        client = Mock()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            client.fetch_series.return_value = [page([row(value="5.33")])]
            first = ingest_series(client, root, "FEDFUNDS", "2024-01-01")
            client.fetch_series.return_value = [page([row(value="5.32")])]
            second = ingest_series(client, root, "FEDFUNDS", "2024-01-01")
            self.assertNotEqual(first["raw_path"], second["raw_path"])
            self.assertEqual(dispatch(root, "/api/series/FEDFUNDS")[1]["observations"][0]["value"], 5.32)
            path = Path(second["processed_path"])
            previous = path.read_bytes()
            client.fetch_series.side_effect = IngestionError("Unavailable")
            with self.assertRaises(IngestionError):
                ingest_series(client, root, "FEDFUNDS", "2024-01-01")
            client.fetch_series.side_effect = None
            client.fetch_series.return_value = [page([row(value="nan")])]
            with self.assertRaises(IngestionError):
                ingest_series(client, root, "FEDFUNDS", "2024-01-01")
            self.assertEqual(path.read_bytes(), previous)

    def test_missing_and_invalid_snapshot_errors(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            status, data = dispatch(root, "/api/series/FEDFUNDS")
            self.assertEqual(status, 404)
            self.assertIn("ingest-fedfunds", data["error"]["message"])
            client = Mock()
            client.fetch_series.return_value = [page([row(value="5.33")])]
            result = ingest_series(client, root, "FEDFUNDS", "2024-01-01")
            path = Path(result["processed_path"])
            saved = json.loads(path.read_text())
            saved["seasonal_adjustment"] = "Seasonally Adjusted"
            path.write_text(json.dumps(saved))
            self.assertEqual(dispatch(root, "/api/series/FEDFUNDS")[0], 503)

    def test_cli_shortcut_and_generic_command(self):
        for command in [["ingest-fedfunds"], ["ingest", "--series", "FEDFUNDS"]]:
            with patch.dict("os.environ", {"FRED_API_KEY": "key"}), \
                 patch("economic_dashboard.cli.ingest_series", return_value={}) as ingest, \
                 patch("sys.stdout", new_callable=io.StringIO):
                self.assertEqual(main(command + ["--start", "2024-01-01"]), 0)
                self.assertEqual(ingest.call_args.args[2:], ("FEDFUNDS", "2024-01-01", None))
