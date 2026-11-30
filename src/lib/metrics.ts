import "server-only";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { TZ } from "./env";

/**
 * Every number on the dashboard comes from here. Periods are "the last N days" vs "the N days before".
 * Days are counted in DISPLAY_TIMEZONE (Asia/Dubai by default).
 */
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const nn = (v: unknown) => (v === null || v === undefined ? null : Number(v));
export const pct = (cur: number, prev: number) => (prev ? ((cur - prev) / prev) * 100 : null);

async function rows<T>(q: ReturnType<typeof sql>) {
  return (await db.execute(q)) as unknown as T[];
}

export async function overview(days: number) {
  const [l] = await rows<Record<string, unknown>>(sql`
    select
      count(*) filter (where created_at > now() - make_interval(days => ${days})) as leads,
      count(*) filter (where created_at <= now() - make_interval(days => ${days}) and created_at > now() - make_interval(days => ${days * 2})) as leads_prev,
      count(*) filter (where qualified and created_at > now() - make_interval(days => ${days})) as qualified,
      count(*) filter (where qualified and created_at <= now() - make_interval(days => ${days}) and created_at > now() - make_interval(days => ${days * 2})) as qualified_prev,
      count(*) filter (where channel in ('meta','linkedin') and created_at > now() - make_interval(days => ${days})) as ad_leads,
      count(*) filter (where channel in ('meta','linkedin') and created_at <= now() - make_interval(days => ${days}) and created_at > now() - make_interval(days => ${days * 2})) as ad_leads_prev,
      count(*) filter (where channel in ('meta','linkedin') and qualified and created_at > now() - make_interval(days => ${days})) as ad_qualified,
      count(*) filter (where channel = 'dm' and created_at > now() - make_interval(days => ${days})) as dm_leads,
      count(*) filter (where channel = 'web' and created_at > now() - make_interval(days => ${days})) as web_leads,
      count(*) filter (where channel = 'ai_call' and created_at > now() - make_interval(days => ${days})) as call_leads,
      avg(extract(epoch from (first_call_at - created_at)) / 60) filter (where first_call_at is not null and created_at > now() - make_interval(days => ${days})) as speed_min,
      avg(extract(epoch from (first_call_at - created_at)) / 60) filter (where first_call_at is not null and created_at <= now() - make_interval(days => ${days}) and created_at > now() - make_interval(days => ${days * 2})) as speed_prev
    from leads where stage <> 'junk' and created_at > now() - make_interval(days => ${days * 2})`);
  const [c] = await rows<Record<string, unknown>>(sql`
    select
      count(*) filter (where started_at > now() - make_interval(days => ${days})) as calls,
      count(*) filter (where started_at <= now() - make_interval(days => ${days})) as calls_prev,
      count(*) filter (where outcome = 'transferred' and started_at > now() - make_interval(days => ${days})) as transfers
    from calls where started_at > now() - make_interval(days => ${days * 2})`);
  const [d] = await rows<Record<string, unknown>>(sql`
    select
      count(*) filter (where closed_at > now() - make_interval(days => ${days})) as deals,
      count(*) filter (where closed_at <= now() - make_interval(days => ${days})) as deals_prev,
      coalesce(sum(amount_aed) filter (where closed_at > now() - make_interval(days => ${days})), 0) as revenue,
      coalesce(sum(commission_aed) filter (where closed_at > now() - make_interval(days => ${days})), 0) as commission
    from deals where stage_semantic = 'S' and closed_at > now() - make_interval(days => ${days * 2})`);
  const tz = TZ();
  const [s] = await rows<Record<string, unknown>>(sql`
    select
      coalesce(sum(spend_aed) filter (where day > (now() at time zone ${tz})::date - (${days})::int), 0) as spend,
      coalesce(sum(spend_aed) filter (where day <= (now() at time zone ${tz})::date - (${days})::int), 0) as spend_prev
    from ad_spend_daily where day > (now() at time zone ${tz})::date - (${days * 2})::int`);

  const spend = n(s.spend), spendPrev = n(s.spend_prev);
  const adLeads = n(l.ad_leads), adLeadsPrev = n(l.ad_leads_prev);
  const deals = n(d.deals);
  return {
    leads: n(l.leads), leadsPrev: n(l.leads_prev),
    qualified: n(l.qualified), qualifiedPrev: n(l.qualified_prev),
    adLeads, adLeadsPrev, adQualified: n(l.ad_qualified), dmLeads: n(l.dm_leads), webLeads: n(l.web_leads), callLeads: n(l.call_leads),
    speedMin: nn(l.speed_min), speedPrev: nn(l.speed_prev),
    calls: n(c.calls), callsPrev: n(c.calls_prev), transfers: n(c.transfers),
    deals, dealsPrev: n(d.deals_prev), revenue: n(d.revenue), commission: n(d.commission),
    spend, spendPrev,
    cpl: adLeads ? spend / adLeads : null,
    cplPrev: adLeadsPrev ? spendPrev / adLeadsPrev : null,
    cpql: n(l.ad_qualified) ? spend / n(l.ad_qualified) : null,
    cpd: deals ? spend / deals : null,
  };
}
export type Overview = Awaited<ReturnType<typeof overview>>;

