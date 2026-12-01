import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env } from "../env";

export const claudeModel = () => env("ANTHROPIC_MODEL") || "claude-sonnet-5-5";
export const claudeConfigured = () => !!env("ANTHROPIC_API_KEY");

/**
 * One Claude call that must return JSON matching `schema` (structured outputs, validated with zod).
 * - Server-side refusal fallback is on ("default" routing), so a policy decline is retried on a fallback model.
 * - The SDK retries 408/409/429/5xx itself (maxRetries); we retry once more if the output doesn't parse.
 */
export async function claudeJson<S extends z.ZodType>(opts: { schema: S; system: string; user: string; effort?: "low" | "medium" | "high"; maxTokens?: number }): Promise<z.infer<S>> {
  if (!claudeConfigured()) throw new Error("ANTHROPIC_API_KEY is not set (add it to .env.local)");
  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), maxRetries: 3 });
  let lastError = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await client.beta.messages.parse({
      model: claudeModel(),
      max_tokens: opts.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.schema) },
      messages: [{ role: "user", content: opts.user }],
    });
    if (res.stop_reason === "refusal") throw new Error(`Claude declined this request${res.stop_details?.category ? ` (${res.stop_details.category})` : ""}`);
    if (res.stop_reason === "max_tokens") { lastError = "output was cut off (max_tokens)"; continue; }
    if (res.parsed_output != null) return res.parsed_output as z.infer<S>;
    lastError = "output did not match the expected format";
  }
  throw new Error(`Claude: ${lastError}`);
}

/** Calls the Claude Messages API. Used for AI replies on WhatsApp. */
export async function claudeReply(system: string, messages: { role: "user" | "assistant"; content: string }[]): Promise<string> {
  const key = env("ANTHROPIC_API_KEY");
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: env("ANTHROPIC_MODEL") ?? "claude-sonnet-5-5", max_tokens: 500, system, messages }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Claude API: ${json.error?.message ?? res.statusText}`);
  return (json.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("\n").trim();
}
