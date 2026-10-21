"""
Commodity Trading & Risk Analytics — Deterministic Synthetic Data Generator.
Produces realistic ETRM trade books, market prices, delivery tickets, invoices,
and settlement records for Oil, Natural Gas, and Electricity.
All generated records are explicitly synthetic for demonstration and consulting evaluation.
"""

import random
from datetime import datetime, date, timedelta
from typing import Dict, List, Any


def get_static_reference_data() -> Dict[str, Any]:
    """Provides baseline commodity definitions and counterparties."""
    commodities = [
        {"code": "WTI_CRUDE", "name": "Crude Oil (WTI Cushing)", "sector": "Oil", "unit_of_measure": "bbl", "benchmark_price": 78.50, "volatility": 0.28},
        {"code": "BRENT_CRUDE", "name": "Brent Crude (North Sea)", "sector": "Oil", "unit_of_measure": "bbl", "benchmark_price": 82.40, "volatility": 0.26},
        {"code": "HENRY_HUB", "name": "Natural Gas (Henry Hub)", "sector": "Natural Gas", "unit_of_measure": "MMBtu", "benchmark_price": 2.85, "volatility": 0.42},
        {"code": "TTF_GAS", "name": "Dutch TTF Natural Gas", "sector": "Natural Gas", "unit_of_measure": "MMBtu", "benchmark_price": 11.20, "volatility": 0.48},
        {"code": "PJM_WEST", "name": "PJM Western Hub Power", "sector": "Electricity", "unit_of_measure": "MWh", "benchmark_price": 44.20, "volatility": 0.55},
        {"code": "ERCOT_NORTH", "name": "ERCOT North Hub Power", "sector": "Electricity", "unit_of_measure": "MWh", "benchmark_price": 38.75, "volatility": 0.65},
    ]

    counterparties = [
        {"code": "GLENCORE", "name": "Glencore Commodities AG", "credit_rating": "A-", "credit_limit": 25000000.0, "country": "Switzerland"},
        {"code": "TRAFIGURA", "name": "Trafigura Group Pte Ltd", "credit_rating": "BBB+", "credit_limit": 22000000.0, "country": "Singapore"},
        {"code": "VITOL", "name": "Vitol Energy Corp", "credit_rating": "A", "credit_limit": 30000000.0, "country": "Netherlands"},
        {"code": "BP_TRADING", "name": "BP Products North America", "credit_rating": "AA-", "credit_limit": 40000000.0, "country": "United States"},
        {"code": "SHELL_ENERGY", "name": "Shell Energy Americas", "credit_rating": "AA", "credit_limit": 45000000.0, "country": "United States"},
        {"code": "CHEVRON_SUPPLY", "name": "Chevron Supply & Trading", "credit_rating": "AA", "credit_limit": 35000000.0, "country": "United States"},
        {"code": "ENGIE_POWER", "name": "Engie Global Markets", "credit_rating": "BBB", "credit_limit": 15000000.0, "country": "France"},
        {"code": "NEXTERA_ENERGY", "name": "NextEra Energy Marketing", "credit_rating": "A-", "credit_limit": 20000000.0, "country": "United States"},
    ]

    return {"commodities": commodities, "counterparties": counterparties}


