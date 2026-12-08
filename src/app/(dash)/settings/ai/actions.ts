"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { aiProvider, generateJson, modelChain } from "@/lib/ai";
import { openRouterKeyInfo } from "@/lib/ai/providers";

export type AiTest = {
  at: string;
  provider: string;
  key?: { ok: boolean; message: string };
  models: { model: string; ok: boolean; ms: number; message: string }[];
};

/** Settings → AI → Test: checks the key and asks each model in the chain for a tiny JSON reply (costs a fraction of a cent). */
export async function testAiAction() {
  await requireRole("admin", "approver");
  const p = aiProvider();
  const out: AiTest = { at: new Date().toISOString(), provider: p, models: [] };
  if (p === "openrouter") {
    try {
      const k = await openRouterKeyInfo();
      out.key = { ok: true, message: `Key OK${k.label ? ` (${k.label})` : ""}${k.usageMonthly != null ? ` · used this month $${k.usageMonthly.toFixed(2)}` : ""}${k.limitRemaining != null ? ` · limit left $${k.limitRemaining.toFixed(2)}` : ""}${k.freeTier ? " · free tier" : ""}` };
    } catch (e) {
      out.key = { ok: false, message: (e as Error).message };
    }
  }
  for (const model of modelChain(p)) {
    const t0 = Date.now();
    const r = await generateJson({
      task: "test", models: [model], maxTokens: 300, timeoutMs: 45_000,
      schema: z.object({ ok: z.boolean(), word: z.string() }),
      system: "You are a connection test.", user: 'Reply with {"ok": true, "word": "ready"}.',
    });
    out.models.push({ model, ok: r.ok, ms: Date.now() - t0, message: r.ok ? "answers correctly" : r.attempts.at(-1) ?? "no answer" });
  }
  await db.insert(schema.settings).values({ key: "ai_test", value: out }).onConflictDoUpdate({ target: schema.settings.key, set: { value: out } });
  revalidatePath("/settings/ai");
}
