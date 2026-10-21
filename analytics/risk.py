"""
Commodity Trading & Risk Analytics — Counterparty Risk & Credit Exposure Module.
Calculates Current MtM Exposure, Gross Credit Exposure, Cash Receivables Outstanding,
Credit Limit Utilization, and Counterparty Ranking.
"""

from typing import List, Dict, Any


def calculate_counterparty_exposure(
    counterparties: List[Dict[str, Any]],
    trades: List[Dict[str, Any]],
    invoices: List[Dict[str, Any]],
    settlements: List[Dict[str, Any]],
    market_prices: Dict[str, float],
) -> List[Dict[str, Any]]:
    """
    Computes Counterparty-level Credit Exposure:
    1. Positive Mark-to-Market (MtM) Exposure:
       Sum of positive MtM values across all open trades with this counterparty
       (if counterparty defaults today, positive MtM represents the replacement loss).
    2. Cash Receivables Outstanding:
       Sum of issued RECEIVABLE invoices minus settlements received for that counterparty.
    3. Gross Credit Exposure:
       Positive MtM Exposure + Outstanding Cash Receivables.
    4. Credit Limit Utilization:
       (Gross Credit Exposure / Credit Limit) * 100.
    """
    # Index settlements by invoice_id
    settled_by_invoice: Dict[str, float] = {}
    for s in settlements:
        inv_id = str(s.get("invoice_id"))
        settled_by_invoice[inv_id] = settled_by_invoice.get(inv_id, 0.0) + float(s.get("amount_settled", 0.0))

    # Calculate outstanding receivables by counterparty
    receivables_by_cp: Dict[str, float] = {}
    for inv in invoices:
        if inv.get("invoice_type") == "RECEIVABLE" and inv.get("status") not in ("CANCELLED", "PAID"):
            cp_code = inv.get("counterparty_code")
            inv_id = str(inv.get("id", inv.get("invoice_number")))
            invoiced_amt = float(inv.get("invoiced_amount", 0.0))
            paid_amt = settled_by_invoice.get(inv_id, 0.0)
            outstanding = max(0.0, invoiced_amt - paid_amt)
            receivables_by_cp[cp_code] = receivables_by_cp.get(cp_code, 0.0) + outstanding

    # Calculate MtM exposure by counterparty on open trades
    mtm_positive_by_cp: Dict[str, float] = {}
    net_mtm_by_cp: Dict[str, float] = {}
    open_trade_count_by_cp: Dict[str, int] = {}

    for t in trades:
        if t.get("status") in ("SETTLED", "CANCELLED"):
            continue

        cp_code = t.get("counterparty_code")
        cmd = t.get("commodity_code")
        qty = float(t.get("quantity", 0.0))
        trade_px = float(t.get("price", 0.0))
        bs = t.get("buy_sell", "BUY").upper()
        mkt_px = float(market_prices.get(cmd, trade_px))

        if bs == "BUY":
            mtm = qty * (mkt_px - trade_px)
        else:
            mtm = qty * (trade_px - mkt_px)

        open_trade_count_by_cp[cp_code] = open_trade_count_by_cp.get(cp_code, 0) + 1
        net_mtm_by_cp[cp_code] = net_mtm_by_cp.get(cp_code, 0.0) + mtm
        if mtm > 0:
            mtm_positive_by_cp[cp_code] = mtm_positive_by_cp.get(cp_code, 0.0) + mtm

    # Build exposure records
    results = []
    for cp in counterparties:
        code = cp["code"]
        credit_limit = float(cp.get("credit_limit", 10_000_000.0))
        pos_mtm = round(mtm_positive_by_cp.get(code, 0.0), 2)
        net_mtm = round(net_mtm_by_cp.get(code, 0.0), 2)
        receivables = round(receivables_by_cp.get(code, 0.0), 2)
        gross_exposure = round(pos_mtm + receivables, 2)
        utilization_pct = round((gross_exposure / credit_limit * 100), 2) if credit_limit > 0 else 0.0

        if utilization_pct >= 100.0:
            risk_status = "BREACHED"
        elif utilization_pct >= 80.0:
            risk_status = "WARNING"
        else:
            risk_status = "NORMAL"

        results.append({
            "counterparty_code": code,
            "counterparty_name": cp.get("name", code),
            "credit_rating": cp.get("credit_rating", "BBB"),
            "credit_limit": credit_limit,
            "positive_mtm_exposure": pos_mtm,
            "net_mtm_exposure": net_mtm,
            "outstanding_receivables": receivables,
            "gross_exposure": gross_exposure,
            "credit_utilization_pct": utilization_pct,
            "risk_status": risk_status,
            "open_trades_count": open_trade_count_by_cp.get(code, 0),
        })

    # Rank by gross exposure descending
    results.sort(key=lambda x: x["gross_exposure"], reverse=True)
    for rank, item in enumerate(results, start=1):
        item["exposure_rank"] = rank

    return results
