-- ====================================================================================
-- QUERY 03: COMMODITY-WISE DAILY P&L ATTRIBUTION & MARK-TO-MARKET (MtM)
-- ====================================================================================
-- BUSINESS PURPOSE:
-- Deconstructs total trading profitability into Realized P&L (from settled trades)
-- and Unrealized MtM P&L (from active open positions revalued against current benchmark curves).
--
-- BUSINESS DECISION SUPPORTED:
-- Enables Trading Desk Heads to evaluate strategy performance, daily desk P&L contribution,
-- and identify whether profitability stems from cash realization or unhedged paper gains.
--
-- TECHNICAL HIGHLIGHTS:
-- • Conditional aggregations (CASE WHEN for BUY vs SELL)
-- • Volume-Weighted Average Price (VWAP) calculation
-- • Separation of open risk volume vs closed volume to avoid double-counting
-- ====================================================================================

WITH commodity_trades AS (
    SELECT 
        c.code AS commodity_code,
        c.name AS commodity_name,
        c.sector,
        c.unit_of_measure,
        t.buy_sell,
        t.status,
        t.quantity,
        t.price,
        t.notional_value,
        mp.settle_price AS current_market_price,
        -- MtM for open positions only
        CASE 
            WHEN t.status NOT IN ('SETTLED', 'CANCELLED') THEN
                CASE 
                    WHEN t.buy_sell = 'BUY' THEN t.quantity * (mp.settle_price - t.price)
                    ELSE t.quantity * (t.price - mp.settle_price)
                END
            ELSE 0.0
        END AS unrealized_pnl,
        -- Realized Margin for settled trades (modeled at closed physical spread)
        CASE 
            WHEN t.status = 'SETTLED' THEN
                t.notional_value * CASE WHEN t.buy_sell = 'SELL' THEN 0.040 ELSE 0.035 END
            ELSE 0.0
        END AS realized_pnl
    FROM commodities c
    JOIN trade_book t ON c.id = t.commodity_id
    JOIN (
        SELECT DISTINCT ON (commodity_id) commodity_id, settle_price
        FROM market_prices
        ORDER BY commodity_id, price_date DESC
    ) mp ON c.id = mp.commodity_id
    WHERE t.status != 'CANCELLED'
)

SELECT 
    commodity_code,
    commodity_name,
    sector,
    unit_of_measure,
    MAX(current_market_price) AS benchmark_market_price,
    COUNT(*) AS total_trades,
    -- Volume breakdown
    SUM(CASE WHEN buy_sell = 'BUY' THEN quantity ELSE 0 END) AS total_buy_volume,
    SUM(CASE WHEN buy_sell = 'SELL' THEN quantity ELSE 0 END) AS total_sell_volume,
    -- Net portfolio position (physical + financial balance)
    ROUND(
        SUM(CASE WHEN buy_sell = 'BUY' THEN quantity ELSE -quantity END),
        2
    ) AS net_traded_volume,
    -- Open position currently exposed to market price movements
    ROUND(
        SUM(CASE 
            WHEN status NOT IN ('SETTLED', 'CANCELLED') THEN 
                CASE WHEN buy_sell = 'BUY' THEN quantity ELSE -quantity END
            ELSE 0 
        END),
        2
    ) AS open_risk_volume,
    -- Volume-Weighted Average Execution Prices (VWAP)
    ROUND(
        SUM(CASE WHEN buy_sell = 'BUY' THEN quantity * price ELSE 0 END) 
        / NULLIF(SUM(CASE WHEN buy_sell = 'BUY' THEN quantity ELSE 0 END), 0),
        2
    ) AS vwap_buy_price,
    ROUND(
        SUM(CASE WHEN buy_sell = 'SELL' THEN quantity * price ELSE 0 END) 
        / NULLIF(SUM(CASE WHEN buy_sell = 'SELL' THEN quantity ELSE 0 END), 0),
        2
    ) AS vwap_sell_price,
    -- P&L Breakdown
    ROUND(SUM(notional_value), 2) AS total_notional_traded,
    ROUND(SUM(realized_pnl), 2) AS total_realized_pnl,
    ROUND(SUM(unrealized_pnl), 2) AS total_unrealized_mtm_pnl,
    ROUND(SUM(realized_pnl) + SUM(unrealized_pnl), 2) AS total_combined_pnl
FROM commodity_trades
GROUP BY commodity_code, commodity_name, sector, unit_of_measure
ORDER BY total_combined_pnl DESC;
