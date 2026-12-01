import { requireRole } from "@/lib/auth";
import { getDays, lastDays } from "@/lib/period";
import { finance, overview, spendDaily, pct, hasAnyData } from "@/lib/metrics";
import { fmt, aed, aedShort, TEAM_LABEL, CHANNEL_LABEL } from "@/lib/format";
import { TZ } from "@/lib/env";
import { Kpi, Split } from "@/components/charts/Simple";
import { LineChart } from "@/components/charts/LineChart";
import { PageHead } from "@/components/PageHead";
import { NoData } from "@/components/NoData";

export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole("head", "accountant");
  const days = await getDays(searchParams);
  if (!(await hasAnyData())) return <NoData />;
  const span = Math.max(days, 28);
  const [f, o, sd] = await Promise.all([finance(days), overview(days), spendDaily(span)]);
  const tz = TZ();
  const dayList = lastDays(span, tz);
  const series = (p: string) => dayList.map((d) => sd.find((x) => x.day === d && x.platform === p)?.spend ?? 0);
  const tz2 = { timeZone: tz } as const;

  return (
    <>
      <PageHead title="Finance · for the accountant" sub="Ad spend in AED. Cost per deal counts every deal won, from any channel." />

      <div className="tk-top" style={{ marginTop: -8 }}>
        <span />
        <div style={{ display: "flex", gap: 8 }}>
          <a className="tk-btn ghost small" href={`/api/export/finance?d=${days}&format=csv`}>Download CSV</a>
          <a className="tk-btn small" href={`/api/export/finance?d=${days}&format=xlsx`}>Download Excel</a>
        </div>
      </div>

      <div className="tk-grid tk-kpis">
        <Kpi label="Ad spend" tag={`${days}d`} value={aed(o.spend)} change={pct(o.spend, o.spendPrev)} better="down" hint={`vs ${aed(o.spendPrev)} before`} />
        <Kpi label="Cost per qualified" value={aed(o.cpql)} hint="ad spend ÷ qualified ad leads" />
        <Kpi label="Cost per deal" value={aed(o.cpd)} hint="ad spend ÷ all deals won" />
        <Kpi label="Deal value" value={aedShort(o.revenue)} hint={`${fmt(o.deals)} deals`} />
        <Kpi label="Commission" value={aedShort(o.commission)} hint={o.spend ? `${(o.commission / o.spend).toFixed(1)}× ad spend` : undefined} />
      </div>

      <section className="tk-section tk-grid tk-2">
        <div className="tk-panel">
          <h3>Spend by team <small>{days}d</small></h3>
          <Split parts={[
            { label: TEAM_LABEL.properties, value: Math.round(f.spendByTeam.properties ?? 0), color: "var(--c-properties)" },
            { label: TEAM_LABEL.spain, value: Math.round(f.spendByTeam.spain ?? 0), color: "var(--c-spain)" },
          ]} />
          <div className="tk-table-wrap"><table className="tk-table" style={{ marginTop: 8 }}>
            <thead><tr><th>Team</th><th className="r">Spend</th><th className="r">Deals</th><th className="r">Commission</th><th className="r">Spend / deal</th></tr></thead>
            <tbody>
              {["properties", "spain"].map((t) => {
                const d = f.dealsByTeam.find((x) => x.team === t);
                const s = f.spendByTeam[t] ?? 0;
                return (
                  <tr key={t}>
                    <td>{TEAM_LABEL[t]}</td><td className="r">{fmt(s)}</td><td className="r">{fmt(d?.deals ?? 0)}</td>
                    <td className="r">{fmt(d?.commission ?? 0)}</td><td className="r">{d?.deals ? fmt(s / d.deals) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </div>
        <div className="tk-panel">
          <h3>Ad spend per day <small>{span}d · AED</small></h3>
          <div className="tk-keys">
            <span className="tk-chip" style={{ ["--c" as string]: "var(--c-meta)" }}>Meta</span>
            <span className="tk-chip" style={{ ["--c" as string]: "var(--c-linkedin)" }}>LinkedIn</span>
          </div>
          <LineChart days={dayList} prefix="AED " series={[
            { key: "meta", label: "Meta", color: "var(--c-meta)", values: series("meta") },
            { key: "linkedin", label: "LinkedIn", color: "var(--c-linkedin)", values: series("linkedin") },
          ]} />
        </div>
      </section>

      <section className="tk-section">
        <h2>Deals won <small>{days}d</small></h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Closed</th><th>Deal</th><th>Team</th><th>Agent</th><th>Lead source</th><th className="r">Value (AED)</th><th className="r">Commission (AED)</th></tr></thead>
            <tbody>
              {f.deals.map((d) => (
                <tr key={d.id}>
                  <td className="dim">{d.closedAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", ...tz2 })}</td>
                  <td>{d.title || `Deal #${d.id}`}</td>
                  <td className="dim">{d.team ? TEAM_LABEL[d.team] : "—"}</td>
                  <td className="dim">{d.agent ?? "—"}</td>
                  <td className="dim">{d.channel ? CHANNEL_LABEL[d.channel] ?? d.channel : "—"}</td>
                  <td className="r">{fmt(d.amount)}</td>
                  <td className="r">{fmt(d.commission)}</td>
                </tr>
              ))}
              {!f.deals.length && <tr><td colSpan={7} className="dim">No deals won in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
