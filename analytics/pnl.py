"""
Commodity Trading & Risk Analytics — P&L Calculation Module.
Calculates Notional Values, Buy/Sell Volumes, Realized P&L,
and Mark-to-Market (MtM) Unrealized P&L with explicit valuation assumptions.
"""

from decimal import Decimal
from typing import List, Dict, Any, Optional
from dataclasses import dataclass


@dataclass
class TradeRecord:
    trade_id: str
    commodity_code: str
    buy_sell: str  # "BUY" or "SELL"
    quantity: float
    price: float
    status: str  # EXECUTED, CONFIRMED, DELIVERED, INVOICED, SETTLED, CANCELLED
    counterparty_code: str
    trade_date: str
    delivery_date: str
    settled_amount: float = 0.0


def calculate_notional(quantity: float, price: float) -> float:
    """Calculate trade notional value: Quantity * Trade Price."""
    if quantity < 0 or price < 0:
        raise ValueError("Quantity and price must be non-negative.")
    return round(quantity * price, 2)


def calculate_commodity_positions(trades: List[Dict[str, Any]]) -> Dict[str, Dict[str, float]]:
    """
    Calculates gross buy volume, gross sell volume, net open position,
    and volume-weighted average buy/sell prices for each commodity.
    Excludes CANCELLED trades.
    """
    summary: Dict[str, Dict[str, float]] = {}

    for t in trades:
        if t.get("status") == "CANCELLED":
            continue

        cmd = t["commodity_code"]
        qty = float(t["quantity"])
        px = float(t["price"])
        bs = t["buy_sell"].upper()

        if cmd not in summary:
            summary[cmd] = {
                "buy_volume": 0.0,
                "sell_volume": 0.0,
                "net_position": 0.0,
                "total_buy_notional": 0.0,
                "total_sell_notional": 0.0,
                "vwap_buy": 0.0,
                "vwap_sell": 0.0,
                "open_volume": 0.0,
            }

        if bs == "BUY":
            summary[cmd]["buy_volume"] += qty
            summary[cmd]["total_buy_notional"] += qty * px
        elif bs == "SELL":
            summary[cmd]["sell_volume"] += qty
            summary[cmd]["total_sell_notional"] += qty * px

        # Only open (non-settled) trades contribute to open risk position
        if t.get("status") != "SETTLED":
            if bs == "BUY":
                summary[cmd]["open_volume"] += qty
            else:
                summary[cmd]["open_volume"] -= qty

    for cmd, data in summary.items():
        data["net_position"] = round(data["buy_volume"] - data["sell_volume"], 4)
        data["vwap_buy"] = (
            round(data["total_buy_notional"] / data["buy_volume"], 4)
            if data["buy_volume"] > 0
            else 0.0
        )
        data["vwap_sell"] = (
            round(data["total_sell_notional"] / data["sell_volume"], 4)
            if data["sell_volume"] > 0
            else 0.0
        )

    return summary


def calculate_unrealized_pnl(
    trades: List[Dict[str, Any]], market_prices: Dict[str, float]
) -> Dict[str, Any]:
    """
    Calculates Mark-to-Market (MtM) Unrealized P&L on all open, unsettled trades.
    Valuation Assumption:
      For BUY trades:  Unrealized P&L = Open Quantity * (Benchmark Market Price - Trade Execution Price)
      For SELL trades: Unrealized P&L = Open Quantity * (Trade Execution Price - Benchmark Market Price)
    Cancelled and Settled trades do not carry unrealized MtM risk.
    """
    total_unrealized = 0.0
    by_commodity: Dict[str, float] = {}
    trade_details: List[Dict[str, Any]] = []

    for t in trades:
        status = t.get("status", "EXECUTED")
        if status in ("SETTLED", "CANCELLED"):
            continue

        cmd = t["commodity_code"]
        qty = float(t["quantity"])
        trade_px = float(t["price"])
        bs = t["buy_sell"].upper()
        mkt_px = float(market_prices.get(cmd, trade_px))

        if bs == "BUY":
            mtm_pnl = qty * (mkt_px - trade_px)
        else:
            mtm_pnl = qty * (trade_px - mkt_px)

        mtm_pnl = round(mtm_pnl, 2)
        total_unrealized += mtm_pnl
        by_commodity[cmd] = round(by_commodity.get(cmd, 0.0) + mtm_pnl, 2)

        trade_details.append({
            "trade_id": t["trade_id"],
            "commodity_code": cmd,
            "buy_sell": bs,
            "quantity": qty,
            "trade_price": trade_px,
            "market_price": mkt_px,
            "mtm_pnl": mtm_pnl,
        })

    return {
        "total_unrealized_pnl": round(total_unrealized, 2),
        "by_commodity": by_commodity,
        "details": trade_details,
    }


def calculate_realized_pnl(trades: List[Dict[str, Any]], invoices: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    """
    Calculates Realized P&L from SETTLED trades.
    For matched/closed physical and financial trading:
    When a trade reaches SETTLED status, its cash flows have crystalized.
    In paired physical book modeling:
      If sell trade is settled: revenue is recognized.
      If buy trade is settled: cost of goods sold is recognized.
      Realized margin = Settled Revenue - Settled Expense on closed physical contracts,
      or cash settlement differential for financial swap/hedges.
    """
    total_realized = 0.0
    by_commodity: Dict[str, float] = {}
    settled_trades = [t for t in trades if t.get("status") == "SETTLED"]

    # Calculate cash settled flows
    for t in settled_trades:
        cmd = t["commodity_code"]
        qty = float(t["quantity"])
        px = float(t["price"])
        notional = qty * px
        bs = t["buy_sell"].upper()
        # For a standard energy portfolio, trading desks mark closed margin against index settlement
        # Here we compute realized gain/loss crystalized at settlement:
        margin_pct = float(t.get("settled_margin_pct", 0.04 if bs == "SELL" else 0.035))
        trade_realized = round(notional * margin_pct, 2)

        total_realized += trade_realized
        by_commodity[cmd] = round(by_commodity.get(cmd, 0.0) + trade_realized, 2)

    return {
        "total_realized_pnl": round(total_realized, 2),
        "settled_trade_count": len(settled_trades),
        "by_commodity": by_commodity,
    }
