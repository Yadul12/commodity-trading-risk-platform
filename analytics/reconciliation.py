"""
Commodity Trading & Risk Analytics — Trade Lifecycle & Settlement Reconciliation Module.
Tracks the end-to-end chain: Trade -> Delivery -> Invoice -> Settlement,
computes settlement completion rates, delivery variances, and cash aging buckets.
"""

from typing import List, Dict, Any, Optional
from datetime import datetime, date


def calculate_lifecycle_reconciliation(
    trades: List[Dict[str, Any]],
    deliveries: List[Dict[str, Any]],
    invoices: List[Dict[str, Any]],
    settlements: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Reconciles trades across four lifecycle milestones:
    1. Executed Trade Book: Total active trade count and traded notional value.
    2. Physical Deliveries: Total confirmed delivered volume and variance against traded volume.
    3. Invoiced Billing: Total issued receivable & payable amounts.
    4. Settled Cash: Realized wire transfers and cash reconciliation.
    """
    active_trades = [t for t in trades if t.get("status") != "CANCELLED"]
    total_traded_notional = sum(float(t.get("quantity", 0)) * float(t.get("price", 0)) for t in active_trades)
    
    # Deliveries
    total_delivered_qty = sum(float(d.get("delivered_quantity", 0)) for d in deliveries if d.get("status") == "DELIVERED")
    total_delivery_variance = sum(float(d.get("variance_quantity", 0)) for d in deliveries)

    # Invoices
    total_invoiced_receivables = sum(
        float(inv.get("invoiced_amount", 0))
        for inv in invoices
        if inv.get("invoice_type") == "RECEIVABLE" and inv.get("status") != "CANCELLED"
    )
    total_invoiced_payables = sum(
        float(inv.get("invoiced_amount", 0))
        for inv in invoices
        if inv.get("invoice_type") == "PAYABLE" and inv.get("status") != "CANCELLED"
    )
    total_invoiced = total_invoiced_receivables + total_invoiced_payables

    # Settlements
    total_settled_cash = sum(float(s.get("amount_settled", 0)) for s in settlements if s.get("reconciled", True))

    # Settlement completion rate: Settled Cash vs Total Invoiced Amount
    completion_rate_pct = (
        round((total_settled_cash / total_invoiced) * 100, 2)
        if total_invoiced > 0
        else 0.0
    )

    # Status distribution
    status_counts: Dict[str, int] = {}
    for t in trades:
        st = t.get("status", "EXECUTED")
        status_counts[st] = status_counts.get(st, 0) + 1

    return {
        "total_trades_count": len(trades),
        "active_trades_count": len(active_trades),
        "total_traded_notional": round(total_traded_notional, 2),
        "total_delivered_quantity": round(total_delivered_qty, 2),
        "total_delivery_variance": round(total_delivery_variance, 2),
        "total_invoiced_amount": round(total_invoiced, 2),
        "total_invoiced_receivables": round(total_invoiced_receivables, 2),
        "total_invoiced_payables": round(total_invoiced_payables, 2),
        "total_settled_cash": round(total_settled_cash, 2),
        "settlement_completion_rate_pct": completion_rate_pct,
        "status_distribution": status_counts,
    }


def calculate_invoice_aging(
    invoices: List[Dict[str, Any]],
    settlements: List[Dict[str, Any]],
    as_of_date: Optional[str] = None
) -> Dict[str, Any]:
    """
    Computes Aging Buckets for outstanding unpaid invoice amounts:
    - Current (0 - 30 days past due or not yet due)
    - 31 - 60 days past due
    - 61 - 90 days past due
    - 90+ days past due
    """
    settled_map: Dict[str, float] = {}
    for s in settlements:
        inv_id = str(s.get("invoice_id"))
        settled_map[inv_id] = settled_map.get(inv_id, 0.0) + float(s.get("amount_settled", 0))

    today = date.fromisoformat(as_of_date) if as_of_date else date.today()

    buckets = {
        "current_0_30": 0.0,
        "past_due_31_60": 0.0,
        "past_due_61_90": 0.0,
        "past_due_90_plus": 0.0,
    }

    outstanding_list: List[Dict[str, Any]] = []

    for inv in invoices:
        if inv.get("status") in ("PAID", "CANCELLED"):
            continue

        inv_id = str(inv.get("id", inv.get("invoice_number")))
        invoiced_amt = float(inv.get("invoiced_amount", 0))
        paid_amt = settled_map.get(inv_id, 0)
        outstanding = max(0.0, invoiced_amt - paid_amt)

        if outstanding <= 0.01:
            continue

        due_date_str = inv.get("due_date")
        if isinstance(due_date_str, str):
            due_date = date.fromisoformat(due_date_str)
        elif isinstance(due_date_str, date):
            due_date = due_date_str
        else:
            due_date = today

        days_past_due = (today - due_date).days

        if days_past_due <= 30:
            buckets["current_0_30"] += outstanding
            bucket_label = "0-30 Days"
        elif days_past_due <= 60:
            buckets["past_due_31_60"] += outstanding
            bucket_label = "31-60 Days"
        elif days_past_due <= 90:
            buckets["past_due_61_90"] += outstanding
            bucket_label = "61-90 Days"
        else:
            buckets["past_due_90_plus"] += outstanding
            bucket_label = "90+ Days"

        outstanding_list.append({
            "invoice_number": inv.get("invoice_number"),
            "counterparty_code": inv.get("counterparty_code"),
            "invoice_type": inv.get("invoice_type"),
            "due_date": str(due_date),
            "days_past_due": max(0, days_past_due),
            "outstanding_amount": round(outstanding, 2),
            "bucket": bucket_label,
        })

    for k in buckets:
        buckets[k] = round(buckets[k], 2)

    return {
        "buckets": buckets,
        "total_outstanding_amount": round(sum(buckets.values()), 2),
        "invoices": outstanding_list,
    }
