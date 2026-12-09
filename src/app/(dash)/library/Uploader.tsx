"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";

type Row = { name: string; state: "reading" | "uploading" | "done" | "error"; note?: string; pct?: number };
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/x-wav,application/pdf";

/** Reads width/height (and duration for videos) in the browser, so platform checks work without server video tools. */
async function readMeta(file: File): Promise<{ w?: number; h?: number; d?: number }> {
  if (file.type.startsWith("image/")) {
    try { const bmp = await createImageBitmap(file); const r = { w: bmp.width, h: bmp.height }; bmp.close(); return r; } catch { return {}; }
  }
  if (file.type.startsWith("video/") || file.type.startsWith("audio/")) {
    return new Promise((resolve) => {
      const v = document.createElement(file.type.startsWith("audio/") ? "audio" : "video");
      const url = URL.createObjectURL(file);
      const done = (r: { w?: number; h?: number; d?: number }) => { URL.revokeObjectURL(url); resolve(r); };
      v.preload = "metadata";
      v.onloadedmetadata = () => done({ w: (v as HTMLVideoElement).videoWidth || undefined, h: (v as HTMLVideoElement).videoHeight || undefined, d: Number.isFinite(v.duration) ? v.duration : undefined });
      v.onerror = () => done({});
      v.src = url;
    });
  }
  return {};
}

export function Uploader({ mode }: { mode: "local" | "blob" }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function send(files: File[]) {
    const start = rows.length;
    setRows((r) => [...r, ...files.map((f) => ({ name: f.name, state: "reading" as const }))]);
    for (const [k, file] of files.entries()) {
      const i = start + k;
      try {
        const meta = await readMeta(file);
        set(i, { state: "uploading", pct: 0 });
        if (mode === "blob") {
          const b = await upload(`library/${file.name}`, file, {
            access: "public", handleUploadUrl: "/api/library/blob", multipart: file.size > 50 * 1024 * 1024,
            onUploadProgress: (p) => set(i, { pct: Math.round(p.percentage) }),
          });
          const r = await fetch("/api/library/register", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ url: b.url, pathname: b.pathname, filename: file.name, mime: file.type, sizeBytes: file.size, width: meta.w ?? null, height: meta.h ?? null, durationSec: meta.d ?? null }),
          });
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
        } else {
          const q = new URLSearchParams({ name: file.name, type: file.type });
          if (meta.w) q.set("w", String(meta.w));
          if (meta.h) q.set("h", String(meta.h));
          if (meta.d) q.set("d", String(meta.d));
          const r = await fetch(`/api/library/upload?${q}`, { method: "POST", body: file, headers: { "content-type": file.type || "application/octet-stream" } });
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
        }
        set(i, { state: "done", pct: 100 });
      } catch (e) {
        set(i, { state: "error", note: (e as Error).message });
      }
    }
    router.refresh();
  }

  const onFiles = (list: FileList | null) => { if (list?.length) void send(Array.from(list)); };

  return (
    <div>
      <div
        className={`tk-drop${over ? " over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files); }}
      >
        <p style={{ margin: "0 0 10px" }}>Drop photos, videos, music (MP3/M4A) or PDFs here</p>
        <div className="tk-inline-form" style={{ justifyContent: "center" }}>
          <button type="button" className="tk-btn small" onClick={() => pick.current?.click()}>Choose files</button>
          <button type="button" className="tk-btn ghost small" onClick={() => cam.current?.click()}>Use camera</button>
        </div>
        <input ref={pick} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
        <input ref={cam} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
        <p className="tk-note" style={{ marginBottom: 0 }}>JPEG, PNG, WebP, HEIC, GIF · MP4, MOV, WebM · PDF (LinkedIn) · up to 3 GB</p>
      </div>
      {rows.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: "10px 0 0", fontSize: 12 }}>
          {rows.map((r, i) => (
            <li key={i} style={{ display: "flex", gap: 8, padding: "3px 0", color: r.state === "error" ? "var(--bad)" : "var(--muted)" }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name}</span>
              <span>{r.state === "uploading" ? `${r.pct ?? 0}%` : r.state === "done" ? "Done" : r.state === "error" ? r.note : "Reading…"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
