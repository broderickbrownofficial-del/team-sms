// The one typed data client for every screen (see CLAUDE.md).
import { getApiClient } from "@sms/mock";

export { getApiClient } from "@sms/mock";
export * from "@sms/mock";

// Test hook: lets Playwright drive the mock API directly (this app is
// mock-only until Part 2; the hook carries no secrets).
if (typeof window !== "undefined") {
  (window as unknown as { __api?: unknown }).__api = getApiClient();
}
