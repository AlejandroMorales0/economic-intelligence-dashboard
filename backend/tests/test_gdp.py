import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

from economic_dashboard.analytics import gdp_growth, gdp_lookback_start, quarterly_levels
from economic_dashboard.api import dispatch
from economic_dashboard.catalog import GDP_ANNUALIZED_ID, metadata
from economic_dashboard.cli import main
from economic_dashboard.fred import FredClient, IngestionError
from economic_dashboard.ingestion import ingest_series, normalize
from test_ingestion import page, response, row


def gdp_row(period, value):
    return {**row(period, value), "realtime_start": "2025-02-01", "realtime_end": "2025-02-01"}


def normalize_gdp(rows):
    return normalize([page(rows)], "2023-01-01", None, "GDPC1")


class GdpTests(unittest.TestCase):
    def test_level_and_growth_have_separate_metadata(self):
        level = metadata("GDPC1")
        self.assertEqual(level["units"], "Billions of Chained 2017 Dollars")
        self.assertEqual(level["frequency"], "Quarterly")
        self.assertEqual(level["seasonal_adjustment"], "Seasonally Adjusted Annual Rate")
        annual = metadata(GDP_ANNUALIZED_ID)
        self.assertEqual(annual["units"], "Percent")
        self.assertEqual(annual["transformation"]["annualization_factor"], 4)
        self.assertEqual(metadata("GDPC1_YOY")["transformation"]["lag_quarters"], 4)
        self.assertEqual(metadata("GDPC1_QOQ")["seasonal_adjustment"], "Seasonally Adjusted")

    def test_lookback_uses_quarter_start_and_four_prior_quarters(self):
        self.assertEqual(gdp_lookback_start("2024-02-29"), "2023-01-01")
        self.assertEqual(gdp_lookback_start("2024-11-30"), "2023-10-01")
        self.assertEqual(gdp_lookback_start("2000-01-01"), "1999-01-01")
        with self.assertRaises(IngestionError):
            gdp_lookback_start("0001-01-01")

    def test_quarterly_normalization_preserves_levels_and_rejects_other_months(self):
        self.assertEqual(normalize_gdp([gdp_row("2024-01-01", "24000.123")])[0]["value"], 24000.123)
        for value in ["0", "-1", "nan", "inf"]:
            with self.subTest(value=value), self.assertRaises(IngestionError):
                normalize_gdp([gdp_row("2024-01-01", value)])
        for period in ["2024-02-01", "2024-03-01", "2024-04-02"]:
            with self.subTest(period=period), self.assertRaises(IngestionError):
                normalize_gdp([gdp_row(period, "24000")])

    def test_known_qoq_annualized_and_yoy_calculations(self):
        rows = normalize_gdp([gdp_row("2023-01-01", "90"), gdp_row("2023-10-01", "100"), gdp_row("2024-01-01", "101")])
        self.assertAlmostEqual(gdp_growth(rows, "2024-01-01", mode="qoq")[0]["value"], 1)
        self.assertAlmostEqual(gdp_growth(rows, "2024-01-01")[0]["value"], 4.060401)
        self.assertAlmostEqual(gdp_growth(rows, "2024-01-01", mode="yoy")[0]["value"], 12.2222222222222)

    def test_contraction_zero_growth_and_numeric_limits(self):
        for current, qoq, annual in [("95", -5, -18.549375), ("100", 0, 0)]:
            rows = normalize_gdp([gdp_row("2023-10-01", "100"), gdp_row("2024-01-01", current)])
            self.assertAlmostEqual(gdp_growth(rows, "2024-01-01", mode="qoq")[0]["value"], qoq)
            self.assertAlmostEqual(gdp_growth(rows, "2024-01-01")[0]["value"], annual)
        for prior, current in [("1e-300", "1e300"), ("1e300", "1e-300")]:
            with self.assertRaises(IngestionError):
                gdp_growth(normalize_gdp([gdp_row("2023-10-01", prior), gdp_row("2024-01-01", current)]), "2024-01-01")

    def test_absent_quarters_never_shift_the_comparison_or_bridge_the_chart(self):
        rows = normalize_gdp([gdp_row("2023-01-01", "100"), gdp_row("2023-07-01", "100"),
                              gdp_row("2023-10-01", "100"), gdp_row("2024-01-01", "101"),
                              gdp_row("2024-07-01", "110"), gdp_row("2024-10-01", ".")])
        level = quarterly_levels(rows, "2024-01-01")
        self.assertEqual([r["date"] for r in level], ["2024-01-01", "2024-04-01", "2024-07-01", "2024-10-01"])
        self.assertIsNone(level[1]["value"])
        self.assertIsNone(level[1]["realtime_start"])
        qoq = gdp_growth(rows, "2024-01-01", mode="qoq")
        self.assertAlmostEqual(qoq[0]["value"], 1)
        self.assertEqual([r["value"] for r in qoq[1:]], [None, None, None])
        self.assertAlmostEqual(gdp_growth(rows, "2024-01-01", mode="yoy")[2]["value"], 10)
        self.assertEqual(quarterly_levels(rows, "2024-02-01", "2024-07-01"), level[1:3])
        self.assertEqual(gdp_growth([], "2024-01-01"), [])
        self.assertEqual(quarterly_levels(rows, "2025-01-01"), [])
        null_baseline = normalize_gdp([gdp_row("2023-10-01", "."), gdp_row("2024-01-01", "101")])
        self.assertIsNone(gdp_growth(null_baseline, "2024-01-01")[0]["value"])

    def test_api_end_to_end_fetch_lookback_and_derive_before_filtering(self):
        rows = [gdp_row("2023-01-01", "100"), gdp_row("2023-10-01", "100"),
                gdp_row("2024-01-01", "101"), gdp_row("2024-04-01", "102")]
        opener = Mock(return_value=response(page(rows)))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            result = ingest_series(FredClient("secret", opener=opener), root, "GDPC1", "2024-01-01", "2024-04-01")
            query = parse_qs(urlparse(opener.call_args.args[0]).query)
            self.assertEqual(query["series_id"], ["GDPC1"])
            self.assertEqual(query["observation_start"], ["2023-01-01"])
            self.assertEqual(query["units"], ["lin"])
            self.assertNotIn("frequency", query)
            stored = json.loads(Path(result["processed_path"]).read_text())
            self.assertEqual(stored["observations"][0]["date"], "2023-01-01")
            self.assertEqual(stored["display_start"], "2024-01-01")
            self.assertNotIn("secret", Path(result["raw_path"]).read_text())
            with patch("economic_dashboard.fred.FredClient.fetch_series", side_effect=AssertionError("Read must stay offline")):
                status, level = dispatch(root, "/api/series/GDPC1")
                self.assertEqual(status, 200)
                self.assertEqual(level["observation_count"], 2)
                self.assertEqual(level["available_start"], "2024-01-01")
                status, annual = dispatch(root, "/api/series/GDPC1_QOQ_ANNUALIZED?start=2024-01-01&end=2024-01-01")
                self.assertEqual(status, 200)
                self.assertAlmostEqual(annual["observations"][0]["value"], 4.060401)
                self.assertEqual(annual["frequency"], "Quarterly")
                self.assertEqual(annual["source_series_id"], "GDPC1")
                self.assertEqual(annual["units"], "Percent")
                status, qoq = dispatch(root, "/api/series/GDPC1_QOQ?start=2024-04-01&end=2024-04-01")
                self.assertEqual(status, 200)
                self.assertAlmostEqual(qoq["observations"][0]["value"], 0.99009900990099)
                status, yoy = dispatch(root, "/api/series/GDPC1_YOY?start=2024-04-01&end=2024-04-01")
                self.assertEqual(status, 200)
                self.assertIsNone(yoy["observations"][0]["value"])
                self.assertEqual(dispatch(root, "/api/series/GDPC1?start=2024-02-01&end=2024-03-31")[1]["observations"], [])

    def test_missing_corrupt_snapshots_and_failed_refresh(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for series in ["GDPC1", "GDPC1_QOQ", GDP_ANNUALIZED_ID, "GDPC1_YOY"]:
                status, error = dispatch(root, "/api/series/" + series)
                self.assertEqual(status, 404)
                self.assertIn("ingest-gdp", error["error"]["message"])
            client = Mock()
            client.fetch_series.return_value = [page([gdp_row("2023-10-01", "100"), gdp_row("2024-01-01", "101")])]
            result = ingest_series(client, root, "GDPC1", "2024-01-01")
            path = Path(result["processed_path"])
            original = path.read_bytes()
            for failure in [IngestionError("Unavailable"), None]:
                client.fetch_series.side_effect = failure
                client.fetch_series.return_value = [page([gdp_row("2024-02-01", "101")])]
                with self.assertRaises(IngestionError):
                    ingest_series(client, root, "GDPC1", "2024-01-01")
                self.assertEqual(path.read_bytes(), original)
            saved = json.loads(original)
            for changed in [{**saved, "frequency": "Monthly"}, {**saved, "requested_start": "2023-10-01"}]:
                path.write_text(json.dumps(changed))
                self.assertEqual(dispatch(root, "/api/series/GDPC1_QOQ")[0], 503)

    def test_cli_shortcut_and_generic_command(self):
        for command in [["ingest-gdp"], ["ingest", "--series", "GDPC1"]]:
            with patch.dict("os.environ", {"FRED_API_KEY": "key"}), \
                 patch("economic_dashboard.cli.ingest_series", return_value={}) as ingest, \
                 patch("sys.stdout", new_callable=io.StringIO):
                self.assertEqual(main(command + ["--start", "2024-01-01"]), 0)
                self.assertEqual(ingest.call_args.args[2:], ("GDPC1", "2024-01-01", None))
