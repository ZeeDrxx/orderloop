import { money } from "./format";

type Month = { month: string; invoiced: string; collected: string; avg_days_to_pay: string | null }; // month: "YYYY-MM"

const W = 720;
const H = 220;
const PAD = { top: 12, right: 8, bottom: 26, left: 8 };

/** Invoiced vs collected per month, as paired bars, server-rendered SVG (no chart library). */
export function CashChart({ months, currency }: { months: Month[]; currency: string }) {
  if (!months.length) return <p className="muted">No invoices yet.</p>;
  const max = Math.max(1, ...months.flatMap((m) => [Number(m.invoiced), Number(m.collected)]));
  const slot = (W - PAD.left - PAD.right) / months.length;
  const bar = Math.max(3, Math.min(18, slot / 2 - 4));
  const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / max);
  const label = (m: Month) => new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Invoiced and collected per month, ${currency}`}>
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} className="axis" />
        {months.map((m, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          const inv = Number(m.invoiced);
          const col = Number(m.collected);
          return (
            <g key={m.month}>
              <rect x={cx - bar - 1} y={y(inv)} width={bar} height={H - PAD.bottom - y(inv)} rx={2} className="s-invoiced">
                <title>{`${label(m)}: invoiced ${money(inv, currency)}`}</title>
              </rect>
              <rect x={cx + 1} y={y(col)} width={bar} height={H - PAD.bottom - y(col)} rx={2} className="s-paid">
                <title>{`${label(m)}: collected ${money(col, currency)}`}</title>
              </rect>
              <text x={cx} y={H - 8} textAnchor="middle" className="tick">{label(m)}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="legend">
        <span><i style={{ background: "var(--s-invoiced)" }} />Invoiced (incl. tax)</span>
        <span><i style={{ background: "var(--s-paid)" }} />Collected</span>
        <span>Peak month {money(max, currency)}</span>
      </figcaption>
    </figure>
  );
}

/** A tiny inline trend line for one series (e.g. days to pay). */
export function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 2) return null;
  const min = Math.min(...pts.map((p) => p[1]));
  const max = Math.max(...pts.map((p) => p[1]));
  const sx = (i: number) => (i / (values.length - 1)) * 116 + 2;
  const sy = (v: number) => 26 - ((v - min) / (max - min || 1)) * 22;
  const d = pts.map(([i, v], k) => `${k ? "L" : "M"}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox="0 0 120 30" role="img" aria-label={label}>
      <path d={d} />
    </svg>
  );
}
