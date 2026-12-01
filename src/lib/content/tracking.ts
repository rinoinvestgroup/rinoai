// Tracking codes and links, so leads can be matched back to the post that brought them.
// Code format: TK-<yy><ISO week>-<nn>, e.g. TK-2650-03 = 2026, week 50, item 3.

export function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { year: t.getUTCFullYear(), week: Math.ceil(((+t - +yearStart) / 86400000 + 1) / 7) };
}

export function trackingCode(weekStart: Date, n: number) {
  const { year, week } = isoWeek(weekStart);
  return `TK-${String(year).slice(2)}${String(week).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
}

/** Adds UTM tags to a website link (keeps existing query parameters). */
export function utmLink(url: string, platform: string, code: string) {
  if (!url) return "";
  const u = new URL(/^https?:\/\//.test(url) ? url : `https://${url}`);
  u.searchParams.set("utm_source", platform);
  u.searchParams.set("utm_medium", "social");
  u.searchParams.set("utm_campaign", code);
  return u.toString();
}

/** WhatsApp click-to-chat link with the code in the prefilled message. Empty if no number is set in Brand. */
export function whatsappLink(number: string, code: string) {
  const digits = number.replace(/\D/g, "");
  if (digits.length < 8) return "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(`Hi Rino, I saw ${code}`)}`;
}
