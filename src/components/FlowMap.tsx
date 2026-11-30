"use client";
import { compact, aed } from "@/lib/format";

type Props = {
  ads: number; web: number; dms: number; calls: number; transfers: number;
  properties: number; spain: number; deals: number; spend: number; cpd: number | null; leads: number;
};

type N = { id: string; x: number; y: number; w: number; t: string; v: string; color?: string; hub?: boolean };

/**
 * The company flow: where leads come from, how they reach the teams in Bitrix24, and what they turn into.
 * Moving dots show volume: busier routes carry more dots.
 */
export function FlowMap(p: Props) {
  const W = 920, H = 430;
  const nodes: N[] = [
    { id: "mkt", x: 40, y: 18, w: 170, t: "MARKETING HEAD", v: aed(p.spend), color: "var(--c-meta)" },
    { id: "acct", x: 720, y: 18, w: 170, t: "ACCOUNTANT", v: p.cpd ? `${aed(p.cpd)}/deal` : "—", color: "var(--c-gold)" },
    { id: "ads", x: 20, y: 110, w: 180, t: "META + LINKEDIN ADS", v: `${compact(p.ads)} leads`, color: "var(--c-meta)" },
    { id: "web", x: 20, y: 190, w: 180, t: "WEBSITE FORMS", v: `${compact(p.web)} leads`, color: "var(--c-web)" },
    { id: "dm", x: 20, y: 270, w: 180, t: "WHATSAPP + DMs", v: `${compact(p.dms)} leads`, color: "var(--c-dm)" },
    { id: "ai", x: 20, y: 350, w: 180, t: "AI RECEPTIONIST", v: `${compact(p.calls)} calls`, color: "var(--c-ai)" },
    { id: "hub", x: 330, y: 200, w: 190, t: "BITRIX24 · HUB", v: `${compact(p.leads)} leads`, hub: true },
    { id: "prop", x: 600, y: 140, w: 170, t: "PROPERTIES TEAM", v: `${compact(p.properties)} leads`, color: "var(--c-properties)" },
    { id: "spain", x: 600, y: 290, w: 170, t: "SPAIN BUSINESS", v: `${compact(p.spain)} leads`, color: "var(--c-spain)" },
    { id: "won", x: 790, y: 215, w: 120, t: "DEALS WON", v: compact(p.deals), color: "var(--c-gold)" },
  ];
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const right = (n: N) => [n.x + n.w, n.y + 24] as const;
  const left = (n: N) => [n.x, n.y + 24] as const;
  const curve = (a: readonly [number, number], b: readonly [number, number]) => {
    const mx = (a[0] + b[0]) / 2;
    return `M${a[0]},${a[1]} C${mx},${a[1]} ${mx},${b[1]} ${b[0]},${b[1]}`;
  };
  const max = Math.max(1, p.ads, p.web, p.dms, p.calls, p.properties, p.spain);
  const edges = [
    { id: "e1", d: `M${byId.mkt.x + 60},${byId.mkt.y + 48} L${byId.ads.x + 60},${byId.ads.y}`, v: p.ads, c: "var(--c-meta)" },
    { id: "e2", d: curve(right(byId.ads), left(byId.hub)), v: p.ads, c: "var(--c-meta)" },
    { id: "e3", d: curve(right(byId.web), left(byId.hub)), v: p.web, c: "var(--c-web)" },
    { id: "e4", d: curve(right(byId.dm), left(byId.hub)), v: p.dms, c: "var(--c-dm)" },
    { id: "e5", d: curve(right(byId.ai), left(byId.hub)), v: p.transfers || p.calls / 2, c: "var(--c-ai)" },
    { id: "e6", d: curve(right(byId.hub), left(byId.prop)), v: p.properties, c: "var(--c-properties)" },
    { id: "e7", d: curve(right(byId.hub), left(byId.spain)), v: p.spain, c: "var(--c-spain)" },
    { id: "e8", d: curve(right(byId.prop), left(byId.won)), v: p.deals, c: "var(--c-gold)" },
    { id: "e9", d: curve(right(byId.spain), left(byId.won)), v: p.deals, c: "var(--c-gold)" },
    { id: "e10", d: `M${byId.won.x + 60},${byId.won.y} L${byId.acct.x + 110},${byId.acct.y + 48}`, v: p.deals, c: "var(--c-gold)" },
  ];

  return (
    <div className="tk-panel tk-flow">
      <h3>Company flow <small>how leads move this period</small></h3>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Flow of leads from ads, website, WhatsApp and the AI receptionist into Bitrix24, then to the Properties and Spain teams, then to deals won.">
        {edges.map((e) => <path key={e.id} id={e.id} className="edge" d={e.d} />)}
        {edges.map((e) => {
          const count = e.v > 0 ? Math.max(1, Math.round((e.v / max) * 4)) : 0;
          return Array.from({ length: count }, (_, i) => (
            <circle key={`${e.id}-${i}`} className="dot" r={3} fill={e.c}>
              <animateMotion dur={`${3.2 + (i % 2) * 0.6}s`} begin={`-${(i * 3.2) / count + 0.01}s`} repeatCount="indefinite">
                <mpath href={`#${e.id}`} />
              </animateMotion>
            </circle>
          ));
        })}
        {nodes.map((n) => (
          <g key={n.id} className={`node${n.hub ? " hub" : ""}`} transform={`translate(${n.x},${n.y})`}>
            <rect width={n.w} height={48} rx={10} />
            {n.color && <rect width={3} height={28} x={0} y={10} rx={1.5} fill={n.color} />}
            <text className="t" x={14} y={19}>{n.t}</text>
            <text className="v" x={14} y={38}>{n.v}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}
