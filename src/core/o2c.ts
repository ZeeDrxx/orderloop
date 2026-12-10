/** Read models for the dashboard: everything comes from the o2c_* views. */
import type pg from "pg";

export type Stage = "ordered" | "delivered" | "invoiced" | "paid" | "cancelled";
export const STAGES: Stage[] = ["ordered", "delivered", "invoiced", "paid", "cancelled"];

export async function overview(db: pg.Pool) {
  const [stages, cycle, aging, dso, overdue, runs] = await Promise.all([
    db.query<{ stage: Stage; orders: number; amount: string; currency: string }>(`
      SELECT stage, count(*)::int AS orders, sum(net_amount)::text AS amount, currency
      FROM o2c_orders GROUP BY stage, currency ORDER BY currency, array_position($1::text[], stage)`, [STAGES]),
    db.query<{ days_to_deliver: string; days_to_invoice: string; days_to_pay: string; on_time_rate: string; orders: number }>(`
      SELECT round(avg(days_to_deliver), 1)::text AS days_to_deliver,
             round(avg(days_to_invoice), 1)::text AS days_to_invoice,
             round(avg(days_to_pay), 1)::text AS days_to_pay,
             round(avg(on_time::int) FILTER (WHERE delivered_on IS NOT NULL) * 100, 1)::text AS on_time_rate,
             count(*)::int AS orders
      FROM o2c_orders WHERE created_on >= now() - interval '180 days' AND stage <> 'cancelled'`),
    db.query<{ bucket: string; amount: string; items: number; currency: string }>(`
      SELECT bucket, sum(amount)::text AS amount, count(*)::int AS items, currency FROM o2c_open_receivables
      GROUP BY bucket, currency
      ORDER BY currency, array_position(ARRAY['not due','1-30','31-60','61-90','90+'], bucket)`),
    db.query<{ currency: string; open_amount: string; invoiced_90d: string | null; dso_days: string | null }>(
      "SELECT currency, open_amount::text, invoiced_90d::text, dso_days::text FROM o2c_dso ORDER BY currency"),
    db.query<{ customer: string | null; customer_name: string | null; amount: string; currency: string; max_days: number }>(`
      SELECT customer, max(customer_name) AS customer_name, sum(amount)::text AS amount, currency, max(days_overdue)::int AS max_days
      FROM o2c_open_receivables WHERE days_overdue > 0
      GROUP BY customer, currency ORDER BY sum(amount) DESC LIMIT 8`),
    db.query<{ entity: string; status: string; started_at: Date; fetched: number; upserted: number; error: string | null }>(`
      SELECT DISTINCT ON (entity) entity, status, started_at, fetched, upserted, error
      FROM sync_runs ORDER BY entity, started_at DESC`),
  ]);
  return { stages: stages.rows, cycle: cycle.rows[0], aging: aging.rows, dso: dso.rows, overdue: overdue.rows, runs: runs.rows };
}

export async function orders(db: pg.Pool, opts: { stage?: string; q?: string; limit?: number } = {}) {
  const where: string[] = [];
  const values: unknown[] = [];
  if (opts.stage && (STAGES as string[]).includes(opts.stage)) {
    values.push(opts.stage);
    where.push(`stage = $${values.length}`);
  }
  if (opts.q) {
    values.push(`%${opts.q}%`);
    where.push(`(sales_order ILIKE $${values.length} OR customer_name ILIKE $${values.length})`);
  }
  values.push(Math.min(opts.limit ?? 100, 10_000));
  const res = await db.query(`
    SELECT sales_order, customer_name, sold_to, created_on, net_amount::text, currency, stage,
           delivered_on, invoiced_on, paid_on, open_due_date, days_to_deliver::text, days_to_pay::text
    FROM o2c_orders ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY created_on DESC NULLS LAST LIMIT $${values.length}`, values);
  return res.rows;
}

export type Grade = "A" | "B" | "C" | "D";

