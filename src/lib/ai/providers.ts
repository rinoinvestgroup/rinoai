// The AI providers behind one call shape. Each returns parsed JSON plus usage; zod validation happens in index.ts.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { env } from "@/lib/env";
import { providerKey, type ProviderName } from "./config";

export type CallInput = { model: string; system: string; user: string; schema: z.ZodType; maxTokens: number; timeoutMs: number };
export type CallOutput = { data: unknown; servedModel: string; inputTokens?: number; outputTokens?: number; costUsd?: number | null };

/** Why a call failed, and whether trying again (same model), the next step, or nothing can help. */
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

const short = (s: string) => s.replace(/\s+/g, " ").slice(0, 300);
const timeoutMsg = (e: unknown, ms: number) => ((e as Error).name === "TimeoutError" ? `timed out after ${Math.round(ms / 1000)} s` : `network error: ${(e as Error).message}`);

/** HTTP status → what to do next. 401/403 = this key is wrong for every model of this provider. */
function httpError(status: number, msg: string, retryAfter: string | null): AiError {
  const after = Number(retryAfter) * 1000 || 0;
  if (status === 401 || status === 403) return new AiError(`key rejected (${status}: ${msg})`, "next");
  if (status === 429 || status >= 500) return new AiError(`${status}: ${msg}`, "retry", after);
  return new AiError(`${status}: ${msg}`, "next"); // 400 unsupported, 402 credits, 404 unknown model
}

/** Anthropic directly, with the SDK's structured outputs (the API validates against the schema). */
async function anthropic(inp: CallInput): Promise<CallOutput> {
  const client = new Anthropic({ apiKey: providerKey("anthropic"), maxRetries: 1, timeout: inp.timeoutMs });
  const fallbackOk = /sonnet-5-5|opus-5|fable/.test(inp.model); // server-side refusal fallback (not on Haiku)
  try {
    const res = await client.beta.messages.parse({
      model: inp.model,
      max_tokens: inp.maxTokens,
      ...(fallbackOk ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      system: inp.system,
      output_config: { effort: /haiku/.test(inp.model) ? "low" : "medium", format: betaZodOutputFormat(inp.schema) },
      messages: [{ role: "user", content: inp.user }],
    });
    if (res.stop_reason === "refusal") throw new AiError(`declined${res.stop_details?.category ? ` (${res.stop_details.category})` : ""}`, "next");
    if (res.stop_reason === "max_tokens") throw new AiError("the reply was cut off", "retry");
    if (res.parsed_output == null) throw new AiError("the reply didn't match the format", "retry");
    return { data: res.parsed_output, servedModel: res.model, inputTokens: res.usage.input_tokens, outputTokens: res.usage.output_tokens };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError(`key rejected (${short((e as Error).message)})`, "next");
    if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError) throw new AiError(short((e as Error).message), "retry");
    if (e instanceof Anthropic.APIError) throw new AiError(short((e as Error).message), "next");
    throw new AiError(short((e as Error).message), "retry");
  }
}

/** Google Gemini, native generateContent with JSON output (responseMimeType + responseJsonSchema), minimal thinking. */
async function gemini(inp: CallInput): Promise<CallOutput> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(inp.model)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: `${inp.system}\n\nReply with one JSON object only, matching the schema.` }] },
    contents: [{ role: "user", parts: [{ text: inp.user }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: jsonSchemaOf(inp.schema),
      maxOutputTokens: inp.maxTokens,
      ...(/gemini-3/.test(inp.model) ? { thinkingConfig: { thinkingLevel: "MINIMAL" } } : {}),
    },
  };
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "x-goog-api-key": providerKey("gemini")!, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(inp.timeoutMs) });
  } catch (e) { throw new AiError(timeoutMsg(e, inp.timeoutMs), "retry"); }
  const json = await res.json().catch(() => ({})) as {
    error?: { message?: string; status?: string };
    modelVersion?: string;
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  };
  if (!res.ok || json.error) throw httpError(res.status, short(json.error?.message ?? res.statusText), res.headers.get("retry-after"));
  if (json.promptFeedback?.blockReason) throw new AiError(`blocked (${json.promptFeedback.blockReason})`, "next");
  const c = json.candidates?.[0];
  if (c?.finishReason === "MAX_TOKENS") throw new AiError("the reply was cut off", "retry");
  if (c?.finishReason && !["STOP", "FINISH_REASON_UNSPECIFIED"].includes(c.finishReason)) throw new AiError(`stopped (${c.finishReason})`, "next");
  const text = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  if (!text.trim()) throw new AiError("empty reply", "retry");
  const u = json.usageMetadata ?? {};
  return { data: extractJson(text), servedModel: json.modelVersion ?? inp.model, inputTokens: u.promptTokenCount, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
}

/** OpenRouter (OpenAI-compatible). Optional; not in the owner's chain today. */
async function openrouter(inp: CallInput): Promise<CallOutput> {
  const headers: Record<string, string> = { Authorization: `Bearer ${providerKey("openrouter")}`, "Content-Type": "application/json", "X-OpenRouter-Title": "TICK" };
  if (env("APP_URL")) headers["HTTP-Referer"] = env("APP_URL")!;
  const body = {
    model: inp.model, max_tokens: inp.maxTokens,
    messages: [{ role: "system", content: `${inp.system}\n\nReply with one JSON object only, matching the schema. No other text.` }, { role: "user", content: inp.user }],
    response_format: { type: "json_schema", json_schema: { name: "result", strict: false, schema: jsonSchemaOf(inp.schema) } },
  };
  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(inp.timeoutMs) });
  } catch (e) { throw new AiError(timeoutMsg(e, inp.timeoutMs), "retry"); }
  const json = await res.json().catch(() => ({})) as {
    error?: { message?: string }; model?: string;
    choices?: { message?: { content?: string | null }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  };
  if (!res.ok || json.error) throw httpError(res.status, short(json.error?.message ?? res.statusText), res.headers.get("retry-after"));
  const choice = json.choices?.[0];
  if (choice?.finish_reason === "length") throw new AiError("the reply was cut off", "retry");
  const text = choice?.message?.content ?? "";
  if (!text.trim()) throw new AiError("empty reply", "retry");
  return {
    data: extractJson(text), servedModel: json.model ?? inp.model, inputTokens: json.usage?.prompt_tokens, outputTokens: json.usage?.completion_tokens,
    costUsd: typeof json.usage?.cost === "number" ? json.usage.cost : null,
  };
}

export function callProvider(p: ProviderName, inp: CallInput): Promise<CallOutput> {
  if (!providerKey(p)) return Promise.reject(new AiError(`${p}: no key`, "next"));
  return p === "anthropic" ? anthropic(inp) : p === "gemini" ? gemini(inp) : openrouter(inp);
}
