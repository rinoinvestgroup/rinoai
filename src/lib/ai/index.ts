// One AI entry point for the whole app. Never blocks: on any failure it returns { ok: false } and the caller
// uses templates/rules instead. Walks the chain (see config.ts); each step gets one retry and a timeout.
import { gte, sql } from "drizzle-orm";
import type { z } from "zod";
import { db, schema } from "@/db";
import { estimateCost, modelChain, type ProviderName, type Step } from "./config";
import { AiError, callProvider } from "./providers";

export * from "./config";

export type AiResult<T> =
  | { ok: true; data: T; writer: string; provider: ProviderName; model: string; attempts: string[] }
  | { ok: false; attempts: string[] };

async function record(row: typeof schema.aiCalls.$inferInsert) {
  try { await db.insert(schema.aiCalls).values(row); } catch { /* logging must never break a caption */ }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Asks the chain for JSON matching `schema`. `task` is logged and picks a per-task model override
 * (AI_MODEL_<TASK>). `steps` replaces the chain (used by Settings → AI → Test).
 */
export async function generateJson<S extends z.ZodType>(opts: {
  task: string; schema: S; system: string; user: string; maxTokens?: number; timeoutMs?: number; steps?: Step[];
}): Promise<AiResult<z.infer<S>>> {
  const attempts: string[] = [];
  const steps = opts.steps ?? modelChain(opts.task);
  if (!steps.length) return { ok: false, attempts: ["no AI key set"] };
  for (const { provider: p, model } of steps) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const t0 = Date.now();
      try {
        const out = await callProvider(p, { model, system: opts.system, user: opts.user, schema: opts.schema, maxTokens: opts.maxTokens ?? 8000, timeoutMs: opts.timeoutMs ?? 90_000 });
        const parsed = opts.schema.safeParse(out.data);
        const cost = out.costUsd ?? estimateCost(model, out.inputTokens, out.outputTokens);
        const base = { provider: p, model, task: opts.task, inputTokens: out.inputTokens, outputTokens: out.outputTokens, costUsd: cost == null ? null : String(cost), ms: Date.now() - t0 };
        if (!parsed.success) {
          await record({ ...base, ok: false, error: "reply didn't match the format" });
          attempts.push(`${p} ${model}: reply didn't match the format`);
          continue;
        }
        await record({ ...base, ok: true });
        return { ok: true, data: parsed.data, writer: `${p}:${model}`, provider: p, model, attempts };
      } catch (e) {
        const err = e instanceof AiError ? e : new AiError((e as Error).message, "retry");
        await record({ provider: p, model, task: opts.task, ok: false, ms: Date.now() - t0, error: err.message.slice(0, 500) });
        attempts.push(`${p} ${model}: ${err.message}`);
        if (err.kind !== "retry") break;
        if (attempt === 1) await sleep(Math.min(err.retryAfterMs || 1500, 5000));
      }
    }
  }
  return { ok: false, attempts };
}

/** AI spend this calendar month (UTC): reported by the provider or estimated from list prices. */
export async function monthUsage() {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const rows = await db.select({
    provider: schema.aiCalls.provider,
    model: schema.aiCalls.model,
    calls: sql<number>`count(*)::int`,
    ok: sql<number>`count(*) filter (where ${schema.aiCalls.ok})::int`,
    tokens: sql<number>`coalesce(sum(${schema.aiCalls.inputTokens}), 0)::int + coalesce(sum(${schema.aiCalls.outputTokens}), 0)::int`,
    cost: sql<number>`coalesce(sum(${schema.aiCalls.costUsd}), 0)::float`,
  }).from(schema.aiCalls).where(gte(schema.aiCalls.at, start)).groupBy(schema.aiCalls.provider, schema.aiCalls.model);
  return { rows, total: rows.reduce((s, r) => s + r.cost, 0), calls: rows.reduce((s, r) => s + r.calls, 0) };
}
