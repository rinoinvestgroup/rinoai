/** Formatting shared by server and browser code. */
export const fmt = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const aed = (v: number | null | undefined, digits = 0) => (v === null || v === undefined ? "—" : `AED ${fmt(v, digits)}`);
/** AED with M/K for large amounts, e.g. AED 36.4M */
export const aedShort = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Math.abs(v) >= 1e6 ? `AED ${(v / 1e6).toFixed(1)}M` : aed(v));
export const compact = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v);
export const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "—");
export const minutes = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : v < 60 ? `${Math.round(v)} min` : `${(v / 60).toFixed(1)} h`;
export const duration = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

export const CHANNEL_LABEL: Record<string, string> = {
  meta: "Meta ads", linkedin: "LinkedIn ads", ai_call: "AI receptionist", dm: "WhatsApp & DMs", web: "Website", other: "Other",
};
export const CHANNEL_COLOR: Record<string, string> = {
  meta: "var(--c-meta)", linkedin: "var(--c-linkedin)", ai_call: "var(--c-ai)", dm: "var(--c-dm)", web: "var(--c-web)", other: "var(--c-other)",
};
export const TEAM_LABEL: Record<string, string> = { properties: "Properties", spain: "Spain Business", unassigned: "Not assigned" };
export const PLATFORM_LABEL: Record<string, string> = {
  meta: "Meta", linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook", whatsapp: "WhatsApp",
};
export const OUTCOME_LABEL: Record<string, string> = {
  transferred: "Transferred", answered: "Answered, no transfer", voicemail: "Voicemail", missed: "Missed",
  properties: "To Properties", spain: "To Spain Business",
};
