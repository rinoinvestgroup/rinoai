import { db, schema } from "@/db";
import { sql, isNull, and, gte, inArray } from "drizzle-orm";
import { b24All, b24, bitrixConfigured, LEAD_SELECT, DEAL_SELECT, type B24Lead, type B24Deal } from "@/lib/integrations/bitrix";
import { env, envList } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { channelFor } from "./channel";
import type { JobResult } from "./run";

const truthy = (v: unknown) => v === true || v === "Y" || v === "1" || v === 1 || v === "true";

/** Maps one Bitrix24 lead to a TICK row. */
export function mapLead(l: B24Lead, agentTeams: Map<number, string | null>) {
  const assigned = Number(l.ASSIGNED_BY_ID) || null;
  const teamField = env("BITRIX_FIELD_TEAM");
  const rawTeam = teamField ? String(l[teamField] ?? "").toLowerCase() : "";
  const team = rawTeam.includes("spain") ? "spain" : rawTeam.includes("prop") ? "properties" : (assigned ? agentTeams.get(assigned) ?? null : null);
  const status = l.STATUS_ID ?? "NEW";
  const qualifiedField = env("BITRIX_FIELD_QUALIFIED");
  const qualified = (qualifiedField && truthy(l[qualifiedField])) || envList("BITRIX_QUALIFIED_STATUSES").includes(status) ||
    envList("BITRIX_VIEWING_STATUSES").includes(status) || status === "CONVERTED";
  const stage = envList("BITRIX_JUNK_STATUSES").includes(status) ? "junk"
    : status === "CONVERTED" ? "converted"
    : envList("BITRIX_VIEWING_STATUSES").includes(status) ? "viewing"
    : qualified ? "qualified"
    : status === "NEW" ? "new" : "contacted";
  const langField = env("BITRIX_FIELD_LANGUAGE");
  const campField = env("BITRIX_FIELD_CAMPAIGN_ID");
  return {
    bitrixId: Number(l.ID),
    title: l.TITLE ?? null,
    name: [l.NAME, l.LAST_NAME].filter(Boolean).join(" ") || null,
    phone: normalizePhone(l.PHONE?.[0]?.VALUE),
    email: l.EMAIL?.[0]?.VALUE ?? null,
    createdAt: new Date(l.DATE_CREATE),
    updatedAt: l.DATE_MODIFY ? new Date(l.DATE_MODIFY) : null,
    sourceId: l.SOURCE_ID ?? null,
    channel: channelFor(l.SOURCE_ID, l.UTM_SOURCE),
    team,
    language: langField ? (String(l[langField] ?? "") || null) : null,
    assignedTo: assigned,
    statusId: status,
    stage,
    qualified: !!qualified,
    utmSource: l.UTM_SOURCE || null,
    utmMedium: l.UTM_MEDIUM || null,
    utmCampaign: l.UTM_CAMPAIGN || null,
    campaignId: campField ? (String(l[campField] ?? "") || null) : null,
  };
}

export async function upsertLeads(rows: ReturnType<typeof mapLead>[]) {
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    await db.insert(schema.leads).values(chunk).onConflictDoUpdate({
      target: schema.leads.bitrixId,
      set: {
        title: sql`excluded.title`, name: sql`coalesce(excluded.name, ${schema.leads.name})`,
        phone: sql`coalesce(excluded.phone, ${schema.leads.phone})`, email: sql`coalesce(excluded.email, ${schema.leads.email})`,
        updatedAt: sql`excluded.updated_at`, sourceId: sql`excluded.source_id`, channel: sql`excluded.channel`,
        team: sql`coalesce(excluded.team, ${schema.leads.team})`,
        language: sql`coalesce(excluded.language, ${schema.leads.language})`,
        assignedTo: sql`excluded.assigned_to`, statusId: sql`excluded.status_id`, stage: sql`excluded.stage`,
        qualified: sql`excluded.qualified`, utmSource: sql`excluded.utm_source`, utmMedium: sql`excluded.utm_medium`,
        utmCampaign: sql`excluded.utm_campaign`, campaignId: sql`coalesce(excluded.campaign_id, ${schema.leads.campaignId})`,
      },
    });
  }
}

export function mapDeal(d: B24Deal, agentTeams: Map<number, string | null>) {
  const assigned = Number(d.ASSIGNED_BY_ID) || null;
  const commField = env("BITRIX_DEAL_FIELD_COMMISSION");
  const commission = commField ? Number(String(d[commField] ?? "0").split("|")[0]) || 0 : 0;
  return {
    bitrixId: Number(d.ID),
    leadId: Number(d.LEAD_ID) || null,
    title: d.TITLE ?? null,
    team: assigned ? agentTeams.get(assigned) ?? null : null,
    categoryId: Number(d.CATEGORY_ID ?? 0),
    stageId: d.STAGE_ID ?? null,
    stageSemantic: d.STAGE_SEMANTIC_ID ?? null,
    amountAed: String(Number(d.OPPORTUNITY ?? 0)),
    commissionAed: String(commission),
    assignedTo: assigned,
    createdAt: d.DATE_CREATE ? new Date(d.DATE_CREATE) : null,
    closedAt: d.STAGE_SEMANTIC_ID === "S" || d.CLOSED === "Y" ? (d.CLOSEDATE ? new Date(d.CLOSEDATE) : new Date()) : null,
  };
}

