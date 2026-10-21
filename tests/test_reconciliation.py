"""
Unit Tests for Trade Lifecycle and Settlement Reconciliation.
Validates milestones: Trade -> Delivery -> Invoice -> Settlement,
and verifies aging buckets.
"""

import unittest
from analytics.reconciliation import calculate_lifecycle_reconciliation, calculate_invoice_aging


class TestReconciliation(unittest.TestCase):
    def test_lifecycle_reconciliation_math(self):
        trades = [
            {"trade_id": "T1", "quantity": 1000, "price": 50.0, "status": "SETTLED"},
            {"trade_id": "T2", "quantity": 2000, "price": 40.0, "status": "INVOICED"},
            {"trade_id": "T3", "quantity": 500, "price": 30.0, "status": "CANCELLED"},
        ]
        deliveries = [
            {"trade_id": "T1", "delivered_quantity": 1000, "variance_quantity": 0, "status": "DELIVERED"},
            {"trade_id": "T2", "delivered_quantity": 1995, "variance_quantity": -5, "status": "DELIVERED"},
        ]
        invoices = [
            {"id": "1", "invoice_number": "INV-1", "invoice_type": "RECEIVABLE", "invoiced_amount": 50000.0, "status": "PAID"},
            {"id": "2", "invoice_number": "INV-2", "invoice_type": "RECEIVABLE", "invoiced_amount": 80000.0, "status": "ISSUED"},
        ]
        settlements = [
            {"invoice_id": "1", "amount_settled": 50000.0, "reconciled": True},
        ]

        recon = calculate_lifecycle_reconciliation(trades, deliveries, invoices, settlements)
        
        # Traded Notional (excluding cancelled): (1000*50) + (2000*40) = 50,000 + 80,000 = 130,000.0
        self.assertEqual(recon["total_traded_notional"], 130000.0)
        self.assertEqual(recon["total_delivered_quantity"], 2995.0)
        self.assertEqual(recon["total_delivery_variance"], -5.0)
        self.assertEqual(recon["total_invoiced_amount"], 130000.0)
        self.assertEqual(recon["total_settled_cash"], 50000.0)
        # Completion Rate: 50,000 / 130,000 * 100 = 38.46%
        self.assertEqual(recon["settlement_completion_rate_pct"], 38.46)

    def test_invoice_aging_buckets(self):
        invoices = [
            {"id": "1", "invoice_number": "I1", "due_date": "2026-10-15", "invoiced_amount": 10000.0, "status": "ISSUED"},
            {"id": "2", "invoice_number": "I2", "due_date": "2026-09-01", "invoiced_amount": 25000.0, "status": "ISSUED"},
            {"id": "3", "invoice_number": "I3", "due_date": "2026-07-01", "invoiced_amount": 15000.0, "status": "ISSUED"},
            {"id": "4", "invoice_number": "I4", "due_date": "2026-05-01", "invoiced_amount": 5000.0, "status": "ISSUED"},
        ]
        # Partial settlement for invoice 1
        settlements = [
            {"invoice_id": "1", "amount_settled": 2000.0},
        ]
        # As of 2026-10-20:
        # I1: 5 days past due -> current_0_30 bucket -> outstanding 8,000
        # I2: 49 days past due -> 31_60 bucket -> outstanding 25,000
        # I3: 111 days past due -> 90_plus bucket -> outstanding 15,000
        # I4: 172 days past due -> 90_plus bucket -> outstanding 5,000
        res = calculate_invoice_aging(invoices, settlements, as_of_date="2026-10-20")
        self.assertEqual(res["buckets"]["current_0_30"], 8000.0)
        self.assertEqual(res["buckets"]["past_due_31_60"], 25000.0)
        self.assertEqual(res["buckets"]["past_due_61_90"], 0.0)
        self.assertEqual(res["buckets"]["past_due_90_plus"], 20000.0)
        self.assertEqual(res["total_outstanding_amount"], 53000.0)


if __name__ == "__main__":
    unittest.main()
