import { db, schema } from "@/db";
import { env } from "../env";
import { bitrixConfigured, bitrixNotify } from "./bitrix";

/** Notifications go to Bitrix24 (owner's choice, 2026-12-09) through the existing inbound webhook. */
export const notifyConfigured = () => bitrixConfigured();

/**
 * Tells the team something ("week ready for approval", failures).
 * Always saved in `notifications` (the Dashboard shows unread ones if Bitrix24 isn't set up or sending failed);
 * sent as a Bitrix24 notification when BITRIX_WEBHOOK_URL is set (to ALERT_BITRIX_USER_IDS, else the webhook's user).
 * `emailed` in the table means "delivered outside TICK".
 */
export async function notify(subject: string, message: string, link?: string) {
  let sent = false;
  let result = "shown on the Dashboard (Bitrix24 not set up)";
  if (notifyConfigured()) {
    const app = (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
    try {
      const n = await bitrixNotify(`[b]TICK · ${subject}[/b]\n${message}\n${app}${link ?? "/"}`);
      sent = n > 0;
      result = sent ? `sent to ${n} Bitrix24 user${n === 1 ? "" : "s"}` : "no Bitrix24 user to notify";
    } catch (e) {
      result = `Bitrix24 failed (${(e as Error).message.slice(0, 200)})`;
    }
  }
  await db.insert(schema.notifications).values({ subject, message, link: link ?? null, emailed: sent });
  return result;
}
