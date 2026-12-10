/** A CSV download response; the BOM makes Excel read accents (Négoce, Fès) correctly. */
export function csvResponse(name: string, body: string): Response {
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response("﻿" + body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="orderloop-${name}-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
