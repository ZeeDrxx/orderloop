-- Second layer of read models: customer payment behaviour, monthly trends and data-quality checks.
-- Like 002, these are plain views over the mirrored documents: no extra state, always in step with SAP.

-- How each customer pays: open and overdue exposure, average lateness, and a simple A–D grade.
CREATE VIEW o2c_customers AS
WITH orders AS (
  SELECT sold_to AS customer, count(*) AS orders,
         sum(net_amount) FILTER (WHERE stage <> 'cancelled') AS order_value,
         max(created_on) AS last_order_on,
         round(avg(days_to_pay), 1) AS avg_days_to_pay
  FROM o2c_orders GROUP BY sold_to
),
payments AS (
  -- days paid after the due date, per cleared receivable (negative = paid early)
  SELECT customer,
         count(*) AS paid_items,
         round(avg(clearing_date::date - net_due_date::date), 1) AS avg_days_late,
         round(avg((clearing_date::date <= net_due_date::date)::int) * 100, 1) AS paid_on_time_pct
  FROM receivables WHERE clearing_date IS NOT NULL AND net_due_date IS NOT NULL
  GROUP BY customer
),
open_items AS (
  SELECT customer, currency,
         sum(amount) AS open_amount,
         coalesce(sum(amount) FILTER (WHERE days_overdue > 0), 0) AS overdue_amount,
         coalesce(max(days_overdue) FILTER (WHERE days_overdue > 0), 0) AS max_days_overdue
  FROM o2c_open_receivables GROUP BY customer, currency
)
SELECT
  c.customer, c.name, c.city, c.country,
  coalesce(o.orders, 0) AS orders, o.order_value, o.last_order_on, o.avg_days_to_pay,
  coalesce(p.paid_items, 0) AS paid_items, p.avg_days_late, p.paid_on_time_pct,
  oi.currency, coalesce(oi.open_amount, 0) AS open_amount, coalesce(oi.overdue_amount, 0) AS overdue_amount,
  coalesce(oi.max_days_overdue, 0) AS max_days_overdue,
  CASE
    WHEN coalesce(oi.max_days_overdue, 0) > 90 OR p.avg_days_late > 30 THEN 'D'
    WHEN coalesce(oi.max_days_overdue, 0) > 60 OR p.avg_days_late > 10 THEN 'C'
    WHEN coalesce(oi.max_days_overdue, 0) > 30 OR p.avg_days_late > 2  THEN 'B'
    ELSE 'A'
  END AS grade
FROM customers c
LEFT JOIN orders o USING (customer)
LEFT JOIN payments p USING (customer)
LEFT JOIN open_items oi USING (customer);

-- One row per month and currency: what was ordered, invoiced and collected, and how fast.
CREATE VIEW o2c_monthly AS
WITH ordered AS (
  SELECT date_trunc('month', created_on)::date AS month, currency, count(*) AS orders, sum(net_amount) AS order_value
  FROM sales_orders WHERE coalesce(rejection_status, '') <> 'C' GROUP BY 1, 2
),
invoiced AS (
  SELECT date_trunc('month', billing_date)::date AS month, currency, sum(net_amount + coalesce(tax_amount, 0)) AS invoiced
  FROM billing_documents WHERE NOT is_cancelled GROUP BY 1, 2
),
collected AS (
  SELECT date_trunc('month', clearing_date)::date AS month, currency, sum(amount) AS collected
  FROM receivables WHERE clearing_date IS NOT NULL GROUP BY 1, 2
),
flow AS (
  SELECT date_trunc('month', paid_on)::date AS month, currency, round(avg(days_to_pay), 1) AS avg_days_to_pay
  FROM o2c_orders WHERE paid_on IS NOT NULL GROUP BY 1, 2
),
delivery AS (
  SELECT date_trunc('month', delivered_on)::date AS month, currency, round(avg(on_time::int) * 100, 1) AS on_time_pct
  FROM o2c_orders WHERE delivered_on IS NOT NULL GROUP BY 1, 2
),
months AS (
  SELECT month, currency FROM ordered UNION SELECT month, currency FROM invoiced UNION SELECT month, currency FROM collected
)
SELECT m.month, m.currency,
       coalesce(o.orders, 0) AS orders, coalesce(o.order_value, 0) AS order_value,
       coalesce(i.invoiced, 0) AS invoiced, coalesce(c.collected, 0) AS collected,
       f.avg_days_to_pay, d.on_time_pct
