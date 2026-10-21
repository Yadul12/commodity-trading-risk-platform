"""
Unit Tests for P&L Calculations.
Validates Notional Value, Realized P&L, MtM Unrealized P&L, and Net Positions against hand-calculated values.
"""

import unittest
from analytics.pnl import (
    calculate_notional,
    calculate_commodity_positions,
    calculate_unrealized_pnl,
    calculate_realized_pnl,
)


class TestPnLCalculations(unittest.TestCase):
    def test_calculate_notional(self):
        # 10,000 bbl @ $75.50 = $755,000.00
        self.assertEqual(calculate_notional(10000.0, 75.50), 755000.0)
        # Small fractional tick
        self.assertEqual(calculate_notional(1250.5, 42.10), 52646.05)
        # Exception on negative values
        with self.assertRaises(ValueError):
            calculate_notional(-100, 50.0)

    def test_commodity_positions(self):
        trades = [
            {"commodity_code": "WTI_CRUDE", "buy_sell": "BUY", "quantity": 10000, "price": 75.0, "status": "CONFIRMED"},
            {"commodity_code": "WTI_CRUDE", "buy_sell": "SELL", "quantity": 4000, "price": 78.0, "status": "CONFIRMED"},
            {"commodity_code": "WTI_CRUDE", "buy_sell": "SELL", "quantity": 2000, "price": 79.0, "status": "CANCELLED"},
        ]
        res = calculate_commodity_positions(trades)
        wti = res["WTI_CRUDE"]
        self.assertEqual(wti["buy_volume"], 10000.0)
        self.assertEqual(wti["sell_volume"], 4000.0)  # Cancelled excluded
        self.assertEqual(wti["net_position"], 6000.0)
        self.assertEqual(wti["open_volume"], 6000.0)
        self.assertEqual(wti["vwap_buy"], 75.0)
        self.assertEqual(wti["vwap_sell"], 78.0)

    def test_unrealized_pnl_long_and_short(self):
        """
        Hand-calculated scenario:
        Trade 1: Long 10,000 bbl WTI @ $70.00. Market = $75.00 -> Gain: 10,000 * (75 - 70) = +$50,000.
        Trade 2: Short 5,000 bbl Brent @ $80.00. Market = $82.00 -> Loss: 5,000 * (80 - 82) = -$10,000.
        Total Unrealized = $40,000.
        """
        trades = [
            {"trade_id": "T1", "commodity_code": "WTI_CRUDE", "buy_sell": "BUY", "quantity": 10000, "price": 70.0, "status": "CONFIRMED"},
            {"trade_id": "T2", "commodity_code": "BRENT_CRUDE", "buy_sell": "SELL", "quantity": 5000, "price": 80.0, "status": "CONFIRMED"},
            {"trade_id": "T3", "commodity_code": "WTI_CRUDE", "buy_sell": "BUY", "quantity": 10000, "price": 70.0, "status": "SETTLED"},
        ]
        market_prices = {"WTI_CRUDE": 75.0, "BRENT_CRUDE": 82.0}

        res = calculate_unrealized_pnl(trades, market_prices)
        self.assertEqual(res["total_unrealized_pnl"], 40000.0)
        self.assertEqual(res["by_commodity"]["WTI_CRUDE"], 50000.0)
        self.assertEqual(res["by_commodity"]["BRENT_CRUDE"], -10000.0)
        # Settled trade T3 is excluded from MtM
        self.assertEqual(len(res["details"]), 2)

    def test_realized_pnl(self):
        trades = [
            {"trade_id": "T1", "commodity_code": "WTI_CRUDE", "buy_sell": "BUY", "quantity": 1000, "price": 80.0, "status": "SETTLED", "settled_margin_pct": 0.05},
            {"trade_id": "T2", "commodity_code": "WTI_CRUDE", "buy_sell": "BUY", "quantity": 1000, "price": 80.0, "status": "EXECUTED"},
        ]
        res = calculate_realized_pnl(trades)
        # Notional = 80,000; Margin = 5% = 4,000.0
        self.assertEqual(res["total_realized_pnl"], 4000.0)
        self.assertEqual(res["settled_trade_count"], 1)


if __name__ == "__main__":
    unittest.main()
