# API contract (Part 2)

Every call the mock client makes. The NestJS API in Part 2 must implement exactly this contract —
the team app and admin app call it through `getApiClient()` and never `fetch` directly.

All requests and responses are JSON. Timestamps are ISO-8601 strings. Phones are E.164
(`+12015636625`). The web client calls the team API under `/api/v1/...`; the admin app calls the
same endpoints (server-side permission checks apply per role).

Common errors (all endpoints):

| Status | When |
|---|---|
| 401 | Not signed in |
| 403 | Signed in but not allowed (role, or workspace membership; identical body to 401 handling) |
| 503 | Provider/dependency unavailable (the mock simulates these randomly) |

Error body: `{ "error": { "message": string } }`.

---

## Access

| Call | Method + path | Request | Response (200) | Errors |
|---|---|---|---|---|
| `getMe` | `GET /api/v1/me` | — | `User \| null` (null while signed out) | — |
| `signIn` | `POST /api/v1/auth/sign-in` | `{ email, password }` | `{ codeHint }` → production: `{ sent: true }` (code emailed; the mock returns the code as `codeHint`) | 401 generic "Not authorised" for unknown email or wrong password (no probing); 423 locked after 5 failures (`{ message: "Too many attempts. Try again in Ns." }`) |
| `signInWithGoogle` | `POST /api/v1/auth/google` | `{ email }` (Google token server-verified in Part 2) | same as `signIn` | 401 email not invited |
| `verifySignInCode` | `POST /api/v1/auth/verify` | `{ email, code }` | `{ user }` + session cookie | 401 wrong/expired code (code expires after 10 min); 423 locked |
| `signOut` | `POST /api/v1/auth/sign-out` | — | 204 | — |
| `getInviteByToken` | `GET /api/v1/invites/by-token/:token` | — | `{ email, role } \| null` (null = unknown/expired/used/revoked) | — |
| `acceptInvite` | `POST /api/v1/invites/accept` | `{ token, password }` | `204` (account created, invite marked accepted) | 404 invalid/expired; 400 password < 8 chars |
| `devSetRole` | dev-only, no API | — | — | — |

## Workspaces

One login belongs to exactly ONE workspace: every call is scoped to the signed-in user's workspace server-side
(records of another workspace answer 403). The admin panel reads COUNTS only — never message text, conversation
lists, contact names or phone numbers.

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `listWorkspaces` | `GET /api/v1/workspaces` | — | `Array<Workspace & { unreadCount, current }>` — the signed-in user's ONE workspace (the Owner/Admin create workspaces in the admin panel, counts only) | 401 |
| `setWorkspace` | `PUT /api/v1/workspaces/current` | `{ id }` | 204 — only for the user's own workspace | 403 |

## Channels (one number channel + optional bulk service per workspace)

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `listChannels` | `GET /api/v1/channels` | — | `Channel[]` | 403 Agent |
| `getChannel` | `GET /api/v1/channels/:id` | — | `Channel` | 403; 404 |
| `listAvailableNumbers` | `GET /api/v1/channels/available-numbers` | — | `string[]` (E.164) | 403 |
| `connectChannel` | `POST /api/v1/channels` | `{ type, accountSid?, authToken, number?, messagingServiceSid?, label? }` | `Channel` | 400 shape (`AC…`/`MG…`), 409 one-number-per-workspace / bulk exists |
| `updateChannelDetails` | `PATCH /api/v1/channels/:id` | `{ label?, number? }` | `Channel` | 403; 404 |
| `updateChannelAuth` | `PATCH /api/v1/channels/:id/auth` | `{ accountSid?, authToken? }` | `Channel` (auth re-encrypted; masked in responses) | 400; 403 |
| `setCallForwarding` | `PUT /api/v1/channels/:id/call-forwarding` | `{ number: string \| null }` | 204 | 400 invalid number |
| `setAlphanumericSender` | `PUT /api/v1/channels/:id/alphanumeric-sender` | `{ sender: string \| null }` | 204 | 400 (3–11 chars) |
| `refreshServiceSenders` | `POST /api/v1/channels/:id/refresh-senders` | — | `string[]` | 404 not a service channel |
| `deleteChannel` | `DELETE /api/v1/channels/:id` | `?confirmNumber=` (required for number channels) | 204 | 400 confirm mismatch |