export async function leadsDaily(days: number) {
  const tz = TZ();
  const r = await rows<{ day: string; channel: string; c: string }>(sql`
    select to_char((created_at at time zone ${tz})::date, 'YYYY-MM-DD') as day, channel, count(*) as c
    from leads where stage <> 'junk' and created_at > now() - make_interval(days => ${days})
    group by 1, 2 order by 1`);
  return r.map((x) => ({ day: x.day, channel: x.channel, count: n(x.c) }));
}

export async function channelTable(days: number) {
  const tz = TZ();
  const r = await rows<Record<string, unknown>>(sql`
    with l as (
      select channel, count(*) as leads, count(*) filter (where qualified) as qualified
      from leads where stage <> 'junk' and created_at > now() - make_interval(days => ${days}) group by channel),
    s as (
      select platform as channel, sum(spend_aed) as spend from ad_spend_daily
      where day > (now() at time zone ${tz})::date - (${days})::int group by platform)
    select coalesce(l.channel, s.channel) as channel, coalesce(s.spend, 0) as spend,
           coalesce(l.leads, 0) as leads, coalesce(l.qualified, 0) as qualified
    from l full join s on s.channel = l.channel`);
  const order = ["meta", "linkedin", "ai_call", "dm", "web", "other"];
  return r.map((x) => {
    const spend = n(x.spend), leads = n(x.leads), qualified = n(x.qualified);
    return { channel: String(x.channel), spend, leads, qualified, cpl: spend && leads ? spend / leads : null, cpql: spend && qualified ? spend / qualified : null };
  }).sort((a, b) => order.indexOf(a.channel) - order.indexOf(b.channel));
}

export async function pipeline(days: number) {
  const r = await rows<Record<string, unknown>>(sql`
    select coalesce(l.team, 'unassigned') as team,
      count(distinct l.bitrix_id) as leads,
      count(distinct l.bitrix_id) filter (where l.first_call_at is not null or l.stage <> 'new') as contacted,
      count(distinct l.bitrix_id) filter (where l.qualified) as qualified,
      count(distinct l.bitrix_id) filter (where l.stage in ('viewing','converted')) as viewing,
      count(distinct d.bitrix_id) filter (where d.stage_semantic = 'S') as won
    from leads l left join deals d on d.lead_id = l.bitrix_id
    where l.stage <> 'junk' and l.created_at > now() - make_interval(days => ${days})
    group by 1`);
  return r.map((x) => ({ team: String(x.team), leads: n(x.leads), contacted: n(x.contacted), qualified: n(x.qualified), viewing: n(x.viewing), won: n(x.won) }));
}

