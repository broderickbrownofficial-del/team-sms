import type { ApiClient } from "./types";
import { MockApiClient } from "../../mocks/mock-client";

let client: ApiClient | null = null;

/**
 * The single typed data client for every screen (see CLAUDE.md).
 * Today: mock backed by apps/web/mocks. Part 2: real API, same interface.
 */
export function getApiClient(): ApiClient {
  if (!client) client = new MockApiClient();
  return client;
}

export * from "./types";
