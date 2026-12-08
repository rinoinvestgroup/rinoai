// Which AI provider and models TICK uses. Everything here is optional: with no key, captions and ideas
// come from templates and rules (src/lib/content/template-captions.ts, src/lib/content/ideas.ts).
import { env } from "@/lib/env";

export type ProviderName = "openrouter" | "anthropic" | "gemini" | "none";

/** Defaults the owner chose (2026-12-08). Override with AI_MODEL / AI_FALLBACK_MODEL / AI_FREE_MODEL. */
const DEFAULT_CHAIN = ["anthropic/claude-sonnet-5.5", "anthropic/claude-haiku-5.5", "google/gemma-4-26b-a4b-it:free"];

const KEY_VAR: Record<Exclude<ProviderName, "none">, string> = {
  openrouter: "OPENROUTER_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
};

/** AI_PROVIDER if set (and its key is present); otherwise the first provider that has a key; otherwise "none". */
export function aiProvider(): ProviderName {
  const want = (env("AI_PROVIDER") ?? "").toLowerCase();
  if (want === "none") return "none";
  if (want in KEY_VAR) return env(KEY_VAR[want as keyof typeof KEY_VAR]) ? (want as ProviderName) : "none";
  for (const p of ["openrouter", "anthropic", "gemini"] as const) if (env(KEY_VAR[p])) return p;
  return "none";
}

export const providerKeyVar = (p: ProviderName) => (p === "none" ? "" : KEY_VAR[p]);
export const providerKey = (p: ProviderName) => (p === "none" ? undefined : env(KEY_VAR[p]));
/** The provider the owner asked for in AI_PROVIDER, even if its key is missing (for Settings → AI). */
export const requestedProvider = () => (env("AI_PROVIDER") ?? "").toLowerCase() || "auto";

/** Model ids as configured (OpenRouter style "vendor/model"). */
export function configuredChain(): string[] {
  const set = [env("AI_MODEL"), env("AI_FALLBACK_MODEL"), env("AI_FREE_MODEL")];
  const chain = set.some(Boolean) ? set.filter((m): m is string => !!m) : DEFAULT_CHAIN;
  return [...new Set(chain)];
}

/** "anthropic/claude-sonnet-5.5" → "claude-sonnet-5-5" (Anthropic API ids use dashes). */
const anthropicId = (m: string) => m.replace(/^anthropic\//, "").replace(/\./g, "-");

/**
 * The models the active provider will actually try, in order. OpenRouter takes every id; Anthropic only Claude
 * models (default Sonnet 5.5 → Haiku 5.5); Gemini only Google Gemini models.
 */
export function modelChain(p = aiProvider()): string[] {
  const chain = configuredChain();
  if (p === "openrouter") return chain;
  if (p === "anthropic") {
    const own = chain.filter((m) => /claude/.test(m)).map(anthropicId);
    return own.length ? own : ["claude-sonnet-5-5", "claude-haiku-5-5"];
  }
  if (p === "gemini") {
    // No default: put a Gemini model id in AI_MODEL (e.g. from aistudio.google.com) to use Gemini.
    return chain.filter((m) => /gemini/.test(m)).map((m) => m.replace(/^google\//, ""));
  }
  return [];
}

/** List prices in USD per million tokens [input, output], for estimates when the provider doesn't report cost. */
const PRICES: [RegExp, number, number][] = [
  [/claude-sonnet-5[.-]5/, 2, 10],
  [/claude-haiku-5[.-]5/, 0.1, 0.5],
  [/claude-opus-5[.-]5/, 4, 20],
  [/:free$/, 0, 0],
];
export function estimateCost(model: string, inTok = 0, outTok = 0): number | null {
  const row = PRICES.find(([re]) => re.test(model));
  return row ? (inTok * row[1] + outTok * row[2]) / 1e6 : null;
}
