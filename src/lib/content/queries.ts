import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { db, schema } from "@/db";

export type ItemWithAssets = typeof schema.contentItems.$inferSelect & { assets: (typeof schema.contentAssets.$inferSelect)[] };

async function withAssets(items: (typeof schema.contentItems.$inferSelect)[]): Promise<ItemWithAssets[]> {
  if (!items.length) return [];
  const assets = await db.select().from(schema.contentAssets).where(inArray(schema.contentAssets.itemId, items.map((i) => i.id))).orderBy(asc(schema.contentAssets.position));
  return items.map((i) => ({ ...i, assets: assets.filter((a) => a.itemId === i.id) }));
}

export async function itemsBetween(from: Date, to: Date) {
  const rows = await db.select().from(schema.contentItems)
    .where(and(gte(schema.contentItems.scheduledAt, from), lt(schema.contentItems.scheduledAt, to)))
    .orderBy(asc(schema.contentItems.scheduledAt));
  return withAssets(rows);
}

export async function itemsWithStatus(...status: string[]) {
  const rows = await db.select().from(schema.contentItems).where(inArray(schema.contentItems.status, status)).orderBy(asc(schema.contentItems.scheduledAt));
  return withAssets(rows);
}

export async function itemById(id: number) {
  const rows = await db.select().from(schema.contentItems).where(eq(schema.contentItems.id, id));
  return (await withAssets(rows))[0] ?? null;
}

export const STATUS_LABEL: Record<string, string> = {
  idea: "Idea", draft: "Draft", needs_review: "Waiting for approval", changes_requested: "Being fixed", approved: "Approved",
  scheduled: "Scheduled", publishing: "Publishing", published: "Published", failed: "Failed", rejected: "Skipped",
};
export const STATUS_COLOR: Record<string, string> = {
  idea: "var(--faint)", draft: "var(--faint)", needs_review: "var(--warn)", changes_requested: "var(--warn)", approved: "var(--good)",
  scheduled: "var(--good)", publishing: "var(--c-meta)", published: "var(--good)", failed: "var(--bad)", rejected: "var(--faint)",
};
export const PLATFORM_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", youtube: "YouTube", tiktok: "TikTok" };