## Inbox & conversations

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `listConversations` | `GET /api/v1/conversations` | `?status=&assignedToUserId=&search=` | `Paginated<Conversation>` (newest activity first) | 401 |
| `getConversation` | `GET /api/v1/conversations/:id` | — | `{ conversation, contact, messages } \| null` | 403 |
| `sendMessage` | `POST /api/v1/conversations/:id/messages` | `{ body, mediaUrls?, autoArchive? }` | `Message` (status QUEUED; provider send async) | 404 |
| `retryMessage` | `POST /api/v1/messages/:id/retry` | — | 204 | 404 |
| `updateConversationStatus` | `PATCH /api/v1/conversations/:id` | `{ status: INBOX \| ARCHIVED \| TRASH }` | 204 | 404 |
| `assignConversation` | `PATCH /api/v1/conversations/:id/assignee` | `{ userId: string \| null }` | 204 | 404 |
| `toggleContactBlock` | `POST /api/v1/contacts/:id/toggle-block` | — | 204 | 404 |
| `addNote` | `POST /api/v1/contacts/:id/notes` | `{ body }` | `Note` | 404 |
| `addFollowUp` | `POST /api/v1/contacts/:id/follow-ups` | `{ note, dueAt }` | `FollowUp` | 404 |

Live updates: the mock exposes `onIncoming(handler)` — production: Socket.IO (`message.incoming`, `message.status`, `chat`, `log` events).

## Compose & templates

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `lookupContact` | `GET /api/v1/contacts/lookup?phone=` | — | `Contact \| null` (scoped to the current workspace) | — |
| `composeSend` | `POST /api/v1/compose/send` | `{ to, name?, body, mediaUrls?, scheduledAt? }` | `Message` | 400 invalid phone; 403 opted-out/blocked number |
| `listSent` | `GET /api/v1/compose/sent` | — | `Message[]` | — |
| `listScheduled` | `GET /api/v1/compose/scheduled` | — | `Message[]` | — |
| `cancelScheduled` | `DELETE /api/v1/compose/scheduled/:id` | — | 204 | 404 |
| `listTemplates` | `GET /api/v1/templates` | — | `Template[]` | — |
| `createTemplate` | `POST /api/v1/templates` | `{ title, body, folder? }` | `Template` | 400 |
| `updateTemplate` | `PATCH /api/v1/templates/:id` | `{ title?, body?, folder? }` | `Template` | 404 |
| `deleteTemplate` | `DELETE /api/v1/templates/:id` | — | 204 | 404 |

## Contacts, lists & segments

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `listContacts` | `GET /api/v1/contacts` | `?listId=&search=` | `Paginated<Contact>` | 401 |
| `getContact` | `GET /api/v1/contacts/:id` | — | `{ contact, notes, followUps } \| null` | — |
| `updateContact` | `PATCH /api/v1/contacts/:id` | `{ firstName?, lastName?, tags?, blocked?, customFields?, consentSource?, consentAt? }` | `Contact` | 404 |
| `addContactsToList` | `POST /api/v1/lists/:id/contacts` | `{ contactIds: string[] }` | 204 | 404 |
| `listLists` | `GET /api/v1/lists` | — | `ContactList[]` (with live `contactCount`) | — |
| `createList` | `POST /api/v1/lists` | `{ name }` | `ContactList` | 400 |
| `listSegments` | `GET /api/v1/segments` | — | `Segment[]` (with `contactCount`) | — |
| `saveSegment` | `POST /api/v1/segments` | `{ name, filters: SegmentConditions }` | `Segment` | 400 |
| `deleteSegment` | `DELETE /api/v1/segments/:id` | — | 204 | 404 |
| `countSegment` | `POST /api/v1/segments/count` | `filters: SegmentConditions` | `{ count: number }` | — |
| `importContacts` | `POST /api/v1/contacts/import` | `{ listId?, rows: [{ name?, phone, custom? }] }` | `ImportSummary` (`{ processed, total, added, duplicates, invalid, optedOut, finishedAt }`); progress via job events in Part 2 | — |

