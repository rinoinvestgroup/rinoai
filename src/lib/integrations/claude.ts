import { env } from "../env";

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
