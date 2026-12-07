/**
 * Data-source switch (docs/API.md, Part 2): every feature area reads its
 * client from here, so we can move ONE AREA AT A TIME from the in-browser
 * mocks to the real API.
 *
 * NEXT_PUBLIC_DATA=mock|api sets the default for all areas; a per-area env
 * overrides it, e.g. NEXT_PUBLIC_DATA_INBOX=api.
 */
export type FeatureArea =
  | "auth"
  | "inbox"
  | "compose"
  | "contacts"
  | "bulk"
  | "channels"
  | "settings"
  | "chat"
  | "admin";

export type DataMode = "mock" | "api";

const DEFAULT_DATA = (process.env.NEXT_PUBLIC_DATA ?? "mock") as DataMode;

export function dataModeFor(area: FeatureArea): DataMode {
  const override = process.env[`NEXT_PUBLIC_DATA_${area.toUpperCase()}`];
  if (override === "api" || override === "mock") return override;
  return DEFAULT_DATA;
}

/** Base URL of the NestJS API (same origin behind Caddy in production). */
export function apiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";
}
