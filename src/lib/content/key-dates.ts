// Key dates (content/key-dates.json): holidays and events the planner and Ideas use. Editable file.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type KeyDate = { date: string; name: string; markets: string[]; approx?: boolean; greeting?: string };

export async function keyDates(): Promise<KeyDate[]> {
  try {
    const json = JSON.parse(await readFile(join(process.cwd(), "content", "key-dates.json"), "utf8")) as { dates?: KeyDate[] };
    return json.dates ?? [];
  } catch { return []; }
}
