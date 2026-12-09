import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getSession } from "@/lib/auth";
import { putLocalStream, storageBackend } from "@/lib/storage";
import { addMedia, ACCEPTED, MAX_UPLOAD_BYTES } from "@/lib/library";

export const dynamic = "force-dynamic";

/**
 * Local uploads (no Vercel Blob yet): the raw file is the request body, details are in the query string.
 * This route is excluded from proxy.ts on purpose: the proxy buffers request bodies and silently cuts them at 10 MB.
 * Online, the browser uploads straight to Vercel Blob instead (/api/library/blob + /api/library/register).
 */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (storageBackend() !== "local") return NextResponse.json({ error: "Use the Blob upload" }, { status: 400 });
  const q = new URL(req.url).searchParams;
  const filename = (q.get("name") ?? "upload").slice(0, 200);
  const mime = (q.get("type") ?? req.headers.get("content-type") ?? "").toLowerCase();
  if (!ACCEPTED.test(mime)) return NextResponse.json({ error: `File type ${mime || "unknown"} isn't supported. Use JPEG, PNG, WebP, GIF, HEIC, MP4, MOV, WebM, MP3, M4A, WAV or PDF.` }, { status: 415 });
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "File is larger than 3 GB" }, { status: 413 });
  if (!req.body) return NextResponse.json({ error: "Empty upload" }, { status: 400 });

  try {
    const stored = await putLocalStream(`library/${filename}`, req.body, MAX_UPLOAD_BYTES);
    const num = (k: string) => { const v = Number(q.get(k)); return q.get(k) && Number.isFinite(v) && v > 0 ? v : null; };
    const imageBytes = mime.startsWith("image/") ? await readFile(join(process.cwd(), "public", stored.pathname)) : undefined;
    const row = await addMedia({ url: stored.url, pathname: stored.pathname, filename, mime, sizeBytes: stored.size, width: num("w"), height: num("h"), durationSec: num("d"), createdBy: s.uid }, imageBytes);
    return NextResponse.json({ ok: true, id: row.id });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
