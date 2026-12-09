// Bitrix24, used only to notify the team (owner's choice, 2026-12-09). Inbound webhook in BITRIX_WEBHOOK_URL.
// Docs: https://apidocs.bitrix24.com/api-reference/notifications/im-notify-personal-add.html
// Never log or show the webhook URL (it is a secret). Read-only apart from sending notifications.
import { env, envList } from "../env";

type B24Response<T> = { result: T; error?: string; error_description?: string };

export const bitrixConfigured = () => !!env("BITRIX_WEBHOOK_URL");

export async function b24<T = unknown>(method: string, params: Record<string, unknown> = {}, attempt = 0): Promise<T> {
  const base = env("BITRIX_WEBHOOK_URL");
  if (!base) throw new Error("BITRIX_WEBHOOK_URL is not set");
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/?$/, "/")}${method}.json`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params),
      cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new Error(`Bitrix24 ${method}: network error (${(e as Error).name})`); // no URL in the message
  }
  const json = (await res.json().catch(() => ({}))) as B24Response<T>;
  if (json.error === "QUERY_LIMIT_EXCEEDED" && attempt < 3) { // ~2 requests/second
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    return b24<T>(method, params, attempt + 1);
  }
  if (json.error || !res.ok) throw new Error(`Bitrix24 ${method}: ${json.error_description || json.error || res.status}`);
  return json.result;
}

/** Who gets TICK notifications: ALERT_BITRIX_USER_IDS (comma-separated), else the webhook's own user. */
export async function notifyRecipients(): Promise<number[]> {
  const ids = envList("ALERT_BITRIX_USER_IDS").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length) return ids;
  const me = await b24<{ ID: string }>("user.current");
  return me?.ID ? [Number(me.ID)] : [];
}

/** Sends a personal notification (bell in Bitrix24) to each recipient. Returns how many were sent. */
export async function bitrixNotify(message: string): Promise<number> {
  const users = await notifyRecipients();
  let sent = 0;
  for (const u of users) {
    await b24("im.notify.personal.add", { USER_ID: u, MESSAGE: message.slice(0, 4000), TAG: "TICK" });
    sent++;
  }
  return sent;
}
