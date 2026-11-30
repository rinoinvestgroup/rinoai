import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { syncOneLead, syncOneDeal } from "@/jobs/sync-bitrix";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Bitrix24 outbound webhook. Point it at https://<your-app>/api/webhooks/bitrix
 * with events ONCRMLEADADD, ONCRMLEADUPDATE, ONCRMLEADDELETE, ONCRMDEALADD, ONCRMDEALUPDATE.
 * Bitrix24 posts form data like event=ONCRMLEADADD&data[FIELDS][ID]=123&auth[application_token]=...
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const token = String(form.get("auth[application_token]") ?? "");
  const expected = env("BITRIX_OUTBOUND_TOKEN");
  if (!expected || token !== expected) return NextResponse.json({ error: "Bad token" }, { status: 401 });

  const event = String(form.get("event") ?? "").toUpperCase();
  const id = Number(form.get("data[FIELDS][ID]"));
  if (!id) return NextResponse.json({ ok: true, ignored: "no id" });

  try {
    if (event === "ONCRMLEADADD" || event === "ONCRMLEADUPDATE") await syncOneLead(id);
    else if (event === "ONCRMLEADDELETE") await db.delete(schema.leads).where(eq(schema.leads.bitrixId, id));
    else if (event === "ONCRMDEALADD" || event === "ONCRMDEALUPDATE") await syncOneDeal(id);
    else if (event === "ONCRMDEALDELETE") await db.delete(schema.deals).where(eq(schema.deals.bitrixId, id));
    return NextResponse.json({ ok: true, event, id });
  } catch (e) {
    console.error("[bitrix webhook]", e);
    // 200 so Bitrix24 doesn't disable the webhook; the 15-minute sync will catch up
    return NextResponse.json({ ok: false, error: (e as Error).message });
  }
}
