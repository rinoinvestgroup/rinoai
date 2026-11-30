import { NextResponse } from "next/server";
import { env, envBool, teamForCampaign } from "@/lib/env";
import { verifyMetaSignature, metaLead } from "@/lib/integrations/meta";
import { createBitrixLead, findLeadByPhone, nextAgentFor, addLeadComment } from "@/lib/integrations/bitrix";
import { normalizePhone } from "@/lib/phone";

export const dynamic = "force-dynamic";

/** Meta webhook verification (Meta calls this once when you add the callback URL). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  if (u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === env("META_VERIFY_TOKEN")) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

/**
 * Lead Ads: Meta sends {entry:[{changes:[{field:"leadgen", value:{leadgen_id,...}}]}]}.
 * We fetch the full lead and create it in Bitrix24 with campaign details, assigned to the right team.
 * Only active when META_PUSH_LEADS_TO_BITRIX=true (don't use together with Bitrix24's own Facebook connector).
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });
  if (!envBool("META_PUSH_LEADS_TO_BITRIX")) return NextResponse.json({ ok: true, skipped: "META_PUSH_LEADS_TO_BITRIX is off" });

  const body = JSON.parse(raw) as { entry?: { changes?: { field: string; value: { leadgen_id: string } }[] }[] };
  const created: number[] = [];
  for (const entry of body.entry ?? []) {
    for (const ch of entry.changes ?? []) {
      if (ch.field !== "leadgen") continue;
      try {
        const lead = await metaLead(ch.value.leadgen_id);
        const f = Object.fromEntries(lead.field_data.map((x) => [x.name.toLowerCase(), x.values?.[0] ?? ""]));
        const phone = normalizePhone(f.phone_number || f.phone);
        const name = f.full_name || [f.first_name, f.last_name].filter(Boolean).join(" ") || "Meta lead";
        const team = teamForCampaign(lead.campaign_name);
        const existing = phone ? await findLeadByPhone(phone) : null;
        const extra = Object.entries(f).filter(([k]) => !["full_name", "first_name", "last_name", "phone_number", "phone", "email"].includes(k))
          .map(([k, v]) => `${k}: ${v}`).join("\n");
        if (existing) {
          await addLeadComment(existing, `New Meta form submission (${lead.campaign_name ?? "campaign"})\n${extra}`);
          created.push(existing);
          continue;
        }
        const id = await createBitrixLead({
          title: `Meta · ${lead.campaign_name ?? "Lead form"} · ${name}`, name, phone, email: f.email || null,
          sourceId: env("BITRIX_SOURCE_META") ?? "FACEBOOK", utmSource: "facebook", utmCampaign: lead.campaign_name,
          campaignId: lead.campaign_id, team, assignedTo: nextAgentFor(team), comments: extra,
        });
        created.push(id);
      } catch (e) {
        console.error("[meta leadgen]", e);
      }
    }
  }
  return NextResponse.json({ ok: true, created });
}
