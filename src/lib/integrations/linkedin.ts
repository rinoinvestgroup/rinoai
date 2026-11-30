import { env, envNum } from "../env";

/** LinkedIn Marketing API. Docs: https://learn.microsoft.com/linkedin/marketing/ */
async function li<T>(pathAndQuery: string): Promise<T> {
  const token = env("LINKEDIN_ACCESS_TOKEN");
  if (!token) throw new Error("LINKEDIN_ACCESS_TOKEN is not set");
  const res = await fetch(`https://api.linkedin.com/rest/${pathAndQuery}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "LinkedIn-Version": env("LINKEDIN_VERSION") ?? "202610",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`LinkedIn ${pathAndQuery.split("?")[0]}: ${json.message ?? res.statusText}`);
  return json as T;
}

const d = (iso: string) => {
  const [y, m, day] = iso.split("-").map(Number);
  return `(year:${y},month:${m},day:${day})`;
};

export type LinkedInCampaignDay = {
  day: string; campaignId: string; campaignName: string; spendAed: number; impressions: number; clicks: number; leads: number;
};

/** Daily spend and leads per campaign. */
export async function linkedinAnalytics(since: string, until: string): Promise<LinkedInCampaignDay[]> {
  const acct = env("LINKEDIN_AD_ACCOUNT_ID")!;
  const rate = envNum("LINKEDIN_SPEND_TO_AED", 1);
  const accountUrn = encodeURIComponent(`urn:li:sponsoredAccount:${acct}`);
  type El = { costInLocalCurrency?: string; impressions?: number; clicks?: number; oneClickLeads?: number;
    dateRange: { start: { year: number; month: number; day: number } }; pivotValues: string[] };
  const r = await li<{ elements: El[] }>(
    `adAnalytics?q=analytics&pivot=CAMPAIGN&timeGranularity=DAILY&dateRange=(start:${d(since)},end:${d(until)})` +
    `&accounts=List(${accountUrn})&fields=costInLocalCurrency,impressions,clicks,oneClickLeads,dateRange,pivotValues`,
  );
  // Campaign names come from a separate call
  const names = new Map<string, string>();
  try {
    const c = await li<{ elements: { id: number; name: string }[] }>(`adAccounts/${acct}/adCampaigns?q=search&pageSize=1000`);
    for (const x of c.elements ?? []) names.set(String(x.id), x.name);
  } catch {}
  return (r.elements ?? []).map((e) => {
    const s = e.dateRange.start;
    const id = (e.pivotValues?.[0] ?? "").split(":").pop() ?? "unknown";
    return {
      day: `${s.year}-${String(s.month).padStart(2, "0")}-${String(s.day).padStart(2, "0")}`,
      campaignId: id,
      campaignName: names.get(id) ?? `LinkedIn campaign ${id}`,
      spendAed: Number(e.costInLocalCurrency ?? 0) * rate,
      impressions: e.impressions ?? 0,
      clicks: e.clicks ?? 0,
      leads: e.oneClickLeads ?? 0,
    };
  });
}

/** Company page follower count. */
export async function linkedinFollowers(): Promise<number | null> {
  const org = env("LINKEDIN_ORG_ID");
  if (!org) return null;
  try {
    const r = await li<{ firstDegreeSize?: number }>(`networkSizes/${encodeURIComponent(`urn:li:organization:${org}`)}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`);
    return r.firstDegreeSize ?? null;
  } catch {
    return null;
  }
}
