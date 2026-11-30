import { env } from "./env";

/** Accepts "Authorization: Bearer <CRON_SECRET>" (Vercel Cron) or "?key=<CRON_SECRET>" (webhook URLs). */
export function hasValidKey(req: Request): boolean {
  const secret = env("CRON_SECRET");
  if (!secret) return process.env.NODE_ENV !== "production"; // open locally until a secret is set
  const auth = req.headers.get("authorization");
  const key = new URL(req.url).searchParams.get("key");
  return auth === `Bearer ${secret}` || key === secret;
}
