import { db, schema } from "@/db";
import { env, envList } from "../env";

export const emailConfigured = () => !!(env("RESEND_API_KEY") && envList("ALERT_EMAILS").length);

/**
 * Tells the team something (owner's choice, scope reset Step 0: Resend email).
 * Always saved in `notifications`, so the Dashboard shows it; emailed too when RESEND_API_KEY and ALERT_EMAILS are set.
 * Before a sending domain is verified in Resend, keep ALERT_FROM_EMAIL empty: onboarding@resend.dev can only
 * send to the Resend account's own email.
 */
export async function notify(subject: string, message: string, link?: string) {
  let emailed = false;
  let result = "shown on the Dashboard (email not set up)";
  if (emailConfigured()) {
    const app = (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: env("ALERT_FROM_EMAIL") ?? "TICK <onboarding@resend.dev>",
          to: envList("ALERT_EMAILS"),
          subject: `TICK · ${subject}`,
          text: `${message}\n\nOpen TICK: ${app}${link ?? "/"}`,
        }),
        signal: AbortSignal.timeout(15000),
      });
      emailed = res.ok;
      result = res.ok ? "email sent" : `email failed (${res.status}: ${(await res.text()).slice(0, 200)})`;
    } catch (e) {
      result = `email failed (${(e as Error).message})`;
    }
  }
  await db.insert(schema.notifications).values({ subject, message, link: link ?? null, emailed });
  return result;
}
