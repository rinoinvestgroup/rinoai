import { env, envList } from "../env";
import { notifyBitrixUser, bitrixConfigured } from "./bitrix";

/** Sends an alert by email (Resend) and as a Bitrix24 notification, whichever is configured. */
export async function sendAlert(subject: string, message: string) {
  const results: string[] = [];
  const key = env("RESEND_API_KEY");
  const to = envList("ALERT_EMAILS");
  if (key && to.length) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env("ALERT_FROM_EMAIL") ?? "TICK <onboarding@resend.dev>",
        to,
        subject: `TICK · ${subject}`,
        text: `${message}\n\nOpen TICK: ${env("APP_URL") ?? ""}`,
      }),
    });
    results.push(res.ok ? "email" : `email failed (${res.status})`);
  }
  if (bitrixConfigured()) {
    for (const id of envList("ALERT_BITRIX_USER_IDS")) {
      try { await notifyBitrixUser(Number(id), `TICK · ${subject}: ${message}`); results.push(`bitrix:${id}`); }
      catch (e) { results.push(`bitrix:${id} failed (${(e as Error).message})`); }
    }
  }
  return results;
}
