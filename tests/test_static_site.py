"""Verification tests for the Commodity Trading & Risk Analytics static GitHub Pages build."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import build_static_site  # noqa: E402

DOCS = ROOT / "docs"
DATA = DOCS / "data"
EXPECTED_JSON = [
    "metadata.json",
    "overview_pnl.json",
    "risk_counterparty.json",
    "lifecycle_settlement.json",
    "trade_blotter.json",
    "surveillance_sql.json",
]


def _reject_constant(token: str):
    raise AssertionError(f"Non-standard JSON constant found: {token}")


class TestStaticSiteBuild(unittest.TestCase):
    def test_build_and_validate_static_site(self) -> None:
        build_static_site.build()

        self.assertTrue((DOCS / "index.html").is_file())
        self.assertTrue((DOCS / ".nojekyll").is_file())
        self.assertTrue((DOCS / "assets" / "css" / "workbench.css").is_file())
        self.assertTrue((DOCS / "assets" / "js" / "workbench.js").is_file())

        total_bytes = 0
        parsed = {}
        for fname in EXPECTED_JSON:
            p = DATA / fname
            self.assertTrue(p.is_file(), f"Missing {p}")
            raw = p.read_text(encoding="utf-8")
            total_bytes += len(raw.encode("utf-8"))
            parsed[fname] = json.loads(raw, parse_constant=_reject_constant)

        self.assertLess(total_bytes, 300_000, f"JSON payload too large: {total_bytes} bytes")

        kpis = parsed["overview_pnl.json"]["kpis"]
        self.assertEqual(kpis["active_trades_count"], 120)
        self.assertAlmostEqual(kpis["total_traded_notional"], 75964550.0, places=2)
        self.assertAlmostEqual(kpis["realized_pnl"], 922988.35, places=2)
        self.assertAlmostEqual(kpis["unrealized_pnl"], 757480.0, places=2)
        self.assertAlmostEqual(kpis["gross_credit_exposure"], 13686350.0, places=2)
        self.assertAlmostEqual(kpis["settlement_completion_rate_pct"], 55.42, places=2)
        self.assertEqual(kpis["active_exceptions_count"], 32)

        self.assertEqual(len(parsed["overview_pnl.json"]["commodities"]), 6)
        self.assertEqual(len(parsed["risk_counterparty.json"]["counterparties"]), 8)
        self.assertEqual(len(parsed["trade_blotter.json"]["trades"]), 121)
        self.assertEqual(len(parsed["surveillance_sql.json"]["sql_scripts"]), 6)
        self.assertEqual(len(parsed["surveillance_sql.json"]["schema_lineage"]), 9)
        self.assertEqual(len(parsed["surveillance_sql.json"]["exceptions"]), 32)


if __name__ == "__main__":
    unittest.main()
