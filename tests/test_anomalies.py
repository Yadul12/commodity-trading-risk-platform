"""
Unit Tests for Data Quality and CTRM Anomaly Detection.
Validates duplicate trade detection, price outlier filtering, missing delivery flags,
and settlement underpayment variance checks.
"""

import unittest
from analytics.anomalies import (
    detect_duplicate_trades,
    detect_price_anomalies,
    detect_missing_deliveries,
    detect_invoicing_and_settlement_exceptions,
)


class TestAnomalyDetection(unittest.TestCase):
    def test_detect_duplicate_trades(self):
        trades = [
            {
                "trade_id": "TRD-101",
                "counterparty_code": "GLENCORE",
                "commodity_code": "WTI_CRUDE",
                "buy_sell": "BUY",
                "quantity": 10000.0,
                "price": 75.0,
                "status": "EXECUTED",
            },
            {
                "trade_id": "TRD-102",
                "counterparty_code": "GLENCORE",
                "commodity_code": "WTI_CRUDE",
                "buy_sell": "BUY",
                "quantity": 10000.0,
                "price": 75.0,
                "status": "EXECUTED",
            },
            {
                "trade_id": "TRD-103",
                "counterparty_code": "GLENCORE",
                "commodity_code": "WTI_CRUDE",
                "buy_sell": "SELL",  # Different side
                "quantity": 10000.0,
                "price": 75.0,
                "status": "EXECUTED",
            },
        ]
        dups = detect_duplicate_trades(trades)
        self.assertEqual(len(dups), 1)
        self.assertEqual(dups[0]["rule_code"], "DUP_TRADE")
        self.assertEqual(dups[0]["severity"], "CRITICAL")
        self.assertIn("TRD-101", dups[0]["related_entity_id"])

    def test_detect_price_spike_anomaly(self):
        trades = [
            {"trade_id": "T1", "commodity_code": "WTI_CRUDE", "price": 78.0, "status": "CONFIRMED"},
            {"trade_id": "T2", "commodity_code": "WTI_CRUDE", "price": 140.0, "status": "CONFIRMED"},  # Spike > 25%
        ]
        market_prices = {"WTI_CRUDE": 78.50}
        anomalies = detect_price_anomalies(trades, market_prices, threshold_pct=25.0)
        self.assertEqual(len(anomalies), 1)
        self.assertEqual(anomalies[0]["rule_code"], "PRICE_SPIKE")
        self.assertEqual(anomalies[0]["entity_id"], "T2")

    def test_detect_missing_deliveries(self):
        trades = [
            {
                "trade_id": "TRD-PHYS-1",
                "trade_type": "PHYSICAL",
                "status": "CONFIRMED",
                "delivery_end_date": "2026-10-10",
            },
            {
                "trade_id": "TRD-PHYS-2",
                "trade_type": "PHYSICAL",
                "status": "CONFIRMED",
                "delivery_end_date": "2026-10-25",  # Future
            },
        ]
        deliveries = []  # No deliveries logged
        res = detect_missing_deliveries(trades, deliveries, as_of_date="2026-10-20")
        self.assertEqual(len(res), 1)
        self.assertEqual(res[0]["rule_code"], "MISSING_DELIVERY")
        self.assertEqual(res[0]["entity_id"], "TRD-PHYS-1")

    def test_settlement_mismatch(self):
        invoices = [
            {"id": 1, "invoice_number": "INV-500", "trade_id": "T1", "invoiced_amount": 100000.0, "status": "PAID"},
        ]
        deliveries = [{"trade_id": "T1", "status": "DELIVERED"}]
        settlements = [
            {"invoice_id": 1, "amount_settled": 92000.0},  # $8,000 underpaid
        ]
        exceptions = detect_invoicing_and_settlement_exceptions(invoices, deliveries, settlements)
        mismatch_ex = [e for e in exceptions if e["rule_code"] == "SETTLEMENT_MISMATCH"]
        self.assertEqual(len(mismatch_ex), 1)
        self.assertEqual(mismatch_ex[0]["entity_id"], "INV-500")


if __name__ == "__main__":
    unittest.main()
