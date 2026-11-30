import { db, schema } from "@/db";
import { sql } from "drizzle-orm";
import { env, teamForCampaign } from "@/lib/env";
import { metaInsights } from "@/lib/integrations/meta";
import { linkedinAnalytics } from "@/lib/integrations/linkedin";
import type { JobResult } from "./run";

const iso = (d: Date) => d.toISOString().slice(0, 10);

type Row = { day: string; campaignId: string; campaignName: string; spendAed: number; impressions: number; clicks: number; leads: number };

async function save(platform: "meta" | "linkedin", rows: Row[]) {
  for (const r of rows) {
    const values = {
      day: r.day, platform, campaignId: r.campaignId, campaignName: r.campaignName, team: teamForCampaign(r.campaignName),
      spendAed: r.spendAed.toFixed(2), impressions: r.impressions, clicks: r.clicks, platformLeads: r.leads,
    };
    await db.insert(schema.adSpendDaily).values(values).onConflictDoUpdate({
      target: [schema.adSpendDaily.day, schema.adSpendDaily.platform, schema.adSpendDaily.campaignId],
      set: { campaignName: sql`excluded.campaign_name`, team: sql`excluded.team`, spendAed: sql`excluded.spend_aed`,
        impressions: sql`excluded.impressions`, clicks: sql`excluded.clicks`, platformLeads: sql`excluded.platform_leads` },
    });
  }
}

/** Pulls the last `days` days of spend from Meta and LinkedIn (platforms revise recent days, so we re-read them). */
export async function syncAds(days = 7): Promise<JobResult> {
  const until = iso(new Date());
  const since = iso(new Date(Date.now() - days * 864e5));
  const notes: string[] = [];
  let rows = 0;
  if (env("META_ACCESS_TOKEN") && env("META_AD_ACCOUNT_ID")) {
    const m = await metaInsights(since, until);
    await save("meta", m); rows += m.length; notes.push(`meta ${m.length}`);
  } else notes.push("meta not configured");
  if (env("LINKEDIN_ACCESS_TOKEN") && env("LINKEDIN_AD_ACCOUNT_ID")) {
    const l = await linkedinAnalytics(since, until);
    await save("linkedin", l); rows += l.length; notes.push(`linkedin ${l.length}`);
  } else notes.push("linkedin not configured");
  return { rows, message: notes.join(", "), skipped: rows === 0 && notes.every((n) => n.includes("not configured")) };
}