## Bulk messaging

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `previewBulkJob` | `POST /api/v1/bulk/preview` | `{ source: { kind: "file", rows } \| { kind: "list", listId } \| { kind: "segment", segmentId }, duplicatesAllowed }` | `BulkPreview` (`{ rowsIn, removed: { duplicates, optedOut, blocked, invalid }, finalCount, recipients }`) | — |
| `createBulkJob` | `POST /api/v1/bulk/jobs` | `{ name?, via, body, mediaUrls?, duplicatesAllowed, schedule: { at, dripCount, dripMinutes, windowStart, windowEnd, windowOff }, recipients }` | `BulkJob` (status RUNNING or SCHEDULED) | 400 no bulk service connected |
| `listBulkJobs` | `GET /api/v1/bulk/jobs` | — | `BulkJob[]` | — |
| `getBulkJob` | `GET /api/v1/bulk/jobs/:id` | — | `{ job, recipients: BulkJobRecipient[] }` | 404 |
| `pauseBulkJob` / `resumeBulkJob` / `cancelBulkJob` | `POST /api/v1/bulk/jobs/:id/pause` / `…/resume` / `…/cancel` | — | 204 | 400 wrong state |
| `sendBulkTest` | `POST /api/v1/bulk/test` | `{ body, to, mediaUrls? }` | 204 | 400 |

## Team (Settings › Team, admin panel)

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `listTeam` | `GET /api/v1/team` | — | `Membership[]` (current workspace) | 403 Agent |
| `listInvites` | `GET /api/v1/invites` | — | `Invite[]` (pending) | 403 |
| `inviteMember` | `POST /api/v1/team/invite` | `{ email, role }` | `Invite` | 403 (Agent; Admin inviting Admin); 409 exists |
| `resendInvite` | `POST /api/v1/invites/:id/resend` | — | 204 | 403 only-Owner-manages-admins; 404 |
| `cancelInvite` | `DELETE /api/v1/invites/:id` | — | 204 | 403; 404 |
| `changeMemberRole` | `PATCH /api/v1/team/:userId/role` | `{ role }` | 204 | 403; 400 self |
| `setMemberDisabled` | `PATCH /api/v1/team/:userId/status` | `{ disabled }` | 204 | 403; 400 self |
| `resetMemberPassword` | `POST /api/v1/team/:userId/password-reset` | — | 204 | 403 |
| `signOutMemberEverywhere` | `POST /api/v1/team/:userId/sign-out-all` | — | 204 | 403 |

## Settings

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `getBusinessProfile` / `updateBusinessProfile` | `GET` / `PUT /api/v1/settings/business` | `{ businessName, timezone }` | `{ businessName, timezone }` | 400; 403 |
| `updateMyProfile` | `PATCH /api/v1/me` | `{ displayName?, photoUrl?, signature? }` | `User` | — |
| `changePassword` | `POST /api/v1/me/password` | `{ current, next }` | 204 | 401 current wrong; 400 |
| `getPreferences` / `updatePreferences` | `GET` / `PATCH /api/v1/me/preferences` | `Partial<Preferences>` | `Preferences` | — |
| `listApiKeys` | `GET /api/v1/keys` | — | `ApiKeyInfo[]` (prefix only) | 403 Agent |
| `createApiKey` | `POST /api/v1/keys` | `{ label }` | `{ info: ApiKeyInfo, key: string }` — full key returned exactly once | 403 |
| `revokeApiKey` | `DELETE /api/v1/keys/:id` | — | 204 | 404 |
| `listWebhooks` | `GET /api/v1/webhooks` | — | `WebhookInfo[]` | 403 |
| `createWebhook` | `POST /api/v1/webhooks` | `{ url, events: string[] }` | `{ info, secret }` — secret shown once | 400 |
| `setWebhookActive` | `PATCH /api/v1/webhooks/:id` | `{ active }` | 204 | 404 |
| `deleteWebhook` | `DELETE /api/v1/webhooks/:id` | — | 204 | 404 |
| `listAuditLog` | `GET /api/v1/audit` | `?action=` | `AuditEntry[]` | 403 |
| `requestWorkspaceDelete` | `POST /api/v1/workspace/delete` | `{ confirmName }` | 202 (deletion job) | 403 Owner only; 400 name mismatch |

