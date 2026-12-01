// Server-side only (uses node:fs / sharp). No "server-only" import so scripts/ can use it too.
import { mkdir, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { randomBytes } from "node:crypto";

/**
 * Where rendered creatives live. Instagram needs media at a public URL, so production uses Vercel Blob (public access).
 * Until BLOB_READ_WRITE_TOKEN is set, files are saved under public/creatives/ (gitignored) and served by the dev server.
 * Docs: https://vercel.com/docs/vercel-blob
 */
export type Stored = { url: string; pathname: string; backend: "blob" | "local" };

export function storageBackend(): Stored["backend"] {
  return process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "local";
}

/** Saves a file and returns its public URL. A random part is added to the name so URLs can't be guessed. */
export async function putFile(pathname: string, body: Buffer, contentType: string): Promise<Stored> {
  const clean = pathname.replace(/^\/+/, "").replace(/[^a-zA-Z0-9/_.-]/g, "-");
  const dot = clean.lastIndexOf(".");
  const named = `${clean.slice(0, dot)}-${randomBytes(5).toString("hex")}${clean.slice(dot)}`;

  if (storageBackend() === "blob") {
    const { put } = await import("@vercel/blob");
    const r = await put(`creatives/${named}`, body, { access: "public", contentType, addRandomSuffix: false });
    return { url: r.url, pathname: r.pathname, backend: "blob" };
  }

  const file = join(process.cwd(), "public", "creatives", named);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, body);
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return { url: `${base}/creatives/${named}`, pathname: `creatives/${named}`, backend: "local" };
}
