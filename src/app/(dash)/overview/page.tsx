import { requireRole } from "@/lib/auth";
import { getDays } from "@/lib/period";
import { overview, pipeline, pct, hasAnyData } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";
import { fmt, aed, aedShort, minutes, share } from "@/lib/format";
import { Kpi } from "@/components/charts/Simple";
import { FlowMap } from "@/components/FlowMap";
import { AlertList } from "@/components/Alerts";
import { PageHead } from "@/components/PageHead";
import { NoData } from "@/components/NoData";

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole("head", "marketing", "accountant", "sales_head");
  const days = await getDays(searchParams);
  if (!(await hasAnyData())) return <NoData />;

  const [o, pipe, settings] = await Promise.all([overview(days), pipeline(days), getSettings()]);
  const team = (t: string) => pipe.find((p) => p.team === t)?.leads ?? 0;

  return (
    <>
      <PageHead title="Overview" sub={`Last ${days} days compared with the ${days} days before`} />
      <p className="tk-lead">
        TICK tracked <b>{fmt(o.leads)}</b> leads ({pctText(pct(o.leads, o.leadsPrev))}). The AI receptionist answered <b>{fmt(o.calls)}</b> calls
        and passed <b>{fmt(o.transfers)}</b> to sales. The teams closed <b>{fmt(o.deals)}</b> deals
        {o.cpd !== null && <>, at <b>{aed(o.cpd)}</b> of ad spend per deal</>}.
      </p>

      <div className="tk-grid tk-kpis">
        <Kpi label="Leads" tag={`${days}d`} value={fmt(o.leads)} change={pct(o.leads, o.leadsPrev)} hint={`vs ${fmt(o.leadsPrev)} before`} />
        <Kpi label="Qualified" tag={`${days}d`} value={fmt(o.qualified)} change={pct(o.qualified, o.qualifiedPrev)} hint={`${share(o.qualified, o.leads)} of leads`} />
        <Kpi label="AI calls" tag={`${days}d`} value={fmt(o.calls)} change={pct(o.calls, o.callsPrev)} hint={`${fmt(o.transfers)} transferred`} />
        <Kpi label="Speed to lead" tag="avg" value={minutes(o.speedMin)} better="down"
          change={o.speedMin !== null && o.speedPrev !== null ? pct(o.speedMin, o.speedPrev) : null}
          hint={<>Target under {settings.speedTargetMin} min</>} />
        <Kpi label="Deals won" tag={`${days}d`} value={fmt(o.deals)} change={pct(o.deals, o.dealsPrev)} hint={aedShort(o.revenue)} />
        <Kpi label="Cost per ad lead" tag={`${days}d`} value={aed(o.cpl)} better="down"
          change={o.cpl !== null && o.cplPrev !== null ? pct(o.cpl, o.cplPrev) : null} hint={`${aed(o.spend)} spent`} />
      </div>

      <section className="tk-section">
        <FlowMap ads={o.adLeads} web={o.webLeads} dms={o.dmLeads} calls={o.calls} transfers={o.transfers}
          properties={team("properties")} spain={team("spain")} deals={o.deals} spend={o.spend} cpd={o.cpd} leads={o.leads} />
      </section>

      <section className="tk-section">
        <h2>Needs attention <small>open alerts</small></h2>
        <div className="tk-panel"><AlertList /></div>
      </section>

      <section className="tk-section">
        <h2>What the numbers mean</h2>
        <div className="tk-panel">
          <dl style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: "10px 24px", margin: 0 }}>
            {[
              ["Lead", "A new contact in Bitrix24 from ads, website, WhatsApp/DMs or the AI receptionist. Junk is excluded."],
              ["Qualified", "A lead the team marked as a real buyer or client in Bitrix24 (qualified status or field)."],
              ["Speed to lead", "Average minutes from a lead arriving to the first outgoing call logged in Bitrix24."],
              ["Cost per ad lead", "Meta and LinkedIn spend divided by the leads those ads brought in."],
              ["Cost per deal", "All ad spend divided by all deals won in the period, from any channel."],
              ["Transferred", "AI receptionist calls passed to the Properties or Spain Business team."],
            ].map(([t, d]) => <div key={t}><dt style={{ fontWeight: 600 }}>{t}</dt><dd style={{ margin: 0, color: "var(--muted)" }}>{d}</dd></div>)}
          </dl>
        </div>
      </section>
    </>
  );
}

function pctText(v: number | null) {
  return v === null ? "no earlier data to compare" : `${v >= 0 ? "+" : ""}${v.toFixed(0)}% against the period before`;
}
