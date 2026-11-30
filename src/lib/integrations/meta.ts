import crypto from "node:crypto";
import { env, envNum } from "../env";

/** Meta Graph / Marketing API. Docs: https://developers.facebook.com/docs/marketing-api */
const base = () => `https://graph.facebook.com/${env("META_GRAPH_VERSION") ?? "v24.0"}`;

export async function graph<T = Record<string, unknown>>(path: string, params: Record<string, string> = {}): Promise<T> {
  const token = env("META_ACCESS_TOKEN");
  if (!token) throw new Error("META_ACCESS_TOKEN is not set");
  const url = new URL(`${base()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const res = await fetch(url, { cache: "no-store" });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`Meta ${path}: ${json.error?.message ?? res.statusText}`);
  return json as T;
}

/** Follows Graph API paging. */
async function graphAll<T>(path: string, params: Record<string, string>): Promise<T[]> {
  const out: T[] = [];
  let page = await graph<{ data: T[]; paging?: { next?: string } }>(path, params);
  out.push(...page.data);
  while (page.paging?.next) {
    const res = await fetch(page.paging.next, { cache: "no-store" });
    page = await res.json();
    out.push(...(page.data ?? []));
  }
  return out;
}

export type MetaCampaignDay = {
  day: string; campaignId: string; campaignName: string; spendAed: number; impressions: number; clicks: number; leads: number;
};

/** Daily spend, impressions, clicks and leads per campaign. */
export async function metaInsights(since: string, until: string): Promise<MetaCampaignDay[]> {
  const acct = env("META_AD_ACCOUNT_ID")!.replace(/^act_/, "");
  const rate = envNum("META_SPEND_TO_AED", 1);
  type Row = { date_start: string; campaign_id: string; campaign_name: string; spend?: string; impressions?: string; clicks?: string;
    actions?: { action_type: string; value: string }[] };
  const rows = await graphAll<Row>(`act_${acct}/insights`, {
    level: "campaign",
    time_increment: "1",
    time_range: JSON.stringify({ since, until }),
    fields: "campaign_id,campaign_name,spend,impressions,clicks,actions",
    limit: "500",
  });
  return rows.map((r) => ({
    day: r.date_start,
    campaignId: r.campaign_id,
    campaignName: r.campaign_name,
    spendAed: Number(r.spend ?? 0) * rate,
    impressions: Number(r.impressions ?? 0),
    clicks: Number(r.clicks ?? 0),
    leads: Number(r.actions?.find((a) => a.action_type === "lead" || a.action_type === "onsite_conversion.lead_grouped")?.value ?? 0),
  }));
}

/** Full details of one Lead Ads submission. */
export async function metaLead(leadgenId: string) {
  return graph<{
    id: string; created_time: string; ad_id?: string; ad_name?: string; campaign_id?: string; campaign_name?: string; form_id?: string;
    field_data: { name: string; values: string[] }[];
  }>(leadgenId, { fields: "created_time,ad_id,ad_name,campaign_id,campaign_name,form_id,field_data" });
}

/** Checks the X-Hub-Signature-256 header on Meta webhooks. */
export function verifyMetaSignature(rawBody: string, header: string | null): boolean {
  const secret = env("META_APP_SECRET");
  if (!secret || !header) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Followers and daily reach for the Facebook page and Instagram account. Metric names change often; failures are skipped. */
export async function metaSocialToday(): Promise<{ platform: "facebook" | "instagram"; followers: number | null; reach: number | null }[]> {
  const out: { platform: "facebook" | "instagram"; followers: number | null; reach: number | null }[] = [];
  const pageId = env("META_PAGE_ID");
  const igId = env("META_IG_USER_ID");
  if (pageId) {
    let followers: number | null = null, reach: number | null = null;
    try { followers = Number((await graph<{ followers_count?: number }>(pageId, { fields: "followers_count" })).followers_count ?? null); } catch {}
    try {
      const r = await graph<{ data: { values: { value: number }[] }[] }>(`${pageId}/insights`, { metric: env("META_PAGE_REACH_METRIC") ?? "page_impressions_unique", period: "day" });
      reach = r.data?.[0]?.values?.at(-1)?.value ?? null;
    } catch {}
    out.push({ platform: "facebook", followers, reach });
  }
  if (igId) {
    let followers: number | null = null, reach: number | null = null;
    try { followers = Number((await graph<{ followers_count?: number }>(igId, { fields: "followers_count" })).followers_count ?? null); } catch {}
    try {
      const r = await graph<{ data: { values?: { value: number }[]; total_value?: { value: number } }[] }>(`${igId}/insights`, { metric: "reach", period: "day" });
      const d = r.data?.[0];
      reach = d?.values?.at(-1)?.value ?? d?.total_value?.value ?? null;
    } catch {}
    out.push({ platform: "instagram", followers, reach });
  }
  return out;
}
