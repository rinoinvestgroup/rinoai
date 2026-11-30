import { db, schema } from "@/db";
import { sql } from "drizzle-orm";
import { env } from "@/lib/env";
import { metaSocialToday } from "@/lib/integrations/meta";
import { linkedinFollowers } from "@/lib/integrations/linkedin";
import type { JobResult } from "./run";

async function upsert(day: string, platform: string, followers: number | null, reach: number | null) {
  await db.insert(schema.socialDaily).values({ day, platform, followers, reach }).onConflictDoUpdate({
    target: [schema.socialDaily.day, schema.socialDaily.platform],
    set: { followers: sql`coalesce(excluded.followers, ${schema.socialDaily.followers})`, reach: sql`coalesce(excluded.reach, ${schema.socialDaily.reach})` },
  });
}

/** Records today's followers and reach per platform. DM counts are added live by the WhatsApp webhook. */
export async function syncSocial(): Promise<JobResult> {
  const day = new Date().toISOString().slice(0, 10);
  let rows = 0;
  if (env("META_ACCESS_TOKEN")) {
    for (const s of await metaSocialToday()) { await upsert(day, s.platform, s.followers, s.reach); rows++; }
  }
  const li = await linkedinFollowers();
  if (li !== null) { await upsert(day, "linkedin", li, null); rows++; }
  return { rows, skipped: rows === 0, message: rows ? `${rows} platforms` : "no social accounts configured" };
}

/** Adds to today's DM counters for a platform. */
export async function bumpDms(platform: string, field: "dmsIn" | "dmsAiAnswered" | "dmsHumanAnswered") {
  const day = new Date().toISOString().slice(0, 10);
  const col = { dmsIn: "dms_in", dmsAiAnswered: "dms_ai_answered", dmsHumanAnswered: "dms_human_answered" }[field];
  await db.insert(schema.socialDaily).values({ day, platform, [field]: 1 }).onConflictDoUpdate({
    target: [schema.socialDaily.day, schema.socialDaily.platform],
    set: { [field]: sql.raw(`social_daily.${col} + 1`) },
  });
}
