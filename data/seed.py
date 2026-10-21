"""
Commodity Trading & Risk Analytics — Seed Runner Script.
Populates relational tables (PostgreSQL or SQLite) with deterministic synthetic records
and runs initial anomaly validations to populate validation_exceptions.
"""

import sys
import os
import json
import sqlite3
from datetime import datetime

# Add root directory to path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from data.generator import generate_synthetic_dataset
from analytics.anomalies import run_all_validations
from config import config


def seed_sqlite(db_path: str = "ctrm_synthetic.db"):
    """Seeds a standalone SQLite database with the complete normalized schema and data."""
    print(f"[*] Initializing SQLite database at: {db_path}")
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    # Drop existing tables
    tables = [
        "validation_exceptions", "settlements", "invoices", "delivery_records",
        "trade_events", "trade_book", "market_prices", "commodities", "counterparties"
    ]
    for tbl in tables:
        cur.execute(f"DROP TABLE IF EXISTS {tbl};")

    # Create schema
    cur.execute("""
    CREATE TABLE counterparties (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code VARCHAR(20) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        credit_rating VARCHAR(10) NOT NULL,
        credit_limit NUMERIC(18, 2) NOT NULL,
        country VARCHAR(50) NOT NULL,
        is_active BOOLEAN DEFAULT 1 NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    """)

    cur.execute("""
    CREATE TABLE commodities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code VARCHAR(20) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        sector VARCHAR(50) NOT NULL,
        unit_of_measure VARCHAR(20) NOT NULL,
        currency VARCHAR(10) DEFAULT 'USD' NOT NULL,
        tick_size NUMERIC(10, 4) DEFAULT 0.01 NOT NULL,
        is_active BOOLEAN DEFAULT 1 NOT NULL
    );
    """)

    cur.execute("""
    CREATE TABLE market_prices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        commodity_id INTEGER NOT NULL,
        price_date DATE NOT NULL,
        settle_price NUMERIC(18, 4) NOT NULL,
        high_price NUMERIC(18, 4),
        low_price NUMERIC(18, 4),
        volatility_30d NUMERIC(8, 4),
        source VARCHAR(50) DEFAULT 'EXCHANGE_EOD' NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
        FOREIGN KEY (commodity_id) REFERENCES commodities(id)
    );
    """)

    cur.execute("""
    CREATE TABLE trade_book (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trade_id VARCHAR(50) UNIQUE NOT NULL,
        counterparty_id INTEGER NOT NULL,
        commodity_id INTEGER NOT NULL,
        trade_type VARCHAR(20) DEFAULT 'PHYSICAL' NOT NULL,
        buy_sell VARCHAR(4) NOT NULL,
        quantity NUMERIC(18, 4) NOT NULL,
        price NUMERIC(18, 4) NOT NULL,
        notional_value NUMERIC(18, 2) NOT NULL,
        currency VARCHAR(10) DEFAULT 'USD' NOT NULL,
        trade_date DATE NOT NULL,
        execution_timestamp TIMESTAMP NOT NULL,
        delivery_start_date DATE NOT NULL,
        delivery_end_date DATE NOT NULL,
        delivery_location VARCHAR(100) NOT NULL,
        status VARCHAR(30) DEFAULT 'EXECUTED' NOT NULL,
        trader_id VARCHAR(50) NOT NULL,
        book VARCHAR(50) DEFAULT 'COMMODITY_DESK' NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
        FOREIGN KEY (counterparty_id) REFERENCES counterparties(id),
        FOREIGN KEY (commodity_id) REFERENCES commodities(id)
    );
    """)

    cur.execute("""
    CREATE TABLE trade_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trade_id INTEGER NOT NULL,
        event_type VARCHAR(50) NOT NULL,
        from_status VARCHAR(30),
        to_status VARCHAR(30) NOT NULL,
        event_timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
        performed_by VARCHAR(50) DEFAULT 'SYSTEM' NOT NULL,
        comments TEXT,
        FOREIGN KEY (trade_id) REFERENCES trade_book(id)
    );
    """)

    cur.execute("""
    CREATE TABLE delivery_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        delivery_id VARCHAR(50) UNIQUE NOT NULL,
        trade_id INTEGER NOT NULL,
        scheduled_date DATE NOT NULL,
        actual_date DATE,
        delivered_quantity NUMERIC(18, 4) NOT NULL,
        variance_quantity NUMERIC(18, 4) DEFAULT 0.0 NOT NULL,
        ticket_number VARCHAR(100),
        status VARCHAR(30) DEFAULT 'PENDING' NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
        FOREIGN KEY (trade_id) REFERENCES trade_book(id)
    );
    """)

    cur.execute("""
    CREATE TABLE invoices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        invoice_number VARCHAR(50) UNIQUE NOT NULL,
        trade_id INTEGER NOT NULL,
        counterparty_id INTEGER NOT NULL,
        invoice_type VARCHAR(20) NOT NULL,
        invoice_date DATE NOT NULL,
        due_date DATE NOT NULL,
        invoiced_quantity NUMERIC(18, 4) NOT NULL,
        invoiced_amount NUMERIC(18, 2) NOT NULL,
        currency VARCHAR(10) DEFAULT 'USD' NOT NULL,
        status VARCHAR(30) DEFAULT 'ISSUED' NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
        FOREIGN KEY (trade_id) REFERENCES trade_book(id),
        FOREIGN KEY (counterparty_id) REFERENCES counterparties(id)
    );
    """)

    cur.execute("""
    CREATE TABLE settlements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        settlement_ref VARCHAR(50) UNIQUE NOT NULL,
        invoice_id INTEGER NOT NULL,
        settlement_date DATE NOT NULL,
        amount_settled NUMERIC(18, 2) NOT NULL,
        payment_method VARCHAR(50) DEFAULT 'WIRE_TRANSFER' NOT NULL,
        bank_reference VARCHAR(100),
        reconciled BOOLEAN DEFAULT 1 NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
        FOREIGN KEY (invoice_id) REFERENCES invoices(id)
    );
    """)

    cur.execute("""
    CREATE TABLE validation_exceptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rule_code VARCHAR(50) NOT NULL,
        severity VARCHAR(20) NOT NULL,
        entity_type VARCHAR(50) NOT NULL,
        entity_id VARCHAR(50) NOT NULL,
        description TEXT NOT NULL,
        suggested_action TEXT,
        status VARCHAR(30) DEFAULT 'NEW' NOT NULL,
        resolved_by VARCHAR(50),
        resolution_notes TEXT,
        detected_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );
    """)

    print("[*] Generating synthetic datasets...")
    data = generate_synthetic_dataset(seed=42, trade_count=120)

    # Insert Counterparties
    cp_id_map = {}
    for i, cp in enumerate(data["counterparties"], start=1):
        cur.execute(
            "INSERT INTO counterparties (code, name, credit_rating, credit_limit, country) VALUES (?, ?, ?, ?, ?)",
            (cp["code"], cp["name"], cp["credit_rating"], cp["credit_limit"], cp["country"]),
        )
        cp_id_map[cp["code"]] = i

    # Insert Commodities & Prices
    cmd_id_map = {}
    for i, cmd in enumerate(data["commodities"], start=1):
        cur.execute(
            "INSERT INTO commodities (code, name, sector, unit_of_measure, currency) VALUES (?, ?, ?, ?, 'USD')",
            (cmd["code"], cmd["name"], cmd["sector"], cmd["unit_of_measure"]),
        )
        cmd_id_map[cmd["code"]] = i
        # Market price
        cur.execute(
            "INSERT INTO market_prices (commodity_id, price_date, settle_price, volatility_30d) VALUES (?, '2026-10-20', ?, ?)",
            (i, cmd["benchmark_price"], cmd["volatility"]),
        )

    # Insert Trades
    trade_id_pk_map = {}
    for t in data["trades"]:
        c_id = cmd_id_map[t["commodity_code"]]
        cp_id = cp_id_map[t["counterparty_code"]]
        cur.execute(
            """INSERT INTO trade_book 
               (trade_id, counterparty_id, commodity_id, trade_type, buy_sell, quantity, price, 
                notional_value, currency, trade_date, execution_timestamp, delivery_start_date, 
                delivery_end_date, delivery_location, status, trader_id, book) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                t["trade_id"], cp_id, c_id, t["trade_type"], t["buy_sell"], t["quantity"],
                t["price"], t["notional_value"], t["currency"], t["trade_date"],
                t["execution_timestamp"], t["delivery_start_date"], t["delivery_end_date"],
                t["delivery_location"], t["status"], t["trader_id"], t["book"]
            ),
        )
        trade_id_pk_map[t["trade_id"]] = cur.lastrowid

    # Insert Deliveries
    for d in data["deliveries"]:
        trade_pk = trade_id_pk_map.get(d["trade_id"])
        if trade_pk:
            cur.execute(
                """INSERT INTO delivery_records 
                   (delivery_id, trade_id, scheduled_date, actual_date, delivered_quantity, variance_quantity, ticket_number, status)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    d["delivery_id"], trade_pk, d["scheduled_date"], d["actual_date"],
                    d["delivered_quantity"], d["variance_quantity"], d["ticket_number"], d["status"]
                ),
            )

    # Insert Invoices
    inv_id_pk_map = {}
    for inv in data["invoices"]:
        trade_pk = trade_id_pk_map.get(inv["trade_id"])
        cp_id = cp_id_map[inv["counterparty_code"]]
        if trade_pk and cp_id:
            cur.execute(
                """INSERT INTO invoices 
                   (invoice_number, trade_id, counterparty_id, invoice_type, invoice_date, due_date, invoiced_quantity, invoiced_amount, status)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    inv["invoice_number"], trade_pk, cp_id, inv["invoice_type"], inv["invoice_date"],
                    inv["due_date"], inv["invoiced_quantity"], inv["invoiced_amount"], inv["status"]
                ),
            )
            inv_id_pk_map[inv["invoice_number"]] = cur.lastrowid

    # Insert Settlements
    for s in data["settlements"]:
        inv_pk = inv_id_pk_map.get(s["invoice_number"])
        if inv_pk:
            cur.execute(
                """INSERT INTO settlements 
                   (settlement_ref, invoice_id, settlement_date, amount_settled, payment_method, reconciled)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (s["settlement_ref"], inv_pk, s["settlement_date"], s["amount_settled"], s["payment_method"], 1 if s["reconciled"] else 0),
            )

    # Run anomaly validations and insert exceptions
    print("[*] Running automated anomaly detection rules...")
    exceptions = run_all_validations(
        trades=data["trades"],
        deliveries=data["deliveries"],
        invoices=data["invoices"],
        settlements=data["settlements"],
        market_prices=data["market_prices"],
        as_of_date="2026-10-20",
    )

    for ex in exceptions:
        cur.execute(
            """INSERT INTO validation_exceptions 
               (rule_code, severity, entity_type, entity_id, description, suggested_action, status)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (
                ex["rule_code"], ex["severity"], ex["entity_type"], ex["entity_id"],
                ex["description"], ex.get("suggested_action"), ex.get("status", "NEW")
            ),
        )

    conn.commit()
    conn.close()
    print(f"[+] Seeding complete! Database saved to {db_path} with {len(data['trades'])} trades and {len(exceptions)} active exceptions.")


if __name__ == "__main__":
    seed_sqlite()
