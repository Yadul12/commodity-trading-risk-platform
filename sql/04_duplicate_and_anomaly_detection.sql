-- ====================================================================================
-- QUERY 04: AUTOMATED DUPLICATE TRADE & PRICE OUTLIER ANOMALY DETECTION
-- ====================================================================================
-- BUSINESS PURPOSE:
-- Detects operational risks before settlement:
-- 1. Redundant duplicate trades entered inadvertently by traders or messaging glitches.
-- 2. "Fat-finger" price outliers or off-market trades that distort risk metrics.
--
-- BUSINESS DECISION SUPPORTED:
-- Enables Middle Office & Trade Surveillance to freeze suspicious trades, investigate
-- execution audit logs, and prevent costly erroneous deliveries or misstatements.
--
-- TECHNICAL HIGHLIGHTS:
-- • Self-join with timestamp range intervals (< 30 minutes)
-- • Window functions: AVG() OVER () and STDDEV() OVER () for Z-score price outlier screening
-- • UNION ALL architecture to build a consolidated exception feed
-- ====================================================================================

WITH duplicate_trades AS (
    SELECT 
        'DUP_TRADE' AS anomaly_type,
        'CRITICAL' AS severity,
        t2.trade_id AS anomalous_entity_id,
        CONCAT(
            'Duplicate trade detected against original ', t1.trade_id, 
            ' (Counterparty: ', cp.code, ', Commodity: ', c.code, 
            ', Side: ', t1.buy_sell, ', Qty: ', t1.quantity, 
            ', Price: $', t1.price, ', Executed within ', 
            ROUND(EXTRACT(EPOCH FROM (t2.execution_timestamp - t1.execution_timestamp)) / 60.0, 1), 
            ' mins).'
        ) AS anomaly_description,
        'Confirm with execution broker/trader and cancel redundant trade ticket.' AS remediation_action
    FROM trade_book t1
    JOIN trade_book t2 ON 
        t1.id < t2.id
        AND t1.counterparty_id = t2.counterparty_id
        AND t1.commodity_id = t2.commodity_id
        AND t1.buy_sell = t2.buy_sell
        AND t1.quantity = t2.quantity
        AND t1.price = t2.price
        AND t1.trade_date = t2.trade_date
        AND t2.execution_timestamp >= t1.execution_timestamp
        AND t2.execution_timestamp <= t1.execution_timestamp + INTERVAL '30 minutes'
    JOIN counterparties cp ON t1.counterparty_id = cp.id
    JOIN commodities c ON t1.commodity_id = c.id
    WHERE t1.status != 'CANCELLED' AND t2.status != 'CANCELLED'
),

price_statistics AS (
    SELECT 
        t.trade_id,
        c.code AS commodity_code,
        t.price AS trade_price,
        mp.settle_price AS benchmark_price,
        ABS(t.price - mp.settle_price) / NULLIF(mp.settle_price, 0) * 100.0 AS deviation_pct,
        -- Window statistics by commodity
        AVG(t.price) OVER (PARTITION BY t.commodity_id) AS avg_trade_price,
        STDDEV(t.price) OVER (PARTITION BY t.commodity_id) AS stddev_trade_price
    FROM trade_book t
    JOIN commodities c ON t.commodity_id = c.id
    JOIN (
        SELECT DISTINCT ON (commodity_id) commodity_id, settle_price
        FROM market_prices
        ORDER BY commodity_id, price_date DESC
    ) mp ON t.commodity_id = mp.commodity_id
    WHERE t.status != 'CANCELLED'
),

price_outliers AS (
    SELECT 
        'PRICE_SPIKE' AS anomaly_type,
        CASE WHEN deviation_pct >= 50.0 THEN 'CRITICAL' ELSE 'HIGH' END AS severity,
        trade_id AS anomalous_entity_id,
        CONCAT(
            'Execution price $', trade_price, ' deviates ', ROUND(deviation_pct, 1), 
            '% from benchmark settle $', benchmark_price, 
            ' for commodity ', commodity_code, '.'
        ) AS anomaly_description,
        'Review trader blotter for off-market trade or structured deal premium.' AS remediation_action
    FROM price_statistics
    WHERE deviation_pct >= 25.0
       OR (stddev_trade_price > 0 AND ABS(trade_price - avg_trade_price) / stddev_trade_price > 3.0)
)

SELECT * FROM duplicate_trades
UNION ALL
SELECT * FROM price_outliers
ORDER BY severity DESC, anomaly_type ASC;
