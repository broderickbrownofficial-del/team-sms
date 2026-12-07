// The one typed data client for every screen (see CLAUDE.md).
import type { ApiClient } from "@sms/mock";
import { getApiClient } from "@sms/mock";
import { HttpApiClient } from "./http-client";
import { dataModeFor, type FeatureArea } from "./config";

export { getApiClient } from "@sms/mock";
export * from "@sms/mock";

// Test hook: lets Playwright drive the mock API directly (this app is
// mock-only until Part 2; the hook carries no secrets).
if (typeof window !== "undefined") {
  (window as unknown as { __api?: unknown }).__api = getApiClient();
}

/** Methods served by the REAL API, per feature area. Everything else in an
 *  area still reads the mock until its endpoints ship. */
const WIRED: Partial<Record<FeatureArea, ReadonlyArray<keyof ApiClient>>> = {
  auth: [
    "signIn",
    "signInWithGoogle",
    "verifySignInCode",
    "signOut",
    "getMe",
    "getInviteByToken",
    "acceptInvite",
  ],
  inbox: [
    "listConversations",
    "getConversation",
    "markConversationRead",
    "sendMessage",
    "updateConversationStatus",
    "assignConversation",
    "retryMessage",
    "addNote",
    "addFollowUp",
    "listTeam",
    "listContacts",
    "listTemplates",
    "onIncoming",
  ],
  compose: ["composeSend", "listSent", "listScheduled", "cancelScheduled", "listTemplates", "listContacts", "onIncoming"],
  bulk: [
    "previewBulkJob",
    "createBulkJob",
    "listBulkJobs",
    "getBulkJob",
    "pauseBulkJob",
    "resumeBulkJob",
    "cancelBulkJob",
    "sendBulkTest",
    "listLists",
    "listSegments",
    "listTemplates",
    "onIncoming",
  ],
  channels: [
    "listChannels",
    "getChannel",
    "listAvailableNumbers",
    "connectChannel",
    "updateChannelDetails",
    "updateChannelAuth",
    "setCallForwarding",
    "setAlphanumericSender",
    "deleteChannel",
  ],
  settings: [
    "listTeam",
    "listInvites",
    "inviteMember",
    "resendInvite",
    "cancelInvite",
    "changeMemberRole",
    "setMemberDisabled",
    "resetMemberPassword",
    "signOutMemberEverywhere",
  ],
};

/**
 * The data switch: NEXT_PUBLIC_DATA=mock|api (default per area), with
 * NEXT_PUBLIC_DATA_<AREA> overrides. PRODUCTION BUILDS HAVE NO MOCK — they
 * always talk to the real API (docs/DEPLOY.md).
 */
export function getClient(area: FeatureArea): ApiClient {
  const mock = getApiClient();
  const isPagesPreview = process.env.NEXT_PUBLIC_PREVIEW_PAGES === "1";
  if (process.env.NODE_ENV === "production" && !isPagesPreview) {
    return new HttpApiClient() as unknown as ApiClient;
  }
  if (isPagesPreview || dataModeFor(area) === "mock") return mock;
  const wired = WIRED[area];
  if (!wired || wired.length === 0) return mock; // nothing on the real API yet
  const http = new HttpApiClient();
  const wiredSet = new Set(wired);
  return new Proxy(mock, {
    get(_target, prop: string) {
      if (wiredSet.has(prop as keyof ApiClient)) {
        const v = (http as unknown as Record<string, unknown>)[prop];
        return typeof v === "function" ? v.bind(http) : v;
      }
      const m = (mock as unknown as Record<string, unknown>)[prop];
      return typeof m === "function" ? m.bind(mock) : m;
    },
  }) as ApiClient;
}
