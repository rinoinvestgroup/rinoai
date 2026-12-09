// Which AI providers and models TICK uses. Everything is optional: with no key, captions and ideas come from
// templates and rules (src/lib/content/template-captions.ts, src/lib/content/ideas.ts).
//
// Chain (owner's setup, 2026-12-09):  AI_PROVIDER + AI_MODEL  →  AI_FALLBACK_PROVIDER + AI_FALLBACK_MODEL
//   →  (optional) AI_FREE_PROVIDER + AI_FREE_MODEL  →  template captions.
// Per-task override of the first model: AI_MODEL_<TASK>, e.g. AI_MODEL_ARABIC=claude-sonnet-5-5 (tasks: CAPTIONS, ARABIC, IDEAS).
import { env } from "@/lib/env";

export type ProviderName = "anthropic" | "gemini" | "openrouter";
export const PROVIDERS: ProviderName[] = ["anthropic", "gemini", "openrouter"];
export type Step = { provider: ProviderName; model: string };

const KEY_VAR: Record<ProviderName, string> = { anthropic: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", openrouter: "OPENROUTER_API_KEY" };
const DEFAULT_MODEL: Record<ProviderName, string> = { anthropic: "claude-haiku-5-5", gemini: "gemini-3.5-flash-lite", openrouter: "anthropic/claude-haiku-5.5" };
export const PROVIDER_LABEL: Record<ProviderName, string> = { anthropic: "Anthropic Claude", gemini: "Google Gemini", openrouter: "OpenRouter" };

export const providerKeyVar = (p: ProviderName) => KEY_VAR[p];
export const providerKey = (p: ProviderName) => env(KEY_VAR[p]);
export const hasKey = (p: ProviderName) => !!providerKey(p);

const asProvider = (v?: string): ProviderName | null => (PROVIDERS.includes(v?.toLowerCase() as ProviderName) ? (v!.toLowerCase() as ProviderName) : null);

/** Model id in the form each provider expects ("anthropic/claude-haiku-5.5" → "claude-haiku-5-5" for Anthropic). */
export function normalizeModel(p: ProviderName, m: string) {
  if (p === "anthropic") return m.replace(/^anthropic\//, "").replace(/\./g, "-");
  if (p === "gemini") return m.replace(/^google\//, "").replace(/^models\//, "");
  return m;
}

/** The configured chain, before checking keys (for Settings → AI). */
export function configuredChain(task?: string): Step[] {
  const first = asProvider(env("AI_PROVIDER")) ?? PROVIDERS.find(hasKey) ?? "anthropic";
  const override = task ? env(`AI_MODEL_${task.toUpperCase()}`) : undefined;
  const steps: Step[] = [{ provider: first, model: override ?? env("AI_MODEL") ?? DEFAULT_MODEL[first] }];
  const fb = asProvider(env("AI_FALLBACK_PROVIDER"));
  if (fb || env("AI_FALLBACK_MODEL")) steps.push({ provider: fb ?? first, model: env("AI_FALLBACK_MODEL") ?? DEFAULT_MODEL[fb ?? first] });
  if (env("AI_FREE_MODEL")) steps.push({ provider: asProvider(env("AI_FREE_PROVIDER")) ?? fb ?? first, model: env("AI_FREE_MODEL")! });
  const seen = new Set<string>();
  return steps.map((s) => ({ provider: s.provider, model: normalizeModel(s.provider, s.model) }))
    .filter((s) => { const k = `${s.provider}:${s.model}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** The steps that will actually be tried (providers whose key is set). Empty = templates only. */
export const modelChain = (task?: string) => configuredChain(task).filter((s) => hasKey(s.provider));

/** Short label of what writes captions now, e.g. "anthropic · claude-haiku-5-5" or "Templates (no AI key)". */
export function aiLabel() {
  const c = modelChain();
  return c.length ? `${c[0].provider} · ${c[0].model}${c.length > 1 ? ` (+${c.length - 1} fallback)` : ""}` : "Templates (no AI key)";
}

/** List prices in USD per million tokens [input, output], for the cost estimate when a provider doesn't report cost. */
const PRICES: [RegExp, number, number][] = [
  [/claude-haiku-5[.-]5/, 0.1, 0.5],
  [/claude-sonnet-5[.-]5/, 2, 10],
  [/claude-opus-5[.-]5/, 4, 20],
  [/gemini-3\.5-flash-lite/, 0.3, 2.5], // thinking tokens billed as output
  [/gemini-3\.1-flash-lite/, 0.25, 1.5],
  [/:free$/, 0, 0],
];
export function estimateCost(model: string, inTok = 0, outTok = 0): number | null {
  const row = PRICES.find(([re]) => re.test(model));
  return row ? (inTok * row[1] + outTok * row[2]) / 1e6 : null;
}