export type CustomerRow = {
  customer: string; name: string; city: string | null; country: string | null;
  orders: number; order_value: string | null; last_order_on: Date | null; avg_days_to_pay: string | null;
  paid_items: number; avg_days_late: string | null; paid_on_time_pct: string | null;
  currency: string | null; open_amount: string; overdue_amount: string; max_days_overdue: number; grade: Grade;
};

const CUSTOMER_COLUMNS = `customer, name, city, country, orders::int, order_value::text, last_order_on, avg_days_to_pay::text,
  paid_items::int, avg_days_late::text, paid_on_time_pct::text, currency, open_amount::text, overdue_amount::text,
  max_days_overdue::int, grade`;

/** Customers with their payment behaviour, riskiest first. */
export async function customers(db: pg.Pool, opts: { grade?: string; q?: string } = {}) {
  const where: string[] = [];
  const values: unknown[] = [];
  if (opts.grade && ["A", "B", "C", "D"].includes(opts.grade)) {
    values.push(opts.grade);
    where.push(`grade = $${values.length}`);
  }
  if (opts.q) {
    values.push(`%${opts.q}%`);
    where.push(`(name ILIKE $${values.length} OR customer ILIKE $${values.length} OR city ILIKE $${values.length})`);
  }
  const res = await db.query<CustomerRow>(`
    SELECT ${CUSTOMER_COLUMNS} FROM o2c_customers ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY grade DESC, overdue_amount DESC, order_value DESC NULLS LAST`, values);
  return res.rows;
}

/** One customer: scorecard, open items and recent orders. Null when the customer is unknown. */
export async function customer(db: pg.Pool, id: string) {
  const [card, open, recent] = await Promise.all([
    db.query<CustomerRow>(`SELECT ${CUSTOMER_COLUMNS} FROM o2c_customers WHERE customer = $1`, [id]),
    db.query<{ accounting_document: string; billing_document: string | null; posting_date: Date; net_due_date: Date | null;
               amount: string; currency: string; days_overdue: number | null; bucket: string }>(`
      SELECT accounting_document, billing_document, posting_date, net_due_date, amount::text, currency, days_overdue, bucket
      FROM o2c_open_receivables WHERE customer = $1 ORDER BY net_due_date NULLS LAST`, [id]),
    db.query(`
      SELECT sales_order, created_on, net_amount::text, currency, stage, delivered_on, invoiced_on, paid_on, open_due_date, days_to_pay::text
      FROM o2c_orders WHERE sold_to = $1 ORDER BY created_on DESC NULLS LAST LIMIT 50`, [id]),
  ]);
  if (!card.rows.length) return null;
  return { card: card.rows[0], open: open.rows, orders: recent.rows };
}

export type FlowStep = { kind: "order" | "delivery" | "invoice" | "receivable" | "payment"; id: string; date: Date | null; label: string; detail?: string; status?: "done" | "open" | "cancelled" | "late" };

