import { env } from "@/lib/env";

/** Works out which channel a Bitrix24 lead came from, using SOURCE_ID and UTM tags. */
export function channelFor(sourceId?: string | null, utmSource?: string | null): string {
  const s = (sourceId ?? "").toUpperCase();
  const u = (utmSource ?? "").toLowerCase();
  if (s === (env("BITRIX_SOURCE_AI_CALL") ?? "CALL").toUpperCase() || s.includes("CALL") || s === "VOXIMPLANT") return "ai_call";
  if (s === (env("BITRIX_SOURCE_LINKEDIN") ?? "LINKEDIN").toUpperCase() || u.includes("linkedin")) return "linkedin";
  if (s === (env("BITRIX_SOURCE_META") ?? "FACEBOOK").toUpperCase() || /facebook|instagram|^fb$|^ig$|meta/.test(u)) {
    // Organic DMs come through Open Channels; paid leads come from forms or carry utm tags
    return s.includes("OPENLINE") ? "dm" : "meta";
  }
  if (s === (env("BITRIX_SOURCE_WHATSAPP") ?? "WHATSAPP").toUpperCase() || s.includes("OPENLINE") || s.includes("WZ") || s.includes("WHATSAPP")) return "dm";
  if (s === "WEB" || s === "WEBFORM" || s.includes("STORE") || u) return "web";
  return "other";
}
