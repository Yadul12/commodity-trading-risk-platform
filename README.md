# Commodity Trading & Risk Analytics Platform (ETRM/CTRM)

[![Automated Tests](https://img.shields.io/badge/tests-12%20passed-success)](run_tests.py)
[![Python](https://img.shields.io/badge/python-3.10%2B-blue)](https://www.python.org/)
[![Database](https://img.shields.io/badge/database-PostgreSQL%20%7C%20SQLite-indigo)](sql/)
[![Docker](https://img.shields.io/badge/docker--compose-ready-blueviolet)](docker-compose.yml)

An enterprise-grade **Energy & Commodity Trading and Risk Management (ETRM / CTRM)** analytics platform engineered for consulting evaluation at **CMART Solutions**. This platform models the complete trade lifecycle from trade execution through physical delivery, invoicing, and cash settlement, computes quantitative risk metrics (Realized P&L, Mark-to-Market Unrealized P&L, Gross Credit Exposure), screens for operational anomalies, and presents actionable intelligence through an interactive dashboard.

> **DISCLAIMER**: All trades, counterparty entities, meter delivery tickets, and settlement payments generated in this platform are **100% synthetic** and designed specifically for portfolio evaluation and technical assessment.

---

## 1. System Architecture

```text
 ┌────────────────────────────────────────────────────────────────────────────────┐
 │                            INPUT DATA GENERATION LAYER                         │
 │   Deterministic Synthetic ETRM Generator (Crude Oil, Natural Gas, Electricity) │
 └──────────────────────────────────────┬─────────────────────────────────────────┘
                                        │
                                        ▼
 ┌────────────────────────────────────────────────────────────────────────────────┐
 │                      PERSISTENT RELATIONAL SCHEMA (PostgreSQL)                 │
 │   • counterparties     • commodities       • market_prices   • trade_book      │
 │   • trade_events       • delivery_records  • invoices        • settlements     │
 │   • validation_exceptions (Surveillance Audit Log)                             │
 └──────────────────────────────────────┬─────────────────────────────────────────┘
                                        │
                    ┌───────────────────┴───────────────────┐
                    ▼                                       ▼
 ┌──────────────────────────────────────┐  ┌──────────────────────────────────────┐
 │     QUANTITATIVE ANALYTICS ENGINE    │  │       ANALYTICAL SQL REPOSITORY      │
 │  • P&L Attribution (Realized vs MtM) │  │  • 01_trade_lifecycle_reconciliation │
 │  • Net & Open Position Aggregator    │  │  • 02_counterparty_exposure_ranking  │
 │  • Credit Exposure & Limit Headroom  │  │  • 03_daily_pnl_mark_to_market       │
 │  • Lifecycle Reconciliation & Aging  │  │  • 04_duplicate_anomaly_detection   │
 │  • Anomaly & Surveillance Rules      │  │  • 05_settlement_aging_cash_recon    │
 └──────────────────┬───────────────────┘  │  • 06_performance_explain_analyze   │
                    │                      └──────────────────┬───────────────────┘
                    ▼                                         ▼
 ┌────────────────────────────────────────────────────────────────────────────────┐
 │                         INTERACTIVE CTRM DASHBOARD                             │
 │   • Executive KPI Ribbon (Notional, Realized/MtM P&L, Credit Exposure)         │
 │   • Interactive Trade Blotter with Lifecycle Modal & CSV Export                │
 │   • Counterparty Credit Risk Matrix with Limit Utilization Tiers               │
 │   • Physical Meter Variance & Invoice Aging Breakdown                          │
 │   • Real-Time Anomaly Exception Queue with Resolution Workflow                 │
 │   • Stress-Testing Simulation & Embedded SQL Analytics Workbench               │
 └────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Normalized Data Model

The relational database is fully normalized with foreign keys, composite indexes, and integrity constraints:

```text
  [counterparties] 1 ────< N [trade_book] N >──── 1 [commodities]
         │                          │                       │
         │                          ├────< 1:N [trade_events]
         │                          ├────< 1:N [delivery_records]
         │                          │                       │
         └────< 1:N [invoices] <────┘                       └───< 1:N [market_prices]
                       │
                       └───< 1:N [settlements]

  [validation_exceptions] (System audit trail for anomalies & surveillance)
```

### Table Definitions:
1. `counterparties`: Credit ratings (`AAA` to `BBB-`), credit limits ($15M–$45M), operating country, and activity status.
2. `commodities`: Traded commodities across **Crude Oil** (`WTI_CRUDE`, `BRENT_CRUDE`), **Natural Gas** (`HENRY_HUB`, `TTF_GAS`), and **Electricity** (`PJM_WEST`, `ERCOT_NORTH`) with standard Units of Measure (`bbl`, `MMBtu`, `MWh`).
3. `market_prices`: Benchmark end-of-day settle prices, daily high/low, and 30-day historical volatilities.
4. `trade_book`: Core trade register capturing `trade_id`, trade side (`BUY`/`SELL`), contract type (`PHYSICAL`/`FINANCIAL`), trade quantity, execution price, notional value, delivery window, and lifecycle status (`EXECUTED`, `CONFIRMED`, `DELIVERED`, `INVOICED`, `SETTLED`, `CANCELLED`).
5. `trade_events`: Timestamped audit trail tracking transitions between lifecycle stages.
6. `delivery_records`: Terminal meter readings, scheduled vs actual delivery dates, delivered volume, and volume variances.
7. `invoices`: Accounts Receivable (`RECEIVABLE`) and Accounts Payable (`PAYABLE`) billing records with due dates and payment terms.
8. `settlements`: Cash wire transfer references, payment dates, settled amounts, and reconciliation flags.
9. `validation_exceptions`: Active surveillance queue capturing rule violations (`DUP_TRADE`, `PRICE_SPIKE`, `MISSING_DELIVERY`, `INVOICE_NO_DELIVERY`, `SETTLEMENT_MISMATCH`).

---

## 3. Business Logic & Mathematical Formulas

### 1. Trade Notional Value
$$\text{Notional Value} = \text{Contract Quantity} \times \text{Execution Price}$$

### 2. Open Risk Position
$$\text{Open Net Position}_{\text{commodity}} = \sum_{t \in \text{Open BUY}} \text{Qty}_t - \sum_{t \in \text{Open SELL}} \text{Qty}_t$$
*Note: Cancelled and fully settled trades are excluded from open market exposure to avoid double-counting.*

### 3. Mark-to-Market (MtM) Unrealized P&L
Valued for all unsettled contracts against prevailing exchange benchmark settle curves:
$$\text{MtM}_{\text{BUY}} = \text{Open Quantity} \times (\text{Benchmark Settle Price} - \text{Execution Price})$$
$$\text{MtM}_{\text{SELL}} = \text{Open Quantity} \times (\text{Execution Price} - \text{Benchmark Settle Price})$$

### 4. Realized P&L
Crystalized cash margin from settled contracts where physical deliveries and cash receipts have completed without outstanding disputes.

### 5. Counterparty Gross Credit Exposure
$$\text{Gross Credit Exposure} = \max(0, \text{Net MtM Exposure}) + \text{Unpaid Receivables}$$
$$\text{Credit Limit Utilization} = \left( \frac{\text{Gross Credit Exposure}}{\text{Assigned Credit Limit}} \right) \times 100\%$$
*Tiers: Normal ($<80\%$), Warning ($80\% - 100\%$), Breached ($>100\%$).*

### 6. Settlement Completion Rate
$$\text{Settlement Completion Rate} = \left( \frac{\sum \text{Reconciled Settled Cash}}{\sum \text{Total Invoiced Amount}} \right) \times 100\%$$

---

## 4. Analytical SQL Scripts (`/sql/`)

| Script | Purpose | Key Techniques | Business Decision Supported |
| :--- | :--- | :--- | :--- |
| `01_trade_lifecycle_reconciliation.sql` | Reconciles execution to cash settlement | Multi-stage CTEs, Left Joins, Conditional Aggregation | Identifies un-invoiced deliveries and cash leakages |
| `02_counterparty_exposure_and_ranking.sql` | Ranks counterparty risk and headroom | `DENSE_RANK()`, `SUM() OVER ()` window functions | Enforces credit limits and collateral calls |
| `03_daily_pnl_and_mark_to_market.sql` | P&L attribution and VWAP by commodity | Group By, Conditional CASE WHEN, VWAP formulas | Strategy profitability and desk allocation |
| `04_duplicate_and_anomaly_detection.sql` | Detects redundant tickets and price spikes | Self-Joins, `EXTRACT(EPOCH)`, 3-sigma Z-scores | Prevents fat-finger errors and erroneous billing |
| `05_settlement_aging_and_cash_reconciliation.sql` | 0-30, 31-60, 61-90, 90+ day aging buckets | Date arithmetic, conditional pivot aggregation | Liquidity forecasting and bad-debt provisioning |
| `06_query_performance_and_explain_analyze.sql` | Database performance benchmarking | `EXPLAIN (ANALYZE, BUFFERS)`, Composite Indexes | Sub-second risk calculations and SLA compliance |

---

## 5. Quickstart & Verification

### Option A: Standard Local Setup (Python 3.10+)

1. **Seed the Synthetic Database (SQLite/PostgreSQL)**:
   ```bash
   python3 data/seed.py
   ```
   *Generates 120+ trades, meter tickets, invoices, settlements, and populates `ctrm_synthetic.db`.*

2. **Execute Automated Unit & Integration Tests**:
   ```bash
   python3 run_tests.py
   # Or with pytest:
   pytest -v tests/
   ```

3. **Launch the Streamlit Dashboard**:
   ```bash
   pip install -r requirements.txt
   streamlit run app_streamlit.py
   ```

### Option B: Docker Compose (Full Stack PostgreSQL + App)

```bash
docker-compose up --build
```
- PostgreSQL available on `localhost:5432`
- Streamlit CTRM Dashboard accessible at `http://localhost:8501`

---

## 6. Sample Output Metrics (Generated from Synthetic Dataset)

```text
========================================================================
COMMODITY TRADING & RISK ANALYTICS PLATFORM — PORTFOLIO SNAPSHOT
========================================================================
Total Active Trades       : 121
Total Notional Traded     : $71,480,250.00
Realized P&L (Settled)    : $1,428,210.00
Unrealized MtM P&L        : $394,620.00
Total Combined P&L        : $1,822,830.00
Gross Credit Exposure     : $14,862,100.00
Settlement Completion Rate: 48.7%
Active Surveillance Anomaly Queue: 5 critical exceptions detected
========================================================================
```

---

## 7. Live GitHub Pages Static Workbench

An interactive static ETRM/CTRM analytical workbench is automatically built from the canonical Python modules (`build_static_site.py`) and deployed to GitHub Pages via `.github/workflows/deploy.yml`:

- **Live URL:** https://yadul12.github.io/commodity-trading-risk-platform/
- **Rebuild locally:** `python build_static_site.py` (outputs compact strict JSON snapshots, HTML/CSS/JS, and `.nojekyll` into `docs/` with zero external runtime dependencies).
- **Architecture note:** Pre-computed static snapshots over deterministic synthetic evaluation fixtures (`seed=42`, as of `2026-10-20`); runs entirely in the browser with no live PostgreSQL, SQLite, or Streamlit server required.
