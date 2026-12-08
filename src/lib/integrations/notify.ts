import { env, envList } from "../env";

/**
 * Sends a notification email with Resend (owner's choice, scope reset Step 0).
 * Needs RESEND_API_KEY and ALERT_EMAILS. Before a sending domain is verified in Resend, keep
 * ALERT_FROM_EMAIL empty: onboarding@resend.dev can only send to the Resend account's own email.
 */
export async function sendAlert(subject: string, message: string, link?: string) {
  const key = env("RESEND_API_KEY");
  const to = envList("ALERT_EMAILS");
  if (!key || !to.length) return ["email not configured (RESEND_API_KEY, ALERT_EMAILS)"];
  const app = (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("ALERT_FROM_EMAIL") ?? "TICK <onboarding@resend.dev>",
      to,
      subject: `TICK · ${subject}`,
      text: `${message}\n\nOpen TICK: ${app}${link ?? "/"}`,
    }),
  });
  return [res.ok ? "email sent" : `email failed (${res.status}: ${(await res.text()).slice(0, 200)})`];
}
