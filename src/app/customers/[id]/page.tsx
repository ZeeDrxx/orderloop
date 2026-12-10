import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getPool } from "@/core/db.ts";
import { customer } from "@/core/o2c.ts";

import { day, GRADES, money } from "../../format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Customer ${decodeURIComponent((await params).id)}` };
}

export default async function Customer({ params }: Props) {
  const id = decodeURIComponent((await params).id);
  const data = await customer(getPool(), id);
  if (!data) notFound();
  const { card: c, open, orders } = data;
  const currency = c.currency ?? orders[0]?.currency ?? "MAD";

  return (
    <>
      <p className="muted"><Link href="/customers">← Customers</Link></p>
      <h1>{c.name} <b className={`grade g${c.grade}`} title={GRADES[c.grade]}>{c.grade}</b></h1>
      <p className="muted">
        Customer {c.customer} · {c.city ?? "–"}{c.country ? `, ${c.country}` : ""} · grade {c.grade}: {GRADES[c.grade]}
      </p>

      <div className="grid">
        <div className="card"><div className="muted">Open receivables</div><div className="big">{money(c.open_amount, currency)}</div></div>
        <div className="card"><div className="muted">Overdue</div><div className={`big ${Number(c.overdue_amount) > 0 ? "bad" : ""}`}>{money(c.overdue_amount, currency)}</div></div>
        <div className="card"><div className="muted">Average days late</div><div className="big">{c.avg_days_late ?? "–"}</div></div>
        <div className="card"><div className="muted">Paid on time</div><div className="big">{c.paid_on_time_pct === null ? "–" : `${c.paid_on_time_pct}%`}</div></div>
      </div>

      <h2>Open items</h2>
      {open.length ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Accounting doc.</th><th>Invoice</th><th>Posted</th><th>Due</th><th className="num">Days overdue</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {open.map((r) => (
                <tr key={r.accounting_document}>
                  <td>{r.accounting_document}</td>
                  <td>{r.billing_document ?? "–"}</td>
                  <td>{day(r.posting_date)}</td>
                  <td>{day(r.net_due_date)}</td>
                  <td className={`num ${r.bucket === "90+" ? "bad" : r.bucket !== "not due" ? "warn" : ""}`}>{(r.days_overdue ?? 0) > 0 ? r.days_overdue : "–"}</td>
                  <td className="num">{money(r.amount, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="muted">Nothing open.</p>}

      <h2>Orders <span className="muted">({c.orders}, latest 50)</span></h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Order</th><th>Created</th><th className="num">Net amount</th><th>Stage</th><th>Invoiced</th><th>Paid / due</th><th className="num">Days to pay</th></tr></thead>
          <tbody>
            {orders.map((r) => (
              <tr key={r.sales_order}>
                <td><Link href={`/orders/${encodeURIComponent(r.sales_order)}`}>{r.sales_order}</Link></td>
                <td>{day(r.created_on)}</td>
                <td className="num">{money(r.net_amount, r.currency ?? currency)}</td>
                <td><span className={`pill ${r.stage}`}>{r.stage}</span></td>
                <td>{day(r.invoiced_on)}</td>
                <td>{r.paid_on ? day(r.paid_on) : r.open_due_date ? `due ${day(r.open_due_date)}` : "–"}</td>
                <td className="num">{r.days_to_pay ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
