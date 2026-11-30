import { NextResponse } from "next/server";
import { hasValidKey } from "@/lib/secret";
import { db, schema } from "@/db";
import { and, desc, eq, gte } from "drizzle-orm";
import { env, envBool } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { parseGupshupInbound, sendWhatsAppText } from "@/lib/integrations/gupshup";
import { claudeReply } from "@/lib/integrations/claude";
import { RECEPTIONIST_PROMPT, WHATSAPP_SUFFIX } from "@/lib/receptionist";
import { bitrixConfigured, createBitrixLead, findLeadByPhone, addLeadComment, nextAgentFor } from "@/lib/integrations/bitrix";
import { normTeam } from "@/lib/voice";
import { bumpDms } from "@/jobs/sync-social";

export const dynamic = "force-dynamic";

/**
 * Gupshup inbound WhatsApp messages: https://<your-app>/api/webhooks/whatsapp?key=<CRON_SECRET>
 * Always counts the message for the dashboard. When WHATSAPP_AI_ENABLED=true, the AI replies too
 * and creates the Bitrix24 lead once it knows the person's name and need.
 * If Gupshup already forwards to Bitrix24 Open Channels, keep WHATSAPP_AI_ENABLED=false (or use a separate number) so people don't get two replies.
 */
export async function POST(req: Request) {
  if (!hasValidKey(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const msg = parseGupshupInbound(await req.json().catch(() => null));
  if (!msg) return NextResponse.json({ ok: true, ignored: true });

  const contact = normalizePhone(msg.from) ?? msg.from;
  await db.insert(schema.dmMessages).values({ platform: "whatsapp", contact, contactName: msg.name, direction: "in", by: "contact", body: msg.text });
  await bumpDms("whatsapp", "dmsIn");

  if (!envBool("WHATSAPP_AI_ENABLED") || !env("ANTHROPIC_API_KEY")) return NextResponse.json({ ok: true, ai: false });

  // Last 24h of this conversation, oldest first
  const history = (await db.select().from(schema.dmMessages)
    .where(and(eq(schema.dmMessages.contact, contact), gte(schema.dmMessages.at, new Date(Date.now() - 864e5))))
    .orderBy(desc(schema.dmMessages.at)).limit(20)).reverse();

  // A human took over in the last 2 hours → stay quiet
  if (history.some((h) => h.by === "human" && h.at > new Date(Date.now() - 2 * 3600e3))) return NextResponse.json({ ok: true, ai: "human active" });

  const messages = history.map((h) => ({ role: (h.direction === "in" ? "user" : "assistant") as "user" | "assistant", content: h.body }));
  try {
    let reply = await claudeReply(RECEPTIONIST_PROMPT + WHATSAPP_SUFFIX, messages);
    const tag = reply.match(/\[LEAD\s+team=(\w+)\s+name="([^"]*)"\s+need="([^"]*)"\]/i);
    reply = reply.replace(/\[LEAD[^\]]*\]/gi, "").trim();
    if (reply) {
      await sendWhatsAppText(contact, reply);
      await db.insert(schema.dmMessages).values({ platform: "whatsapp", contact, direction: "out", by: "ai", body: reply });
      await bumpDms("whatsapp", "dmsAiAnswered");
    }
    // Hand the conversation to Bitrix24 once per conversation
    if (tag && bitrixConfigured() && !history.some((h) => h.leadBitrixId)) {
      const team = normTeam(tag[1]) ?? "properties";
      const transcript = [...history.map((h) => `${h.by === "contact" ? "Client" : "AI"}: ${h.body}`), `AI: ${reply}`].join("\n");
      let leadId = await findLeadByPhone(contact);
      if (leadId) await addLeadComment(leadId, `WhatsApp conversation with AI\n${transcript}`);
      else leadId = await createBitrixLead({
        title: `WhatsApp · ${tag[2] || contact}`, name: tag[2], phone: contact, team, assignedTo: nextAgentFor(team),
        sourceId: env("BITRIX_SOURCE_WHATSAPP") ?? "WHATSAPP", comments: `Need: ${tag[3]}\n\n${transcript}`,
      });
      const last = history.at(-1);
      if (last) await db.update(schema.dmMessages).set({ leadBitrixId: leadId }).where(eq(schema.dmMessages.id, last.id));
    }
    return NextResponse.json({ ok: true, ai: true });
  } catch (e) {
    console.error("[whatsapp ai]", e);
    return NextResponse.json({ ok: false, error: (e as Error).message });
  }
}
