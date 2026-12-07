"use client";

/**
 * The admin panel's data client, with the SAME switch as the team app
 * (docs/API.md): NEXT_PUBLIC_DATA=mock|api — the real client talks to the
 * NestJS API with the shared session cookie (same domain → same cookie).
 */
import { getApiClient, type ApiClient } from "@sms/mock";

export { getApiClient } from "@sms/mock";
export * from "@sms/mock";

import { HttpAdminClient } from "./http-client";

const MODE = (process.env.NEXT_PUBLIC_DATA ?? "mock") as "mock" | "api";

export function getAdminClient(): ApiClient {
  if (MODE !== "api") return getApiClient();
  return new HttpAdminClient() as unknown as ApiClient;
}
