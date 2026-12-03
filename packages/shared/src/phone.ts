import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

/**
 * Normalize a phone number to E.164 (+12015636625).
 * Numbers without a leading + are parsed against `defaultCountry`.
 * Returns null when the number cannot be validated.
 */
export function normalizePhone(
  raw: string,
  defaultCountry: CountryCode = "US",
): string | null {
  const value = raw.trim();
  if (!value) return null;
  const parsed = parsePhoneNumberFromString(value, defaultCountry);
  return parsed && parsed.isValid() ? parsed.number : null;
}

export function isValidPhone(raw: string, defaultCountry: CountryCode = "US"): boolean {
  return normalizePhone(raw, defaultCountry) !== null;
}

/** Rough best-effort region for a stored E.164 number, e.g. "US". */
export function phoneRegion(e164: string): string | null {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? (parsed.country ?? null) : null;
}
