// FFmpeg helpers for reels: slideshow from frames, trim, cover frame, probe. Server-side only.
// Binary: FFMPEG_BIN (a path) if set, else the ffmpeg-static package (when installed). Renders run in the OS temp
// folder (/tmp on Vercel, 500 MB) and the results are stored with putFile, never returned in a response.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export class FfmpegMissing extends Error {
  constructor() { super("Video tools (FFmpeg) aren't installed yet, so reels can't be made. Uploaded videos still work."); }
}

let cached: string | null | undefined;
export function ffmpegPath(): string | null {
  if (cached !== undefined) return cached;
  const fromEnv = process.env.FFMPEG_BIN;
  if (fromEnv && existsSync(fromEnv)) return (cached = fromEnv);
  try {
    // Resolved at runtime (not bundled), so the app builds whether or not the package is installed.
    const req = createRequire(join(process.cwd(), "package.json"));
    const p = req("ffmpeg-static") as string | null;
    if (p && existsSync(p)) return (cached = p);
  } catch { /* not installed */ }
  return (cached = null);
}
export const ffmpegAvailable = () => !!ffmpegPath();

/** Runs ffmpeg; resolves with stderr (where ffmpeg prints its info). Kills it after `timeoutMs`. */
export function run(args: string[], timeoutMs = 240_000): Promise<string> {
  const bin = ffmpegPath();
  if (!bin) return Promise.reject(new FfmpegMissing());
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ["-hide_banner", "-nostdin", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d: Buffer) => { err += d.toString(); if (err.length > 200_000) err = err.slice(-100_000); });
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("Video render took too long and was stopped.")); }, timeoutMs);
    p.on("error", (e) => { clearTimeout(t); reject(e); });
    p.on("close", (code) => {
      clearTimeout(t);
      if (code === 0) resolve(err);
      else reject(new Error(`FFmpeg failed: ${err.trim().split(/\r?\n/).slice(-3).join(" | ").slice(0, 400)}`));
    });
  });
}

/** A private temp folder, removed afterwards. */
export async function withTemp<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "tick-reel-"));
  try { return await fn(dir); } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

export type VideoInfo = { durationSec: number | null; width: number | null; height: number | null; fps: number | null; hasAudio: boolean };

/** Reads duration, size, frame rate and audio from ffmpeg's own output (ffmpeg-static has no ffprobe). */
export async function probe(file: string): Promise<VideoInfo> {
  const out = await run(["-i", file, "-f", "null", "-t", "0", "-"]).catch((e: Error) => e.message);
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(out);
  const v = /Stream #[^\n]*Video:[^\n]*?\b(\d{2,5})x(\d{2,5})\b[^\n]*?(?:(\d+(?:\.\d+)?) fps)?/.exec(out);
  // Phone videos are often stored sideways with a rotation tag; report what viewers see.
  const rot = /rotation of (-?\d+(?:\.\d+)?) degrees|rotate\s*:\s*(-?\d+)/.exec(out);
  const angle = rot ? Math.abs(Number(rot[1] ?? rot[2])) % 180 : 0;
  let width = v ? Number(v[1]) : null, height = v ? Number(v[2]) : null;
  if (angle === 90 && width && height) [width, height] = [height, width];
  return {
    durationSec: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : null,
    width, height, fps: v?.[3] ? Number(v[3]) : null,
    hasAudio: /Stream #[^\n]*Audio:/.test(out),
  };
}

const X264 = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-r", "30", "-movflags", "+faststart"];
const AAC = ["-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2"];

export type ReelSegment = {
  /** Background image (JPEG/PNG file path). Moves slowly (zoom) unless `still`. */
  bg: string;
  /** Transparent PNG drawn on top (text, logo, permit). Fades in. */
  overlay?: string;
  seconds: number;
  still?: boolean;
};

/**
 * Builds a 1080×1920 MP4: each segment = slow zoom on its background + its overlay fading in; segments cross-fade.
 * Music (optional) is looped/cut to length and faded out; otherwise a silent track is added (some apps expect audio).
 */
