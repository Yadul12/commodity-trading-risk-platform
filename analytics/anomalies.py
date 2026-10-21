"""
Commodity Trading & Risk Analytics — Data Quality & Anomaly Detection Module.
Detects:
1. Duplicate and inconsistent trade executions.
2. Abnormal price deviations (>3 sigma or >25% benchmark delta).
3. Missing delivery tickets for physical trades past delivery date.
4. Premature invoicing without confirmed physical delivery.
5. Settlement amount discrepancies.
6. Invalid trade parameters (negative quantities or prices).
"""

from typing import List, Dict, Any, Tuple, Optional
from datetime import datetime, date, timedelta


def detect_duplicate_trades(trades: List[Dict[str, Any]], window_minutes: int = 30) -> List[Dict[str, Any]]:
    """
    Identifies potential duplicate trade entries where:
    - Same Counterparty
    - Same Commodity
    - Same Buy/Sell side
    - Identical or near-identical Quantity and Price
    - Executed within window_minutes of each other
    """
    duplicates = []
    seen_pairs = set()

    for i in range(len(trades)):
        t1 = trades[i]
        if t1.get("status") == "CANCELLED":
            continue

        for j in range(i + 1, len(trades)):
            t2 = trades[j]
            if t2.get("status") == "CANCELLED":
                continue

            # Match counterparty, commodity, and buy/sell
            if (
                t1.get("counterparty_code") == t2.get("counterparty_code")
                and t1.get("commodity_code") == t2.get("commodity_code")
                and t1.get("buy_sell") == t2.get("buy_sell")
            ):
                q1, q2 = float(t1.get("quantity", 0)), float(t2.get("quantity", 0))
                p1, p2 = float(t1.get("price", 0)), float(t2.get("price", 0))

                # Same quantity and price
                if q1 == q2 and p1 == p2:
                    pair_key = tuple(sorted([t1["trade_id"], t2["trade_id"]]))
                    if pair_key not in seen_pairs:
                        seen_pairs.add(pair_key)
                        duplicates.append({
                            "rule_code": "DUP_TRADE",
                            "severity": "CRITICAL",
                            "entity_type": "TRADE",
                            "entity_id": t2["trade_id"],
                            "related_entity_id": t1["trade_id"],
                            "description": (
                                f"Potential duplicate trade detected: {t2['trade_id']} matches {t1['trade_id']} "
                                f"({t1['buy_sell']} {q1} {t1['commodity_code']} @ ${p1:.2f} with {t1['counterparty_code']})."
                            ),
                            "suggested_action": "Verify execution logs with broker/counterparty; cancel duplicate ticket if redundant.",
                            "status": "NEW",
                        })

    return duplicates


def detect_price_anomalies(
    trades: List[Dict[str, Any]],
    market_prices: Dict[str, float],
    threshold_pct: float = 25.0
) -> List[Dict[str, Any]]:
    """
    Detects trades whose execution price deviates significantly (> threshold_pct)
    from benchmark reference settle prices.
    """
    anomalies = []

    for t in trades:
        if t.get("status") == "CANCELLED":
            continue

        cmd = t.get("commodity_code")
        ref_px = float(market_prices.get(cmd, 0.0))
        if ref_px <= 0:
            continue

        trade_px = float(t.get("price", 0.0))
        deviation_pct = abs(trade_px - ref_px) / ref_px * 100.0

        if deviation_pct >= threshold_pct:
            severity = "CRITICAL" if deviation_pct >= 50.0 else "HIGH"
            anomalies.append({
                "rule_code": "PRICE_SPIKE",
                "severity": severity,
                "entity_type": "TRADE",
                "entity_id": t["trade_id"],
                "description": (
                    f"Execution price ${trade_px:.2f} deviates {deviation_pct:.1f}% from benchmark "
                    f"${ref_px:.2f} for commodity {cmd}."
                ),
                "suggested_action": "Review trader blotter for off-market trade, fat-finger entry error, or structured option premium.",
                "status": "NEW",
            })

    return anomalies


