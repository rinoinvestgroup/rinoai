import { fmt } from "@/lib/format";

/** Horizontal bars with labels and values. */
export function HBars({ items, format = (v: number) => fmt(v), color = "var(--accent)" }: {
  items: { label: string; value: number; color?: string }[]; format?: (v: number) => string; color?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="tk-note">No data in this period.</p>;
  return (
    <div className="tk-hbars">
      {items.map((i) => (
        <div className="tk-hbar" key={i.label}>
          <span>{i.label}</span>
          <div className="track"><div className="fill" style={{ width: `${(i.value / max) * 100}%`, background: i.color ?? color }} /></div>
          <span className="v">{format(i.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** One bar split into parts (e.g. where calls went). */
export function Split({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <>
      <div className="tk-split">
        {parts.map((p) => p.value > 0 && <div key={p.label} title={`${p.label}: ${p.value}`} style={{ width: `${(p.value / Math.max(1, total)) * 100}%`, background: p.color }} />)}
      </div>
      <div className="tk-keys">
        {parts.map((p) => (
          <span key={p.label} className="tk-chip" style={{ ["--c" as string]: p.color }}>
            {p.label} · <b style={{ color: "var(--text)" }}>{fmt(p.value)}</b> {total ? `(${Math.round((p.value / total) * 100)}%)` : ""}
          </span>
        ))}
      </div>
    </>
  );
}

/** Pipeline stages as a share of new leads. */
export function Funnel({ stages, color }: { stages: { label: string; value: number }[]; color: string }) {
  const top = Math.max(1, stages[0]?.value ?? 1);
  return (
    <div className="tk-funnel">
      {stages.map((s, i) => (
        <div className="row" key={s.label}>
          <span>{s.label}</span>
          <div className="bar" style={{ width: `${Math.max(1, (s.value / top) * 100)}%`, background: color, opacity: 1 - i * 0.14 }} />
          <span className="v"><b>{fmt(s.value)}</b>{i ? `${Math.round((s.value / top) * 100)}%` : ""}</span>
        </div>
      ))}
    </div>
  );
}

/** Headline number card. `better` says whether a rise is good ("up") or bad ("down"). */
export function Kpi({ label, value, change, hint, better = "up", tag }: {
  label: string; value: string; change?: number | null; hint?: React.ReactNode; better?: "up" | "down"; tag?: string;
}) {
  const good = change === null || change === undefined ? null : better === "up" ? change >= 0 : change <= 0;
  return (
    <div className="tk-panel tk-kpi">
      <div className="label">{label}{tag && <small>{tag}</small>}</div>
      <div className="value">{value}</div>
      <div className="hint">
        {change !== null && change !== undefined && (
          <span className={good ? "tk-up" : "tk-down"}>{change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(0)}% </span>
        )}
        {hint}
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="tk-empty"><b>{title}</b>{children}</div>;
}
