"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { configuredChain, generateJson, hasKey, PROVIDERS, type ProviderName } from "@/lib/ai";

export type KeyTest = { provider: ProviderName; model: string; ok: boolean; ms: number; message: string };
export type AiTest = { at: string; results: KeyTest[] };

const DEFAULT_TEST_MODEL: Record<ProviderName, string> = { anthropic: "claude-haiku-5-5", gemini: "gemini-3.5-flash-lite", openrouter: "anthropic/claude-haiku-5.5" };

/** Tests one provider's key with a tiny JSON request (a fraction of a cent) on the model the chain uses for it. */
export async function testKey(provider: ProviderName): Promise<KeyTest> {
  const model = configuredChain().find((s) => s.provider === provider)?.model ?? DEFAULT_TEST_MODEL[provider];
  if (!hasKey(provider)) return { provider, model, ok: false, ms: 0, message: "no key in .env.local" };
  const t0 = Date.now();
  const r = await generateJson({
    task: "test", steps: [{ provider, model }], maxTokens: 400, timeoutMs: 45_000,
    schema: z.object({ ok: z.boolean(), word: z.string() }),
    system: "You are a connection test.", user: 'Reply with {"ok": true, "word": "ready"}.',
  });
  return { provider, model, ok: r.ok, ms: Date.now() - t0, message: r.ok ? "OK: answers in the right format" : (r.attempts.at(-1) ?? "no answer").replace(`${provider} ${model}: `, "") };
}

/** Settings → AI → Test (one provider, or every provider that has a key). Result is kept so the page shows it. */
export async function testAiAction(form: FormData) {
  await requireRole("admin", "approver");
  const which = String(form.get("provider") ?? "all");
  const list = PROVIDERS.filter((p) => (which === "all" ? hasKey(p) : p === which));
  const row = await db.query.settings.findFirst({ where: (s, { eq }) => eq(s.key, "ai_test") });
  const prev = ((row?.value as AiTest | undefined)?.results ?? []).filter((r) => !list.includes(r.provider));
  const results = [...prev];
  for (const p of list) results.push(await testKey(p));
  const value: AiTest = { at: new Date().toISOString(), results: results.sort((a, b) => PROVIDERS.indexOf(a.provider) - PROVIDERS.indexOf(b.provider)) };
  await db.insert(schema.settings).values({ key: "ai_test", value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
  revalidatePath("/settings/ai");
}
