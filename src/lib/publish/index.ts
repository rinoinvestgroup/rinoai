// One publishing interface for the whole app. To switch provider (e.g. Ayrshare), add an implementation of
// PublishProvider and return it here; nothing else changes.
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { uploadPost } from "./upload-post";
import type { Platform } from "./rules";
import type { PublishProvider } from "./types";

export * from "./types";
export * from "./rules";

export function publisher(): PublishProvider {
  return uploadPost;
}

/** Publishing settings kept in TICK (settings key "publishing"). "live" is off for every platform until the admin turns it on (Step 7). */
export type PublishingSettings = {
  facebookPageId?: string;
  facebookPageName?: string;
  linkedinPageId?: string;
  linkedinPageName?: string;
  live: Partial<Record<Platform, boolean>>;
  lastTest?: { at: string; ok: boolean; message: string };
};

export async function getPublishing(): Promise<PublishingSettings> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, "publishing") });
  return { live: {}, ...((row?.value as Partial<PublishingSettings>) ?? {}) };
}

export async function savePublishing(patch: Partial<PublishingSettings>) {
  const value = { ...(await getPublishing()), ...patch };
  await db.insert(schema.settings).values({ key: "publishing", value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value } });
  return value;
}