async function agentTeamMap() {
  const rows = await db.select({ id: schema.agents.bitrixUserId, team: schema.agents.team }).from(schema.agents);
  return new Map(rows.map((r) => [r.id, r.team] as [number, string | null]));
}

/** Copies Bitrix24 users into agents (keeps the team chosen in Settings). */
async function syncAgents() {
  const users = await b24All<{ ID: string; NAME?: string; LAST_NAME?: string; EMAIL?: string; ACTIVE?: boolean }>("user.get", { FILTER: { ACTIVE: true, USER_TYPE: "employee" } });
  for (const u of users) {
    await db.insert(schema.agents).values({
      bitrixUserId: Number(u.ID), name: [u.NAME, u.LAST_NAME].filter(Boolean).join(" ") || `User ${u.ID}`, email: u.EMAIL ?? null,
    }).onConflictDoUpdate({ target: schema.agents.bitrixUserId, set: { name: sql`excluded.name`, email: sql`excluded.email`, active: true } });
  }
  return users.length;
}

/** Finds each lead's first outgoing call in Bitrix24 (for speed to lead). */
async function syncFirstCalls(since: Date) {
  const pending = await db.select({ id: schema.leads.bitrixId }).from(schema.leads)
    .where(and(isNull(schema.leads.firstCallAt), gte(schema.leads.createdAt, since)));
  let found = 0;
  for (let i = 0; i < pending.length; i += 50) {
    const ids = pending.slice(i, i + 50).map((p) => p.id);
    const acts = await b24All<{ OWNER_ID: string; CREATED: string; START_TIME?: string }>("crm.activity.list", {
      filter: { OWNER_TYPE_ID: 1, OWNER_ID: ids, TYPE_ID: 2, DIRECTION: 2 },
      select: ["OWNER_ID", "CREATED", "START_TIME"],
      order: { CREATED: "ASC" },
    });
    const first = new Map<number, Date>();
    for (const a of acts) {
      const id = Number(a.OWNER_ID), t = new Date(a.START_TIME || a.CREATED);
      if (!first.has(id) || t < first.get(id)!) first.set(id, t);
    }
    for (const [id, t] of first) {
      await db.update(schema.leads).set({ firstCallAt: t }).where(sql`${schema.leads.bitrixId} = ${id}`);
      found++;
    }
  }
  return found;
}

/** Full sync: agents, leads and deals changed in the last `days` days, then first-call times. */
export async function syncBitrix(days = 3): Promise<JobResult> {
  if (!bitrixConfigured()) return { rows: 0, skipped: true, message: "BITRIX_WEBHOOK_URL not set" };
  const since = new Date(Date.now() - days * 864e5);
  const agentsCount = await syncAgents();
  const teams = await agentTeamMap();

  const leads = await b24All<B24Lead>("crm.lead.list", { filter: { ">=DATE_MODIFY": since.toISOString() }, select: LEAD_SELECT(), order: { ID: "ASC" } });
  await upsertLeads(leads.map((l) => mapLead(l, teams)));

  const deals = await b24All<B24Deal>("crm.deal.list", { filter: { ">=DATE_MODIFY": since.toISOString() }, select: DEAL_SELECT(), order: { ID: "ASC" } });
  for (const d of deals) {
    const row = mapDeal(d, teams);
    await db.insert(schema.deals).values(row).onConflictDoUpdate({ target: schema.deals.bitrixId, set: row });
  }
  // A won deal marks its lead as converted and qualified
  const wonLeadIds = deals.filter((d) => d.STAGE_SEMANTIC_ID === "S" && Number(d.LEAD_ID)).map((d) => Number(d.LEAD_ID));
  if (wonLeadIds.length) {
    await db.update(schema.leads).set({ stage: "converted", qualified: true }).where(inArray(schema.leads.bitrixId, wonLeadIds));
  }
  const calls = await syncFirstCalls(new Date(Date.now() - Math.max(days, 2) * 864e5));
  return { rows: leads.length + deals.length, message: `${agentsCount} users, ${leads.length} leads, ${deals.length} deals, ${calls} first calls` };
}

/** Re-reads a single lead (used by the Bitrix24 webhook). */
export async function syncOneLead(id: number) {
  const r = await b24<B24Lead>("crm.lead.get", { id });
  await upsertLeads([mapLead(r.result, await agentTeamMap())]);
}

/** Re-reads a single deal (used by the Bitrix24 webhook). */
export async function syncOneDeal(id: number) {
  const r = await b24<B24Deal>("crm.deal.get", { id });
  const row = mapDeal(r.result, await agentTeamMap());
  await db.insert(schema.deals).values(row).onConflictDoUpdate({ target: schema.deals.bitrixId, set: row });
  if (row.stageSemantic === "S" && row.leadId) {
    await db.update(schema.leads).set({ stage: "converted", qualified: true }).where(sql`${schema.leads.bitrixId} = ${row.leadId}`);
  }
}
