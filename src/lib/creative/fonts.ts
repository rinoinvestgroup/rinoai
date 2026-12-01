// Server-side only (uses node:fs / sharp). No "server-only" import so scripts/ can use it too.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Kept in the repo (OFL fonts, see fonts/README.md). next.config.ts traces this folder into the server bundle.
export const FONT_DIR = join(process.cwd(), "src", "lib", "creative", "fonts");

type Font = { name: string; data: ArrayBuffer; weight: 400 | 600 | 700; style: "normal" };
let cache: Promise<Font[]> | null = null;

export function satoriFonts() {
  cache ??= Promise.all(
    ([["Inter", 400, "Inter-400"], ["Inter", 600, "Inter-600"], ["Inter", 700, "Inter-700"], ["Playfair", 700, "Playfair-700"], ["Cairo", 400, "Cairo-400"], ["Cairo", 700, "Cairo-700"]] as const)
      .map(async ([name, weight, file]) => {
        const b = await readFile(join(FONT_DIR, `${file}.woff`));
        return { name, weight, style: "normal" as const, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer };
      }),
  );
  return cache;
}
