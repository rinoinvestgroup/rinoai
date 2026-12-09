// Library: the team's uploaded photos, videos and documents.
import sharp from "sharp";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { deleteFile } from "@/lib/storage";

export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024 * 1024; // 3 GB (TikTok's limit through Upload-Post is the highest we need)
export const ACCEPTED = /^(image\/(jpeg|png|webp|gif|heic|heif)|video\/(mp4|quicktime|webm)|audio\/(mpeg|mp4|x-m4a|aac|wav|x-wav)|application\/pdf)$/i;

// audio = royalty-free music for reels (Create → Reel → Music)
export const kindOf = (mime: string) => (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "document");

export type NewMedia = {
  url: string; pathname: string; filename: string; mime: string; sizeBytes: number;
  width?: number | null; height?: number | null; durationSec?: number | null; createdBy: number;
};

/** Saves a library row. Image sizes are measured on the server; video size/duration come from the browser. */
export async function addMedia(m: NewMedia, imageBytes?: Buffer) {
  let { width, height } = m;
  if (imageBytes) {
    const meta = await sharp(imageBytes).metadata().catch(() => null);
    if (meta?.width && meta?.height) {
      const rotated = (meta.orientation ?? 1) >= 5; // EXIF rotation swaps sides
      width = rotated ? meta.height : meta.width;
      height = rotated ? meta.width : meta.height;
    }
  }
  const [row] = await db.insert(schema.media).values({
    kind: kindOf(m.mime), source: "upload", url: m.url, pathname: m.pathname, filename: m.filename.slice(0, 200), mime: m.mime,
    sizeBytes: m.sizeBytes, width: width ?? null, height: height ?? null,
    durationSec: m.durationSec != null && Number.isFinite(m.durationSec) ? String(Math.round(m.durationSec * 100) / 100) : null,
    aspect: width && height ? String(Math.round((width / height) * 10000) / 10000) : null,
    createdBy: m.createdBy,
  }).returning();
  return row;
}

export async function listMedia(limit = 200) {
  return db.select().from(schema.media).orderBy(desc(schema.media.createdAt)).limit(limit);
}

export async function removeMedia(id: number) {
  const [row] = await db.delete(schema.media).where(eq(schema.media.id, id)).returning();
  if (row) await deleteFile(row.url);
  return row;
}

export const fmtBytes = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
export function fmtAspect(w?: number | null, h?: number | null) {
  if (!w || !h) return "";
  const r = w / h;
  const known: [number, string][] = [[9 / 16, "9:16"], [4 / 5, "4:5"], [1, "1:1"], [16 / 9, "16:9"], [1.91, "1.91:1"], [2 / 3, "2:3"], [3 / 4, "3:4"], [4 / 3, "4:3"]];
  const hit = known.find(([k]) => Math.abs(k - r) < 0.02);
  return hit ? hit[1] : `${r.toFixed(2)}:1`;
}
