"""
Commodity Trading & Risk Analytics — Test Suite Runner.
Executes all unit and integration tests across P&L, Risk, Reconciliation, and Anomalies.
Compatible with standard Python 3.10+ without requiring external pip dependencies,
while also compatible with 'pytest tests/'.
"""

import unittest
import sys
import os

# Add root directory to sys.path
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))


def run_all_tests():
    print("=" * 72)
    print("COMMODITY TRADING & RISK ANALYTICS PLATFORM — AUTOMATED TEST SUITE")
    print("=" * 72)
    print("Running unit & integration tests across:")
    print(" • tests/test_pnl.py (Notional, Realized P&L, Mark-to-Market MtM, Positions)")
    print(" • tests/test_reconciliation.py (Trade-to-Settlement lifecycle, Aging)")
    print(" • tests/test_anomalies.py (Duplicate Detection, Price Spikes, Missing Deliv)")
    print(" • tests/test_models.py (Schema Constraints, Foreign Keys, Row Counts)")
    print("-" * 72)

    loader = unittest.TestLoader()
    suite = loader.discover(start_dir="tests", pattern="test_*.py")

    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)

    print("-" * 72)
    if result.wasSuccessful():
        print(f"✅ ALL {result.testsRun} TESTS PASSED SUCCESSFULLY.")
        print("=" * 72)
        return 0
    else:
        print(f"❌ TEST SUITE FAILED: {len(result.failures)} failures, {len(result.errors)} errors.")
        print("=" * 72)
        return 1


if __name__ == "__main__":
    exit_code = run_all_tests()
    sys.exit(exit_code)