/** SAP-style document flow for one sales order: order → deliveries → invoices → receivables → payments. */
export async function orderFlow(db: pg.Pool, salesOrder: string) {
  const order = await db.query(`SELECT o.*, o.net_amount::text AS net_amount FROM o2c_orders o WHERE sales_order = $1`, [salesOrder]);
  if (!order.rows.length) return null;
  const [deliveries, invoices, receivables] = await Promise.all([
    db.query<{ delivery: string; created_on: Date | null; planned_goods_issue: Date | null; goods_issue_date: Date | null }>(`
      SELECT d.delivery, d.created_on, d.planned_goods_issue, d.goods_issue_date
      FROM delivery_links l JOIN deliveries d USING (delivery) WHERE l.sales_order = $1 ORDER BY d.created_on`, [salesOrder]),
    db.query<{ billing_document: string; billing_date: Date | null; gross: string; currency: string; is_cancelled: boolean }>(`
      SELECT DISTINCT b.billing_document, b.billing_date, (b.net_amount + coalesce(b.tax_amount, 0))::text AS gross, b.currency, b.is_cancelled
      FROM billing_links l JOIN billing_documents b USING (billing_document) WHERE l.sales_order = $1 ORDER BY b.billing_date, b.billing_document`, [salesOrder]),
    db.query<{ accounting_document: string; billing_document: string; posting_date: Date | null; net_due_date: Date | null; clearing_date: Date | null; amount: string; currency: string }>(`
      SELECT r.accounting_document, r.billing_document, r.posting_date, r.net_due_date, r.clearing_date, r.amount::text, r.currency
      FROM receivables r WHERE r.billing_document IN (SELECT billing_document FROM billing_links WHERE sales_order = $1)
      ORDER BY r.posting_date`, [salesOrder]),
  ]);
  const o = order.rows[0];
  const now = new Date();
  const steps: FlowStep[] = [{ kind: "order", id: o.sales_order, date: o.created_on, label: "Sales order", status: o.stage === "cancelled" ? "cancelled" : "done",
    detail: o.requested_delivery ? `requested for ${new Date(o.requested_delivery).toISOString().slice(0, 10)}` : undefined }];
  for (const d of deliveries.rows) {
    steps.push({ kind: "delivery", id: d.delivery, date: d.goods_issue_date ?? d.planned_goods_issue, label: "Outbound delivery",
      status: d.goods_issue_date ? "done" : "open", detail: d.goods_issue_date ? "goods issued" : "goods issue planned" });
  }
  for (const b of invoices.rows) {
    steps.push({ kind: "invoice", id: b.billing_document, date: b.billing_date, label: "Invoice", status: b.is_cancelled ? "cancelled" : "done",
      detail: b.is_cancelled ? "cancelled" : `${b.gross} ${b.currency} incl. tax` });
  }
  for (const r of receivables.rows) {
    const late = !r.clearing_date && r.net_due_date && new Date(r.net_due_date) < now;
    steps.push({ kind: "receivable", id: r.accounting_document, date: r.posting_date, label: "Receivable",
      status: r.clearing_date ? "done" : late ? "late" : "open",
      detail: r.net_due_date ? `due ${new Date(r.net_due_date).toISOString().slice(0, 10)}` : undefined });
    if (r.clearing_date) {
      steps.push({ kind: "payment", id: r.accounting_document, date: r.clearing_date, label: "Payment cleared", status: "done",
        detail: `${r.amount} ${r.currency}` });
    }
  }
  return { order: o, steps };
}

/**
 * Monthly ordered / invoiced / collected, oldest first, for the last `months` months.
 * `month` is returned as text ("2026-02"): node-pg turns a SQL date into local midnight, which in a
 * UTC+1 zone reads as the last day of the previous month once formatted in UTC.
 */
export async function monthly(db: pg.Pool, currency: string, months = 12) {
  const res = await db.query<{ month: string; orders: number; order_value: string; invoiced: string; collected: string;
                               avg_days_to_pay: string | null; on_time_pct: string | null }>(`
    SELECT to_char(month, 'YYYY-MM') AS month, orders::int, order_value::text, invoiced::text, collected::text, avg_days_to_pay::text, on_time_pct::text
    FROM o2c_monthly WHERE currency = $1 AND month <= date_trunc('month', now())
    ORDER BY month DESC LIMIT $2`, [currency, months]);
  return res.rows.reverse();
}

export async function dataQuality(db: pg.Pool) {
  const res = await db.query<{ rule: string; severity: "error" | "warning"; description: string; failing: number; sample: string[] }>(
    "SELECT rule, severity, description, failing::int, sample FROM o2c_data_quality ORDER BY severity, rule");
  return res.rows;
}

export async function syncHistory(db: pg.Pool, limit = 60) {
  const res = await db.query<{ id: string; entity: string; trigger: string; started_at: Date; finished_at: Date | null;
                               fetched: number; upserted: number; status: string; error: string | null; watermark: Date | null }>(`
    SELECT r.id, r.entity, r.trigger, r.started_at, r.finished_at, r.fetched, r.upserted, r.status, r.error, s.watermark
    FROM sync_runs r LEFT JOIN sync_state s USING (entity) ORDER BY r.started_at DESC, r.id DESC LIMIT $1`, [limit]);
  return res.rows;
}

/** RFC 4180 CSV: quote every field that needs it, dates as ISO days. */
export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? Object.keys(rows[0] ?? {});
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? v.join(" ") : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}
