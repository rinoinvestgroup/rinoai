import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { addMedia, ACCEPTED, MAX_UPLOAD_BYTES } from "@/lib/library";

export const dynamic = "force-dynamic";

const Body = z.object({
  url: z.string().url().refine((u) => /^https:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(u), "Not a Vercel Blob URL"),
  pathname: z.string(),
  filename: z.string().max(200),
  mime: z.string().regex(ACCEPTED),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  width: z.number().int().positive().nullish(),
  height: z.number().int().positive().nullish(),
  durationSec: z.number().positive().nullish(),
});

/** After a browser upload to Vercel Blob: records the file in the Library. */
export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Bad request" }, { status: 400 });
  const d = parsed.data;
  let imageBytes: Buffer | undefined;
  if (d.mime.startsWith("image/")) {
    const r = await fetch(d.url).catch(() => null);
    if (r?.ok) imageBytes = Buffer.from(await r.arrayBuffer());
  }
  const row = await addMedia({ ...d, createdBy: s.uid }, imageBytes);
  return NextResponse.json({ ok: true, id: row.id });
}
