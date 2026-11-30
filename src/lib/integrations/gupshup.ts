import { env } from "../env";

/** Sends a WhatsApp text through Gupshup. Docs: https://docs.gupshup.io */
export async function sendWhatsAppText(to: string, text: string) {
  const apiKey = env("GUPSHUP_API_KEY");
  const source = env("GUPSHUP_SOURCE_NUMBER");
  if (!apiKey || !source) throw new Error("Gupshup is not configured");
  const body = new URLSearchParams({
    channel: "whatsapp",
    source: source.replace(/^\+/, ""),
    destination: to.replace(/^\+/, ""),
    message: JSON.stringify({ type: "text", text }),
    "src.name": env("GUPSHUP_APP_NAME") ?? "",
  });
  const res = await fetch("https://api.gupshup.io/wa/api/v1/msg", {
    method: "POST",
    headers: { apikey: apiKey, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(`Gupshup send failed: ${res.status} ${await res.text()}`);
  return res.json();
}

/** Pulls the useful parts out of a Gupshup inbound webhook (v2 format). */
export function parseGupshupInbound(body: unknown): { from: string; name?: string; text: string } | null {
  const b = body as { type?: string; payload?: { type?: string; source?: string; payload?: { text?: string }; sender?: { phone?: string; name?: string } } };
  if (b?.type !== "message" || !b.payload) return null;
  const p = b.payload;
  const text = p.type === "text" ? p.payload?.text : `[${p.type ?? "message"}]`;
  const from = p.sender?.phone ?? p.source;
  if (!from || !text) return null;
  return { from, name: p.sender?.name, text };
}
