// Server-side only (uses node:fs / sharp). No "server-only" import so scripts/ can use it too.
import { mkdir, writeFile, unlink, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { join, dirname, normalize } from "node:path";
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Where media lives. Platforms need media at a public URL, so production uses Vercel Blob (public access).
 * Until BLOB_READ_WRITE_TOKEN is set, files are saved under public/creatives/ (gitignored) and served by the dev server.
 * Docs: https://vercel.com/docs/vercel-blob
 */
export type Stored = { url: string; pathname: string; backend: "blob" | "local" };

export function storageBackend(): Stored["backend"] {
  return process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "local";
}

const base = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const LOCAL_ROOT = join(process.cwd(), "public");

/** Cleans a path and adds a random part so URLs can't be guessed. */
export function safeName(pathname: string) {
  const clean = pathname.replace(/^\/+/, "").replace(/[^a-zA-Z0-9/_.-]/g, "-").replace(/\.{2,}/g, ".");
  const dot = clean.lastIndexOf(".");
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  return `${stem}-${randomBytes(5).toString("hex")}${ext}`;
}

/** Saves a file and returns its public URL. */
export async function putFile(pathname: string, body: Buffer, contentType: string): Promise<Stored> {
  const named = safeName(pathname);
  if (storageBackend() === "blob") {
    const { put } = await import("@vercel/blob");
    const r = await put(`creatives/${named}`, body, { access: "public", contentType, addRandomSuffix: false });
    return { url: r.url, pathname: r.pathname, backend: "blob" };
  }
  const file = join(LOCAL_ROOT, "creatives", named);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, body);
  return { url: `${base()}/creatives/${named}`, pathname: `creatives/${named}`, backend: "local" };
}

/** Local only: streams a request body to disk (big videos never sit in memory). Returns the stored file and its size. */
export async function putLocalStream(pathname: string, body: ReadableStream<Uint8Array>, maxBytes: number): Promise<Stored & { size: number }> {
  const named = safeName(pathname);
  const file = join(LOCAL_ROOT, "creatives", named);
  await mkdir(dirname(file), { recursive: true });
  let size = 0;
  const counted = Readable.fromWeb(body as import("node:stream/web").ReadableStream<Uint8Array>);
  counted.on("data", (c: Buffer) => { size += c.length; if (size > maxBytes) counted.destroy(new Error("File is too large")); });
  try {
    await pipeline(counted, createWriteStream(file));
  } catch (e) {
    await unlink(file).catch(() => {});
    throw e;
  }
  size = (await stat(file)).size;
  return { url: `${base()}/creatives/${named}`, pathname: `creatives/${named}`, backend: "local", size };
}

/** Deletes a stored file (Blob URL or local creatives/ path). Missing files are ignored. */
export async function deleteFile(urlOrPath: string) {
  if (/^https:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(urlOrPath)) {
    const { del } = await import("@vercel/blob");
    await del(urlOrPath).catch(() => {});
    return;
  }
  const rel = urlOrPath.replace(/^https?:\/\/[^/]+\//, "").replace(/^\/+/, "");
  const file = normalize(join(LOCAL_ROOT, rel));
  if (!file.startsWith(join(LOCAL_ROOT, "creatives"))) return; // only ever delete inside public/creatives
  await unlink(file).catch(() => {});
}
