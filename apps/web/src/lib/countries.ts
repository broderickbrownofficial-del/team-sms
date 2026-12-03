export const COUNTRIES = [
  { code: "US", dial: "+1", name: "United States" },
  { code: "CA", dial: "+1", name: "Canada" },
  { code: "GB", dial: "+44", name: "United Kingdom" },
  { code: "DE", dial: "+49", name: "Germany" },
  { code: "FR", dial: "+33", name: "France" },
  { code: "ES", dial: "+34", name: "Spain" },
  { code: "IT", dial: "+39", name: "Italy" },
  { code: "NL", dial: "+31", name: "Netherlands" },
  { code: "AE", dial: "+971", name: "United Arab Emirates" },
  { code: "PK", dial: "+92", name: "Pakistan" },
  { code: "IN", dial: "+91", name: "India" },
  { code: "AU", dial: "+61", name: "Australia" },
  { code: "BR", dial: "+55", name: "Brazil" },
  { code: "MX", dial: "+52", name: "Mexico" },
] as const;

/**
 * Build an E.164 number from the picker + national input.
 * Returns null when the result cannot be validated.
 */
export function buildE164(dial: string, national: string): string | null {
  const raw = national.trim();
  if (!raw) return null;
  if (raw.startsWith("+")) return raw; // user typed a full E.164 number
  return `${dial}${raw.replace(/\D/g, "")}`;
}
