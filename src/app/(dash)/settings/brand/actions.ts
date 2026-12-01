"use server";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { getBrand, saveBrand, PLATFORMS, FORMATS, QR_POSITIONS, type Brand } from "@/lib/brand";

export async function saveBrandAction(form: FormData) {
  await requireRole("head", "marketing");
  const cur = await getBrand();
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const lines = (k: string) => str(k).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const list = (k: string) => str(k).split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  const num = (k: string, f: number) => { const v = Number(form.get(k)); return form.get(k) !== "" && Number.isFinite(v) && v >= 0 ? v : f; };
  const per = <T,>(fn: (p: (typeof PLATFORMS)[number]) => T) =>
    Object.fromEntries(PLATFORMS.map((p) => [p, fn(p)])) as Record<(typeof PLATFORMS)[number], T>;

  // "Listings | 35" → { name: "Listings", target: 35 }
  const pillars = lines("pillars").map((l) => {
    const [name, t] = l.split("|").map((s) => s.trim());
    return { name, target: Math.min(100, Math.max(0, Number(t) || 0)) };
  }).filter((p) => p.name);

  const qr = str("qrPosition");
  const next: Brand = {
    voice: str("voice"),
    wordsToUse: lines("wordsToUse"),
    wordsToAvoid: lines("wordsToAvoid"),
    priorities: lines("priorities"),
    pillars: pillars.length ? pillars : cur.pillars,
    languages: per((p) => list(`lang_${p}`).map((s) => s.toLowerCase())),
    frequency: per((p) => Object.fromEntries(FORMATS.map((f) => [f, num(`freq_${p}_${f}`, cur.frequency[p][f])])) as Brand["frequency"]["instagram"]),
    bestTimes: per((p) => list(`times_${p}`).filter((t) => /^\d{1,2}:\d{2}$/.test(t))),
    hashtags: per((p) => list(`tags_${p}`).map((t) => (t.startsWith("#") ? t : `#${t}`))),
    cta: { whatsappNumber: str("ctaWhatsapp"), website: str("ctaWebsite"), spainWebsite: str("ctaSpainWebsite"), text: str("ctaText"), spainBusinessWebsite: str("ctaSpainBusiness") },
    regulatoryNotes: str("regulatoryNotes"),
    permit: {
      requiredForDubaiListings: form.get("permitRequired") === "on",
      label: str("permitLabel") || cur.permit.label,
      qrRequired: form.get("qrRequired") === "on",
      qrPosition: (QR_POSITIONS as readonly string[]).includes(qr) ? (qr as Brand["permit"]["qrPosition"]) : cur.permit.qrPosition,
      qrMinPx: num("qrMinPx", cur.permit.qrMinPx),
      confirmedByCompliance: form.get("permitConfirmed") === "on",
    },
  };
  await saveBrand(next);
  revalidatePath("/settings/brand");
}
