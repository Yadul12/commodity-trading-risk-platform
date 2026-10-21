-- ====================================================================================
-- QUERY 01: END-TO-END TRADE LIFECYCLE RECONCILIATION
-- ====================================================================================
-- BUSINESS PURPOSE:
-- Reconciles the complete CTRM physical and financial lifecycle:
-- Execution -> Delivery -> Invoicing -> Settlement.
-- Identifies delivery slippages, meter variances, un-invoiced deliveries, and unpaid balances.
--
-- BUSINESS DECISION SUPPORTED:
-- Enables Settlement & Middle Office managers to detect operational leakages,
-- disputed volumes, and ensure revenue completeness prior to month-end book closing.
--
-- TECHNICAL HIGHLIGHTS:
-- • Multi-stage Common Table Expressions (CTEs)
-- • Outer joins to capture unfulfilled lifecycle stages
-- • Conditional aggregations and status classification
-- ====================================================================================

WITH trade_base AS (
    SELECT 
        t.id AS trade_pk,
        t.trade_id,
        t.trade_date,
        t.buy_sell,
        t.trade_type,
        t.status AS trade_status,
        t.quantity AS contract_quantity,
        t.price AS contract_price,
        t.notional_value AS contract_notional,
        c.code AS commodity_code,
        c.unit_of_measure,
        cp.code AS counterparty_code,
        cp.name AS counterparty_name
    FROM trade_book t
    JOIN commodities c ON t.commodity_id = c.id
    JOIN counterparties cp ON t.counterparty_id = cp.id
    WHERE t.status != 'CANCELLED'
),

delivery_agg AS (
    SELECT 
        d.trade_id AS trade_pk,
        COUNT(d.id) AS delivery_count,
        SUM(d.delivered_quantity) AS total_delivered_qty,
        SUM(d.variance_quantity) AS total_variance_qty,
        MAX(d.actual_date) AS latest_delivery_date
    FROM delivery_records d
    WHERE d.status = 'DELIVERED'
    GROUP BY d.trade_id
),

invoice_agg AS (
    SELECT 
        i.trade_id AS trade_pk,
        COUNT(i.id) AS invoice_count,
        SUM(CASE WHEN i.invoice_type = 'RECEIVABLE' THEN i.invoiced_amount ELSE 0 END) AS invoiced_receivables,
        SUM(CASE WHEN i.invoice_type = 'PAYABLE' THEN i.invoiced_amount ELSE 0 END) AS invoiced_payables,
        SUM(i.invoiced_amount) AS total_invoiced_amount,
        MAX(i.due_date) AS latest_due_date
    FROM invoices i
    WHERE i.status != 'CANCELLED'
    GROUP BY i.trade_id
),

settlement_agg AS (
    SELECT 
        i.trade_id AS trade_pk,
        COUNT(s.id) AS settlement_count,
        SUM(s.amount_settled) AS total_settled_cash,
        MAX(s.settlement_date) AS latest_settlement_date
    FROM settlements s
    JOIN invoices i ON s.invoice_id = i.id
    WHERE s.reconciled = TRUE
    GROUP BY i.trade_id
)

SELECT 
    tb.trade_id,
    tb.trade_date,
    tb.commodity_code,
    tb.buy_sell,
    tb.counterparty_code,
    tb.contract_quantity,
    tb.unit_of_measure,
    tb.contract_price,
    tb.contract_notional,
    COALESCE(da.total_delivered_qty, 0.0) AS delivered_quantity,
    COALESCE(da.total_variance_qty, 0.0) AS meter_variance,
    COALESCE(ia.total_invoiced_amount, 0.0) AS invoiced_amount,
    COALESCE(sa.total_settled_cash, 0.0) AS settled_cash,
    ROUND(COALESCE(ia.total_invoiced_amount, 0.0) - COALESCE(sa.total_settled_cash, 0.0), 2) AS outstanding_unsettled_balance,
    CASE 
        WHEN sa.total_settled_cash >= ia.total_invoiced_amount AND ia.total_invoiced_amount > 0 THEN 'FULLY_SETTLED'
        WHEN sa.total_settled_cash > 0 AND sa.total_settled_cash < ia.total_invoiced_amount THEN 'PARTIALLY_SETTLED'
        WHEN ia.total_invoiced_amount > 0 AND (sa.total_settled_cash IS NULL OR sa.total_settled_cash = 0) THEN 'INVOICED_UNPAID'
        WHEN da.total_delivered_qty > 0 AND (ia.total_invoiced_amount IS NULL OR ia.total_invoiced_amount = 0) THEN 'DELIVERED_PENDING_INVOICE'
        WHEN tb.trade_status = 'CONFIRMED' THEN 'CONFIRMED_PENDING_DELIVERY'
        ELSE tb.trade_status
    END AS lifecycle_milestone
FROM trade_base tb
LEFT JOIN delivery_agg da ON tb.trade_pk = da.trade_pk
LEFT JOIN invoice_agg ia ON tb.trade_pk = ia.trade_pk
LEFT JOIN settlement_agg sa ON tb.trade_pk = sa.trade_pk
ORDER BY tb.trade_date DESC, tb.trade_id DESC;
