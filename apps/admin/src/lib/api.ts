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
  // Production builds have NO mock — always the real API. The static GitHub
  // Pages preview keeps the mock (it has no API to talk to).
  const isPagesPreview = process.env.NEXT_PUBLIC_PREVIEW_PAGES === "1";
  if ((process.env.NODE_ENV === "production" && !isPagesPreview) || MODE === "api") {
    return new HttpAdminClient() as unknown as ApiClient;
  }
  return getApiClient();
}