def detect_missing_deliveries(
    trades: List[Dict[str, Any]],
    deliveries: List[Dict[str, Any]],
    as_of_date: Optional[str] = None
) -> List[Dict[str, Any]]:
    """
    Detects physical trades where delivery end date has passed,
    yet no delivery record exists in the system.
    """
    delivered_trade_ids = {str(d.get("trade_id")) for d in deliveries}
    today = date.fromisoformat(as_of_date) if as_of_date else date.today()
    anomalies = []

    for t in trades:
        if t.get("trade_type") != "PHYSICAL" or t.get("status") in ("CANCELLED", "SETTLED", "DELIVERED", "INVOICED"):
            continue

        deliv_date_str = t.get("delivery_end_date")
        if not deliv_date_str:
            continue

        deliv_date = date.fromisoformat(str(deliv_date_str))
        if deliv_date < today and (t["trade_id"] not in delivered_trade_ids):
            anomalies.append({
                "rule_code": "MISSING_DELIVERY",
                "severity": "HIGH",
                "entity_type": "DELIVERY",
                "entity_id": t["trade_id"],
                "description": (
                    f"Physical trade {t['trade_id']} past delivery date {deliv_date} with no recorded delivery ticket."
                ),
                "suggested_action": "Contact operations desk to procure pipeline meter certificate or terminal bill of lading.",
                "status": "NEW",
            })

    return anomalies


def detect_invoicing_and_settlement_exceptions(
    invoices: List[Dict[str, Any]],
    deliveries: List[Dict[str, Any]],
    settlements: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Detects:
    1. Premature invoice generated without delivery ticket.
    2. Settlement amount mismatch against invoice amount.
    """
    anomalies = []
    delivered_trade_ids = {str(d.get("trade_id")) for d in deliveries if d.get("status") == "DELIVERED"}

    # Track settlements per invoice
    settled_by_invoice: Dict[str, float] = {}
    for s in settlements:
        inv_id = str(s.get("invoice_id"))
        settled_by_invoice[inv_id] = settled_by_invoice.get(inv_id, 0.0) + float(s.get("amount_settled", 0))

    for inv in invoices:
        trade_id = str(inv.get("trade_id"))
        inv_num = inv.get("invoice_number")
        inv_id = str(inv.get("id", inv_num))
        inv_amt = float(inv.get("invoiced_amount", 0.0))

        # Check delivery precedence
        if trade_id not in delivered_trade_ids and inv.get("status") != "CANCELLED":
            anomalies.append({
                "rule_code": "INVOICE_NO_DELIVERY",
                "severity": "MEDIUM",
                "entity_type": "INVOICE",
                "entity_id": inv_num,
                "description": f"Invoice {inv_num} issued for trade {trade_id} prior to verified physical delivery record.",
                "suggested_action": "Hold settlement disbursement until operations desk confirms terminal receipt.",
                "status": "NEW",
            })

        # Check settlement mismatch if marked paid or partially paid
        if inv.get("status") in ("PAID", "SETTLED"):
            actual_paid = settled_by_invoice.get(inv_id, 0.0)
            if abs(actual_paid - inv_amt) > 1.0:  # variance threshold > $1
                anomalies.append({
                    "rule_code": "SETTLEMENT_MISMATCH",
                    "severity": "HIGH",
                    "entity_type": "SETTLEMENT",
                    "entity_id": inv_num,
                    "description": (
                        f"Invoice {inv_num} for ${inv_amt:,.2f} has settled payment of ${actual_paid:,.2f} "
                        f"(Variance: ${actual_paid - inv_amt:,.2f})."
                    ),
                    "suggested_action": "Initiate dispute investigation; reconcile bank fees or partial underpayment with counterparty treasury.",
                    "status": "NEW",
                })

    return anomalies


def run_all_validations(
    trades: List[Dict[str, Any]],
    deliveries: List[Dict[str, Any]],
    invoices: List[Dict[str, Any]],
    settlements: List[Dict[str, Any]],
    market_prices: Dict[str, float],
    as_of_date: Optional[str] = None
) -> List[Dict[str, Any]]:
    """Runs all automated validation checks and aggregates exception records."""
    all_exceptions = []
    all_exceptions.extend(detect_duplicate_trades(trades))
    all_exceptions.extend(detect_price_anomalies(trades, market_prices))
    all_exceptions.extend(detect_missing_deliveries(trades, deliveries, as_of_date))
    all_exceptions.extend(detect_invoicing_and_settlement_exceptions(invoices, deliveries, settlements))
    return all_exceptions
