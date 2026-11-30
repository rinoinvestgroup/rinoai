"use client";
import { useState } from "react";
import { useWidth } from "./useWidth";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Calls by weekday and hour. */
export function Heatmap({ cells }: { cells: { dow: number; hour: number; count: number }[] }) {
  const [hover, setHover] = useState<{ d: number; h: number; c: number } | null>(null);
  const [ref, W] = useWidth<HTMLDivElement>();
  const cw = (W - 40) / 24, ch = Math.max(14, Math.min(26, cw * 0.8)), H = 7 * ch + 22;
  const map = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c.count]));
  const max = Math.max(1, ...cells.map((c) => c.count));
  return (
    <div ref={ref} className="tk-chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Calls by day of week and hour">
        {DAYS.map((d, i) => <text key={d} className="axis" x={32} y={i * ch + ch / 2 + 4} textAnchor="end">{d}</text>)}
        {Array.from({ length: 7 }, (_, di) => Array.from({ length: 24 }, (_, h) => {
          const c = map.get(`${di + 1}-${h}`) ?? 0;
          return (
            <rect key={`${di}-${h}`} x={40 + h * cw + 1} y={di * ch + 1} width={cw - 2} height={ch - 2} rx={3}
              fill="var(--c-ai)" opacity={c ? 0.12 + 0.88 * (c / max) : 0.05}
              onMouseEnter={() => setHover({ d: di, h, c })} />
          );
        }))}
        {[0, 6, 12, 18, 23].map((h) => <text key={h} className="axis" x={40 + h * cw + cw / 2} y={H - 4} textAnchor="middle">{String(h).padStart(2, "0")}</text>)}
      </svg>
      {hover && (
        <div className="tk-tip" style={{ left: `${((40 + hover.h * cw + cw / 2) / W) * 100}%`, top: `${((hover.d * ch) / H) * 100}%` }}>
          {DAYS[hover.d]} {String(hover.h).padStart(2, "0")}:00 · <b style={{ display: "inline" }}>{hover.c} calls</b>
        </div>
      )}
    </div>
  );
}
