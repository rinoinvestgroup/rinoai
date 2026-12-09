import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

type Item = typeof schema.contentItems.$inferSelect;

/** What the composer shows for a saved item. */
export type ComposerItem = {
  id: number; status: string; trackingCode: string | null; writtenBy: string | null;
  captions: Record<string, string>; hashtags: Record<string, string[]>;
  compliance: Item["compliance"]; scheduledAt: string | null; platforms: string[]; format: string;
  assets: { url: string; kind: string; role: string | null; width: number | null; height: number | null }[];
};

export async function viewOf(row: Item): Promise<ComposerItem> {
  const assets = await db.select().from(schema.contentAssets).where(eq(schema.contentAssets.itemId, row.id)).orderBy(asc(schema.contentAssets.position));
  return {
    id: row.id, status: row.status, trackingCode: row.trackingCode, writtenBy: row.writtenBy, captions: row.captions ?? {}, hashtags: row.hashtags ?? {},
    compliance: row.compliance, scheduledAt: row.scheduledAt?.toISOString() ?? null, platforms: row.platforms, format: row.format,
    assets: assets.map((a) => ({ url: a.url, kind: a.kind, role: a.role, width: a.width, height: a.height })),
  };
}