export async function slideshow(dir: string, segs: ReelSegment[], opts: { music?: string; out: string; fade?: number }) {
  const W = 1080, H = 1920, FPS = 30, X = opts.fade ?? 0.5;
  const args: string[] = [];
  const f: string[] = [];
  let i = 0;
  for (const s of segs) {
    const frames = Math.round(s.seconds * FPS);
    args.push("-loop", "1", "-framerate", String(FPS), "-t", s.seconds.toFixed(3), "-i", s.bg);
    const zoom = s.still ? "1" : `1+0.07*on/${frames}`;
    // Upscale first so the zoom moves smoothly (zoompan rounds to whole pixels).
    f.push(`[${i}:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${FPS},trim=duration=${s.seconds.toFixed(3)},setpts=PTS-STARTPTS[b${i}]`);
    i++;
    if (s.overlay) {
      args.push("-loop", "1", "-framerate", String(FPS), "-t", s.seconds.toFixed(3), "-i", s.overlay);
      f.push(`[${i}:v]format=rgba,fade=t=in:st=0.2:d=0.5:alpha=1[o${i}]`);
      f.push(`[b${i - 1}][o${i}]overlay=0:0:format=auto,setsar=1,format=yuv420p[s${i - 1}]`);
      i++;
    } else {
      f.push(`[b${i - 1}]setsar=1,format=yuv420p[s${i - 1}]`);
    }
  }
  // The stream label of each segment is the index of its background input.
  const labels: string[] = [];
  { let k = 0; for (const s of segs) { labels.push(`s${k}`); k += s.overlay ? 2 : 1; } }
  let prev = labels[0], t = segs[0].seconds;
  for (let k = 1; k < segs.length; k++) {
    const out = k === segs.length - 1 ? "v" : `x${k}`;
    f.push(`[${prev}][${labels[k]}]xfade=transition=fade:duration=${X}:offset=${(t - X).toFixed(3)}[${out}]`);
    prev = out;
    t += segs[k].seconds - X;
  }
  if (segs.length === 1) f.push(`[${labels[0]}]null[v]`);
  const total = t;
  if (opts.music) {
    args.push("-stream_loop", "-1", "-i", opts.music);
    f.push(`[${i}:a]atrim=duration=${total.toFixed(3)},afade=t=in:d=0.5,afade=t=out:st=${Math.max(0, total - 1.5).toFixed(3)}:d=1.5,volume=0.8[a]`);
  } else {
    args.push("-f", "lavfi", "-t", total.toFixed(3), "-i", "anullsrc=r=44100:cl=stereo");
    f.push(`[${i}:a]anull[a]`);
  }
  const graph = join(dir, "graph.txt");
  await writeFile(graph, f.join(";\n"));
  await run(["-y", ...args, "-filter_complex_script", graph, "-map", "[v]", "-map", "[a]", ...X264, ...AAC, "-t", total.toFixed(3), opts.out]);
  return { durationSec: total };
}

/** Cuts a video to [start, end] seconds (re-encoded, so the cut is frame-accurate) and makes it a web-friendly MP4. */
export async function trim(input: string, out: string, start: number, end: number | null) {
  const info = await probe(input);
  const args = ["-y", "-ss", start.toFixed(3), ...(end != null ? ["-t", Math.max(0.1, end - start).toFixed(3)] : []), "-i", input];
  if (info.hasAudio) args.push("-map", "0:v:0", "-map", "0:a:0", ...X264, ...AAC);
  else args.push("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-map", "0:v:0", "-map", "1:a:0", "-shortest", ...X264, ...AAC);
  await run([...args, out]);
}

/** One frame as JPEG (the cover). */
export async function frameAt(input: string, seconds: number, out: string) {
  await run(["-y", "-ss", Math.max(0, seconds).toFixed(3), "-i", input, "-frames:v", "1", "-q:v", "3", out]);
  return readFile(out);
}