FROM months m
LEFT JOIN ordered o USING (month, currency)
LEFT JOIN invoiced i USING (month, currency)
LEFT JOIN collected c USING (month, currency)
LEFT JOIN flow f USING (month, currency)
LEFT JOIN delivery d USING (month, currency);

-- Reconciliation checks between the mirrored documents. One row per rule, failing = 0 when all is well.
-- A failure usually means a field-mapping problem, an entity that failed to sync, or a real anomaly in SAP.
CREATE VIEW o2c_data_quality AS
WITH checks AS (
  SELECT 'invoice_without_receivable' AS rule, 'error' AS severity,
         'Live invoice older than 3 days with no receivable in accounting' AS description,
         array_agg(b.billing_document ORDER BY b.billing_document) AS keys
  FROM billing_documents b
  WHERE NOT b.is_cancelled AND b.billing_date < now() - interval '3 days'
    AND NOT EXISTS (SELECT 1 FROM receivables r WHERE r.billing_document = b.billing_document)
  UNION ALL
  SELECT 'receivable_without_invoice', 'warning',
         'Receivable whose reference does not match any mirrored invoice',
         array_agg(r.accounting_document ORDER BY r.accounting_document)
  FROM receivables r
  WHERE r.billing_document IS NULL
     OR NOT EXISTS (SELECT 1 FROM billing_documents b WHERE b.billing_document = r.billing_document)
  UNION ALL
  SELECT 'amount_mismatch', 'error',
         'Receivable amount differs from invoice net + tax',
         array_agg(b.billing_document ORDER BY b.billing_document)
  FROM billing_documents b
  JOIN (SELECT billing_document, sum(amount) AS amount FROM receivables GROUP BY billing_document) r USING (billing_document)
  WHERE NOT b.is_cancelled AND abs(r.amount - (b.net_amount + coalesce(b.tax_amount, 0))) > 0.01
  UNION ALL
  SELECT 'open_receivable_on_cancelled_invoice', 'error',
         'Open receivable still attached to a cancelled invoice',
         array_agg(r.accounting_document ORDER BY r.accounting_document)
  FROM receivables r JOIN billing_documents b USING (billing_document)
  WHERE b.is_cancelled AND r.clearing_date IS NULL
  UNION ALL
  SELECT 'order_unknown_customer', 'warning',
         'Sales order whose sold-to party is not a mirrored customer',
         array_agg(o.sales_order ORDER BY o.sales_order)
  FROM sales_orders o
  WHERE o.sold_to IS NULL OR NOT EXISTS (SELECT 1 FROM customers c WHERE c.customer = o.sold_to)
  UNION ALL
  SELECT 'invoiced_before_delivery', 'warning',
         'Order invoiced before its goods issue',
         array_agg(sales_order ORDER BY sales_order)
  FROM o2c_orders WHERE invoiced_on::date < delivered_on::date
  UNION ALL
  SELECT 'delivery_without_order', 'warning',
         'Delivery with no link to a sales order',
         array_agg(d.delivery ORDER BY d.delivery)
  FROM deliveries d WHERE NOT EXISTS (SELECT 1 FROM delivery_links l WHERE l.delivery = d.delivery)
)
SELECT rule, severity, description,
       coalesce(cardinality(keys), 0) AS failing,
       coalesce(keys[1:5], '{}') AS sample
FROM checks;
