import { db, schema } from "@/db";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { fetchRinoItems, mapRinoItem, rinoBeBase } from "@/lib/listings/rino-be";
import type { JobResult } from "./run";

/** Copies rino_be listings (Dubai + Spain) into listings_cache. Read-only towards rino_be. */
export async function syncListings(): Promise<JobResult> {
  if (!rinoBeBase()) return { rows: 0, skipped: true, message: "RINO_BE_API_URL not set" };
  const items = await fetchRinoItems();
  const rows = items.map(mapRinoItem).filter((r): r is NonNullable<typeof r> => !!r && !!r.title);
  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50);
    await db.insert(schema.listingsCache).values(chunk).onConflictDoUpdate({
      target: schema.listingsCache.id,
      set: Object.fromEntries(
        Object.keys(chunk[0]).filter((k) => k !== "id").map((k) => [k, sql.raw(`excluded."${toCol(k)}"`)]),
      ),
    });
  }
  // Listings removed from rino_be leave TICK's cache too (TICK's own copy only).
  const ids = rows.map((r) => r.id);
  const removed = ids.length
    ? await db.delete(schema.listingsCache).where(and(eq(schema.listingsCache.source, "rino_be"), notInArray(schema.listingsCache.id, ids))).returning({ id: schema.listingsCache.id })
    : [];
  const dubai = rows.filter((r) => r.market === "dubai");
  const permits = dubai.filter((r) => r.permitNumber).length;
  return {
    rows: rows.length,
    message: `${rows.length} listings (${rows.length - dubai.length} Spain, ${dubai.length} Dubai; ${permits} Dubai with permit no.), ${items.length - rows.length} skipped, ${removed.length} removed`,
  };
}

const toCol = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