def generate_synthetic_dataset(seed: int = 42, trade_count: int = 120) -> Dict[str, Any]:
    """
    Generates a deterministic, fully relational synthetic dataset
    simulating the complete ETRM trade lifecycle.
    """
    random.seed(seed)
    ref = get_static_reference_data()
    commodities = ref["commodities"]
    counterparties = ref["counterparties"]

    cmd_map = {c["code"]: c for c in commodities}
    cp_map = {cp["code"]: cp for cp in counterparties}
    market_prices = {c["code"]: c["benchmark_price"] for c in commodities}

    # Reference date: mid-October 2026
    ref_date = date(2026, 10, 20)

    trades = []
    events = []
    deliveries = []
    invoices = []
    settlements = []

    statuses_pool = [
        ("SETTLED", 0.40),
        ("INVOICED", 0.22),
        ("DELIVERED", 0.15),
        ("CONFIRMED", 0.13),
        ("EXECUTED", 0.07),
        ("CANCELLED", 0.03),
    ]

    status_choices = []
    for st, weight in statuses_pool:
        status_choices.extend([st] * int(weight * 100))

    traders = ["T_HENDERSON", "T_VAZQUEZ", "T_CHEN", "T_KOWALSKI", "T_PATEL"]
    locations = {
        "WTI_CRUDE": "Cushing, OK Hub",
        "BRENT_CRUDE": "Sullom Voe Terminal",
        "HENRY_HUB": "Erath, LA Interconnect",
        "TTF_GAS": "Groningen Delivery Point",
        "PJM_WEST": "PJM PJM-W Interconnection",
        "ERCOT_NORTH": "ERCOT North 345kV Hub",
    }

    trade_seq = 1000

    for i in range(trade_count):
        trade_seq += 1
        trade_id = f"TRD-2026-{trade_seq}"
        cmd = random.choice(commodities)
        cp = random.choice(counterparties)
        bs = random.choice(["BUY", "SELL"])
        trade_type = random.choice(["PHYSICAL", "PHYSICAL", "PHYSICAL", "FINANCIAL"])
        trader = random.choice(traders)

        # Quantity range based on commodity
        if cmd["sector"] == "Oil":
            qty = float(random.choice([5000, 10000, 15000, 25000, 50000]))
        elif cmd["sector"] == "Natural Gas":
            qty = float(random.choice([10000, 25000, 50000, 75000, 100000]))
        else:  # Electricity
            qty = float(random.choice([1000, 2500, 5000, 8000]))

        # Price calculation with realistic spread
        base_px = cmd["benchmark_price"]
        spread_pct = random.uniform(-0.06, 0.06)
        px = round(base_px * (1 + spread_pct), 2)

        # Dates: trade date within past 60 days
        days_ago = random.randint(3, 58)
        trade_d = ref_date - timedelta(days=days_ago)
        deliv_start_d = trade_d + timedelta(days=random.randint(5, 15))
        deliv_end_d = deliv_start_d + timedelta(days=random.randint(3, 10))

        # Determine realistic status based on elapsed time
        if deliv_end_d < ref_date - timedelta(days=15):
            status = random.choice(["SETTLED", "SETTLED", "INVOICED"])
        elif deliv_end_d < ref_date:
            status = random.choice(["DELIVERED", "INVOICED", "SETTLED"])
        elif deliv_start_d <= ref_date <= deliv_end_d:
            status = random.choice(["CONFIRMED", "DELIVERED"])
        else:
            status = random.choice(["EXECUTED", "CONFIRMED"])

        # Inject 3% cancelled
        if random.random() < 0.03:
            status = "CANCELLED"

        notional = round(qty * px, 2)

        trade = {
            "id": i + 1,
            "trade_id": trade_id,
            "counterparty_code": cp["code"],
            "counterparty_name": cp["name"],
            "commodity_code": cmd["code"],
            "commodity_name": cmd["name"],
            "sector": cmd["sector"],
            "unit": cmd["unit_of_measure"],
            "trade_type": trade_type,
            "buy_sell": bs,
            "quantity": qty,
            "price": px,
            "notional_value": notional,
            "currency": "USD",
            "trade_date": trade_d.isoformat(),
            "execution_timestamp": f"{trade_d.isoformat()}T{random.randint(8,16):02d}:{random.randint(0,59):02d}:00Z",
            "delivery_start_date": deliv_start_d.isoformat(),
            "delivery_end_date": deliv_end_d.isoformat(),
            "delivery_location": locations.get(cmd["code"], "Hub Point"),
            "status": status,
            "trader_id": trader,
            "book": f"{cmd['sector'].upper().replace(' ', '_')}_BOOK",
        }
        trades.append(trade)

        # Build lifecycle events
        events.append({
            "trade_id": trade_id,
            "event_type": "EXECUTION",
            "from_status": None,
            "to_status": "EXECUTED",
            "timestamp": trade["execution_timestamp"],
            "performed_by": trader,
            "comments": "Trade executed via ICE/CME exchange or direct broker voice.",
        })

        if status != "EXECUTED" and status != "CANCELLED":
            events.append({
                "trade_id": trade_id,
                "event_type": "CONFIRMATION",
                "from_status": "EXECUTED",
                "to_status": "CONFIRMED",
                "timestamp": f"{trade_d.isoformat()}T17:30:00Z",
                "performed_by": "MIDDLE_OFFICE",
                "comments": "Electronic confirmation matched with counterparty.",
            })

        # Physical deliveries
        if status in ("DELIVERED", "INVOICED", "SETTLED") and trade_type == "PHYSICAL":
            deliv_id = f"DEL-{trade_seq}"
            # Small variance (+- 0.5% meter variance)
            variance = round(qty * random.uniform(-0.005, 0.005), 2)
            delivered_qty = round(qty + variance, 2)
            deliveries.append({
                "id": len(deliveries) + 1,
                "delivery_id": deliv_id,
                "trade_id": trade_id,
                "scheduled_date": deliv_start_d.isoformat(),
                "actual_date": deliv_end_d.isoformat(),
                "delivered_quantity": delivered_qty,
                "variance_quantity": variance,
                "ticket_number": f"TK-{deliv_id}-MTR",
                "status": "DELIVERED",
            })
            events.append({
                "trade_id": trade_id,
                "event_type": "DELIVERY_SCHEDULED",
                "from_status": "CONFIRMED",
                "to_status": "DELIVERED",
                "timestamp": f"{deliv_end_d.isoformat()}T23:59:00Z",
                "performed_by": "OPERATIONS_DESK",
                "comments": f"Physical delivery verified at terminal meter {locations.get(cmd['code'])}.",
            })

        # Invoices
        if status in ("INVOICED", "SETTLED"):
            inv_num = f"INV-2026-{trade_seq}"
            inv_type = "RECEIVABLE" if bs == "SELL" else "PAYABLE"
            inv_date = deliv_end_d + timedelta(days=2)
            due_date = inv_date + timedelta(days=20)
            invoiced_qty = qty
            invoiced_amt = notional

            invoices.append({
                "id": len(invoices) + 1,
                "invoice_number": inv_num,
                "trade_id": trade_id,
                "counterparty_code": cp["code"],
                "invoice_type": inv_type,
                "invoice_date": inv_date.isoformat(),
                "due_date": due_date.isoformat(),
                "invoiced_quantity": invoiced_qty,
                "invoiced_amount": invoiced_amt,
                "status": "PAID" if status == "SETTLED" else "ISSUED",
            })
            events.append({
                "trade_id": trade_id,
                "event_type": "INVOICE_GENERATED",
                "from_status": "DELIVERED",
                "to_status": "INVOICED",
                "timestamp": f"{inv_date.isoformat()}T09:00:00Z",
                "performed_by": "SETTLEMENT_DESK",
                "comments": f"Commercial invoice {inv_num} dispatched to counterparty treasury.",
            })

        # Settlements
        if status == "SETTLED":
            settle_ref = f"STL-{trade_seq}"
            settle_date = deliv_end_d + timedelta(days=random.randint(12, 22))
            settlements.append({
                "id": len(settlements) + 1,
                "settlement_ref": settle_ref,
                "invoice_id": len(invoices),
                "invoice_number": f"INV-2026-{trade_seq}",
                "settlement_date": settle_date.isoformat(),
                "amount_settled": notional,
                "payment_method": "FEDWIRE_USD",
                "reconciled": True,
            })
            events.append({
                "trade_id": trade_id,
                "event_type": "SETTLEMENT_RECEIVED",
                "from_status": "INVOICED",
                "to_status": "SETTLED",
                "timestamp": f"{settle_date.isoformat()}T14:15:00Z",
                "performed_by": "TREASURY_OPS",
                "comments": f"Cash settlement confirmed via Fedwire reference {settle_ref}.",
            })

    # -------------------------------------------------------------
    # DELIBERATELY INJECT ANOMALIES FOR CTRM AUDITING DEMONSTRATION
    # -------------------------------------------------------------
    # 1. Deliberate Duplicate Trade
    dup_origin = trades[10]
    dup_trade = dict(dup_origin)
    trade_seq += 1
    dup_trade["id"] = len(trades) + 1
    dup_trade["trade_id"] = f"TRD-2026-{trade_seq}"
    dup_trade["execution_timestamp"] = dup_origin["execution_timestamp"].replace(":00Z", ":45Z")
    dup_trade["status"] = "EXECUTED"
    trades.append(dup_trade)

    # 2. Deliberate Price Spike Anomaly
    spike_trade = trades[22]
    spike_trade["price"] = round(spike_trade["price"] * 1.85, 2)  # 85% price spike
    spike_trade["notional_value"] = round(spike_trade["quantity"] * spike_trade["price"], 2)

    # 3. Deliberate Missing Delivery
    trades[35]["trade_type"] = "PHYSICAL"
    trades[35]["status"] = "CONFIRMED"
    trades[35]["delivery_end_date"] = (ref_date - timedelta(days=8)).isoformat()
    # Ensure no delivery ticket exists for trades[35]

    # 4. Deliberate Invoiced without Delivery
    invoiced_no_deliv_trade = trades[45]
    invoiced_no_deliv_trade["status"] = "INVOICED"
    invoices.append({
        "id": len(invoices) + 1,
        "invoice_number": f"INV-2026-ANOM-45",
        "trade_id": invoiced_no_deliv_trade["trade_id"],
        "counterparty_code": invoiced_no_deliv_trade["counterparty_code"],
        "invoice_type": "RECEIVABLE" if invoiced_no_deliv_trade["buy_sell"] == "SELL" else "PAYABLE",
        "invoice_date": (ref_date - timedelta(days=5)).isoformat(),
        "due_date": (ref_date + timedelta(days=15)).isoformat(),
        "invoiced_quantity": invoiced_no_deliv_trade["quantity"],
        "invoiced_amount": invoiced_no_deliv_trade["notional_value"],
        "status": "ISSUED",
    })

    # 5. Deliberate Settlement Mismatch (Partial payment discrepancy)
    if len(settlements) > 5:
        target_stl = settlements[3]
        target_stl["amount_settled"] = round(target_stl["amount_settled"] - 8450.0, 2)

    return {
        "metadata": {
            "synthetic_disclaimer": "ALL DATA GENERATED SYNTHETICALLY FOR DEMO & EVALUATION",
            "as_of_date": ref_date.isoformat(),
            "total_trades": len(trades),
        },
        "commodities": commodities,
        "counterparties": counterparties,
        "market_prices": market_prices,
        "trades": trades,
        "events": events,
        "deliveries": deliveries,
        "invoices": invoices,
        "settlements": settlements,
    }
