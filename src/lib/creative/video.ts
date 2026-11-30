// Optional reels / video (Creatomate or Shotstack, optional ElevenLabs voice-over). Off until keys are added.
// Until then a reel is planned as "photo slideshow — produce manually", using the shot list written in step 8.4.

export type VideoProviderName = "creatomate" | "shotstack" | "none";

export function videoProvider(): VideoProviderName {
  if (process.env.CREATOMATE_API_KEY) return "creatomate";
  if (process.env.SHOTSTACK_API_KEY) return "shotstack";
  return "none";
}

export const MANUAL_REEL_NOTE = "Photo slideshow: produce manually from the shot list.";

export type ReelRequest = { photos: string[]; onScreenText: string[]; durationSec: number; voiceOver?: string };

export async function renderReel(req: ReelRequest): Promise<{ url: string } | { manual: true; note: string }> {
  if (videoProvider() === "none") return { manual: true, note: MANUAL_REEL_NOTE };
  // Provider adapter is added when the key is supplied, after checking its current API docs.
  throw new Error(`Video provider "${videoProvider()}" is not wired up yet (${req.photos.length} photos).`);
}
