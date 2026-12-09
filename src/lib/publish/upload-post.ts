// Upload-Post implementation of PublishProvider. API reference: docs/UPLOAD-POST.md (checked 2026-12-09).
import { env } from "@/lib/env";
import { PLATFORMS, type Platform } from "./rules";
import type { ConnectedAccount, ProviderStatus, PublishProvider } from "./types";

const API = "https://api.upload-post.com";
const key = () => env("UPLOAD_POST_API_KEY");
export const profileName = () => env("UPLOAD_POST_PROFILE") ?? "rino";

class UploadPostError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!key()) throw new UploadPostError(0, "UPLOAD_POST_API_KEY is not set");
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Apikey ${key()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok || json.success === false) {
    throw new UploadPostError(res.status, String(json.message ?? json.error ?? text.slice(0, 200) ?? res.statusText));
  }
  return json as T;
}

type ApiAccount = { display_name?: string | null; username?: string | null; handle?: string | null; social_images?: string | null; reauth_required?: boolean } | string | null;
type ApiProfile = { username: string; display_name?: string | null; social_accounts?: Record<string, ApiAccount> };

function toAccount(platform: Platform, a: ApiAccount | undefined): ConnectedAccount {
  if (!a) return { platform, connected: false, name: null, avatar: null, needsReconnect: false };
  if (typeof a === "string") return { platform, connected: a.length > 0, name: a || null, avatar: null, needsReconnect: false };
  return { platform, connected: true, name: a.display_name ?? a.handle ?? a.username ?? null, avatar: a.social_images ?? null, needsReconnect: !!a.reauth_required };
}

export const uploadPost: PublishProvider = {
  name: "Upload-Post",
  configured: () => !!key(),

  async status(): Promise<ProviderStatus> {
    try {
      const me = await call<{ email?: string; plan?: string; api_usage?: { used?: number; limit?: number; unlimited?: boolean } }>("GET", "/api/uploadposts/me");
      return { ok: true, plan: me.plan ?? null, email: me.email ?? null, usage: { used: me.api_usage?.used ?? null, limit: me.api_usage?.limit ?? null, unlimited: !!me.api_usage?.unlimited } };
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
  },

  async ensureProfile() {
    try {
      await call("POST", "/api/uploadposts/users", { username: profileName(), display_name: "Rino Invest Group" });
      return { created: true };
    } catch (e) {
      if (e instanceof UploadPostError && e.status === 409) return { created: false }; // already exists
      throw e;
    }
  },

  async accounts() {
    // The list endpoint documents reauth_required; the single-profile endpoint doesn't.
    const r = await call<{ profiles?: ApiProfile[] }>("GET", "/api/uploadposts/users");
    const p = (r.profiles ?? []).find((x) => x.username === profileName());
    return {
      profileExists: !!p,
      accounts: PLATFORMS.map((pl) => toAccount(pl, p?.social_accounts?.[pl] ?? undefined)),
    };
  },

  async connectUrl({ platforms, returnTo }) {
    const r = await call<{ access_url: string }>("POST", "/api/uploadposts/users/generate-jwt", {
      username: profileName(),
      redirect_url: returnTo,
      platforms: platforms ?? [...PLATFORMS],
      connect_title: "Connect Rino's social accounts",
      connect_description: "Sign in to each account TICK should publish to. Nothing is posted without approval in TICK.",
      show_calendar: false,
      preserve_settings: true, // otherwise settings not sent are cleared
    });
    return r.access_url;
  },

  async disconnect(platform) {
    await call("DELETE", "/api/uploadposts/users/social", { profile_username: profileName(), social_platform: platform });
  },

  async facebookPages() {
    // Current docs: pages[]{id, name, …}; older responses used page_id/page_name.
    const r = await call<{ pages?: { id?: string; name?: string; page_id?: string; page_name?: string }[] }>("GET", `/api/uploadposts/facebook/pages?profile=${encodeURIComponent(profileName())}`);
    return (r.pages ?? []).map((p) => ({ id: String(p.id ?? p.page_id ?? ""), name: String(p.name ?? p.page_name ?? "") })).filter((p) => p.id);
  },

  async linkedinPages() {
    const r = await call<{ pages?: { id: string; name: string }[] }>("GET", `/api/uploadposts/linkedin/pages?profile=${encodeURIComponent(profileName())}`);
    return (r.pages ?? []).map((p) => ({ id: p.id, name: p.name }));
  },
};
