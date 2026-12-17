-- sqlite-report
WITH params(date_from, date_to) AS (
    VALUES (?, ?)
),
sale_costs AS (
    -- Выручка и себестоимость по строкам продаж за период.
    -- В прототипе у продажи ровно одна строка (sale_lines.sale_id UNIQUE),
    -- поэтому расходы продажи присоединяются один раз без двойного счёта.
    SELECT
        s.id AS sale_id,
        s.marketplace,
        sl.id AS sale_line_id,
        sl.product_id,
        sl.quantity * sl.unit_price_kop AS revenue_kop,
        COALESCE(SUM(fa.cost_kop), 0) AS cost_kop
    FROM sales s
    JOIN sale_lines sl ON sl.sale_id = s.id
    JOIN params p
      ON s.occurred_at >= p.date_from
     AND s.occurred_at <= p.date_to
    LEFT JOIN fifo_allocations fa ON fa.sale_line_id = sl.id
    GROUP BY s.id, s.marketplace, sl.id, sl.product_id, sl.quantity, sl.unit_price_kop
),
enriched AS (
    SELECT
        sc.marketplace,
        sc.product_id,
        pr.name AS product_name,
        sc.revenue_kop,
        sc.cost_kop,
        COALESCE(e.commission_kop, 0)
            + COALESCE(e.logistics_kop, 0)
            + COALESCE(e.advertising_kop, 0) AS expense_kop
    FROM sale_costs sc
    JOIN products pr ON pr.id = sc.product_id
    LEFT JOIN expenses e ON e.sale_id = sc.sale_id
),
grouped AS (
    SELECT
        'product' AS dimension,
        product_id,
        product_name AS name,
        SUM(revenue_kop) AS revenue_kop,
        SUM(cost_kop) AS cost_kop,
        SUM(expense_kop) AS expense_kop,
        SUM(revenue_kop - cost_kop - expense_kop) AS profit_kop
    FROM enriched
    GROUP BY product_id, product_name
    UNION ALL
    SELECT
        'marketplace' AS dimension,
        NULL AS product_id,
        marketplace AS name,
        SUM(revenue_kop) AS revenue_kop,
        SUM(cost_kop) AS cost_kop,
        SUM(expense_kop) AS expense_kop,
        SUM(revenue_kop - cost_kop - expense_kop) AS profit_kop
    FROM enriched
    GROUP BY marketplace
)
SELECT
    dimension,
    product_id,
    name,
    revenue_kop,
    cost_kop,
    expense_kop,
    profit_kop,
    CASE
        WHEN revenue_kop <= 0 THEN NULL
        WHEN revenue_kop <= 900719925474 AND profit_kop BETWEEN -900719925474 AND 900719925474 THEN (
            CASE
                WHEN 2 * profit_kop * 10000 + revenue_kop >= 0
                    THEN (2 * profit_kop * 10000 + revenue_kop) / (2 * revenue_kop)
                ELSE - ((-(2 * profit_kop * 10000 + revenue_kop) + 2 * revenue_kop - 1) / (2 * revenue_kop))
            END
        ) / 100.0
        ELSE ROUND(profit_kop * 100.0 / revenue_kop, 2)
    END AS margin_pct
FROM grouped
ORDER BY
    CASE dimension WHEN 'product' THEN 0 ELSE 1 END,
    CASE WHEN dimension = 'product' THEN product_id END,
    name;
