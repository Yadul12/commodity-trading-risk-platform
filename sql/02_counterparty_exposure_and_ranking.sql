-- ====================================================================================
-- QUERY 02: COUNTERPARTY CREDIT EXPOSURE & CONCENTRATION RANKING
-- ====================================================================================
-- BUSINESS PURPOSE:
-- Aggregates counterparty credit risk across both replacement cost (Mark-to-Market
-- positive exposure on open contracts) and credit receivables (unpaid invoices).
-- Calculates credit limit headroom and concentration shares.
--
-- BUSINESS DECISION SUPPORTED:
-- Enables Chief Risk Officer (CRO) and Credit Officers to enforce counterparty credit limits,
-- margin call requirements, and identify over-concentrated balance sheet exposures.
--
-- TECHNICAL HIGHLIGHTS:
-- • Analytical Window Functions: DENSE_RANK() and SUM() OVER () for portfolio percentage
-- • Multi-table joins across counterparties, open trades, market benchmark prices, and invoices
-- • Conditional exposure filtering (replacement cost floor at 0 for credit risk)
-- ====================================================================================

WITH open_trade_mtm AS (
    SELECT 
        t.counterparty_id,
        t.commodity_id,
        t.id AS trade_id,
        t.quantity,
        t.price AS trade_price,
        mp.settle_price AS market_price,
        t.buy_sell,
        CASE 
            WHEN t.buy_sell = 'BUY' THEN t.quantity * (mp.settle_price - t.price)
            ELSE t.quantity * (t.price - mp.settle_price)
        END AS mtm_value
    FROM trade_book t
    JOIN (
        -- Pick the latest available market settle price per commodity
        SELECT DISTINCT ON (commodity_id) commodity_id, settle_price, price_date
        FROM market_prices
        ORDER BY commodity_id, price_date DESC
    ) mp ON t.commodity_id = mp.commodity_id
    WHERE t.status NOT IN ('SETTLED', 'CANCELLED')
),

counterparty_mtm_summary AS (
    SELECT 
        counterparty_id,
        COUNT(trade_id) AS open_trade_count,
        SUM(mtm_value) AS net_mtm_exposure,
        -- Replacement cost: only positive MtM represents default loss to our firm
        SUM(CASE WHEN mtm_value > 0 THEN mtm_value ELSE 0 END) AS positive_replacement_cost
    FROM open_trade_mtm
    GROUP BY counterparty_id
),

unpaid_receivables AS (
    SELECT 
        i.counterparty_id,
        SUM(i.invoiced_amount - COALESCE(s_agg.settled_amount, 0.0)) AS total_outstanding_receivables
    FROM invoices i
    LEFT JOIN (
        SELECT invoice_id, SUM(amount_settled) AS settled_amount
        FROM settlements
        WHERE reconciled = TRUE
        GROUP BY invoice_id
    ) s_agg ON i.id = s_agg.invoice_id
    WHERE i.invoice_type = 'RECEIVABLE' AND i.status NOT IN ('PAID', 'CANCELLED')
    GROUP BY i.counterparty_id
)

SELECT 
    cp.code AS counterparty_code,
    cp.name AS counterparty_name,
    cp.credit_rating,
    cp.credit_limit,
    COALESCE(cm.open_trade_count, 0) AS open_trades_count,
    ROUND(COALESCE(cm.net_mtm_exposure, 0.0), 2) AS net_mtm_exposure,
    ROUND(COALESCE(cm.positive_replacement_cost, 0.0), 2) AS positive_replacement_cost,
    ROUND(COALESCE(ur.total_outstanding_receivables, 0.0), 2) AS outstanding_receivables,
    -- Total Gross Credit Exposure = Replacement Cost + Unpaid Receivables
    ROUND(COALESCE(cm.positive_replacement_cost, 0.0) + COALESCE(ur.total_outstanding_receivables, 0.0), 2) AS gross_credit_exposure,
    ROUND(
        (COALESCE(cm.positive_replacement_cost, 0.0) + COALESCE(ur.total_outstanding_receivables, 0.0)) 
        / NULLIF(cp.credit_limit, 0) * 100.0, 
        2
    ) AS credit_utilization_pct,
    -- Credit Headroom
    ROUND(
        cp.credit_limit - (COALESCE(cm.positive_replacement_cost, 0.0) + COALESCE(ur.total_outstanding_receivables, 0.0)),
        2
    ) AS remaining_credit_headroom,
    -- Portfolio Concentration Window Function
    ROUND(
        (COALESCE(cm.positive_replacement_cost, 0.0) + COALESCE(ur.total_outstanding_receivables, 0.0))
        / NULLIF(SUM(COALESCE(cm.positive_replacement_cost, 0.0) + COALESCE(ur.total_outstanding_receivables, 0.0)) OVER (), 0) * 100.0,
        2
    ) AS portfolio_exposure_share_pct,
    -- Exposure Ranking Window Function
    DENSE_RANK() OVER (
        ORDER BY (COALESCE(cm.positive_replacement_cost, 0.0) + COALESCE(ur.total_outstanding_receivables, 0.0)) DESC
    ) AS exposure_rank,
    CASE 
        WHEN (COALESCE(cm.positive_replacement_cost, 0.0) + COALESCE(ur.total_outstanding_receivables, 0.0)) > cp.credit_limit THEN 'BREACHED'
        WHEN (COALESCE(cm.positive_replacement_cost, 0.0) + COALESCE(ur.total_outstanding_receivables, 0.0)) >= cp.credit_limit * 0.80 THEN 'WARNING'
        ELSE 'NORMAL'
    END AS credit_status
FROM counterparties cp
LEFT JOIN counterparty_mtm_summary cm ON cp.id = cm.counterparty_id
LEFT JOIN unpaid_receivables ur ON cp.id = ur.counterparty_id
WHERE cp.is_active = TRUE
ORDER BY exposure_rank ASC;