## Auto actions, follow-ups, internal chat

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `listAutoActions` | `GET /api/v1/auto-actions` | — | `AutoActionRule[]` | — |
| `updateAutoAction` | `PATCH /api/v1/auto-actions/:type` | `{ enabled?, config? }` | `AutoActionRule` | 404 |
| `listAutoActionLog` | `GET /api/v1/auto-actions/log` | — | `AutoActionLogEntry[]` (newest first) | — |
| `listFollowUps` | `GET /api/v1/follow-ups` | — | `FollowUp[]` (pending) | — |
| `markFollowUpDone` | `POST /api/v1/follow-ups/:id/done` | — | 204 | 404 |
| `listInternalChat` | `GET /api/v1/chat` | — | `InternalChatMessage[]` | — |
| `sendInternalChat` | `POST /api/v1/chat` | `{ body, mediaUrls? }` | `InternalChatMessage` | — |

## Admin app (Owner/Admin only — server-checked, Agents get 403)

| Call | Method + path | Request | Response | Errors |
|---|---|---|---|---|
| `getAdminOverview` | `GET /api/v1/admin/overview` | `?days=1\|7\|30&workspace=all\|:id` | `AdminStats` (totals = sum of numbers rows = sum of team rows) | 403 Agent; 403 workspace not theirs |
| `listAdminMemberships` | `GET /api/v1/admin/memberships` | — | rows `{ user, workspaceId, workspaceName, role, status, lastSignInAt }` | 403 |
| `inviteAdminUser` | `POST /api/v1/admin/invite` | `{ email, role: "AGENT", workspaceId }` | 204 | 403 non-agent roles by Admin |
| `setAdminUserDisabled` | `PATCH /api/v1/admin/users/:id/status` | `{ disabled }` | 204 | 403 admins/owner |
| `resetAdminPassword` | `POST /api/v1/admin/users/:id/password-reset` | — | 204 | 403 |
| `signOutAdminEverywhere` | `POST /api/v1/admin/users/:id/sign-out-all` | — | 204 | 403 |
| `createWorkspaceAdmin` | `POST /api/v1/admin/workspaces` | `{ name, provider, number }` | `Workspace` | 403 Owner only; 400 |
| `setWorkspaceBulkServiceAdmin` | `PUT /api/v1/admin/workspaces/:id/bulk-service` | `{ sid: string \| null }` | 204 | 403 Owner only |
| `addMemberToWorkspace` | `POST /api/v1/admin/workspaces/:id/members` | `{ email, role }` | 204 | 404 unknown email; 409 |
| `removeMemberFromWorkspace` | `DELETE /api/v1/admin/workspaces/:id/members/:userId` | — | 204 | 403 |
| `listOptOuts` | `GET /api/v1/admin/opt-outs` | — | rows `{ workspaceId, workspaceName, contactId, phone, keyword, at }` | 403 |
| `listGlobalBlocks` / `addGlobalBlock` / `removeGlobalBlock` | `GET` / `POST /api/v1/admin/global-blocks` / `DELETE …:phone` | — | `string[]` / 204 | 403 Owner |
| `listAuditLogAdmin` | `GET /api/v1/admin/audit` | `?workspace=all\|:id&person=&action=` | `Array<AuditEntry & { workspaceName }>` | 403 |

All types live in `packages/shared/src/entities.ts`; the request/response contract in
`packages/mock/src/types.ts` (`ApiClient`). The mock implementation in `packages/mock/src/mock-client.ts`
is the executable specification.
