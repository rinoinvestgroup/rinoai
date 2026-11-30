import { db, schema } from "@/db";
import { sql } from "drizzle-orm";

/** Makes sure a call row exists so tool calls during a live call can attach data to it. */
export async function touchCall(callId: string, patch: Partial<typeof schema.calls.$inferInsert> = {}) {
  await db.insert(schema.calls).values({ id: callId, startedAt: new Date(), ...patch }).onConflictDoUpdate({
    target: schema.calls.id,
    set: Object.keys(patch).length ? patch : { id: sql`${schema.calls.id}` },
  });
}

export function normTeam(v: unknown): "properties" | "spain" | null {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("spain") || s.includes("espa")) return "spain";
  if (s.includes("prop") || s.includes("dubai") || s.includes("uae")) return "properties";
  return null;
}
