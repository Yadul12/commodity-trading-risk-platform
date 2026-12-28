"""Static GitHub Pages build script for Commodity Trading & Risk Analytics Platform (ETRM/CTRM).

Reads deterministically from the canonical Python generator and analytics modules
(zero third-party pip dependencies required), writes 6 compact strict RFC 8259 JSON
snapshots under docs/data/, copies static_site/ assets into docs/, and generates
docs/.nojekyll for GitHub Pages deployment.
"""

from __future__ import annotations

import json
import math
import shutil
import sys
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from analytics.anomalies import run_all_validations  # noqa: E402
from analytics.pnl import (  # noqa: E402
    calculate_commodity_positions,
    calculate_realized_pnl,
    calculate_unrealized_pnl,
)
from analytics.reconciliation import (  # noqa: E402
    calculate_invoice_aging,
    calculate_lifecycle_reconciliation,
)
from analytics.risk import calculate_counterparty_exposure  # noqa: E402
from data.generator import generate_synthetic_dataset  # noqa: E402

STATIC_SRC = ROOT / "static_site"
DOCS_DIR = ROOT / "docs"
DATA_DIR = DOCS_DIR / "data"
SQL_DIR = ROOT / "sql"

SEED = 42
TRADE_COUNT = 120
AS_OF_DATE = "2026-10-20"
VAR_Z_95 = 1.64485


