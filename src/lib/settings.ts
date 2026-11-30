import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

/** Settings that the Head can change in Settings. Defaults apply until saved. */
export type Settings = {
  followupMinutes: number;      // alert if a lead isn't called within this many minutes
  escalateMinutes: number;      // escalate to the Sales Head after this many minutes
  silentSourceHours: number;    // alert if a channel sends no leads for this long
  dailyBudgetAed: { meta: number; linkedin: number };
  overspendPct: number;         // alert when a day's spend is this % over budget
  cplSpikePct: number;          // alert when 3-day cost per lead is this % above the 14-day average
  speedTargetMin: number;       // speed-to-lead target shown on the dashboard
  businessHours: { start: number; end: number }; // local hours for "silent source" checks
};

export const DEFAULT_SETTINGS: Settings = {
  followupMinutes: 15,
  escalateMinutes: 30,
  silentSourceHours: 6,
  dailyBudgetAed: { meta: 1500, linkedin: 600 },
  overspendPct: 20,
  cplSpikePct: 50,
  speedTargetMin: 15,
  businessHours: { start: 9, end: 21 },
};

export async function getSettings(): Promise<Settings> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, "app") });
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>) {
  const next = { ...(await getSettings()), ...patch };
  await db.insert(schema.settings).values({ key: "app", value: next })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: next } });
  return next;
}
