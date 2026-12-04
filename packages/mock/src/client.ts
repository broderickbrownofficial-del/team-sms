import type { ApiClient } from "./types";
import { MockApiClient } from "./mock-client";

let client: ApiClient | null = null;

/** The one typed data client. Today: mock. Part 2: real API, same interface. */
export function getApiClient(): ApiClient {
  if (!client) client = new MockApiClient();
  return client;
}
