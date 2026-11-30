import { requireRole } from "@/lib/auth";
import { getDays, lastDays } from "@/lib/period";
import { leadsDaily, channelTable, social, finance, overview, pct, hasAnyData } from "@/lib/metrics";
import { fmt, aed, compact, CHANNEL_LABEL, CHANNEL_COLOR, PLATFORM_LABEL, TEAM_LABEL, share } from "@/lib/format";
import { TZ } from "@/lib/env";
import { Kpi } from "@/components/charts/Simple";
import { StackedBars } from "@/components/charts/StackedBars";
import { PageHead } from "@/components/PageHead";
import { NoData } from "@/components/NoData";

const KEYS = ["meta", "linkedin", "ai_call", "dm", "web", "other"];

export default async function MarketingPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole("head", "marketing");
  const days = await getDays(searchParams);
  if (!(await hasAnyData())) return <NoData />;
  const span = Math.min(days * 2, 180);
  const [daily, channels, soc, fin, o] = await Promise.all([leadsDaily(span), channelTable(days), social(days), finance(days), overview(days)]);
  const dayList = lastDays(span, TZ());
  const values: Record<string, Record<string, number>> = {};
  for (const r of daily) (values[r.day] ??= {})[r.channel] = r.count;

  return (
    <>
      <PageHead title="Marketing" sub="Where leads come from and what each channel costs" />

      <div className="tk-grid tk-kpis">
        <Kpi label="Ad spend" tag={`${days}d`} value={aed(o.spend)} change={pct(o.spend, o.spendPrev)} better="down" />
        <Kpi label="Leads from ads" value={fmt(o.adLeads)} change={pct(o.adLeads, o.adLeadsPrev)} />
        <Kpi label="Cost per ad lead" value={aed(o.cpl)} better="down" change={o.cpl !== null && o.cplPrev !== null ? pct(o.cpl, o.cplPrev) : null} />
        <Kpi label="Cost per qualified" value={aed(o.cpql)} hint="ad spend ÷ qualified ad leads" />
      </div>

      <section className="tk-section">
        <div className="tk-panel">
          <h3>Leads per day by channel <small>last {span} days · shaded = current {days} days</small></h3>
          <div className="tk-keys">{KEYS.map((k) => <span key={k} className="tk-chip" style={{ ["--c" as string]: CHANNEL_COLOR[k] }}>{CHANNEL_LABEL[k]}</span>)}</div>
          <StackedBars days={dayList} keys={KEYS} values={values} labels={CHANNEL_LABEL} colors={CHANNEL_COLOR} shadeFrom={dayList[span - days]} />
        </div>
      </section>

      <section className="tk-section">
        <h2>Channels <small>{days}d · AED</small></h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Channel</th><th className="r">Spend</th><th className="r">Leads</th><th className="r">Qualified</th><th className="r">Qualified %</th><th className="r">Cost / lead</th><th className="r">Cost / qualified</th></tr></thead>
            <tbody>
              {channels.map((c) => (
                <tr key={c.channel}>
                  <td><span className="tk-chip" style={{ ["--c" as string]: CHANNEL_COLOR[c.channel] }}>{CHANNEL_LABEL[c.channel] ?? c.channel}</span></td>
                  <td className="r">{c.spend ? fmt(c.spend) : <span className="dim">—</span>}</td>
                  <td className="r">{fmt(c.leads)}</td>
                  <td className="r">{fmt(c.qualified)}</td>
                  <td className="r">{share(c.qualified, c.leads)}</td>
                  <td className="r">{c.cpl ? fmt(c.cpl) : "—"}</td>
                  <td className="r">{c.cpql ? fmt(c.cpql) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tk-section">
        <h2>Campaigns <small>{days}d · from Meta and LinkedIn</small></h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Campaign</th><th>Platform</th><th>Team</th><th className="r">Spend</th><th className="r">Impressions</th><th className="r">Clicks</th><th className="r">CTR</th><th className="r">Form leads</th><th className="r">Cost / lead</th></tr></thead>
            <tbody>
              {fin.campaigns.map((c) => (
                <tr key={c.platform + c.id}>
                  <td>{c.name}</td>
                  <td className="dim">{PLATFORM_LABEL[c.platform] ?? c.platform}</td>
                  <td className="dim">{c.team ? TEAM_LABEL[c.team] : "—"}</td>
                  <td className="r">{fmt(c.spend)}</td>
                  <td className="r">{compact(c.impressions)}</td>
                  <td className="r">{fmt(c.clicks)}</td>
                  <td className="r">{c.impressions ? `${((c.clicks / c.impressions) * 100).toFixed(2)}%` : "—"}</td>
                  <td className="r">{fmt(c.leads)}</td>
                  <td className="r">{c.leads ? fmt(c.spend / c.leads) : "—"}</td>
                </tr>
              ))}
              {!fin.campaigns.length && <tr><td colSpan={9} className="dim">No ad data yet. Connect Meta or LinkedIn in .env.local and run the ads sync.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tk-section">
        <h2>Social media &amp; DMs <small>{days}d</small></h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Platform</th><th className="r">Followers</th><th className="r">Change</th><th className="r">Reach</th><th className="r">DMs in</th><th className="r">Answered by AI</th><th className="r">Answered by team</th></tr></thead>
            <tbody>
              {soc.map((x) => (
                <tr key={x.platform}>
                  <td>{PLATFORM_LABEL[x.platform] ?? x.platform}</td>
                  <td className="r">{compact(x.followers)}</td>
                  <td className="r">{x.followers !== null && x.followersStart !== null ? <span className={x.followers >= x.followersStart ? "tk-up" : "tk-down"}>{x.followers - x.followersStart >= 0 ? "+" : ""}{fmt(x.followers - x.followersStart)}</span> : "—"}</td>
                  <td className="r">{compact(x.reach)}</td>
                  <td className="r">{fmt(x.dms)}</td>
                  <td className="r">{fmt(x.ai)} <span className="dim">({share(x.ai, x.dms)})</span></td>
                  <td className="r">{fmt(x.human)}</td>
                </tr>
              ))}
              {!soc.length && <tr><td colSpan={7} className="dim">No social data yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