def _sanitize_json(obj: Any) -> Any:
    """Recursively replace non-finite floats with None for strict RFC 8259 output."""
    if isinstance(obj, float):
        return obj if math.isfinite(obj) else None
    if isinstance(obj, dict):
        return {str(k): _sanitize_json(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_sanitize_json(v) for v in obj]
    return obj


def _write_json(path: Path, payload: Any) -> int:
    clean = _sanitize_json(payload)
    text = json.dumps(clean, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8")
    return len(text.encode("utf-8"))


def _parse_sql_meta(sql_text: str, filename: str) -> dict[str, str]:
    """Extract metadata comments from canonical SQL script headers."""
    lines = sql_text.splitlines()
    title = filename
    purpose_lines: list[str] = []
    decision_lines: list[str] = []
    tech_lines: list[str] = []
    section = ""
    for line in lines:
        s = line.strip()
        if not s.startswith("--"):
            break
        body = s.lstrip("-").strip()
        if body.startswith("===") or body.startswith("---"):
            continue
        if body.startswith("QUERY ") and ":" in body:
            title = body.split(":", 1)[1].strip()
            continue
        if body.startswith("BUSINESS PURPOSE:"):
            section = "purpose"
            continue
        if body.startswith("BUSINESS DECISION SUPPORTED:"):
            section = "decision"
            continue
        if body.startswith("TECHNICAL HIGHLIGHTS:"):
            section = "tech"
            continue
        if not body:
            continue
        if section == "purpose":
            purpose_lines.append(body)
        elif section == "decision":
            decision_lines.append(body)
        elif section == "tech":
            tech_lines.append(body.lstrip("•* ").strip())
    return {
        "title": title,
        "business_purpose": " ".join(purpose_lines),
        "business_decision": " ".join(decision_lines),
        "techniques": "; ".join(tech_lines),
    }


def _build_payloads() -> dict[str, Any]:
    ds = generate_synthetic_dataset(seed=SEED, trade_count=TRADE_COUNT)
    commodities = ds["commodities"]
    counterparties = ds["counterparties"]
    market_prices = ds["market_prices"]
    trades = ds["trades"]
    events = ds["events"]
    deliveries = ds["deliveries"]
    invoices = ds["invoices"]
    settlements = ds["settlements"]

    cmd_map = {c["code"]: c for c in commodities}
    cp_map = {c["code"]: c for c in counterparties}
    sector_by_commodity = {c["code"]: c["sector"] for c in commodities}

    positions = calculate_commodity_positions(trades)
    unrealized_res = calculate_unrealized_pnl(trades, market_prices)
    realized_res = calculate_realized_pnl(trades)
    cp_exposures = calculate_counterparty_exposure(
        counterparties=counterparties,
        trades=trades,
        invoices=invoices,
        settlements=settlements,
        market_prices=market_prices,
    )
    recon = calculate_lifecycle_reconciliation(
        trades=trades,
        deliveries=deliveries,
        invoices=invoices,
        settlements=settlements,
    )
    aging = calculate_invoice_aging(invoices, settlements, as_of_date=AS_OF_DATE)
    raw_exceptions = run_all_validations(
        trades=trades,
        deliveries=deliveries,
        invoices=invoices,
        settlements=settlements,
        market_prices=market_prices,
        as_of_date=AS_OF_DATE,
    )

    gross_exposure_total = round(sum(cp["gross_exposure"] for cp in cp_exposures), 2)
    sev_counts = Counter(e["severity"] for e in raw_exceptions)
    rule_counts = Counter(e["rule_code"] for e in raw_exceptions)

    # --- 1. overview_pnl.json ---
    notional_by_cmd: dict[str, float] = defaultdict(float)
    trade_count_by_cmd: dict[str, int] = defaultdict(int)
    daily_agg: dict[str, dict[str, Any]] = defaultdict(
        lambda: {"notional_value": 0.0, "buy_notional": 0.0, "sell_notional": 0.0, "trade_count": 0}
    )
    for t in trades:
        if t["status"] == "CANCELLED":
            continue
        cmd = t["commodity_code"]
        val = float(t["notional_value"])
        notional_by_cmd[cmd] += val
        trade_count_by_cmd[cmd] += 1
        d = daily_agg[t["trade_date"]]
        d["notional_value"] += val
        if t["buy_sell"] == "BUY":
            d["buy_notional"] += val
        else:
            d["sell_notional"] += val
        d["trade_count"] += 1

    commodity_rows = []
    sector_agg: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "notional_traded": 0.0,
            "realized_pnl": 0.0,
            "unrealized_pnl": 0.0,
            "open_notional_abs": 0.0,
            "parametric_var_95_1d": 0.0,
            "trade_count": 0,
            "commodities": [],
        }
    )
    for c in commodities:
        code = c["code"]
        pos = positions.get(code, {})
        bench = float(c["benchmark_price"])
        ann_vol = float(c["volatility"])
        open_vol = float(pos.get("open_volume", 0.0))
        open_notional_abs = round(abs(open_vol) * bench, 2)
        daily_vol = ann_vol / math.sqrt(252.0)
        var_95_1d = round(open_notional_abs * daily_vol * VAR_Z_95, 2)
        real_pnl = round(float(realized_res["by_commodity"].get(code, 0.0)), 2)
        unr_pnl = round(float(unrealized_res["by_commodity"].get(code, 0.0)), 2)
        comb_pnl = round(real_pnl + unr_pnl, 2)
        cmd_notional = round(notional_by_cmd.get(code, 0.0), 2)
        commodity_rows.append(
            {
                "code": code,
                "name": c["name"],
                "sector": c["sector"],
                "unit_of_measure": c["unit_of_measure"],
                "benchmark_price": bench,
                "volatility": ann_vol,
                "daily_vol_pct": round(daily_vol * 100.0, 2),
                "trade_count": trade_count_by_cmd.get(code, 0),
                "buy_volume": round(float(pos.get("buy_volume", 0.0)), 2),
                "sell_volume": round(float(pos.get("sell_volume", 0.0)), 2),
                "net_position": round(float(pos.get("net_position", 0.0)), 2),
                "open_volume": round(open_vol, 2),
                "open_notional_abs": open_notional_abs,
                "parametric_var_95_1d": var_95_1d,
                "vwap_buy": round(float(pos.get("vwap_buy", 0.0)), 2),
                "vwap_sell": round(float(pos.get("vwap_sell", 0.0)), 2),
                "notional_traded": cmd_notional,
                "realized_pnl": real_pnl,
                "unrealized_pnl": unr_pnl,
                "total_combined_pnl": comb_pnl,
            }
        )
        s = sector_agg[c["sector"]]
        s["notional_traded"] += cmd_notional
        s["realized_pnl"] += real_pnl
        s["unrealized_pnl"] += unr_pnl
        s["open_notional_abs"] += open_notional_abs
        s["parametric_var_95_1d"] += var_95_1d
        s["trade_count"] += trade_count_by_cmd.get(code, 0)
        s["commodities"].append(code)

    sector_summary = [
        {
            "sector": sec,
            "notional_traded": round(v["notional_traded"], 2),
            "realized_pnl": round(v["realized_pnl"], 2),
            "unrealized_pnl": round(v["unrealized_pnl"], 2),
            "total_combined_pnl": round(v["realized_pnl"] + v["unrealized_pnl"], 2),
            "open_notional_abs": round(v["open_notional_abs"], 2),
            "parametric_var_95_1d": round(v["parametric_var_95_1d"], 2),
            "trade_count": v["trade_count"],
            "commodities": v["commodities"],
        }
        for sec, v in sector_agg.items()
    ]

    daily_series = []
    cum = 0.0
    for d_str in sorted(daily_agg.keys()):
        row = daily_agg[d_str]
        cum += row["notional_value"]
        daily_series.append(
            {
                "trade_date": d_str,
                "notional_value": round(row["notional_value"], 2),
                "buy_notional": round(row["buy_notional"], 2),
                "sell_notional": round(row["sell_notional"], 2),
                "trade_count": row["trade_count"],
                "cumulative_notional": round(cum, 2),
            }
        )

    overview_pnl = {
        "kpis": {
            "active_trades_count": recon["active_trades_count"],
            "total_trades_count": recon["total_trades_count"],
            "total_traded_notional": recon["total_traded_notional"],
            "realized_pnl": realized_res["total_realized_pnl"],
            "unrealized_pnl": unrealized_res["total_unrealized_pnl"],
            "total_combined_pnl": round(realized_res["total_realized_pnl"] + unrealized_res["total_unrealized_pnl"], 2),
            "gross_credit_exposure": gross_exposure_total,
            "settlement_completion_rate_pct": recon["settlement_completion_rate_pct"],
            "active_exceptions_count": len(raw_exceptions),
            "critical_exceptions_count": sev_counts.get("CRITICAL", 0),
            "settled_trade_count": realized_res["settled_trade_count"],
            "total_parametric_var_95_1d": round(sum(r["parametric_var_95_1d"] for r in commodity_rows), 2),
        },
        "commodities": commodity_rows,
        "daily_series": daily_series,
        "sector_summary": sector_summary,
    }

    # --- 2. risk_counterparty.json ---
    cp_rows = []
    for cp in cp_exposures:
        code = cp["counterparty_code"]
        meta_cp = cp_map.get(code, {})
        share = round((cp["gross_exposure"] / gross_exposure_total * 100.0), 2) if gross_exposure_total > 0 else 0.0
        cp_rows.append(
            {
                **cp,
                "country": meta_cp.get("country", ""),
                "remaining_headroom": round(cp["credit_limit"] - cp["gross_exposure"], 2),
                "portfolio_exposure_share_pct": share,
            }
        )

    risk_counterparty = {
        "counterparties": cp_rows,
        "stress_presets": [
            {"id": "baseline", "label": "Baseline (0%)", "shocks": {"Oil": 0, "Natural Gas": 0, "Electricity": 0}},
            {"id": "oil_supply", "label": "Oil Supply Shock (+20% Oil, +10% Gas)", "shocks": {"Oil": 20, "Natural Gas": 10, "Electricity": 0}},
            {"id": "demand_slump", "label": "Demand Slump (-20% Oil, -15% Gas, -10% Power)", "shocks": {"Oil": -20, "Natural Gas": -15, "Electricity": -10}},
            {"id": "winter_power", "label": "Winter Power Spike (+15% Gas, +25% Power)", "shocks": {"Oil": 0, "Natural Gas": 15, "Electricity": 25}},
            {"id": "stagflation", "label": "Broad Stagflation (+15% All)", "shocks": {"Oil": 15, "Natural Gas": 15, "Electricity": 15}},
        ],
        "market_prices": market_prices,
        "sector_by_commodity": sector_by_commodity,
    }

    # --- 3. lifecycle_settlement.json ---
    as_of = date.fromisoformat(AS_OF_DATE)
    unpaid_enriched = []
    due_windows = {
        "Overdue": {"count": 0, "amount": 0.0},
        "Due in 1-7d": {"count": 0, "amount": 0.0},
        "Due in 8-14d": {"count": 0, "amount": 0.0},
        "Due in 15+d": {"count": 0, "amount": 0.0},
    }
    for inv in aging["invoices"]:
        days_to_due = (date.fromisoformat(inv["due_date"]) - as_of).days
        if days_to_due < 0:
            win = "Overdue"
        elif days_to_due <= 7:
            win = "Due in 1-7d"
        elif days_to_due <= 14:
            win = "Due in 8-14d"
        else:
            win = "Due in 15+d"
        due_windows[win]["count"] += 1
        due_windows[win]["amount"] = round(due_windows[win]["amount"] + inv["outstanding_amount"], 2)
        unpaid_enriched.append({**inv, "days_to_due": days_to_due, "due_window": win})

    unpaid_enriched.sort(key=lambda x: (x["days_to_due"], -x["outstanding_amount"]))

    trade_by_id = {t["trade_id"]: t for t in trades}
    deliv_by_cmd: dict[str, dict[str, Any]] = defaultdict(
        lambda: {"delivery_count": 0, "delivered_quantity": 0.0, "net_variance_quantity": 0.0, "max_abs_var_pct": 0.0}
    )
    deliv_tickets = []
    for d in deliveries:
        t = trade_by_id.get(d["trade_id"], {})
        cmd = t.get("commodity_code", "UNKNOWN")
        sched_qty = float(t.get("quantity", 0.0))
        var_qty = float(d["variance_quantity"])
        var_pct = round((var_qty / sched_qty * 100.0), 3) if sched_qty > 0 else 0.0
        agg = deliv_by_cmd[cmd]
        agg["delivery_count"] += 1
        agg["delivered_quantity"] += float(d["delivered_quantity"])
        agg["net_variance_quantity"] += var_qty
        agg["max_abs_var_pct"] = max(agg["max_abs_var_pct"], abs(var_pct))
        deliv_tickets.append(
            {
                "delivery_id": d["delivery_id"],
                "trade_id": d["trade_id"],
                "commodity_code": cmd,
                "counterparty_code": t.get("counterparty_code", ""),
                "actual_date": d["actual_date"],
                "scheduled_quantity": round(sched_qty, 2),
                "delivered_quantity": round(float(d["delivered_quantity"]), 2),
                "variance_quantity": round(var_qty, 2),
                "variance_pct": var_pct,
            }
        )
    deliv_tickets.sort(key=lambda x: abs(x["variance_pct"]), reverse=True)

    delivery_summary_by_commodity = [
        {
            "commodity_code": cmd,
            "unit": cmd_map.get(cmd, {}).get("unit_of_measure", ""),
            "delivery_count": v["delivery_count"],
            "delivered_quantity": round(v["delivered_quantity"], 2),
            "net_variance_quantity": round(v["net_variance_quantity"], 2),
            "max_abs_var_pct": round(v["max_abs_var_pct"], 3),
        }
        for cmd, v in sorted(deliv_by_cmd.items())
    ]

    settled_by_inv_num: dict[str, float] = defaultdict(float)
    for s in settlements:
        if s.get("reconciled", True):
            settled_by_inv_num[s["invoice_number"]] += float(s["amount_settled"])

    cp_stl: dict[str, dict[str, Any]] = defaultdict(
        lambda: {"receivables_invoiced": 0.0, "payables_invoiced": 0.0, "settled_cash": 0.0, "invoice_count": 0}
    )
    for inv in invoices:
        if inv["status"] == "CANCELLED":
            continue
        c_row = cp_stl[inv["counterparty_code"]]
        c_row["invoice_count"] += 1
        if inv["invoice_type"] == "RECEIVABLE":
            c_row["receivables_invoiced"] += float(inv["invoiced_amount"])
        else:
            c_row["payables_invoiced"] += float(inv["invoiced_amount"])
        c_row["settled_cash"] += settled_by_inv_num.get(inv["invoice_number"], 0.0)

    counterparty_settlement_summary = []
    for code, v in sorted(cp_stl.items()):
        total_inv = v["receivables_invoiced"] + v["payables_invoiced"]
        outstanding = max(0.0, total_inv - v["settled_cash"])
        pct = round((v["settled_cash"] / total_inv * 100.0), 2) if total_inv > 0 else 0.0
        counterparty_settlement_summary.append(
            {
                "counterparty_code": code,
                "invoice_count": v["invoice_count"],
                "receivables_invoiced": round(v["receivables_invoiced"], 2),
                "payables_invoiced": round(v["payables_invoiced"], 2),
                "total_invoiced": round(total_inv, 2),
                "settled_cash": round(v["settled_cash"], 2),
                "outstanding_balance": round(outstanding, 2),
                "completion_pct": pct,
            }
        )

    lifecycle_settlement = {
        "reconciliation": recon,
        "aging": {
            "buckets": aging["buckets"],
            "total_outstanding_amount": aging["total_outstanding_amount"],
            "unpaid_count": len(unpaid_enriched),
            "invoices": unpaid_enriched,
        },
        "due_window_distribution": [
            {"window": k, "count": v["count"], "amount": v["amount"]} for k, v in due_windows.items()
        ],
        "delivery_summary_by_commodity": delivery_summary_by_commodity,
        "top_delivery_variances": deliv_tickets[:20],
        "counterparty_settlement_summary": counterparty_settlement_summary,
    }

    # --- 4. trade_blotter.json ---
    events_by_trade: dict[str, list[dict[str, str]]] = defaultdict(list)
    for ev in events:
        events_by_trade[ev["trade_id"]].append(
            {
                "event_type": ev["event_type"],
                "to_status": ev["to_status"],
                "timestamp": ev["timestamp"],
                "performed_by": ev["performed_by"],
                "comments": ev["comments"],
            }
        )

    blotter_trades = []
    trader_agg: dict[str, dict[str, Any]] = defaultdict(
        lambda: {"trade_count": 0, "active_count": 0, "notional_traded": 0.0, "mtm_pnl": 0.0, "realized_pnl": 0.0}
    )
    for t in trades:
        cmd = t["commodity_code"]
        bench = float(market_prices.get(cmd, t["price"]))
        qty = float(t["quantity"])
        px = float(t["price"])
        bs = t["buy_sell"]
        st = t["status"]
        notional = float(t["notional_value"])
        if st in ("SETTLED", "CANCELLED"):
            mtm = 0.0
        else:
            mtm = round(qty * (bench - px) if bs == "BUY" else qty * (px - bench), 2)
        if st == "SETTLED":
            margin_pct = 0.04 if bs == "SELL" else 0.035
            real = round(notional * margin_pct, 2)
        else:
            real = 0.0
        t_row = {
            "trade_id": t["trade_id"],
            "trade_date": t["trade_date"],
            "counterparty_code": t["counterparty_code"],
            "counterparty_name": t["counterparty_name"],
            "commodity_code": cmd,
            "commodity_name": t["commodity_name"],
            "sector": t["sector"],
            "unit": t["unit"],
            "trade_type": t["trade_type"],
            "buy_sell": bs,
            "quantity": qty,
            "price": px,
            "notional_value": notional,
            "delivery_start_date": t["delivery_start_date"],
            "delivery_end_date": t["delivery_end_date"],
            "delivery_location": t["delivery_location"],
            "status": st,
            "trader_id": t["trader_id"],
            "book": t["book"],
            "benchmark_price": bench,
            "mtm_pnl": mtm,
            "realized_pnl": real,
            "events": events_by_trade.get(t["trade_id"], []),
        }
        blotter_trades.append(t_row)

        tr = trader_agg[t["trader_id"]]
        tr["trade_count"] += 1
        if st != "CANCELLED":
            tr["active_count"] += 1
            tr["notional_traded"] += notional
            tr["mtm_pnl"] += mtm
            tr["realized_pnl"] += real

    blotter_trades.sort(key=lambda x: (x["trade_date"], x["trade_id"]), reverse=True)
    trader_summary = [
        {
            "trader_id": tid,
            "trade_count": v["trade_count"],
            "active_count": v["active_count"],
            "notional_traded": round(v["notional_traded"], 2),
            "mtm_pnl": round(v["mtm_pnl"], 2),
            "realized_pnl": round(v["realized_pnl"], 2),
        }
        for tid, v in sorted(trader_agg.items(), key=lambda kv: kv[1]["notional_traded"], reverse=True)
    ]

    trade_blotter = {"trades": blotter_trades, "trader_summary": trader_summary}

    # --- 5. surveillance_sql.json ---
    exceptions_list = []
    for idx, ex in enumerate(raw_exceptions, start=1):
        exceptions_list.append(
            {
                "id": f"EX-{idx:03d}",
                "rule_code": ex["rule_code"],
                "severity": ex["severity"],
                "entity_type": ex["entity_type"],
                "entity_id": ex["entity_id"],
                "related_entity_id": ex.get("related_entity_id"),
                "description": ex["description"],
                "suggested_action": ex.get("suggested_action", ""),
                "status": ex.get("status", "NEW"),
            }
        )

    sql_scripts = []
    for p in sorted(SQL_DIR.glob("*.sql")):
        text = p.read_text(encoding="utf-8")
        meta = _parse_sql_meta(text, p.name)
        sql_scripts.append(
            {
                "id": p.stem.split("_", 1)[0],
                "filename": p.name,
                "title": meta["title"],
                "business_purpose": meta["business_purpose"],
                "business_decision": meta["business_decision"],
                "techniques": meta["techniques"],
                "sql_code": text,
            }
        )

    schema_lineage = [
        {"table": "counterparties", "row_count": len(counterparties), "primary_key": "id / code", "key_indexes": "UNIQUE(code)", "purpose": "Master entity registry with credit rating, limit, and country."},
        {"table": "commodities", "row_count": len(commodities), "primary_key": "id / code", "key_indexes": "UNIQUE(code)", "purpose": "Reference products across Oil, Natural Gas, and Electricity with UoM."},
        {"table": "market_prices", "row_count": len(commodities), "primary_key": "id", "key_indexes": "UNIQUE(commodity_id, price_date)", "purpose": "Benchmark EOD settle prices and annualized 30-day volatilities."},
        {"table": "trade_book", "row_count": len(trades), "primary_key": "id / trade_id", "key_indexes": "ix_trades_date_commodity, ix_trades_cp_status", "purpose": "Core ETRM trade register capturing execution, delivery window, and status."},
        {"table": "trade_events", "row_count": len(events), "primary_key": "id", "key_indexes": "INDEX(trade_id)", "purpose": "Immutable audit trail tracking lifecycle transitions and actors."},
        {"table": "delivery_records", "row_count": len(deliveries), "primary_key": "id / delivery_id", "key_indexes": "UNIQUE(delivery_id), INDEX(trade_id)", "purpose": "Physical terminal meter tickets, delivered qty, and volume variance."},
        {"table": "invoices", "row_count": len(invoices), "primary_key": "id / invoice_number", "key_indexes": "UNIQUE(invoice_number), INDEX(due_date)", "purpose": "AR/AP commercial billing linked to trades and counterparties."},
        {"table": "settlements", "row_count": len(settlements), "primary_key": "id / settlement_ref", "key_indexes": "UNIQUE(settlement_ref), INDEX(invoice_id)", "purpose": "Fedwire cash settlement postings and reconciliation status flags."},
        {"table": "validation_exceptions", "row_count": len(raw_exceptions), "primary_key": "id", "key_indexes": "INDEX(rule_code, status, entity_id)", "purpose": "Surveillance audit queue populated by automated anomaly rules."},
    ]

    explain_benchmarks = [
        {
            "scenario": "A. Intraday Blotter Filter (30d WTI_CRUDE)",
            "baseline_plan": "Seq Scan on trade_book (15,400 rows filtered)",
            "baseline_time_ms": 8.25,
            "baseline_buffers": 412,
            "index_ddl": "CREATE INDEX ix_trades_date_commodity ON trade_book (trade_date DESC, commodity_id);",
            "optimized_plan": "Index Scan using ix_trades_date_commodity",
            "optimized_time_ms": 0.41,
            "optimized_buffers": 8,
            "improvement": "95.0% faster · 98.1% fewer buffer reads",
        },
        {
            "scenario": "B. Open Counterparty Credit Aggregation",
            "baseline_plan": "Full table scan filtering SETTLED/CANCELLED",
            "baseline_time_ms": None,
            "baseline_buffers": None,
            "index_ddl": "CREATE INDEX ix_trades_cp_status ON trade_book (counterparty_id, status) INCLUDE (notional_value);",
            "optimized_plan": "Index-Only Scan (Heap Fetches: 0)",
            "optimized_time_ms": None,
            "optimized_buffers": 0,
            "improvement": "Covering index eliminates table heap reads completely",
        },
    ]

    surveillance_sql = {
        "exceptions": exceptions_list,
        "by_rule": dict(rule_counts),
        "by_severity": dict(sev_counts),
        "triage_disclosure": (
            "All anomaly flags are synthetic analyst-triage signals generated by deterministic surveillance rules — "
            "NOT confirmed fraud or verified accounting errors. In particular, INVOICE_NO_DELIVERY flags both financial "
            "contracts that inherently lack physical terminal meter tickets and the deliberately injected premature "
            "physical invoice INV-2026-ANOM-45. Five deliberate audit anomalies are seeded: DUP_TRADE (1), "
            "PRICE_SPIKE (1, +85%), MISSING_DELIVERY (2 including injected physical gap), INVOICE_NO_DELIVERY (INV-2026-ANOM-45), "
            "and SETTLEMENT_MISMATCH (-$8,450 wire discrepancy)."
        ),
        "sql_scripts": sql_scripts,
        "schema_lineage": schema_lineage,
        "explain_benchmarks": explain_benchmarks,
    }

    # --- 6. metadata.json ---
    metadata = {
        "project_name": "Commodity Trading & Risk Analytics Platform (ETRM / CTRM)",
        "short_name": "CTRM Risk Workbench",
        "repository": "https://github.com/Yadul12/commodity-trading-risk-platform",
        "live_url": "https://yadul12.github.io/commodity-trading-risk-platform/",
        "as_of_date": AS_OF_DATE,
        "built_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "generator_params": {"seed": SEED, "trade_count": TRADE_COUNT, "total_trades_with_injected_dup": len(trades)},
        "synthetic_disclosure": (
            "100% synthetic demonstration data generated deterministically via data/generator.py (seed=42, 120 base "
            "trades + 1 injected duplicate = 121 trades). All counterparty names, benchmark prices, meter tickets, "
            "invoices, and settlements are fictional evaluation fixtures."
        ),
        "static_architecture_disclosure": (
            "This GitHub Pages site runs entirely from pre-computed static JSON snapshots and client-side JavaScript. "
            "No live PostgreSQL, SQLite, Python, or Streamlit backend is required at runtime."
        ),
        "modeling_caveats": [
            "Realized P&L uses the repository's modeled closed physical/financial margin assumption (4.0% on SETTLED SELL trades, 3.5% on SETTLED BUY trades) rather than paired FIFO/LIFO inventory matching.",
            "1-Day 95% Parametric VaR is an illustrative normal-approximation estimate: |Open Volume| × Benchmark Price × (σ_annual / √252) × 1.64485, excluding cross-commodity correlations.",
            "Credit exposure uses positive Mark-to-Market replacement cost + unpaid RECEIVABLE invoices without collateral netting or CSA thresholds.",
            "Surveillance exceptions are analyst-triage signals, not confirmed fraud or regulatory violations.",
            "SQL benchmark metrics in Tab F are illustrative EXPLAIN (ANALYZE, BUFFERS) plans documented in sql/06_query_performance_and_explain_analyze.sql.",
        ],
        "formulas": [
            {"name": "Trade Notional Value", "expression": "Quantity × Execution Price"},
            {"name": "Open Net Position", "expression": "Σ(Open BUY Qty) − Σ(Open SELL Qty), excluding SETTLED and CANCELLED"},
            {"name": "Unrealized MtM P&L", "expression": "BUY: Qty × (Benchmark − Exec Price) | SELL: Qty × (Exec Price − Benchmark)"},
            {"name": "Realized P&L (Modeled)", "expression": "SETTLED Notional × (4.0% SELL / 3.5% BUY)"},
            {"name": "Gross Credit Exposure", "expression": "Σ max(0, Open Trade MtM) + Unpaid RECEIVABLE Invoices"},
            {"name": "Credit Limit Utilization", "expression": "(Gross Credit Exposure / Credit Limit) × 100%"},
            {"name": "Settlement Completion Rate", "expression": "(Reconciled Settled Cash / Total Invoiced Amount) × 100%"},
            {"name": "1-Day 95% Parametric VaR", "expression": "|Open Vol| × Benchmark × (σ_annual / √252) × 1.64485"},
        ],
    }

    return {
        "metadata.json": metadata,
        "overview_pnl.json": overview_pnl,
        "risk_counterparty.json": risk_counterparty,
        "lifecycle_settlement.json": lifecycle_settlement,
        "trade_blotter.json": trade_blotter,
        "surveillance_sql.json": surveillance_sql,
    }


