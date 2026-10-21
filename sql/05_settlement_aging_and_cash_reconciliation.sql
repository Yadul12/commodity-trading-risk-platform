-- ====================================================================================
-- QUERY 05: SETTLEMENT AGING BUCKETS & CASH LIQUIDITY RECONCILIATION
-- ====================================================================================
-- BUSINESS PURPOSE:
-- Analyzes outstanding accounts receivable (AR) and accounts payable (AP) across
-- standard commercial aging buckets: 0-30 days, 31-60 days, 61-90 days, and 90+ days.
-- Reconciles booked cash against invoices.
--
-- BUSINESS DECISION SUPPORTED:
-- Enables Treasury and Working Capital analysts to project short-term cash flows,
-- trigger credit collection workflows, and allocate bad-debt reserves.
--
-- TECHNICAL HIGHLIGHTS:
-- • Interval date arithmetic based on due_date vs CURRENT_DATE
-- • Conditional pivot aggregation into aging columns
-- • Reconciles multi-settlement partial payments per invoice
-- ====================================================================================

WITH invoice_settlements AS (
    SELECT 
        i.id AS invoice_pk,
        i.invoice_number,
        i.trade_id,
        i.counterparty_id,
        i.invoice_type,
        i.invoice_date,
        i.due_date,
        i.invoiced_amount,
        i.status AS invoice_status,
        COALESCE(SUM(s.amount_settled), 0.0) AS settled_amount,
        ROUND(i.invoiced_amount - COALESCE(SUM(s.amount_settled), 0.0), 2) AS outstanding_amount,
        CURRENT_DATE - i.due_date AS days_past_due
    FROM invoices i
    LEFT JOIN settlements s ON i.id = s.invoice_id AND s.reconciled = TRUE
    WHERE i.status != 'CANCELLED'
    GROUP BY i.id, i.invoice_number, i.trade_id, i.counterparty_id, 
             i.invoice_type, i.invoice_date, i.due_date, i.invoiced_amount, i.status
)

SELECT 
    cp.code AS counterparty_code,
    cp.name AS counterparty_name,
    cp.credit_rating,
    inv.invoice_type,
    COUNT(inv.invoice_pk) AS total_invoices_count,
    ROUND(SUM(inv.invoiced_amount), 2) AS total_invoiced,
    ROUND(SUM(inv.settled_amount), 2) AS total_settled_cash,
    ROUND(SUM(inv.outstanding_amount), 2) AS total_outstanding_balance,
    -- Aging Buckets for Outstanding Balances
    ROUND(SUM(
        CASE 
            WHEN inv.outstanding_amount > 0 AND inv.days_past_due <= 30 THEN inv.outstanding_amount 
            ELSE 0 
        END
    ), 2) AS bucket_0_to_30_days,
    ROUND(SUM(
        CASE 
            WHEN inv.outstanding_amount > 0 AND inv.days_past_due BETWEEN 31 AND 60 THEN inv.outstanding_amount 
            ELSE 0 
        END
    ), 2) AS bucket_31_to_60_days,
    ROUND(SUM(
        CASE 
            WHEN inv.outstanding_amount > 0 AND inv.days_past_due BETWEEN 61 AND 90 THEN inv.outstanding_amount 
            ELSE 0 
        END
    ), 2) AS bucket_61_to_90_days,
    ROUND(SUM(
        CASE 
            WHEN inv.outstanding_amount > 0 AND inv.days_past_due > 90 THEN inv.outstanding_amount 
            ELSE 0 
        END
    ), 2) AS bucket_over_90_days,
    -- Settlement Rate
    ROUND(
        SUM(inv.settled_amount) / NULLIF(SUM(inv.invoiced_amount), 0) * 100.0, 
        2
    ) AS settlement_completion_pct
FROM invoice_settlements inv
JOIN counterparties cp ON inv.counterparty_id = cp.id
GROUP BY cp.code, cp.name, cp.credit_rating, inv.invoice_type
ORDER BY total_outstanding_balance DESC;
