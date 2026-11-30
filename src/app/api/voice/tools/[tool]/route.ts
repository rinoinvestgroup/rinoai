import { NextResponse } from "next/server";
import { hasValidKey } from "@/lib/secret";
import { env } from "@/lib/env";
import { normalizePhone } from "@/lib/phone";
import { normTeam, touchCall } from "@/lib/voice";
import { bitrixConfigured, createBitrixLead, findLeadByPhone, addLeadComment, addLeadTodo, nextAgentFor } from "@/lib/integrations/bitrix";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Tools the AI receptionist calls during a conversation (Retell "custom functions").
 * URL: https://<your-app>/api/voice/tools/<tool>?key=<CRON_SECRET>
 * Tools: create_lead, route_call, book_viewing, lookup_listing. See docs/AI-RECEPTIONIST.md.
 * Retell sends {call, name, args}; we also accept the arguments at the top level.
 */
export async function POST(req: Request, ctx: { params: Promise<{ tool: string }> }) {
  if (!hasValidKey(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { tool } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { call?: { call_id?: string; from_number?: string }; args?: Record<string, unknown> } & Record<string, unknown>;
  const args = (body.args ?? body) as Record<string, unknown>;
  const callId = body.call?.call_id;
  const callerPhone = normalizePhone((args.phone as string) || body.call?.from_number);

  try {
    switch (tool) {
      case "route_call": {
        const team = normTeam(args.team) ?? "properties";
        const number = env(team === "spain" ? "TRANSFER_SPAIN_NUMBER" : "TRANSFER_PROPERTIES_NUMBER");
        if (callId) await touchCall(callId, { transferredTo: team });
        if (!number) return NextResponse.json({ result: "No transfer number is set for this team. Take a message and say the team will call back.", team });
        return NextResponse.json({ result: `Transfer to the ${team === "spain" ? "Spain Business" : "Properties"} team`, team, transfer_number: number });
      }

      case "create_lead": {
        const team = normTeam(args.team);
        if (!bitrixConfigured()) return NextResponse.json({ result: "Lead noted (CRM not connected yet)." });
        const comments = [args.need && `Need: ${args.need}`, args.budget && `Budget: ${args.budget}`, args.timeline && `Timeline: ${args.timeline}`,
          args.area && `Area/property: ${args.area}`].filter(Boolean).join("\n");
        let leadId = callerPhone ? await findLeadByPhone(callerPhone) : null;
        if (leadId) await addLeadComment(leadId, `Called the AI receptionist again.\n${comments}`);
        else leadId = await createBitrixLead({
          title: `AI call · ${(args.name as string) || callerPhone || "caller"}`, name: args.name as string, phone: callerPhone,
          email: (args.email as string) || null, sourceId: env("BITRIX_SOURCE_AI_CALL") ?? "CALL", team,
          language: (args.language as string) || null, assignedTo: team ? nextAgentFor(team) : null, comments,
        });
        if (callId) await touchCall(callId, { leadBitrixId: leadId, ...(team ? { transferredTo: team } : {}) });
        return NextResponse.json({ result: "Lead saved.", lead_id: leadId });
      }

      case "book_viewing": {
        const when = new Date(String(args.datetime ?? ""));
        if (Number.isNaN(when.getTime())) return NextResponse.json({ result: "Please confirm the date and time for the viewing." });
        let leadId: number | null = null;
        if (callId) leadId = (await db.query.calls.findFirst({ where: eq(schema.calls.id, callId) }))?.leadBitrixId ?? null;
        if (!leadId && callerPhone && bitrixConfigured()) leadId = await findLeadByPhone(callerPhone);
        if (!leadId || !bitrixConfigured()) return NextResponse.json({ result: "Viewing request noted. An agent will call to confirm." });
        await addLeadTodo(leadId, `Viewing: ${args.property ?? "property"}`, `Booked by the AI receptionist for ${when.toLocaleString("en-GB", { timeZone: "Asia/Dubai" })} (Dubai). Please confirm with the client.`, when);
        return NextResponse.json({ result: "Viewing request booked. An agent will confirm shortly." });
      }

      case "lookup_listing": {
        const url = env("LISTINGS_API_URL");
        if (!url) return NextResponse.json({ result: "Listing search isn't available. Offer to have an agent send options." });
        const q = new URL(url);
        for (const k of ["query", "area", "bedrooms", "max_price", "type"]) if (args[k]) q.searchParams.set(k, String(args[k]));
        const res = await fetch(q, { cache: "no-store" });
        const data = await res.json().catch(() => []);
        const items = (Array.isArray(data) ? data : (data.items ?? data.data ?? [])).slice(0, 5);
        return NextResponse.json({ result: items.length ? "Matching listings" : "No exact matches. Offer to have an agent send options.", listings: items });
      }

      default:
        return NextResponse.json({ error: `Unknown tool ${tool}` }, { status: 404 });
    }
  } catch (e) {
    console.error(`[voice tool ${tool}]`, e);
    return NextResponse.json({ result: "Something went wrong saving that. Tell the caller a team member will call them back." });
  }
}