def build() -> dict[str, int]:
    """Generate docs/ directory with static frontend, .nojekyll, and strict JSON snapshots."""
    if not STATIC_SRC.is_dir():
        raise FileNotFoundError(f"Missing static frontend source directory: {STATIC_SRC}")

    if DOCS_DIR.exists():
        shutil.rmtree(DOCS_DIR)
    shutil.copytree(STATIC_SRC, DOCS_DIR)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DOCS_DIR / ".nojekyll").write_text("", encoding="utf-8")

    payloads = _build_payloads()
    sizes: dict[str, int] = {}
    for fname, obj in payloads.items():
        if fname == "metadata.json":
            continue
        sizes[fname] = _write_json(DATA_DIR / fname, obj)

    payloads["metadata.json"]["files"] = [
        {"name": f"data/{k}", "bytes": v, "kb": round(v / 1024.0, 2)} for k, v in sizes.items()
    ]
    sizes["metadata.json"] = _write_json(DATA_DIR / "metadata.json", payloads["metadata.json"])

    # Validate required artifacts exist
    required = [
        DOCS_DIR / "index.html",
        DOCS_DIR / ".nojekyll",
        DOCS_DIR / "assets" / "css" / "workbench.css",
        DOCS_DIR / "assets" / "js" / "workbench.js",
        *[DATA_DIR / fname for fname in payloads],
    ]
    missing = [str(p) for p in required if not p.is_file()]
    if missing:
        raise RuntimeError(f"Static build validation failed; missing files: {missing}")

    total_bytes = sum(sizes.values())
    print("Commodity Trading & Risk static site built successfully into docs/")
    for fname, b in sizes.items():
        print(f"  docs/data/{fname}: {b / 1024.0:.1f} KB")
    print(f"  TOTAL JSON PAYLOAD: {total_bytes / 1024.0:.1f} KB")
    return sizes


if __name__ == "__main__":
    build()
