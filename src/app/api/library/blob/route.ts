import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getSession } from "@/lib/auth";
import { MAX_UPLOAD_BYTES } from "@/lib/library";

export const dynamic = "force-dynamic";

/**
 * Online uploads: gives the signed-in browser a short-lived token to upload straight to Vercel Blob
 * (Vercel Functions only accept 4.5 MB request bodies). The browser then calls /api/library/register.
 * Docs: https://vercel.com/docs/vercel-blob/client-upload
 */
export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async () => {
        const s = await getSession();
        if (!s) throw new Error("Not signed in");
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "video/mp4", "video/quicktime", "video/webm", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav", "application/pdf"],
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
