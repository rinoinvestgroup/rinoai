// What each platform accepts, per format. Source: Upload-Post requirement pages (docs/UPLOAD-POST.md, 2026-12-08).
// Images are always re-encoded/resized by TICK before publishing, so image size/width problems are warnings, not errors.

export const PLATFORMS = ["instagram", "facebook", "linkedin", "youtube", "tiktok"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const FORMATS = ["post", "carousel", "story", "reel", "video"] as const;
export type Format = (typeof FORMATS)[number];

export const FORMAT_LABEL: Record<Format, string> = { post: "Post", carousel: "Carousel", story: "Story", reel: "Reel / Short", video: "Long video" };
export const PLATFORM_SHORT: Record<Platform, string> = { instagram: "IG", facebook: "FB", linkedin: "LI", youtube: "YT", tiktok: "TT" };

/** Which formats each platform can publish through Upload-Post. */
export const SUPPORT: Record<Platform, Format[]> = {
  instagram: ["post", "carousel", "story", "reel"],
  facebook: ["post", "carousel", "story", "reel", "video"],
  linkedin: ["post", "video"], // documents/PDF too; multi-image not documented by Upload-Post; no stories on LinkedIn
  youtube: ["reel", "video"], // a Short = ≤ 3 min, 9:16 or 1:1
  tiktok: ["carousel", "reel"], // photo carousel (≤ 35) or video
};
export const platformsFor = (f: Format) => PLATFORMS.filter((p) => SUPPORT[p].includes(f));

export type MediaInfo = { kind: string; mime: string; sizeBytes: number; width?: number | null; height?: number | null; durationSec?: number | null };
export type Fit = { level: "ok" | "warn" | "no"; notes: string[] };

const MB = 1024 * 1024;
const mb = (b: number) => `${(b / MB).toFixed(b < 10 * MB ? 1 : 0)} MB`;
const near = (a: number, b: number, tol = 0.03) => Math.abs(a - b) <= tol;

/** Checks one file against one platform + format. Returns what will happen in plain words. */
export function checkMedia(m: MediaInfo, platform: Platform, format: Format): Fit {
  const notes: string[] = [];
  let level: Fit["level"] = "ok";
  const no = (s: string) => { notes.push(s); level = "no"; };
  const warn = (s: string) => { notes.push(s); if (level === "ok") level = "warn"; };
  if (!SUPPORT[platform].includes(format)) return { level: "no", notes: [`${platform} can't publish a ${FORMAT_LABEL[format].toLowerCase()} by API`] };

  const ar = m.width && m.height ? m.width / m.height : null;
  const dur = m.durationSec ?? null;
  const isVideo = m.kind === "video";
  const isImage = m.kind === "image";

  if (m.kind === "document") {
    if (platform !== "linkedin") return { level: "no", notes: ["Documents can only be posted to LinkedIn"] };
    if (m.sizeBytes > 100 * MB) no(`LinkedIn documents max 100 MB (this is ${mb(m.sizeBytes)})`);
    return { level, notes };
  }

  // Formats that need a video, or an image.
  if ((format === "reel" || format === "video") && !isVideo) return { level: "no", notes: [`A ${FORMAT_LABEL[format].toLowerCase()} needs a video`] };
  if (format === "post" && isVideo && platform !== "linkedin" && platform !== "facebook") return { level: "no", notes: ["Use Reel for videos on this platform"] };

  if (isImage) {
    if (!/jpe?g|png|gif|webp/i.test(m.mime)) warn("Will be converted to JPEG");
    if (platform === "instagram") {
      if (m.sizeBytes > 8 * MB) warn(`Over 8 MB: will be compressed`);
      if (m.width && m.width > 1440) warn("Will be resized to 1440 px wide");
      if (format !== "story" && ar && (ar < 2 / 3 - 0.01 || ar > 1.91 + 0.01)) warn("Feed allows 2:3 to 1.91:1: will be cropped");
      if (format === "story" && ar && !near(ar, 9 / 16, 0.05)) warn("Not 9:16: will show with borders in stories");
    }
    if (platform === "facebook" && m.sizeBytes > 4 * MB) warn("Over 4 MB: will be compressed");
    if (platform === "linkedin" && m.width && m.height && m.width * m.height > 36_152_320) warn("Too many pixels: will be resized");
    if (platform === "tiktok") {
      if (!/jpe?g|webp/i.test(m.mime)) warn("Will be converted to JPEG");
      if (m.width && m.height && (Math.min(m.width, m.height) > 1080 || Math.max(m.width, m.height) > 1920)) warn("Will be resized to fit 1080 × 1920");
    }
  }

  if (isVideo) {
    if (dur != null && dur < 3) no("Videos must be at least 3 seconds");
    if (platform === "instagram") {
      if (!/mp4|quicktime|mov/i.test(m.mime)) no("Instagram needs MP4 or MOV");
      const max = format === "story" ? 100 * MB : 300 * MB;
      if (m.sizeBytes > max) no(`Instagram max ${mb(max)} for this format (this is ${mb(m.sizeBytes)})`);
      if (format === "reel" && dur != null && dur > 15 * 60) no("Instagram reels max 15 minutes");
      if ((format === "reel" || format === "story") && ar && !near(ar, 9 / 16, 0.05)) warn("Not 9:16: will show with borders");
    }
    if (platform === "facebook") {
      if (format === "reel") {
        if (dur != null && dur > 90) warn("Over 90 s: Facebook posts it as a normal video, not a reel");
        if (ar && !near(ar, 9 / 16, 0.05)) warn("Reels should be 9:16");
        if (m.width && m.height && (Math.min(m.width, m.height) < 540)) no("Facebook reels need at least 540 × 960");
      }
      if (format === "story" && dur != null && dur > 60) no("Facebook video stories max 60 seconds");
      if (format === "video" && dur != null && dur > 4 * 3600) no("Facebook videos max 4 hours");
    }
    if (platform === "linkedin") {
      if (m.sizeBytes > 500 * MB) no(`LinkedIn videos max 500 MB (this is ${mb(m.sizeBytes)})`);
      if (dur != null && dur > 30 * 60) no("LinkedIn videos max 30 minutes");
      if (ar && (ar < 1 / 2.4 || ar > 2.4)) no("LinkedIn needs an aspect ratio between 1:2.4 and 2.4:1");
    }
    if (platform === "youtube" && format === "reel") {
      if (dur != null && dur > 180) warn("Over 3 minutes: YouTube treats it as a normal video, not a Short");
      if (ar && ar > 1.01) warn("Landscape: YouTube treats it as a normal video, not a Short");
    }
    if (platform === "tiktok") {
      if (!/mp4|webm|quicktime|mov/i.test(m.mime)) no("TikTok needs MP4, WebM or MOV");
      if (m.sizeBytes > 3 * 1024 * MB) no("TikTok max 3 GB");
      if (dur != null && dur > 600) no("TikTok max 10 minutes (often 3 minutes for new accounts)");
      if (m.width && m.height && (Math.min(m.width, m.height) < 360 || Math.max(m.width, m.height) > 4096)) no("TikTok needs 360–4096 px per side");
    }
  }
  return { level, notes };
}

/** The main format to show a quick "fits?" badge for, per platform, for a given file. */
export function defaultFormat(m: MediaInfo, platform: Platform): Format {
  if (m.kind === "video") return SUPPORT[platform].includes("reel") ? "reel" : "video";
  return platform === "tiktok" ? "carousel" : platform === "youtube" ? "reel" : "post";
}
