"use client";
import { useState } from "react";
import { useWidth } from "./useWidth";
import { fmt } from "@/lib/format";

/** Stacked bars per day. `shadeFrom` shades the current period so it can be compared with the one before. */
export function StackedBars(props: {
  days: string[]; keys: string[]; labels: Record<string, string>; colors: Record<string, string>;
  values: Record<string, Record<string, number>>; shadeFrom?: string; height?: number; prefix?: string;
}) {
  const { days, keys, labels, colors, values, shadeFrom, prefix = "" } = props;
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = props.height ?? 220, pad = { l: 34, r: 6, t: 8, b: 22 };
  const [hover, setHover] = useState<number | null>(null);
  const totals = days.map((d) => keys.reduce((s, k) => s + (values[d]?.[k] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const step = (W - pad.l - pad.r) / Math.max(1, days.length);
  const bw = Math.max(2, step * 0.72);
  const y = (v: number) => H - pad.b - (v / max) * (H - pad.t - pad.b);
  // Rounding can repeat a value when max is small (e.g. max 1 → 0, 1, 1); keep each tick once
  const ticks = [...new Set([0, 0.5, 1].map((f) => Math.round(max * f)))];
  const shadeIdx = shadeFrom ? days.indexOf(shadeFrom) : -1;

  return (
    <div ref={ref} className="tk-chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Stacked bar chart by day">
        {shadeIdx > 0 && <rect x={pad.l + shadeIdx * step} y={pad.t} width={W - pad.r - pad.l - shadeIdx * step} height={H - pad.t - pad.b} fill="#ffffff" opacity={0.03} />}
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
            <text className="axis" x={pad.l - 6} y={y(t) + 3} textAnchor="end">{t}</text>
          </g>
        ))}
        {days.map((d, i) => {
          let acc = 0;
          const x = pad.l + i * step + (step - bw) / 2;
          return (
            <g key={d} onMouseEnter={() => setHover(i)} opacity={hover === null || hover === i ? 1 : 0.55}>
              <rect x={pad.l + i * step} y={pad.t} width={step} height={H - pad.t - pad.b} fill="transparent" />
              {keys.map((k) => {
                const v = values[d]?.[k] ?? 0;
                if (!v) return null;
                const y1 = y(acc + v), y0 = y(acc);
                acc += v;
                return <rect key={k} x={x} y={y1} width={bw} height={Math.max(0, y0 - y1)} fill={colors[k]} rx={1.5} />;
              })}
              {(i % Math.ceil(days.length / Math.max(3, Math.floor(W / 110))) === 0 || i === days.length - 1) && (
                <text className="axis" x={x + bw / 2} y={H - 6} textAnchor="middle">{d.slice(5)}</text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="tk-tip" style={{ left: `${((pad.l + hover * step + step / 2) / W) * 100}%`, top: `${(y(totals[hover]) / H) * 100}%` }}>
          <b>{days[hover]} · {prefix}{fmt(totals[hover])}</b>
          {keys.filter((k) => values[days[hover]]?.[k]).map((k) => (
            <div key={k}><span style={{ color: colors[k] }}>●</span> {labels[k]}: {prefix}{fmt(values[days[hover]]?.[k] ?? 0)}</div>
          ))}
        </div>
      )}
    </div>
  );
}
