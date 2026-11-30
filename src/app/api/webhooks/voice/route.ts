import { NextResponse } from "next/server";
import { hasValidKey } from "@/lib/secret";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { normalizePhone } from "@/lib/phone";
import { normTeam, touchCall } from "@/lib/voice";
import { env } from "@/lib/env";
import { bitrixConfigured, createBitrixLead, findLeadByPhone, addLeadComment, nextAgentFor } from "@/lib/integrations/bitrix";

export const dynamic = "force-dynamic";

/**
 * Call events from the AI receptionist (Retell AI format: {event, call}).
 * Set the agent's webhook URL to https://<your-app>/api/webhooks/voice?key=<CRON_SECRET>
 */
type RetellCall = {
  call_id: string; from_number?: string; to_number?: string; start_timestamp?: number; end_timestamp?: number; duration_ms?: number;
  transcript?: string; recording_url?: string; disconnection_reason?: string;
  call_analysis?: { call_summary?: string; custom_analysis_data?: Record<string, unknown> };
};

export async function POST(req: Request) {
  if (!hasValidKey(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { event, call } = (await req.json()) as { event: string; call: RetellCall };
  if (!call?.call_id) return NextResponse.json({ ok: true, ignored: true });

  const started = call.start_timestamp ? new Date(call.start_timestamp) : new Date();
  const base = { line: normalizePhone(call.to_number), fromNumber: normalizePhone(call.from_number), startedAt: started };

  if (event === "call_started") {
    await touchCall(call.call_id, base);
    return NextResponse.json({ ok: true });
  }

  const durationSec = Math.round((call.duration_ms ?? ((call.end_timestamp ?? 0) - (call.start_timestamp ?? 0))) / 1000) || 0;
  const a = call.call_analysis?.custom_analysis_data ?? {};
  const reason = call.disconnection_reason ?? "";
  const existing = await db.query.calls.findFirst({ where: eq(schema.calls.id, call.call_id) });
  const transferredTo = normTeam(existing?.transferredTo) ?? normTeam(a.team);
  const outcome = String(a.outcome ?? "") ||
    (reason === "call_transfer" || existing?.transferredTo ? "transferred"
      : reason.includes("voicemail") ? "voicemail"
      : durationSec < 5 || reason.includes("no_answer") ? "missed" : "answered");

  await touchCall(call.call_id, {
    ...base, durationSec, outcome, transferredTo,
    language: (a.language as string) ?? existing?.language ?? null,
    topic: (a.topic as string) ?? existing?.topic ?? null,
    summary: call.call_analysis?.call_summary ?? existing?.summary ?? null,
    transcript: call.transcript ?? existing?.transcript ?? null,
    recordingUrl: call.recording_url ?? existing?.recordingUrl ?? null,
  });

  // Once the call is analysed, make sure Bitrix24 has the lead and the summary
  if (event === "call_analyzed" && bitrixConfigured() && transferredTo) {
    try {
      const phone = normalizePhone(call.from_number);
      let leadId = existing?.leadBitrixId ?? (phone ? await findLeadByPhone(phone) : null);
      const note = `AI receptionist call (${Math.round(durationSec / 60)} min, ${outcome})\n${call.call_analysis?.call_summary ?? ""}` +
        (call.recording_url ? `\nRecording: ${call.recording_url}` : "");
      if (leadId) await addLeadComment(leadId, note);
      else {
        leadId = await createBitrixLead({
          title: `AI call · ${(a.caller_name as string) || phone || "caller"}`, name: (a.caller_name as string) || undefined, phone,
          sourceId: env("BITRIX_SOURCE_AI_CALL") ?? "CALL", team: transferredTo, language: (a.language as string) ?? null,
          assignedTo: nextAgentFor(transferredTo), comments: note,
        });
      }
      await db.update(schema.calls).set({ leadBitrixId: leadId }).where(eq(schema.calls.id, call.call_id));
    } catch (e) {
      console.error("[voice webhook → bitrix]", e);
    }
  }
  return NextResponse.json({ ok: true });
}
