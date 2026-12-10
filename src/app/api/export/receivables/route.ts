import { getPool } from "@/core/db.ts";
import { toCsv } from "@/core/o2c.ts";

import { csvResponse } from "../csv.ts";

export const dynamic = "force-dynamic";

/** GET /api/export/receivables: the open-items worklist for collections, most overdue first. */
export async function GET() {
  const res = await getPool().query(`
    SELECT customer, customer_name, accounting_document, billing_document, posting_date, net_due_date,
           days_overdue, bucket, amount::text, currency
    FROM o2c_open_receivables ORDER BY days_overdue DESC NULLS LAST, amount DESC`);
  return csvResponse("open-receivables", toCsv(res.rows));
}
