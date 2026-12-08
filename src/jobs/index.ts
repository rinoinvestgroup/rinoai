import { runJob } from "./run";
import { syncListings } from "./sync-listings";
import { contentWeek } from "./content";

/** Every scheduled job, by name. Used by /api/cron/[job] and the "Run now" buttons in Settings. */
export const JOBS = {
  listings: { label: "Listings from rino_be (Dubai + Spain)", run: () => runJob("listings", syncListings) },
  "content-week": { label: "Content: plan + write + render next week", run: () => runJob("content-week", contentWeek) },
} as const;

export type JobName = keyof typeof JOBS;
