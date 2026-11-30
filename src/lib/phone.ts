import { parsePhoneNumberFromString } from "libphonenumber-js";

/** Normalises a phone number to +E.164 (UAE by default) so the same caller matches across channels. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = String(raw).replace(/[^\d+]/g, "");
  if (!cleaned) return null;
  const p = parsePhoneNumberFromString(cleaned.startsWith("+") || cleaned.startsWith("00") ? cleaned.replace(/^00/, "+") : cleaned, "AE");
  return p?.isValid() ? p.number : cleaned.startsWith("+") ? cleaned : `+${cleaned}`;
}
