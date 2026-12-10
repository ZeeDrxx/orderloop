import { getPool } from "@/core/db.ts";
import { orders, toCsv } from "@/core/o2c.ts";

import { csvResponse } from "../csv.ts";

export const dynamic = "force-dynamic";

const COLUMNS = ["sales_order", "sold_to", "customer_name", "created_on", "net_amount", "currency", "stage",
  "delivered_on", "invoiced_on", "paid_on", "open_due_date", "days_to_deliver", "days_to_pay"];

/** GET /api/export/orders?stage=&q=: the orders list as CSV, same filters as the Orders page. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const rows = await orders(getPool(), { stage: p.get("stage") ?? undefined, q: p.get("q") ?? undefined, limit: 10_000 });
  return csvResponse("orders", toCsv(rows, COLUMNS));
}
