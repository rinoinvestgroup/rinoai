// Canva Connect, as a "service" app (no Canva sign-in): client-credentials tokens, brand templates, autofill, export.
// Docs: https://www.canva.dev/docs/apps/rest-apis/authentication.md (service apps, launched 2026-11-06)
//       https://www.canva.dev/docs/apps/rest-apis/credit-rates.md (autofill = 10 credits per page, US$0.01 per credit)
// Canva is optional: TICK never requires it (the built-in renderer is the default).
import { db, schema } from "@/db";

const API = "https://api.canva.com/rest/v1";
export const AUTOFILL_CREDITS_PER_PAGE = 10;
export const CREDIT_USD = 0.01;

/** Scopes TICK uses. They must be ticked in the Developer Portal (your app → Scopes) or token requests for them fail. */
export const CANVA_SCOPES = [
  "service:brandtemplate:meta:read", "service:brandtemplate:content:read",
  "service:design:content:write", "service:design:content:read", "service:design:meta:read",
  "service:asset:write", "service:asset:read",
] as const;

export const canvaAppType = () => (process.env.CANVA_APP_TYPE ?? "service").trim().toLowerCase();
export const canvaConfigured = () => !!process.env.CANVA_CLIENT_ID?.trim() && !!process.env.CANVA_CLIENT_SECRET?.trim() && canvaAppType() === "service";

export class CanvaError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

/** Plain-language reason for a Canva error, with where to click. */
function explain(status: number, code: string, message: string) {
  if (status === 402 || code === "app_credit_quota_exceeded") return "No Canva API credits left. Buy an API pack: Developer Portal → your app → API credits (team owner or admin).";
  if (code === "missing_scope" || code === "invalid_scope") return `Canva scope not allowed: ${message}. Tick it in Developer Portal → your app → Scopes, then test again.`;
  if (status === 401 || code === "invalid_client") return "Canva rejected the client ID or secret. Check CANVA_CLIENT_ID and CANVA_CLIENT_SECRET in .env.local.";
  if (status === 429) return "Canva rate limit reached. Try again in a minute.";
  return `Canva ${status}${code ? ` ${code}` : ""}: ${message}`.slice(0, 400);
}

// One token per server process. Service tokens last 4 hours and have no refresh token: ask again when expired.
let cached: { token: string; until: number; scope: string } | null = null;

export async function canvaToken(force = false): Promise<{ token: string; scope: string }> {
  if (!canvaConfigured()) throw new CanvaError(0, "not_configured", "Canva isn't set up (CANVA_CLIENT_ID / CANVA_CLIENT_SECRET, CANVA_APP_TYPE=service).");
  if (!force && cached && cached.until > Date.now() + 60_000) return cached;
  const basic = Buffer.from(`${process.env.CANVA_CLIENT_ID!.trim()}:${process.env.CANVA_CLIENT_SECRET!.trim()}`).toString("base64");
  const body = new URLSearchParams({ grant_type: "client_credentials", scope: CANVA_SCOPES.join(" ") });
  const r = await fetch(`${API}/oauth/token`, {
    method: "POST", headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body, signal: AbortSignal.timeout(20_000),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };
  if (!r.ok || !j.access_token) {
    const code = j.error ?? "";
    throw new CanvaError(r.status, code, explain(r.status, code, j.error_description ?? "token request failed"));
  }
  cached = { token: j.access_token, until: Date.now() + (j.expires_in ?? 14_400) * 1000, scope: j.scope ?? CANVA_SCOPES.join(" ") };
  return cached;
}

async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}, retried = false): Promise<T> {
  const { token } = await canvaToken();
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, ...(init.headers as Record<string, string>) };
  let body = init.body;
  if (init.json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(init.json); }
  const r = await fetch(`${API}${path}`, { ...init, headers, body, signal: AbortSignal.timeout(60_000) });
  if (r.status === 401 && !retried) { cached = null; return api<T>(path, init, true); } // token expired early
  const j = (await r.json().catch(() => ({}))) as T & { code?: string; message?: string };
  if (!r.ok) throw new CanvaError(r.status, j.code ?? "", explain(r.status, j.code ?? "", j.message ?? r.statusText));
  return j;
}

/** Polls a Canva job with exponential backoff (Canva's advice) until success/failed. */
async function poll<J extends { status: string; error?: { code?: string; message?: string } }>(get: () => Promise<J>, maxMs = 180_000): Promise<J> {
  const t0 = Date.now();
  let wait = 800;
  for (;;) {
    const job = await get();
    if (job.status === "success") return job;
    if (job.status === "failed") throw new CanvaError(0, job.error?.code ?? "job_failed", explain(0, job.error?.code ?? "", job.error?.message ?? "job failed"));
    if (Date.now() - t0 > maxMs) throw new CanvaError(0, "timeout", "Canva took too long. Try again.");
    await new Promise((res) => setTimeout(res, wait));
    wait = Math.min(wait * 1.6, 6_000);
  }
}