export async function agentBoard(days: number, team?: string | null) {
  const r = await rows<Record<string, unknown>>(sql`
    select a.bitrix_user_id as id, a.name, a.team,
      count(l.*) as leads,
      count(l.*) filter (where l.first_call_at is not null and l.first_call_at - l.created_at <= interval '1 hour') as within_1h,
      count(l.*) filter (where l.qualified) as qualified,
      count(l.*) filter (where l.stage in ('viewing','converted')) as viewings,
      avg(extract(epoch from (l.first_call_at - l.created_at)) / 60) filter (where l.first_call_at is not null) as avg_min,
      (select count(*) from deals d where d.assigned_to = a.bitrix_user_id and d.stage_semantic = 'S'
         and d.closed_at > now() - make_interval(days => ${days})) as deals
    from agents a
    left join leads l on l.assigned_to = a.bitrix_user_id and l.stage <> 'junk' and l.created_at > now() - make_interval(days => ${days})
    where a.active and a.team is not null ${team ? sql`and a.team = ${team}` : sql``}
    group by a.bitrix_user_id, a.name, a.team
    order by deals desc, qualified desc, leads desc`);
  return r.map((x) => ({
    id: n(x.id), name: String(x.name), team: String(x.team), leads: n(x.leads), within1h: n(x.within_1h),
    qualified: n(x.qualified), viewings: n(x.viewings), deals: n(x.deals), avgMin: nn(x.avg_min),
  }));
}

export async function receptionist(days: number) {
  const tz = TZ();
  const routing = await rows<{ k: string; c: string }>(sql`
    select case when outcome = 'transferred' then coalesce(transferred_to, 'properties') else outcome end as k, count(*) as c
    from calls where started_at > now() - make_interval(days => ${days}) group by 1`);
  const langs = await rows<{ k: string; c: string }>(sql`
    select coalesce(nullif(language, ''), 'Unknown') as k, count(*) as c
    from calls where started_at > now() - make_interval(days => ${days}) group by 1 order by 2 desc`);
  const heat = await rows<{ dow: string; hr: string; c: string }>(sql`
    select extract(isodow from started_at at time zone ${tz}) as dow, extract(hour from started_at at time zone ${tz}) as hr, count(*) as c
    from calls where started_at > now() - make_interval(days => ${days}) group by 1, 2`);
  const daily = await rows<{ day: string; c: string; t: string }>(sql`
    select to_char((started_at at time zone ${tz})::date, 'YYYY-MM-DD') as day, count(*) as c, count(*) filter (where outcome = 'transferred') as t
    from calls where started_at > now() - make_interval(days => ${days}) group by 1 order by 1`);
  const recent = await rows<Record<string, unknown>>(sql`
    select id, line, from_number, started_at, duration_sec, language, topic, outcome, transferred_to, summary, lead_bitrix_id
    from calls order by started_at desc limit 12`);
  const [avg] = await rows<{ a: string | null }>(sql`select avg(duration_sec) as a from calls where started_at > now() - make_interval(days => ${days}) and duration_sec > 0`);
  return {
    routing: Object.fromEntries(routing.map((r) => [r.k, n(r.c)])) as Record<string, number>,
    languages: langs.map((r) => ({ label: r.k, value: n(r.c) })),
    heat: heat.map((h) => ({ dow: n(h.dow), hour: n(h.hr), count: n(h.c) })),
    daily: daily.map((d) => ({ day: d.day, calls: n(d.c), transferred: n(d.t) })),
    recent: recent.map((r) => ({
      id: String(r.id), line: (r.line as string) ?? null, from: (r.from_number as string) ?? null, startedAt: new Date(r.started_at as string),
      durationSec: n(r.duration_sec), language: (r.language as string) ?? null, topic: (r.topic as string) ?? null,
      outcome: String(r.outcome), team: (r.transferred_to as string) ?? null, summary: (r.summary as string) ?? null, leadId: nn(r.lead_bitrix_id),
    })),
    avgDurationSec: nn(avg?.a),
  };
}

export async function spendDaily(days: number) {
  const tz = TZ();
  const r = await rows<{ day: string; platform: string; s: string }>(sql`
    select to_char(day, 'YYYY-MM-DD') as day, platform, sum(spend_aed) as s from ad_spend_daily
    where day > (now() at time zone ${tz})::date - (${days})::int group by 1, 2 order by 1`);
  return r.map((x) => ({ day: x.day, platform: x.platform, spend: n(x.s) }));
}

