// Server-side only (uses sharp). No "server-only" import so scripts/ can use it too.
import sharp from "sharp";
import { join } from "node:path";
import { FONT_DIR } from "./fonts";

/**
 * Arabic text is drawn by sharp (libvips + Pango), not by Satori.
 * Tested 2026-11-30 with next 16.4.6: Satori joins Arabic letters but measures words before shaping, so it puts
 * wrong gaps between words, and many Arabic fonts crash it. Pango shapes Arabic (and mixed Arabic + "Q4 2027")
 * correctly. Cairo's built-in line height is very tall and libvips can only ADD line spacing, so we break lines
 * ourselves (Pango measures each candidate line) and stack one image per line at the line height we want.
 */
export type ArabicStyle = { size: number; weight?: 400 | 700; color: string; maxWidth: number; align?: "right" | "centre" | "left"; lineHeight?: number };
export type ArabicLine = { src: string; width: number; height: number };

const SCALE = 2; // render at 2x, shown at 1x: sharper edges
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function renderLine(text: string, st: ArabicStyle) {
  const bold = (st.weight ?? 400) >= 700;
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${st.color}" size="${Math.round(st.size * SCALE * 1024)}">${esc(text)}</span>`,
      font: bold ? "Cairo Bold" : "Cairo",
      fontfile: join(FONT_DIR, bold ? "Cairo-700.woff" : "Cairo-400.woff"),
      rgba: true,
      dpi: 72,
    },
  }).png().toBuffer({ resolveWithObject: true });
  return { data, width: info.width / SCALE, height: info.height / SCALE };
}

/** Greedy word wrap using Pango's own measurements, then one image per line. */
export async function arabicLines(text: string, st: ArabicStyle): Promise<{ lines: ArabicLine[]; lineHeight: number }> {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: { text: string; img: Awaited<ReturnType<typeof renderLine>> }[] = [];
  let cur: { text: string; img: Awaited<ReturnType<typeof renderLine>> } | null = null;
  for (const w of words) {
    const tryText: string = cur ? `${cur.text} ${w}` : w;
    const img = await renderLine(tryText, st);
    if (!cur || img.width <= st.maxWidth) cur = { text: tryText, img };
    else { lines.push(cur); cur = { text: w, img: await renderLine(w, st) }; }
  }
  if (cur) lines.push(cur);
  return {
    lineHeight: st.size * (st.lineHeight ?? 1.35),
    lines: lines.map(({ img }) => ({ src: `data:image/png;base64,${img.data.toString("base64")}`, width: Math.round(img.width), height: Math.round(img.height) })),
  };
}

export const hasArabic = (s: string) => /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/.test(s);
