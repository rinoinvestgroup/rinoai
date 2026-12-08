// The three AI providers behind one call shape. Each returns raw text (JSON) plus usage; validation happens in index.ts.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { env } from "@/lib/env";
import { providerKey, type ProviderName } from "./config";

export type CallInput = { model: string; system: string; user: string; schema: z.ZodType; maxTokens: number; timeoutMs: number };
export type CallOutput = { data: unknown; servedModel: string; inputTokens?: number; outputTokens?: number; costUsd?: number | null };

/** Why a call failed, and whether trying again (same model) or the next model can help. */
export class AiError extends Error {
  constructor(message: string, public kind: "retry" | "next" | "stop", public retryAfterMs = 0) { super(message); }
}

/** "```json {…} ```" or "Here you go: {…}" → the JSON object. */
export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { return JSON.parse(t); } catch { /* fall through */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fall through */ } }
  throw new AiError("the reply wasn't valid JSON", "retry");
}

function jsonSchemaOf(schema: z.ZodType) {
  const s = z.toJSONSchema(schema) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

/** OpenRouter and Gemini both speak the OpenAI chat-completions format. */
async function openAiCompatible(p: "openrouter" | "gemini", inp: CallInput): Promise<CallOutput> {
  const url = p === "openrouter"
    ? "https://openrouter.ai/api/v1/chat/completions"
    : "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  const headers: Record<string, string> = { Authorization: `Bearer ${providerKey(p)}`, "Content-Type": "application/json" };
  if (p === "openrouter") { headers["X-OpenRouter-Title"] = "TICK"; if (env("APP_URL")) headers["HTTP-Referer"] = env("APP_URL")!; }
  const body = {
    model: inp.model,
    max_tokens: inp.maxTokens,
    messages: [
      { role: "system", content: `${inp.system}\n\nReply with one JSON object only, matching the schema. No other text.` },
      { role: "user", content: inp.user },
    ],
    response_format: { type: "json_schema", json_schema: { name: "result", strict: false, schema: jsonSchemaOf(inp.schema) } },
  };
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(inp.timeoutMs) });
  } catch (e) {
    throw new AiError((e as Error).name === "TimeoutError" ? `timed out after ${Math.round(inp.timeoutMs / 1000)} s` : `network error: ${(e as Error).message}`, "retry");
  }
  const json = await res.json().catch(() => ({})) as {
    error?: { message?: string; metadata?: { limit_source?: string } };
    model?: string;
    choices?: { message?: { content?: string | null }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  if (!res.ok || json.error) {
    const msg = `${res.status}: ${json.error?.message ?? res.statusText}`.slice(0, 300);
    const after = Number(res.headers.get("retry-after")) * 1000 || 0;
    if (res.status === 401) throw new AiError(`key rejected (${msg})`, "stop");
    if (res.status === 429 || res.status >= 500) throw new AiError(msg, "retry", after);
    throw new AiError(msg, "next"); // 400 unsupported, 402 credits, 403 limit, 404 unknown model: try the next model
  }
  const choice = json.choices?.[0];
  if (choice?.finish_reason === "length") throw new AiError("the reply was cut off", "retry");
  const text = choice?.message?.content ?? "";
  if (!text.trim()) throw new AiError("empty reply", "retry");
  return {
    data: extractJson(text), servedModel: json.model ?? inp.model,
    inputTokens: json.usage?.prompt_tokens, outputTokens: json.usage?.completion_tokens,
    costUsd: typeof json.usage?.cost === "number" ? json.usage.cost : null,
  };
}

/** Anthropic directly, with the SDK's structured outputs (schema-validated by the API). */
async function anthropic(inp: CallInput): Promise<CallOutput> {
  const client = new Anthropic({ apiKey: providerKey("anthropic"), maxRetries: 1, timeout: inp.timeoutMs });
  const fallbackOk = /sonnet-5-5|opus-5|fable/.test(inp.model); // server-side refusal fallback (not on Haiku)
  try {
    const res = await client.beta.messages.parse({
      model: inp.model,
      max_tokens: inp.maxTokens,
      ...(fallbackOk ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      system: inp.system,
      output_config: { effort: "medium", format: betaZodOutputFormat(inp.schema) },
      messages: [{ role: "user", content: inp.user }],
    });
    if (res.stop_reason === "refusal") throw new AiError(`declined${res.stop_details?.category ? ` (${res.stop_details.category})` : ""}`, "next");
    if (res.stop_reason === "max_tokens") throw new AiError("the reply was cut off", "retry");
    if (res.parsed_output == null) throw new AiError("the reply didn't match the format", "retry");
    return { data: res.parsed_output, servedModel: res.model, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new AiError("key rejected", "stop");
    if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError) throw new AiError((e as Error).message.slice(0, 300), "retry");
    if (e instanceof Anthropic.APIError) throw new AiError((e as Error).message.slice(0, 300), "next");
    throw new AiError((e as Error).message.slice(0, 300), "retry");
  }
}

export function callProvider(p: ProviderName, inp: CallInput): Promise<CallOutput> {
  if (p === "anthropic") return anthropic(inp);
  if (p === "openrouter" || p === "gemini") return openAiCompatible(p, inp);
  return Promise.reject(new AiError("no AI provider configured", "stop"));
}

/** OpenRouter key check (Settings → AI → Test): label, usage this month, credit left. Never returns the key. */
export async function openRouterKeyInfo() {
  const res = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${providerKey("openrouter")}` }, signal: AbortSignal.timeout(15000) });
  const json = await res.json().catch(() => ({})) as { data?: { label?: string; usage_monthly?: number; limit_remaining?: number | null; is_free_tier?: boolean }; error?: { message?: string } };
  if (!res.ok) throw new Error(`${res.status}: ${json.error?.message ?? res.statusText}`);
  return { label: json.data?.label ?? "", usageMonthly: json.data?.usage_monthly ?? null, limitRemaining: json.data?.limit_remaining ?? null, freeTier: !!json.data?.is_free_tier };
}
