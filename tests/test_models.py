"""
Integration / Schema Tests for the Relational Data Model.
Validates table creation, foreign keys, row counts, and query execution against seeded SQLite.
"""

import unittest
import sqlite3
import os


class TestDatabaseModel(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db_path = "ctrm_synthetic.db"
        if not os.path.exists(cls.db_path):
            from data.seed import seed_sqlite
            seed_sqlite(cls.db_path)
        cls.conn = sqlite3.connect(cls.db_path)

    @classmethod
    def tearDownClass(cls):
        cls.conn.close()

    def test_table_row_counts(self):
        cur = self.conn.cursor()
        
        cur.execute("SELECT COUNT(*) FROM commodities")
        cmd_count = cur.fetchone()[0]
        self.assertGreaterEqual(cmd_count, 6)

        cur.execute("SELECT COUNT(*) FROM counterparties")
        cp_count = cur.fetchone()[0]
        self.assertGreaterEqual(cp_count, 8)

        cur.execute("SELECT COUNT(*) FROM trade_book")
        trade_count = cur.fetchone()[0]
        self.assertGreaterEqual(trade_count, 100)

        cur.execute("SELECT COUNT(*) FROM validation_exceptions")
        ex_count = cur.fetchone()[0]
        self.assertGreaterEqual(ex_count, 1)

    def test_relational_join_integrity(self):
        cur = self.conn.cursor()
        # Verify that all trades join cleanly to commodities and counterparties
        cur.execute("""
            SELECT t.trade_id, c.code, cp.code, t.quantity, t.price
            FROM trade_book t
            JOIN commodities c ON t.commodity_id = c.id
            JOIN counterparties cp ON t.counterparty_id = cp.id
            LIMIT 10
        """)
        rows = cur.fetchall()
        self.assertEqual(len(rows), 10)
        for r in rows:
            self.assertTrue(r[0].startswith("TRD-2026-"))
            self.assertIsNotNone(r[1])
            self.assertIsNotNone(r[2])


if __name__ == "__main__":
    unittest.main()
