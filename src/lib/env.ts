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

/** Which services have their keys filled in (Settings shows this; never the values). */
export function serviceStatus() {
  return {
    ai: !!(env("OPENROUTER_API_KEY") || env("ANTHROPIC_API_KEY") || env("GEMINI_API_KEY")),
    email: !!(env("RESEND_API_KEY") && env("ALERT_EMAILS")),
    publishing: !!env("UPLOAD_POST_API_KEY"),
    listings: !!env("RINO_BE_API_URL"),
    blob: !!env("BLOB_READ_WRITE_TOKEN"),
  };
}
