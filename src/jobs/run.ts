import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

export type JobResult = { rows: number; message?: string; skipped?: boolean };

/** Runs a job and records it in sync_runs, so Settings shows what ran and what failed. */
export async function runJob(job: string, fn: () => Promise<JobResult>) {
  const [run] = await db.insert(schema.syncRuns).values({ job }).returning({ id: schema.syncRuns.id });
  try {
    const r = await fn();
    await db.update(schema.syncRuns)
      .set({ finishedAt: new Date(), status: r.skipped ? "skipped" : "ok", rows: r.rows, message: r.message ?? null })
      .where(eq(schema.syncRuns.id, run.id));
    return { ok: true as const, ...r };
  } catch (e) {
    const message = (e as Error).message?.slice(0, 1000) ?? String(e);
    await db.update(schema.syncRuns)
      .set({ finishedAt: new Date(), status: "error", message })
      .where(eq(schema.syncRuns.id, run.id));
    console.error(`[job ${job}]`, e);
    return { ok: false as const, rows: 0, message };
  }
}
