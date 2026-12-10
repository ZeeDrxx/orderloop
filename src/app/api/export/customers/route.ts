import { getPool } from "@/core/db.ts";
import { customers, toCsv } from "@/core/o2c.ts";

import { csvResponse } from "../csv.ts";

export const dynamic = "force-dynamic";

/** GET /api/export/customers: customer scorecards as CSV. */
export async function GET() {
  return csvResponse("customers", toCsv(await customers(getPool())));
}
