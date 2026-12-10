import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getPool } from "@/core/db.ts";
import { orderFlow } from "@/core/o2c.ts";

import { day, money } from "../../format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Order ${decodeURIComponent((await params).id)}` };
}

const DOC_LABEL = { order: "SO", delivery: "DLV", invoice: "INV", receivable: "AR", payment: "PAY" } as const;

export default async function OrderFlow({ params }: Props) {
  const id = decodeURIComponent((await params).id);
  const flow = await orderFlow(getPool(), id);
  if (!flow) notFound();
  const o = flow.order;

  return (
    <>
      <p className="muted"><Link href="/orders">← Orders</Link></p>
      <h1>Sales order {o.sales_order} <span className={`pill ${o.stage}`}>{o.stage}</span></h1>
      <p className="muted">
        {o.sold_to ? <Link href={`/customers/${encodeURIComponent(o.sold_to)}`}>{o.customer_name ?? o.sold_to}</Link> : "Unknown customer"}
        {" · "}{money(o.net_amount, o.currency ?? "MAD")} net · created {day(o.created_on)}
      </p>

      <div className="grid">
        <div className="card"><div className="muted">Order → delivery</div><div className="big">{o.days_to_deliver ?? "–"} d</div></div>
        <div className="card"><div className="muted">Delivery → invoice</div><div className="big">{o.days_to_invoice ?? "–"} d</div></div>
        <div className="card"><div className="muted">Invoice → payment</div><div className="big">{o.days_to_pay ?? "–"} d</div></div>
        <div className="card">
          <div className="muted">Delivered on time</div>
          <div className={`big ${o.delivered_on ? (o.on_time ? "ok" : "bad") : ""}`}>{o.delivered_on ? (o.on_time ? "Yes" : "No") : "–"}</div>
        </div>
      </div>

      <h2>Document flow</h2>
      <ol className="flow">
        {flow.steps.map((s, i) => (
          <li key={`${s.kind}-${s.id}-${i}`} className={s.status}>
            <span className="doc">{DOC_LABEL[s.kind]}</span>
            <div>
              <strong>{s.label}</strong> <code>{s.id}</code>
              <div className="muted">{day(s.date)}{s.detail ? ` · ${s.detail}` : ""}{s.status && s.status !== "done" ? ` · ${s.status}` : ""}</div>
            </div>
          </li>
        ))}
      </ol>
      {flow.steps.length === 1 && <p className="muted">No delivery yet.</p>}
    </>
  );
}
