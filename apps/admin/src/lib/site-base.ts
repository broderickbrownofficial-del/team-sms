/** The site root at runtime: everything before the /admin base ("" locally). SSR-safe. */
export function siteBase(): string {
  if (typeof window === "undefined") return "";
  const path = window.location.pathname;
  const i = path.indexOf("/admin");
  return i > 0 ? path.slice(0, i) : "";
}