export type BrandTemplate = { id: string; title: string; thumbnail?: { url: string; width: number; height: number }; view_url?: string; updated_at?: number };
export type DatasetField = { type: "text" | "image" | "chart" | "sheet" | string };

export async function listBrandTemplates(): Promise<BrandTemplate[]> {
  const out: BrandTemplate[] = [];
  let continuation: string | undefined;
  for (let i = 0; i < 5; i++) {
    const q = new URLSearchParams({ limit: "100", ...(continuation ? { continuation } : {}) });
    const j = await api<{ items: BrandTemplate[]; continuation?: string }>(`/brand-templates?${q}`);
    out.push(...j.items);
    if (!j.continuation) break;
    continuation = j.continuation;
  }
  return out;
}

export async function templateDataset(id: string): Promise<Record<string, DatasetField>> {
  const j = await api<{ dataset?: Record<string, DatasetField> }>(`/brand-templates/${encodeURIComponent(id)}/dataset`);
  return j.dataset ?? {};
}

/** Uploads an image to Canva and returns its asset id. Public http(s) URLs are fetched by Canva; local files are sent as bytes. */
export async function uploadImage(url: string, name: string): Promise<string> {
  const isPublic = /^https:\/\//.test(url) && !/\/\/(localhost|127\.0\.0\.1)/.test(url);
  type UpJob = { id: string; status: string; asset?: { id: string }; error?: { code?: string; message?: string } };
  if (isPublic) {
    const j = await api<{ job: UpJob }>("/url-asset-uploads", { method: "POST", json: { name: name.slice(0, 50), url } });
    const done = await poll(async () => (await api<{ job: UpJob }>(`/url-asset-uploads/${j.job.id}`)).job);
    return done.asset!.id;
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Couldn't read the photo (${res.status}).`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const j = await api<{ job: UpJob }>("/asset-uploads", {
    method: "POST", body: bytes,
    headers: { "Content-Type": "application/octet-stream", "Asset-Upload-Metadata": JSON.stringify({ name_base64: Buffer.from(name.slice(0, 50)).toString("base64") }) },
  });
  const done = await poll(async () => (await api<{ job: UpJob }>(`/asset-uploads/${j.job.id}`)).job);
  return done.asset!.id;
}

export type AutofillValue = { type: "text"; text: string } | { type: "image"; asset_id: string };
type Design = { id: string; title?: string; url?: string; urls?: { edit_url?: string; view_url?: string }; page_count?: number };

/** Fills a brand template (10 credits per page). Returns the new design. */
export async function autofill(templateId: string, title: string, data: Record<string, AutofillValue>, itemId?: number): Promise<Design> {
  type Job = { id: string; status: string; result?: { design: Design }; error?: { code?: string; message?: string } };
  const t0 = Date.now();
  try {
    const j = await api<{ job: Job }>("/autofills", { method: "POST", json: { brand_template_id: templateId, title: title.slice(0, 255), data } });
    const done = await poll(async () => (await api<{ job: Job }>(`/autofills/${j.job.id}`)).job);
    const d = done.result!.design;
    const pages = d.page_count ?? 1;
    await logJob({ kind: "autofill", templateId, designId: d.id, designUrl: d.urls?.edit_url ?? d.url ?? null, itemId, pages, credits: pages * AUTOFILL_CREDITS_PER_PAGE, ok: true, ms: Date.now() - t0 });
    return d;
  } catch (e) {
    await logJob({ kind: "autofill", templateId, itemId, ok: false, ms: Date.now() - t0, error: (e as Error).message.slice(0, 500) });
    throw e;
  }
}

/** Exports a design as PNG (free). Returns one download URL per page (valid 24 h). */
export async function exportPng(designId: string, width?: number): Promise<string[]> {
  type Job = { id: string; status: string; urls?: string[]; error?: { code?: string; message?: string } };
  const j = await api<{ job: Job }>("/exports", { method: "POST", json: { design_id: designId, format: { type: "png", ...(width ? { width } : {}) } } });
  const done = await poll(async () => (await api<{ job: Job }>(`/exports/${j.job.id}`)).job);
  return done.urls ?? [];
}

async function logJob(v: Omit<typeof schema.canvaJobs.$inferInsert, "id" | "at">) {
  try { await db.insert(schema.canvaJobs).values(v); } catch { /* logging must never break a render */ }
}
