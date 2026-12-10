import type { Metadata } from "next";
import Link from "next/link";

import { getPool } from "@/core/db.ts";
import { customers } from "@/core/o2c.ts";

import { day, GRADES, money } from "../format";

export const metadata: Metadata = { title: "Customers" };
export const dynamic = "force-dynamic";

export default async function Customers({ searchParams }: { searchParams: Promise<{ grade?: string; q?: string }> }) {
  const { grade = "", q = "" } = await searchParams;
  const rows = await customers(getPool(), { grade: grade || undefined, q: q || undefined });

  return (
    <>
      <h1>Customers</h1>
      <p className="muted">
        Payment behaviour from cleared receivables, riskiest first. Grade:{" "}
        {Object.entries(GRADES).map(([g, text], i) => <span key={g}>{i ? " · " : ""}<b className={`grade g${g}`}>{g}</b> {text}</span>)}
      </p>
      <form className="filters">
        <select name="grade" defaultValue={grade} aria-label="Grade">
          <option value="">All grades</option>
          {Object.keys(GRADES).map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
        <input name="q" defaultValue={q} placeholder="Name, number or city" aria-label="Search" />
        <button type="submit">Filter</button>
        <a className="button-link" href="/api/export/customers">Export CSV</a>
      </form>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Grade</th><th>Customer</th><th>City</th><th className="num">Orders</th><th className="num">Order value</th>
              <th className="num">Avg days late</th><th className="num">Paid on time</th><th className="num">Open</th>
              <th className="num">Overdue</th><th>Last order</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={`${c.customer}-${c.currency}`}>
                <td><b className={`grade g${c.grade}`}>{c.grade}</b></td>
                <td><Link href={`/customers/${encodeURIComponent(c.customer)}`}>{c.name}</Link></td>
                <td>{c.city ?? "–"}{c.country ? `, ${c.country}` : ""}</td>
                <td className="num">{c.orders}</td>
                <td className="num">{money(c.order_value, c.currency ?? "MAD")}</td>
                <td className={`num ${Number(c.avg_days_late) > 10 ? "bad" : ""}`}>{c.avg_days_late ?? "–"}</td>
                <td className="num">{c.paid_on_time_pct === null ? "–" : `${c.paid_on_time_pct}%`}</td>
                <td className="num">{money(c.open_amount, c.currency ?? "MAD")}</td>
                <td className={`num ${Number(c.overdue_amount) > 0 ? "bad" : ""}`}>{money(c.overdue_amount, c.currency ?? "MAD")}</td>
                <td>{day(c.last_order_on)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && <p className="muted">No customers match.</p>}
    </>
  );
}
