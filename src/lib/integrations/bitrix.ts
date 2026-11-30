import { env } from "../env";

/**
 * Bitrix24 REST client using an inbound webhook URL
 * (e.g. https://rino.bitrix24.com/rest/1/abc123/).
 * Docs: https://apidocs.bitrix24.com
 */
type B24Response<T> = { result: T; next?: number; total?: number; error?: string; error_description?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function bitrixConfigured() {
  return !!env("BITRIX_WEBHOOK_URL");
}

export async function b24<T = unknown>(method: string, params: Record<string, unknown> = {}, attempt = 0): Promise<B24Response<T>> {
  const base = env("BITRIX_WEBHOOK_URL");
  if (!base) throw new Error("BITRIX_WEBHOOK_URL is not set");
  const url = `${base.endsWith("/") ? base : base + "/"}${method}.json`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as B24Response<T>;
  // Bitrix24 allows ~2 requests/second; back off and retry when it says so.
  if (json.error === "QUERY_LIMIT_EXCEEDED" && attempt < 5) {
    await sleep(1000 * (attempt + 1));
    return b24<T>(method, params, attempt + 1);
  }
  if (json.error || !res.ok) throw new Error(`Bitrix24 ${method}: ${json.error_description || json.error || res.statusText}`);
  return json;
}

/** Reads every page of a list method (Bitrix24 returns 50 rows per page). */
export async function b24All<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, maxRows = 20000): Promise<T[]> {
  const out: T[] = [];
  let start: number | undefined = 0;
  while (start !== undefined && out.length < maxRows) {
    const r: B24Response<T[]> = await b24<T[]>(method, { ...params, start });
    out.push(...(r.result ?? []));
    start = r.next;
    if (start !== undefined) await sleep(500);
  }
  return out;
}

export type B24Lead = Record<string, unknown> & {
  ID: string; TITLE?: string; NAME?: string; LAST_NAME?: string; DATE_CREATE: string; DATE_MODIFY?: string;
  SOURCE_ID?: string; STATUS_ID?: string; ASSIGNED_BY_ID?: string; UTM_SOURCE?: string; UTM_MEDIUM?: string; UTM_CAMPAIGN?: string;
  PHONE?: { VALUE: string }[]; EMAIL?: { VALUE: string }[];
};

export type B24Deal = Record<string, unknown> & {
  ID: string; TITLE?: string; LEAD_ID?: string; CATEGORY_ID?: string; STAGE_ID?: string; STAGE_SEMANTIC_ID?: string;
  OPPORTUNITY?: string; CURRENCY_ID?: string; ASSIGNED_BY_ID?: string; DATE_CREATE?: string; CLOSEDATE?: string; CLOSED?: string;
};

export const LEAD_SELECT = () => [
  "ID", "TITLE", "NAME", "LAST_NAME", "DATE_CREATE", "DATE_MODIFY", "SOURCE_ID", "STATUS_ID", "ASSIGNED_BY_ID",
  "UTM_SOURCE", "UTM_MEDIUM", "UTM_CAMPAIGN", "PHONE", "EMAIL",
  ...["BITRIX_FIELD_TEAM", "BITRIX_FIELD_LANGUAGE", "BITRIX_FIELD_QUALIFIED", "BITRIX_FIELD_CAMPAIGN_ID"].map(env).filter(Boolean) as string[],
];

export const DEAL_SELECT = () => [
  "ID", "TITLE", "LEAD_ID", "CATEGORY_ID", "STAGE_ID", "STAGE_SEMANTIC_ID", "OPPORTUNITY", "CURRENCY_ID",
  "ASSIGNED_BY_ID", "DATE_CREATE", "CLOSEDATE", "CLOSED",
  ...(env("BITRIX_DEAL_FIELD_COMMISSION") ? [env("BITRIX_DEAL_FIELD_COMMISSION")!] : []),
];

/** Creates a lead in Bitrix24 and returns its ID. */
export async function createBitrixLead(input: {
  title: string; name?: string; phone?: string | null; email?: string | null; sourceId?: string; comments?: string;
  team?: "properties" | "spain" | null; language?: string | null; utmSource?: string; utmCampaign?: string; campaignId?: string;
  assignedTo?: number | null;
}): Promise<number> {
  const fields: Record<string, unknown> = {
    TITLE: input.title,
    NAME: input.name,
    SOURCE_ID: input.sourceId,
    COMMENTS: input.comments,
    UTM_SOURCE: input.utmSource,
    UTM_CAMPAIGN: input.utmCampaign,
    OPENED: "Y",
  };
  if (input.phone) fields.PHONE = [{ VALUE: input.phone, VALUE_TYPE: "WORK" }];
  if (input.email) fields.EMAIL = [{ VALUE: input.email, VALUE_TYPE: "WORK" }];
  if (input.assignedTo) fields.ASSIGNED_BY_ID = input.assignedTo;
  if (input.team && env("BITRIX_FIELD_TEAM")) fields[env("BITRIX_FIELD_TEAM")!] = input.team;
  if (input.language && env("BITRIX_FIELD_LANGUAGE")) fields[env("BITRIX_FIELD_LANGUAGE")!] = input.language;
  if (input.campaignId && env("BITRIX_FIELD_CAMPAIGN_ID")) fields[env("BITRIX_FIELD_CAMPAIGN_ID")!] = input.campaignId;
  const r = await b24<number>("crm.lead.add", { fields, params: { REGISTER_SONET_EVENT: "Y" } });
  return Number(r.result);
}

/** Finds an existing open lead by phone so the same person isn't added twice. */
export async function findLeadByPhone(phone: string): Promise<number | null> {
  try {
    const r = await b24<{ LEAD?: number[] }>("crm.duplicate.findbycomm", { type: "PHONE", values: [phone], entity_type: "LEAD" });
    const ids = r.result?.LEAD ?? [];
    return ids.length ? Number(ids[ids.length - 1]) : null;
  } catch {
    return null;
  }
}

/** Adds a comment to a lead's timeline (e.g. the AI call summary). */
export async function addLeadComment(leadId: number, text: string) {
  await b24("crm.timeline.comment.add", { fields: { ENTITY_ID: leadId, ENTITY_TYPE: "lead", COMMENT: text } });
}

/** Creates a to-do on a lead (used for viewings booked by the AI). */
export async function addLeadTodo(leadId: number, title: string, description: string, deadline: Date, responsibleId?: number) {
  await b24("crm.activity.todo.add", {
    ownerTypeId: 1, ownerId: leadId, title, description,
    deadline: deadline.toISOString(), ...(responsibleId ? { responsibleId } : {}),
  });
}

/** Sends a Bitrix24 notification to a user. */
export async function notifyBitrixUser(userId: number, message: string) {
  await b24("im.notify.personal.add", { USER_ID: userId, MESSAGE: message });
}

/** Round-robin picks the next agent of a team, from BITRIX_TEAM_*_USERS. */
let rr: Record<string, number> = {};
export function nextAgentFor(team: "properties" | "spain"): number | null {
  const list = (env(team === "spain" ? "BITRIX_TEAM_SPAIN_USERS" : "BITRIX_TEAM_PROPERTIES_USERS") ?? "")
    .split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
  if (!list.length) return null;
  rr = { ...rr, [team]: ((rr[team] ?? -1) + 1) % list.length };
  return list[rr[team]];
}
export function teamHeadFor(team: "properties" | "spain"): number | null {
  const first = (env(team === "spain" ? "BITRIX_TEAM_SPAIN_USERS" : "BITRIX_TEAM_PROPERTIES_USERS") ?? "").split(",")[0];
  return Number(first) > 0 ? Number(first) : null;
}
