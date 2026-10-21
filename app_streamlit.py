"""
Commodity Trading & Risk Analytics Platform — Streamlit Dashboard Application.
Tailored for ETRM/CTRM Consulting demonstration (CMART Solutions).
Features:
- Executive Summary KPIs & Synthetic Data Disclaimers
- Daily Trading Volumes & P&L Attribution Trends
- Commodity Exposure & Mark-to-Market Analysis
- Counterparty Risk Ranking & Credit Limit Monitoring
- Trade Lifecycle Settlement Monitoring
- Interactive Trade Book with Drill-down & Exception Queue
- CSV Exports
"""

import streamlit as st
import pandas as pd
import numpy as np
import plotly.express as px
import plotly.graph_objects as go
from datetime import datetime, date
import os
import sys

# Ensure local imports work
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from data.generator import generate_synthetic_dataset
from analytics.pnl import (
    calculate_commodity_positions,
    calculate_unrealized_pnl,
    calculate_realized_pnl,
)
from analytics.risk import calculate_counterparty_exposure
from analytics.reconciliation import calculate_lifecycle_reconciliation, calculate_invoice_aging
from analytics.anomalies import run_all_validations

# Page Configuration
st.set_page_config(
    page_title="Commodity Trading & Risk Analytics (ETRM/CTRM)",
    page_icon="⚡",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Load data with caching
@st.cache_data
def load_data():
    dataset = generate_synthetic_dataset(seed=42, trade_count=120)
    return dataset

data = load_data()
trades_df = pd.DataFrame(data["trades"])
deliveries_df = pd.DataFrame(data["deliveries"])
invoices_df = pd.DataFrame(data["invoices"])
settlements_df = pd.DataFrame(data["settlements"])
commodities_df = pd.DataFrame(data["commodities"])
counterparties_df = pd.DataFrame(data["counterparties"])
market_prices = data["market_prices"]

# Compute Analytics
commodity_summary = calculate_commodity_positions(data["trades"])
unrealized_res = calculate_unrealized_pnl(data["trades"], market_prices)
realized_res = calculate_realized_pnl(data["trades"])
cp_exposures = calculate_counterparty_exposure(
    counterparties=data["counterparties"],
    trades=data["trades"],
    invoices=data["invoices"],
    settlements=data["settlements"],
    market_prices=market_prices,
)
recon_summary = calculate_lifecycle_reconciliation(
    trades=data["trades"],
    deliveries=data["deliveries"],
    invoices=data["invoices"],
    settlements=data["settlements"],
)
exceptions = run_all_validations(
    trades=data["trades"],
    deliveries=data["deliveries"],
    invoices=data["invoices"],
    settlements=data["settlements"],
    market_prices=market_prices,
    as_of_date="2026-10-20",
)

# ----------------- SIDEBAR FILTERS -----------------
st.sidebar.title("CTRM Risk Controls")
st.sidebar.caption("ETRM Analytics Workstation · CMART Solutions")

st.sidebar.markdown("---")
selected_commodities = st.sidebar.multiselect(
    "Filter by Commodity",
    options=list(market_prices.keys()),
    default=list(market_prices.keys()),
)

selected_counterparties = st.sidebar.multiselect(
    "Filter by Counterparty",
    options=counterparties_df["code"].unique(),
    default=counterparties_df["code"].unique(),
)

selected_statuses = st.sidebar.multiselect(
    "Filter by Trade Status",
    options=trades_df["status"].unique(),
    default=trades_df["status"].unique(),
)

# Apply filters to trade book
filtered_trades_df = trades_df[
    (trades_df["commodity_code"].isin(selected_commodities))
    & (trades_df["counterparty_code"].isin(selected_counterparties))
    & (trades_df["status"].isin(selected_statuses))
]

st.sidebar.markdown("---")
st.sidebar.info(
    "**Synthetic Data Notice**: All trade bookings, counterparty entities, "
    "and meter records are simulated synthetic test fixtures for portfolio "
    "demonstration only."
)

# ----------------- TOP BANNER -----------------
st.title("Commodity Trading & Risk Analytics Platform")
st.markdown(
    "**End-to-End ETRM/CTRM Lifecycle Engine**: Trade Capture · Mark-to-Market Valuation · "
    "Credit Exposure · Physical Reconciliation · Anomaly Surveillance"
)

# ----------------- EXECUTIVE SUMMARY KPIS -----------------
kpi1, kpi2, kpi3, kpi4, kpi5, kpi6 = st.columns(6)

total_notional = filtered_trades_df["notional_value"].sum()
realized_pnl = realized_res["total_realized_pnl"]
unrealized_pnl = unrealized_res["total_unrealized_pnl"]
total_pnl = realized_pnl + unrealized_pnl
gross_exposure = sum(cp["gross_exposure"] for cp in cp_exposures)
completion_rate = recon_summary["settlement_completion_rate_pct"]

kpi1.metric("Total Notional", f"${total_notional:,.0f}")
kpi2.metric("Realized P&L", f"${realized_pnl:,.0f}", delta=f"{len(filtered_trades_df[filtered_trades_df['status']=='SETTLED'])} Settled")
kpi3.metric("Unrealized MtM", f"${unrealized_pnl:,.0f}", delta=f"{total_pnl:,.0f} Total Combined")
kpi4.metric("Gross Credit Exposure", f"${gross_exposure:,.0f}")
kpi5.metric("Settlement Completion", f"{completion_rate:.1f}%")
kpi6.metric("Active Exceptions", f"{len(exceptions)}", delta_color="inverse")

st.markdown("---")

# ----------------- TABS INTERFACE -----------------
tab_pnl, tab_risk, tab_recon, tab_trades, tab_exceptions, tab_sql = st.tabs([
    "📈 P&L & Trading Trends",
    "🛡️ Counterparty Exposure",
    "🔄 Settlement & Lifecycle",
    "📋 Trade Book & Blotter",
    "⚠️ Data Quality Exceptions",
    "🔍 SQL Analytics Reference",
])

# TAB 1: P&L & TRENDS
with tab_pnl:
    col_chart1, col_chart2 = st.columns([2, 1])
    
    with col_chart1:
        st.subheader("Daily Trading Volume & Notional")
        daily_trades = filtered_trades_df.groupby("trade_date").agg({
            "notional_value": "sum",
            "quantity": "count",
        }).reset_index().rename(columns={"quantity": "trade_count"})
        
        fig_vol = px.bar(
            daily_trades,
            x="trade_date",
            y="notional_value",
            hover_data=["trade_count"],
            title="Daily Notional Volume Traded (USD)",
            color_discrete_sequence=["#0284c7"]
        )
        fig_vol.update_layout(template="plotly_dark", height=380)
        st.plotly_chart(fig_vol, use_container_width=True)

    with col_chart2:
        st.subheader("Commodity Exposure Share")
        cmd_notional = filtered_trades_df.groupby("commodity_code")["notional_value"].sum().reset_index()
        fig_pie = px.pie(
            cmd_notional,
            names="commodity_code",
            values="notional_value",
            hole=0.45,
            title="Notional Share by Commodity"
        )
        fig_pie.update_layout(template="plotly_dark", height=380)
        st.plotly_chart(fig_pie, use_container_width=True)

    st.subheader("Commodity Position Matrix & Benchmark Mark-to-Market")
    pos_rows = []
    for cmd_code, p in commodity_summary.items():
        mkt_px = market_prices.get(cmd_code, 0.0)
        unreal_val = unrealized_res["by_commodity"].get(cmd_code, 0.0)
        real_val = realized_res["by_commodity"].get(cmd_code, 0.0)
        pos_rows.append({
            "Commodity": cmd_code,
            "Benchmark Price ($)": f"${mkt_px:.2f}",
            "Gross Buy Qty": f"{p['buy_volume']:,.0f}",
            "Gross Sell Qty": f"{p['sell_volume']:,.0f}",
            "Net Open Position": f"{p['net_position']:,.0f}",
            "VWAP Buy ($)": f"${p['vwap_buy']:.2f}",
            "VWAP Sell ($)": f"${p['vwap_sell']:.2f}",
            "Realized P&L ($)": f"${real_val:,.2f}",
            "Unrealized MtM ($)": f"${unreal_val:,.2f}",
        })
    st.dataframe(pd.DataFrame(pos_rows), use_container_width=True)

# TAB 2: COUNTERPARTY EXPOSURE
with tab_risk:
    st.subheader("Counterparty Credit Exposure & Limit Monitoring")
    cp_df = pd.DataFrame(cp_exposures)
    
    fig_risk = px.bar(
        cp_df,
        x="counterparty_code",
        y=["positive_mtm_exposure", "outstanding_receivables"],
        title="Counterparty Credit Exposure Breakdown (MtM + Unpaid Receivables)",
        barmode="stack",
        color_discrete_sequence=["#38bdf8", "#f59e0b"]
    )
    fig_risk.update_layout(template="plotly_dark", height=400)
    st.plotly_chart(fig_risk, use_container_width=True)

    st.dataframe(
        cp_df[[
            "exposure_rank", "counterparty_code", "counterparty_name", "credit_rating",
            "credit_limit", "gross_exposure", "credit_utilization_pct", "risk_status"
        ]],
        use_container_width=True
    )

# TAB 3: SETTLEMENT RECONCILIATION
with tab_recon:
    st.subheader("Trade-to-Settlement Lifecycle Funnel")
    r_col1, r_col2, r_col3, r_col4 = st.columns(4)
    r_col1.metric("1. Traded Notional", f"${recon_summary['total_traded_notional']:,.0f}")
    r_col2.metric("2. Delivered Volume", f"{recon_summary['total_delivered_quantity']:,.0f} units")
    r_col3.metric("3. Invoiced Balance", f"${recon_summary['total_invoiced_amount']:,.0f}")
    r_col4.metric("4. Settled Cash", f"${recon_summary['total_settled_cash']:,.0f}", f"{completion_rate:.1f}% Realized")

    aging_res = calculate_invoice_aging(data["invoices"], data["settlements"], as_of_date="2026-10-20")
    st.subheader("Outstanding Receivables Aging Analysis")
    aging_df = pd.DataFrame([aging_res["buckets"]])
    st.bar_chart(aging_df.T)

# TAB 4: TRADE BOOK BLOTTER
with tab_trades:
    st.subheader(f"Trade Book Blotter ({len(filtered_trades_df)} records)")
    
    # Download button
    csv_data = filtered_trades_df.to_csv(index=False).encode("utf-8")
    st.download_button("📥 Download Filtered Trade Book (CSV)", csv_data, "ctrm_trade_book.csv", "text/csv")
    
    st.dataframe(
        filtered_trades_df[[
            "trade_id", "trade_date", "counterparty_code", "commodity_code",
            "buy_sell", "trade_type", "quantity", "price", "notional_value", "status"
        ]],
        use_container_width=True
    )

# TAB 5: EXCEPTIONS QUEUE
with tab_exceptions:
    st.subheader(f"CTRM Surveillance Exception Queue ({len(exceptions)} active)")
    ex_df = pd.DataFrame(exceptions)
    st.dataframe(
        ex_df[["severity", "rule_code", "entity_type", "entity_id", "description", "suggested_action"]],
        use_container_width=True
    )

# TAB 6: SQL ANALYTICS REFERENCE
with tab_sql:
    st.subheader("Core Analytical SQL Implementations")
    st.markdown("The `/sql/` directory contains complete, optimized SQL queries supporting this platform:")
    st.code("-- Query 01: End-to-End Lifecycle Reconciliation\n-- Query 02: Counterparty Exposure Ranking with Window Functions (DENSE_RANK)\n-- Query 03: Daily P&L and Mark-to-Market Attribution\n-- Query 04: Duplicate Trade and 3-Sigma Price Spike Detection\n-- Query 05: Settlement Aging Buckets & Liquidity\n-- Query 06: EXPLAIN ANALYZE Performance Tuning Benchmarks", language="sql")
