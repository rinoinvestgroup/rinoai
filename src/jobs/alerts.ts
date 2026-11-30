import { db, schema } from "@/db";
import { sql, and, eq, isNull, notInArray } from "drizzle-orm";
import { getSettings } from "@/lib/settings";
import { sendAlert } from "@/lib/integrations/notify";
import { TZ } from "@/lib/env";
import type { JobResult } from "./run";

type Hit = { rule: string; key: string; severity: "info" | "warning" | "critical"; message: string };

/** Checks every alert rule, records new alerts, sends notifications, and closes alerts that cleared. */
export async function runAlerts(): Promise<JobResult> {
  const s = await getSettings();
  const hits: Hit[] = [];
  const tz = TZ();

  // 1. Slow follow-up: leads from the last 24h not called within the limit
  const slow = await db.execute<{ bitrix_id: number; title: string | null; mins: number; team: string | null; agent: string | null }>(sql`
    select l.bitrix_id, l.title, l.team, a.name as agent,
           extract(epoch from (now() - l.created_at)) / 60 as mins
    from leads l left join agents a on a.bitrix_user_id = l.assigned_to
    where l.first_call_at is null and l.stage not in ('junk','converted')
      and l.created_at > now() - interval '24 hours'
      and l.created_at < now() - make_interval(mins => ${s.followupMinutes})`);
  for (const r of slow) {
    const escalate = r.mins >= s.escalateMinutes;
    hits.push({
      rule: escalate ? "followup_escalated" : "followup_slow",
      key: `lead:${r.bitrix_id}`,
      severity: escalate ? "critical" : "warning",
      message: `Lead #${r.bitrix_id}${r.title ? ` (${r.title})` : ""} not called after ${Math.round(r.mins)} min` +
        `${r.agent ? ` · assigned to ${r.agent}` : ""}${r.team ? ` · ${r.team === "spain" ? "Spain Business" : "Properties"}` : ""}`,
    });
  }

  // 2. Silent source: a channel that normally brings leads has sent none for N hours (business hours only)
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date()));
  if (hour >= s.businessHours.start + Math.ceil(s.silentSourceHours / 2) && hour < s.businessHours.end) {
    const silent = await db.execute<{ channel: string; last: Date }>(sql`
      select channel, max(created_at) as last from leads
      where created_at > now() - interval '7 days' and channel in ('meta','linkedin','web','dm','ai_call')
      group by channel
      having count(*) >= 7 and max(created_at) < now() - make_interval(hours => ${s.silentSourceHours})`);
    for (const r of silent) {
      hits.push({ rule: "silent_source", key: `channel:${r.channel}`, severity: "warning",
        message: `No leads from ${label(r.channel)} for ${s.silentSourceHours}+ hours. Check the form, webhook or ads.` });
    }
  }

  // 3. Overspend: yesterday's spend per platform above budget
  const spend = await db.execute<{ platform: string; spend: string }>(sql`
    select platform, sum(spend_aed) as spend from ad_spend_daily where day = (now() at time zone ${tz})::date - 1 group by platform`);
  for (const r of spend) {
    const budget = s.dailyBudgetAed[r.platform as "meta" | "linkedin"] ?? 0;
    if (budget > 0 && Number(r.spend) > budget * (1 + s.overspendPct / 100)) {
      hits.push({ rule: "overspend", key: `platform:${r.platform}`, severity: "warning",
        message: `${label(r.platform)} spent AED ${Math.round(Number(r.spend)).toLocaleString()} yesterday, budget AED ${budget.toLocaleString()}.` });
    }
  }

  // 4. Cost per lead spike: last 3 days vs the 14 days before
  const cpl = await db.execute<{ platform: string; recent: string | null; base: string | null }>(sql`
    with s as (
      select platform,
        sum(spend_aed) filter (where day > current_date - 3) as s3,
        sum(spend_aed) filter (where day <= current_date - 3 and day > current_date - 17) as s14
      from ad_spend_daily group by platform),
    l as (
      select channel as platform,
        count(*) filter (where created_at > now() - interval '3 days') as l3,
        count(*) filter (where created_at <= now() - interval '3 days' and created_at > now() - interval '17 days') as l14
      from leads where channel in ('meta','linkedin') group by channel)
    select s.platform, s.s3 / nullif(l.l3, 0) as recent, s.s14 / nullif(l.l14, 0) as base
    from s join l using (platform)`);
  for (const r of cpl) {
    if (r.recent && r.base && Number(r.recent) > Number(r.base) * (1 + s.cplSpikePct / 100)) {
      hits.push({ rule: "cpl_spike", key: `platform:${r.platform}`, severity: "warning",
        message: `${label(r.platform)} cost per lead is AED ${Math.round(Number(r.recent))} over the last 3 days, up from AED ${Math.round(Number(r.base))}.` });
    }
  }

  // 5. A sync job whose latest run failed
  const failed = await db.execute<{ job: string; message: string | null }>(sql`
    select distinct on (job) job, status, message from sync_runs where job <> 'alerts' order by job, started_at desc`);
  for (const r of failed as unknown as { job: string; status: string; message: string | null }[]) {
    if (r.status === "error") hits.push({ rule: "sync_failed", key: `job:${r.job}`, severity: "critical", message: `The ${r.job} sync failed: ${r.message ?? "unknown error"}` });
  }

  // Record new alerts, re-open ones that came back, close ones that cleared
  let fresh = 0;
  for (const h of hits) {
    const existing = await db.query.alerts.findFirst({ where: and(eq(schema.alerts.rule, h.rule), eq(schema.alerts.entityKey, h.key)) });
    if (!existing) {
      await db.insert(schema.alerts).values({ rule: h.rule, entityKey: h.key, severity: h.severity, message: h.message });
      fresh++;
    } else if (existing.resolvedAt) {
      await db.update(schema.alerts).set({ resolvedAt: null, firedAt: new Date(), message: h.message, notified: false }).where(eq(schema.alerts.id, existing.id));
      fresh++;
    } else {
      await db.update(schema.alerts).set({ message: h.message }).where(eq(schema.alerts.id, existing.id));
    }
  }
  const activeKeys = hits.map((h) => `${h.rule}|${h.key}`);
  await db.update(schema.alerts).set({ resolvedAt: new Date() }).where(and(
    isNull(schema.alerts.resolvedAt),
    activeKeys.length ? notInArray(sql`${schema.alerts.rule} || '|' || ${schema.alerts.entityKey}`, activeKeys) : sql`true`,
  ));

  // Notify about anything not yet sent
  const toSend = await db.select().from(schema.alerts).where(and(isNull(schema.alerts.resolvedAt), eq(schema.alerts.notified, false)));
  for (const a of toSend) {
    await sendAlert(a.severity === "critical" ? "Urgent" : "Alert", a.message);
    await db.update(schema.alerts).set({ notified: true }).where(eq(schema.alerts.id, a.id));
  }
  return { rows: hits.length, message: `${hits.length} active, ${fresh} new, ${toSend.length} notified` };
}

function label(c: string) {
  return ({ meta: "Meta", linkedin: "LinkedIn", web: "the website", dm: "WhatsApp/DMs", ai_call: "the AI receptionist" } as Record<string, string>)[c] ?? c;
}
