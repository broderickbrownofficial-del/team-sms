/**
 * Template variables: {{first_name}}, {{CUSTOMER_NAME}}, with an optional
 * fallback after a pipe: {{first_name|there}}. Free-text placeholders like
 * [Address] stay untouched and block sending until filled (see SPEC).
 */
export function resolveTemplate(
  body: string,
  vars: Record<string, string | null | undefined>,
): string {
  return body.replace(/\{\{([^}]+)\}\}/g, (_all, raw: string) => {
    const [name, fallback] = raw.split("|").map((s) => s.trim());
    const key = name.toLowerCase();
    const value = vars[key] ?? vars[name] ?? fallback;
    return value ? value : `{{${raw}}}`;
  });
}

/** Unfilled free-text placeholders, e.g. [Address]. */
export function hasPlaceholder(body: string): boolean {
  return /\[[^\]]+\]/.test(body);
}

export function placeholderMatches(body: string): string[] {
  return body.match(/\[[^\]]+\]/g) ?? [];
}
