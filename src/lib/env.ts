/** Small helpers for reading environment variables. Empty means "not configured". */
export function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}
export function envList(name: string): string[] {
  return (env(name) ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}
export function envNum(name: string, fallback: number): number {
  const n = Number(env(name));
  return Number.isFinite(n) && env(name) ? n : fallback;
}
export function envBool(name: string): boolean {
  return /^(1|true|yes|on)$/i.test(env(name) ?? "");
}
export const TZ = () => env("DISPLAY_TIMEZONE") ?? "Asia/Dubai";

/** Which integrations have their keys filled in. */
export function integrationStatus() {
  return {
    bitrix: !!env("BITRIX_WEBHOOK_URL"),
    bitrixEvents: !!env("BITRIX_OUTBOUND_TOKEN"),
    meta: !!(env("META_ACCESS_TOKEN") && env("META_AD_ACCOUNT_ID")),
    metaLeads: !!(env("META_APP_SECRET") && env("META_VERIFY_TOKEN")),
    metaSocial: !!(env("META_ACCESS_TOKEN") && (env("META_PAGE_ID") || env("META_IG_USER_ID"))),
    linkedin: !!(env("LINKEDIN_ACCESS_TOKEN") && env("LINKEDIN_AD_ACCOUNT_ID")),
    voice: !!env("RETELL_API_KEY"),
    whatsapp: !!(env("GUPSHUP_API_KEY") && env("GUPSHUP_SOURCE_NUMBER")),
    whatsappAi: envBool("WHATSAPP_AI_ENABLED") && !!env("ANTHROPIC_API_KEY"),
    email: !!(env("RESEND_API_KEY") && env("ALERT_EMAILS")),
  };
}

/** Team for a campaign name, using SPAIN_CAMPAIGN_PATTERN. */
export function teamForCampaign(name: string | null | undefined): "properties" | "spain" {
  const re = new RegExp(env("SPAIN_CAMPAIGN_PATTERN") ?? "spain|espa|marbella|malaga|costa", "i");
  return name && re.test(name) ? "spain" : "properties";
}
