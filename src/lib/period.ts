/** Reads ?d= from the URL: 7, 14, 28 or 90 days (default 14). */
export async function getDays(searchParams: Promise<Record<string, string | string[] | undefined>>) {
  const d = Number((await searchParams).d);
  return [7, 14, 28, 90].includes(d) ? d : 14;
}

/** List of YYYY-MM-DD dates for the last n days (in the display time zone), oldest first. */
export function lastDays(n: number, tz: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  return Array.from({ length: n }, (_, i) => fmt.format(new Date(Date.now() - (n - 1 - i) * 864e5)));
}
