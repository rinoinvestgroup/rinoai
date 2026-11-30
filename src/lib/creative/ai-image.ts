// Optional AI images (rule 4): ONLY abstract backgrounds, textures, icons, maps or clearly illustrative scenes.
// Never a specific real property, never people presented as real, never text or logos. Off unless IMAGE_PROVIDER is set.

export type ImageProviderName = "openai" | "google" | "none";
export type AiImageKind = "background" | "texture" | "icon" | "map" | "illustration";
export type AiImage = { png: Buffer; prompt: string; provider: ImageProviderName };

/** Added to every prompt; it can't be removed by the caller. */
export const AI_IMAGE_GUARD = "no text, no letters, no logos, no watermarks, no specific real buildings or landmarks, no identifiable people";

export function imageProvider(): ImageProviderName {
  const p = (process.env.IMAGE_PROVIDER ?? "none").toLowerCase();
  if (p === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (p === "google" && process.env.GOOGLE_API_KEY) return "google";
  return "none";
}

export function guardedPrompt(kind: AiImageKind, brief: string) {
  return `${kind}: ${brief.trim()}. Style: calm, premium, navy and warm gold palette. ${AI_IMAGE_GUARD}.`;
}

/** Generates an image for a non-listing creative. The prompt is stored with the asset (content_assets.prompt). */
export async function generateImage(kind: AiImageKind, brief: string): Promise<AiImage> {
  const provider = imageProvider();
  const prompt = guardedPrompt(kind, brief);
  if (provider === "none") throw new Error("AI images are off. Set IMAGE_PROVIDER and its API key to turn them on.");
  // The provider calls are added when keys are supplied, after checking each provider's current API docs.
  throw new Error(`Image provider "${provider}" is not wired up yet. Prompt prepared: ${prompt}`);
}
