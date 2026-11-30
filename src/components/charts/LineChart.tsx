"use client";
import { useState } from "react";
import { useWidth } from "./useWidth";
import { fmt } from "@/lib/format";

/** Lines over days, with a shared hover tooltip. */
export function LineChart(props: {
  days: string[]; series: { key: string; label: string; color: string; values: number[] }[]; height?: number; prefix?: string;
}) {
  const { days, series, prefix = "" } = props;
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = props.height ?? 220, pad = { l: 44, r: 8, t: 8, b: 22 };
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const x = (i: number) => pad.l + (i / Math.max(1, days.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - (v / max) * (H - pad.t - pad.b);
  const ticks = [0, 0.5, 1].map((f) => max * f);

  return (
    <div ref={ref} className="tk-chart" onMouseLeave={() => setHover(null)}
      onMouseMove={(e) => {
        const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
        const vx = ((e.clientX - r.left) / r.width) * W;
        setHover(Math.max(0, Math.min(days.length - 1, Math.round(((vx - pad.l) / (W - pad.l - pad.r)) * (days.length - 1)))));
      }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Line chart by day">
        {ticks.map((t, i) => (
          <g key={i}>
            <line className="grid" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
            <text className="axis" x={pad.l - 6} y={y(t) + 3} textAnchor="end">{Intl.NumberFormat("en", { notation: "compact" }).format(t)}</text>
          </g>
        ))}
        {series.map((s) => (
          <path key={s.key} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round"
            d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")} />
        ))}
        {days.map((d, i) => (i % Math.ceil(days.length / Math.max(3, Math.floor(W / 110))) === 0 || i === days.length - 1) && (
          <text key={d} className="axis" x={x(i)} y={H - 6} textAnchor="middle">{d.slice(5)}</text>
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--line-2)" />
            {series.map((s) => <circle key={s.key} cx={x(hover)} cy={y(s.values[hover] ?? 0)} r={3.5} fill={s.color} />)}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="tk-tip" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(pad.t / H) * 100 + 8}%` }}>
          <b>{days[hover]}</b>
          {series.map((s) => <div key={s.key}><span style={{ color: s.color }}>●</span> {s.label}: {prefix}{fmt(s.values[hover] ?? 0)}</div>)}
        </div>
      )}
    </div>
  );
}
