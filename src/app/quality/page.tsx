import type { Metadata } from "next";

import { getPool } from "@/core/db.ts";
import { dataQuality, syncHistory } from "@/core/o2c.ts";

import { ago, day } from "../format";

export const metadata: Metadata = { title: "Data quality" };
export const dynamic = "force-dynamic";

export default async function Quality() {
  const db = getPool();
  const [checks, runs] = await Promise.all([dataQuality(db), syncHistory(db, 60)]);
  const failing = checks.filter((c) => c.failing > 0).length;

  return (
    <>
      <h1>Data quality</h1>
      <p className="muted">
        Reconciliation between the mirrored documents, recomputed on every page load from <code>o2c_data_quality</code>.
        {" "}{failing ? <span className="warn">{failing} of {checks.length} checks failing.</span> : <span className="ok">All {checks.length} checks pass.</span>}
      </p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Check</th><th>Severity</th><th>What it means</th><th className="num">Failing</th><th>Examples</th></tr></thead>
          <tbody>
            {checks.map((c) => (
              <tr key={c.rule}>
                <td><code>{c.rule}</code></td>
                <td className={c.failing ? (c.severity === "error" ? "bad" : "warn") : "muted"}>{c.severity}</td>
                <td className="wrap">{c.description}</td>
                <td className={`num ${c.failing ? (c.severity === "error" ? "bad" : "warn") : "ok"}`}>{c.failing || "✓"}</td>
                <td className="muted">{c.sample.join(", ") || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Sync history <span className="muted">(latest {runs.length} runs)</span></h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Started</th><th>Entity</th><th>Trigger</th><th>Status</th><th className="num">Duration</th><th className="num">Fetched</th><th className="num">Upserted</th><th>Watermark</th><th>Error</th></tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td title={new Date(r.started_at).toISOString()}>{ago(r.started_at)}</td>
                <td>{r.entity}</td>
                <td>{r.trigger}</td>
                <td className={r.status === "ok" ? "ok" : r.status === "failed" ? "bad" : ""}>{r.status}</td>
                <td className="num">{r.finished_at ? `${((new Date(r.finished_at).getTime() - new Date(r.started_at).getTime()) / 1000).toFixed(1)} s` : "–"}</td>
                <td className="num">{r.fetched}</td>
                <td className="num">{r.upserted}</td>
                <td>{day(r.watermark)}</td>
                <td className="bad wrap">{r.error ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
