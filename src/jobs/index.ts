import { runJob } from "./run";
import { syncBitrix } from "./sync-bitrix";
import { syncAds } from "./sync-ads";
import { syncSocial } from "./sync-social";
import { runAlerts } from "./alerts";
import { syncListings } from "./sync-listings";
import { contentWeek } from "./content";

/** Every scheduled job, by name. Used by /api/cron/[job] and the "Run now" buttons. */
export const JOBS = {
  bitrix: { label: "Bitrix24 leads & deals", run: () => runJob("bitrix", () => syncBitrix(3)) },
  "bitrix-full": { label: "Bitrix24 full backfill (180 days)", run: () => runJob("bitrix", () => syncBitrix(180)) },
  ads: { label: "Meta & LinkedIn spend", run: () => runJob("ads", () => syncAds(7)) },
  social: { label: "Social followers & reach", run: () => runJob("social", syncSocial) },
  alerts: { label: "Alert rules", run: () => runJob("alerts", runAlerts) },
  listings: { label: "Listings from rino_be (Dubai + Spain)", run: () => runJob("listings", syncListings) },
  "content-week": { label: "Content: plan + write + render next week", run: () => runJob("content-week", contentWeek) },
} as const;

export type JobName = keyof typeof JOBS;