export async function finance(days: number) {
  const tz = TZ();
  const byTeam = await rows<{ team: string; spend: string }>(sql`
    select coalesce(team, 'properties') as team, sum(spend_aed) as spend from ad_spend_daily
    where day > (now() at time zone ${tz})::date - (${days})::int group by 1`);
  const dealsByTeam = await rows<{ team: string; deals: string; revenue: string; commission: string }>(sql`
    select coalesce(team, 'unassigned') as team, count(*) as deals, sum(amount_aed) as revenue, sum(commission_aed) as commission
    from deals where stage_semantic = 'S' and closed_at > now() - make_interval(days => ${days}) group by 1`);
  const campaigns = await rows<Record<string, unknown>>(sql`
    select platform, campaign_id, max(campaign_name) as name, max(team) as team, sum(spend_aed) as spend,
           sum(impressions) as impressions, sum(clicks) as clicks, sum(platform_leads) as leads
    from ad_spend_daily where day > (now() at time zone ${tz})::date - (${days})::int
    group by 1, 2 order by spend desc`);
  const deals = await rows<Record<string, unknown>>(sql`
    select d.bitrix_id, d.title, d.team, d.amount_aed, d.commission_aed, d.closed_at, a.name as agent, l.channel
    from deals d left join agents a on a.bitrix_user_id = d.assigned_to left join leads l on l.bitrix_id = d.lead_id
    where d.stage_semantic = 'S' and d.closed_at > now() - make_interval(days => ${days}) order by d.closed_at desc`);
  return {
    spendByTeam: Object.fromEntries(byTeam.map((r) => [r.team, n(r.spend)])) as Record<string, number>,
    dealsByTeam: dealsByTeam.map((r) => ({ team: r.team, deals: n(r.deals), revenue: n(r.revenue), commission: n(r.commission) })),
    campaigns: campaigns.map((c) => ({
      platform: String(c.platform), id: String(c.campaign_id), name: String(c.name ?? c.campaign_id), team: (c.team as string) ?? null,
      spend: n(c.spend), impressions: n(c.impressions), clicks: n(c.clicks), leads: n(c.leads),
    })),
    deals: deals.map((d) => ({
      id: n(d.bitrix_id), title: (d.title as string) ?? "", team: (d.team as string) ?? null, amount: n(d.amount_aed),
      commission: n(d.commission_aed), closedAt: new Date(d.closed_at as string), agent: (d.agent as string) ?? null, channel: (d.channel as string) ?? null,
    })),
  };
}

export async function social(days: number) {
  const tz = TZ();
  const r = await rows<Record<string, unknown>>(sql`
    select platform,
      (array_agg(followers order by day desc) filter (where followers is not null))[1] as followers,
      (array_agg(followers order by day asc) filter (where followers is not null and day > (now() at time zone ${tz})::date - (${days})::int))[1] as followers_start,
      sum(reach) as reach, sum(dms_in) as dms, sum(dms_ai_answered) as ai, sum(dms_human_answered) as human
    from social_daily where day > (now() at time zone ${tz})::date - (${days})::int group by platform order by platform`);
  return r.map((x) => ({
    platform: String(x.platform), followers: nn(x.followers), followersStart: nn(x.followers_start), reach: nn(x.reach),
    dms: n(x.dms), ai: n(x.ai), human: n(x.human),
  }));
}

export async function openAlerts(limit = 20) {
  return rows<{ id: number; rule: string; severity: string; message: string; fired_at: string }>(sql`
    select id, rule, severity, message, fired_at from alerts where resolved_at is null
    order by case severity when 'critical' then 0 when 'warning' then 1 else 2 end, fired_at desc limit ${limit}`);
}

export async function lastSync() {
  return rows<{ job: string; status: string; started_at: string; finished_at: string | null; rows: number; message: string | null }>(sql`
    select distinct on (job) job, status, started_at, finished_at, rows, message from sync_runs order by job, started_at desc`);
}

export async function hasAnyData() {
  const [r] = await rows<{ c: string }>(sql`select (select count(*) from leads) + (select count(*) from calls) + (select count(*) from ad_spend_daily) as c`);
  return n(r?.c) > 0;
}
