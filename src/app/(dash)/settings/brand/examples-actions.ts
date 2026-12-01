"use server";
import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { putFile } from "@/lib/storage";

const PLATFORMS = ["instagram", "facebook", "linkedin"];
const MAX_EXAMPLES = 40;

async function saveImage(file: File | null) {
  if (!file || !file.size) return null;
  if (!file.type.startsWith("image/")) throw new Error("Please upload an image file.");
  if (file.size > 4 * 1024 * 1024) throw new Error("Images must be under 4 MB.");
  const jpg = await sharp(Buffer.from(await file.arrayBuffer())).rotate().resize({ width: 1440, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return (await putFile("examples/past-post.jpg", jpg, "image/jpeg")).url;
}

const urlOrNull = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return /^https?:\/\/\S+$/i.test(s) ? s : null;
};

/** Adds one past post (caption + optional image upload or image link). */
export async function addExampleAction(form: FormData) {
  const me = await requireRole("head", "marketing");
  const caption = String(form.get("caption") ?? "").trim();
  const platform = String(form.get("platform") ?? "");
  if (!caption || !PLATFORMS.includes(platform)) return;
  const count = (await db.select({ id: schema.contentExamples.id }).from(schema.contentExamples)).length;
  if (count >= MAX_EXAMPLES) return;
  const uploaded = await saveImage(form.get("image") as File | null);
  const postedOn = String(form.get("postedOn") ?? "");
  await db.insert(schema.contentExamples).values({
    platform, caption,
    imageUrl: uploaded ?? urlOrNull(form.get("imageUrl")),
    postUrl: urlOrNull(form.get("postUrl")),
    postedOn: /^\d{4}-\d{2}-\d{2}$/.test(postedOn) ? postedOn : null,
    notes: String(form.get("notes") ?? "").trim() || null,
    createdBy: me.uid,
  });
  revalidatePath("/settings/brand");
}

/** Pastes several captions at once, separated by a line with three dashes (---). */
export async function pasteExamplesAction(form: FormData) {
  const me = await requireRole("head", "marketing");
  const platform = String(form.get("platform") ?? "");
  if (!PLATFORMS.includes(platform)) return;
  const parts = String(form.get("captions") ?? "").split(/^\s*-{3,}\s*$/m).map((s) => s.trim()).filter(Boolean);
  const count = (await db.select({ id: schema.contentExamples.id }).from(schema.contentExamples)).length;
  const room = Math.max(0, MAX_EXAMPLES - count);
  if (!parts.length || !room) return;
  await db.insert(schema.contentExamples).values(parts.slice(0, room).map((caption) => ({ platform, caption, createdBy: me.uid })));
  revalidatePath("/settings/brand");
}

export async function deleteExampleAction(form: FormData) {
  await requireRole("head", "marketing");
  const id = Number(form.get("id"));
  if (Number.isInteger(id)) await db.delete(schema.contentExamples).where(eq(schema.contentExamples.id, id));
  revalidatePath("/settings/brand");
}
