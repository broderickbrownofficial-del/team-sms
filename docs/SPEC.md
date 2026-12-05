Private Team SMS Platform — Phase 1 Feature Specification
Dec 3, 2026 · @mike

Purpose and ground rules

We are building a private, invite-only SMS inbox and campaign tool for our own team. It covers the same jobs we do in SocioCS today, without a per-seat subscription. It runs on our own VPS and uses our own Twilio account (BYOK).

- Users: only people the Owner or an Admin invites. No public sign-up.
- Reference, not a copy: SocioCS is the functional reference for workflows. The name, logo, colors, illustrations and layout are our own. Nothing connects to SocioCS.
- Current scale to support: about 51,000 contacts, about 40 lists of about 2,000 contacts each, two Twilio senders (one toll-free number and one Messaging Service), and bulk sends of a few thousand per day.
- Source: 20 SocioCS screenshots taken 3 Dec 2026. Each section below lists what each screen does, then notes for our version.

Tech stack (decided)

| Part | Choice |
| --- | --- |
| Language | TypeScript everywhere |
| Repo | pnpm monorepo: apps/web, apps/api, packages/shared |
| Frontend | Next.js + React + Tailwind CSS |
| API | NestJS (separate from the web app) |
| Database | PostgreSQL + Prisma |
| Background jobs | Redis + BullMQ, in a separate worker container (not in-process), so bulk sends survive restarts |
| Live updates | Socket.IO |
| SMS | Provider adapters: FakeProvider for development, Twilio first, Telnyx later |
| Email | Mailpit locally; SMTP provider in production |
| Hosting | Docker Compose on one Ubuntu VPS (4 GB RAM minimum) behind Caddy for HTTPS |

App shell and roles

Every screen shares a top bar and a left icon rail. The settings pages add a second column of sub-pages.

Top bar: business name, global search (by name, number or username), Home, Channels, Follow-ups, a user menu (profile, settings, sign out) and Help.

Left rail, in order: Inbox, Archive, Compose, Bulk messaging, Bulk calling, Auto actions, Contacts, Internal chat, Trash.

Roles seen in SocioCS:

| Role | Can do |
| --- | --- |
| Owner | Everything, and the only one who can add or remove Admins (see Access below) |
| Admin | Manage team, channels, settings, campaigns; receives daily and campaign emails |
| User (agent) | Inbox, compose, contacts; deleting their account removes only their own login |

Our version: keep these three roles. Add a permission check per action (for example, who can start a bulk send or export contacts), not only per page. Desktop first, but the inbox must work on a phone.

Inbox, Archive and Trash

The inbox is a three-column screen: conversation list, message thread, contact panel. Archive and Trash reuse the same list and thread.

Conversation list

- Filter by channel ("All Channels" dropdown) and a menu of list actions.
- Each row: avatar with channel badge, contact name, the channel number it came in on, relative time ("2 hours ago"), and either a sent/delivered check or an unread dot.
- "Load more" paging; newest activity first.

Thread view

- Header: contact name and channel, plus actions to assign, translate, archive, and a more-menu (move to trash and others).
- Each message shows sender (agent name or contact name and number), relative time and delivery tick.
- Composer: Ctrl+Enter to send (Enter optional, see Preferences), emoji, image, file, video, a disabled action icon, an Auto archive checkbox and Use a template.

Contact panel (right)

- Four tabs: Profile, Notes, Follow-ups, History.
- Profile: editable name, phone, and a Block bulk & API messages toggle.
- Latest note (+ to add) and Pending follow-up (+ to add).

Archive: conversations marked done. The empty state reminds agents to archive finished conversations and offers "Connect a new channel". A new reply can return a conversation to the inbox (Preferences setting).

Trash: deleted conversations, filterable by channel, restorable.

Our version: add unread counts, an "assigned to me" filter, search inside a thread, and live updates over WebSockets. An inbound STOP must show in the thread and flip the contact to opted-out immediately.

Compose and templates

Compose sends one message to one number from a chosen channel. It has three tabs: Compose, Scheduled and Sent.

Compose form

- Pick the sending channel from the left column.
- Find an existing contact by name or number, or type a new number with a country-code picker (default +1).
- Optional recipient name; a "Sent messages" shortcut.
- Write / Preview tabs, emoji, a live character count, and an MMS checkbox to attach an image or video.
- Send now or schedule (scheduled messages appear in the Scheduled tab and can be cancelled).

Templates panel (right side of Compose and Bulk messaging)

- Searchable list; each template has a title and body.
- Variables in double braces, such as {{BUSINESS_NAME}} and {{CUSTOMER_NAME}}; free-text placeholders like [Address] are left for the agent to fill in.
- Clicking a template inserts it into the message box. Bulk messaging can save the current text as a new template.

Our version: show segment count, not just characters (160 per segment for plain text, 70 if it contains emoji or special characters), and estimated cost. Block sending if a template still contains an unfilled [placeholder]. Add template folders and who-can-edit permissions.

Bulk messaging

Bulk messaging sends one message to many numbers from one channel, now or at a scheduled time. A History button lists past jobs.

Form, top to bottom

1. Pick the channel (a phone number or a Twilio Messaging Service).
2. Message text with emoji and character count; optional "Save as template"; optional MMS attachment.
3. Recipients, from either tab:
   - Upload CSV/Excel: file, "Duplicates allowed" (unchecked = one message per number), "first row has no headers", country code, "numbers already include country code", name column header (optional, e.g. name), phone column header (e.g. phone_number).
   - Use Contact List or Segment: pick a saved list or segment.
4. Auto translation: if the file has a language column, translate the text into that language before sending.
5. Send now, or schedule for a date and time.
6. Next (review step), or Reset.

History (not captured yet; expected per job): name, channel, recipients, sent, delivered, failed, start and finish time. Owners and admins get an email when a job completes or fails.

Our version, required:

- A review step that shows recipient count after removing duplicates, opted-out, blocked and invalid numbers, plus estimated segments and cost.
- Send a test message to yourself first.
- Pause, resume and cancel a running job.
- Throttle to the sender's allowed rate; jobs keep running if the browser is closed.
- Per-recipient status (queued, sent, delivered, undelivered, failed + error code) and export of failures.
- Personalisation from any contact field, e.g. {{first_name}}, with a fallback value.

Bulk calling (optional, later)

Bulk calling plays a recorded audio file to a list of numbers. The form mirrors bulk messaging.

- Job name (internal), audio file (AIFF, MP3 or WAV, up to 100 MB).
- Recipients from CSV/Excel or a contact list, with the same duplicate, header, country-code and column options.
- Execute now, or schedule with a date, time and timezone (Asia/Karachi by default).
- History of past jobs.

Our version: leave this out of the first release. Pre-recorded marketing calls to US numbers need prior express written consent, stricter than texts, and Twilio voice adds cost and setup. Revisit once SMS is stable.

Contacts, lists and import

Contacts are grouped into lists and segments. "All contacts" holds every contact (51,355 today). A contact can belong to several lists.

Left column: Lists / Segments tabs, "Create a new list", and each list with its contact count. Today's lists are mostly named by upload date ("20 oct", "1 Dec").

Contacts table

- Columns: select checkbox, Name (sortable), Phone number, Extra fields, Blocked? toggle, Created on (sortable), edit, and a row menu.
- Filter boxes under Name and Phone; export to Excel; Import contacts; a menu for bulk actions on selected rows.
- Paged, with total record count.

Import contacts (modal)

1. Choose the target list, or create a new one.
2. Upload CSV or Excel; tick if the first row has no headers.
3. Choose country code, or tick that numbers already include it.
4. Name column header (optional) and phone column header.
5. Next (mapping and confirm).

Our version:

- Store numbers in E.164 format (+12015636625) and validate them on import.
- Import runs in the background with a summary: added, updated, duplicates, invalid, already opted-out.
- Map any extra column to a custom field, and pick fields from a dropdown instead of typing header names.
- Separate Opted out (they replied STOP; can never be messaged in bulk) from Blocked (our choice; reversible).
- Segments = saved filters, e.g. "tag is dump truck AND state is FL AND not messaged in 7 days".
- Record consent source and date per contact (see Required additions).

Auto actions

Auto actions are rules that run without an agent. SocioCS has eight; only the first screen was captured, so the others are described from their names.

| Rule | What it does | Release |
| --- | --- | --- |
| After-hours auto reply | Replies with a set message outside business hours (on/off toggle) | First |
| Auto archive on opt-out | Archives a conversation when the contact opts out | First |
| Block contact on error | Blocks a number after a permanent send error (e.g. landline, invalid) | First |
| Block contact on keyword | Blocks a contact who replies with chosen words | First |
| Move contact on reply | Moves a contact to another list when they reply | Second |
| Fallback channel on error | Retries a failed send from a different channel | Second |
| Recurring messaging | Sends a message on a repeating schedule | Second |
| Zapier automations | Connects to other apps | Later; our own webhooks and API cover most needs |

Our version: STOP, UNSUBSCRIBE, CANCEL, END and QUIT opt-outs are always on and cannot be switched off; the keyword rule is for extra words. HELP always gets an automatic reply with business name and opt-out instructions.

Follow-ups and internal chat

Follow-ups: reminders tied to a conversation. Added from the contact panel's Follow-ups tab with a date, time, note and tags (default tags set in Preferences). The Follow-ups page in the top bar lists all pending ones, filterable by owner, due date and tag. Due follow-ups trigger a browser notification.

Internal chat: one team-wide chat room, separate from customer messages. Text, emoji, images, files and video; Ctrl+Enter to send; a mute toggle for its notifications.

Our version: add @mentions in internal chat and in conversation notes, so an agent can pull a teammate into a customer thread.

Channels

A channel is one way of sending: today a single Twilio number, "SMS (with Twilio)" on (888) 782-1117, and a Twilio Messaging Service, "MR. Official Marketing #2". The Channels page lists them with a + button to add more.

Add channel flow (our version)

1. Choose type: Twilio phone number or Twilio Messaging Service (Telnyx later).
2. Paste Account SID and Auth Token (or an API key pair). We validate them against Twilio and store them encrypted.
3. Pick the numbers or Messaging Service to use from the account.
4. We set the inbound and status-callback webhook URLs on Twilio automatically.
5. Name the channel and choose which team members can use it.

Each channel keeps its own credentials, numbers, conversations and delivery history. Show its health: last inbound, last delivery receipt, recent error rate, and registration status (10DLC or toll-free verification).

All channel types SocioCS offers, and when we add each one. Every channel is a provider adapter behind the same interface, so later ones don't change the inbox, contacts or campaigns.

| Channel | What it needs | Release |
| --- | --- | --- |
| SMS with Twilio (single number) | Account SID + Auth Token | First |
| SMS with Twilio Messaging Service | Same account + Messaging Service SID; best for bulk | First |
| SMS with Telnyx | API key + messaging profile | First |
| SMS with SignalHouse | SignalHouse API credentials; check their API docs | First (confirm) |
| Website click-to-text widget | Our own embeddable script; replies go to SMS | Second |
| Website contact form | Our own embeddable form; creates a contact + conversation | Second |
| WhatsApp with Twilio | Approved WhatsApp sender + message templates | Third |
| WhatsApp with Gupshup | Gupshup app + API key | Third |
| Telegram | Bot token from BotFather | Third |
| Viber | Viber bot token | Later |
| Facebook Messenger and page comments | Meta developer app + app review (weeks) | Later |
| Instagram direct messages | Same Meta app + Instagram business account | Later |
| Google Business reviews and questions | Google Business Profile API access | Later |
| Google Play reviews | Play Console service account | Skip unless needed |
| Choice Hotels, Curve Dental | Industry integrations | Skip |

Bulk messaging stays SMS-only at first. WhatsApp bulk sends must use pre-approved templates, so they need their own rules.

Settings

| Page | What it holds |
| --- | --- |
| Business profile | Business name; workspace timezone (Asia/Karachi) |
| My profile | Photo, display name, email, signature auto-added to composed and reply messages, sign-in type, account created, signed in since, change password |
| Preferences | Send on Enter; auto-archive after reply by default; return archived conversation to inbox on new activity; auto-enable translation on bulk and compose; contact panel default tab (Profile, Notes or Follow-ups); open new follow-up form by default; default follow-up tags |
| Notifications | Browser push on/off; daily performance email to owners and admins or chosen users; bulk-job completion and failure emails |
| API | API key with copy and regenerate; per-channel provider and channel key; link to API docs; disable API |
| Webhooks | Outgoing webhooks that post incoming messages and status updates to our own URLs |
| Custom JavaScript & CSS | URLs of a script and stylesheet loaded into the app |
| Delete account | Owner deletes the whole workspace; others delete only their own login |

Our version: add a Team page (invite by email, set role, remove, see last sign-in) and an Audit log page. Drop Custom JavaScript & CSS: it lets anyone with the setting run code in every teammate's browser. Show an API key in full only once, when it is created.

Design: Focus

The chosen look is mockup F ("Focus"): a quiet light app with a deep-black labelled sidebar, a narrow conversation list and a wide, centred conversation.

| Token | Value | Used for |
| --- | --- | --- |
| deep-black | #090D14 | Sidebar |
| charcoal | #171F2B | Main text, active sidebar item |
| electric-blue | #1687FF | Unread dots, badges, logo square |
| blue-strong | #0B6FD9 | Primary buttons (white text), links, unread times |
| blue-soft | #5AA9FF | Active sidebar icon, accents on dark |
| cloud-grey | #F1F4F8 | App and thread background |
| white | #FFFFFF | Panels |
| borders | #E1E6ED, #E8ECF1, #D9DFE7 | 1px dividers and inputs |
| text-secondary / muted | #5D6878 / #7B8696 | Labels, times |
| warning / error | #B4530B / #C9302C | Due follow-ups / failed |
| outgoing bubble | #DCEBFF, border #C6DDFB | Sent messages |

- Fonts: Geist for UI text, Geist Mono for phone numbers, times, counts and counters. Base 14px.
- Shape: radius 6px buttons and inputs, 8px sidebar items, 10–12px bubbles and composer. No shadows, gradients or emoji. Lucide icons, stroke 1.7.
- Sidebar (84px): logo, then icon + label below for Inbox, Archive, Compose, Bulk messaging, Bulk calling, Auto actions, Contacts, Internal chat, Trash, Admin (Owner/Admin only); Settings and avatar at the bottom. Active = charcoal background, white label, blue-soft icon; Inbox shows an unread badge.
- Conversation list (250px): 40px rows with unread dot, name (bold if unread), time in mono; selected row #EAF3FF.
- Conversation: 52px header (name, phone, assignee, Archive, Details, more), a context strip (tags, local time, consent, next follow-up), messages centred at max 760px with "Agent · time · status" under each bubble, composer with attach, templates, schedule, segment counter and Send (Ctrl+Enter).
- Details drawer: opens from the right with Details or I.
- Shortcuts: J/K next/previous, E archive, I details, C compose, / search.

Admin dashboard

An Admin page, visible only to the Owner and Admins, shows how every number and every team member is performing. It has its own sidebar item and its own permission check on the server.

- Filters: Today, 7 days, 30 days, custom range; all numbers or one number; Export CSV.
- Totals: sent, delivered (with % of sent), failed, undelivered, opt-outs, replies.
- Messages per day: stacked bars of delivered, undelivered and failed.
- Why messages failed: count per Twilio error code with a plain-English name (e.g. 30007 filtered by carrier, 30003 phone unreachable).
- Numbers table: name, number, active/paused, registration status (toll-free verified, 10DLC approved), sent, delivered, failed, undelivered, opt-outs, last activity.
- Team table: member, role, status (online, away, offline, invited, disabled), sent, delivered, failed, opt-outs, replies handled, last sign-in.
- Recent opt-outs: contact, phone, what they replied, which number, which campaign, when.

All numbers come from the message and recipient records, not separate counters, so they always match the campaign history. Daily totals can be pre-computed every few minutes for speed.

Required additions beyond SocioCS

With SocioCS, part of the opt-out and delivery handling was theirs. In our own app all of it is ours, so these are requirements, not extras.

- Opt-outs: STOP-type replies are recorded before anything else runs; opted-out numbers are excluded from every bulk send, scheduled job and API call.
- Consent records: per contact, the source (web form, import file, inbound text), date and list it came from.
- Quiet hours: no bulk sends to a contact outside 8 am to 9 pm in the contact's own time zone (from area code if unknown).
- No double sends: every outgoing message has a unique key; retries and crashes cannot send it twice.
- Webhooks: verify Twilio's signature, save the raw event first, ignore duplicates, never let a status move backwards (delivered stays delivered).
- Credentials: Twilio tokens encrypted with a key kept outside the database.
- Sign-in: invite-only; Google sign-in works only for invited emails; email codes expire after 10 minutes.
- Backups: nightly database backup to off-site storage from the first day of real data.
- Audit log: sign-ins, invites, role changes, channel changes, exports, bulk sends, deletions.

Access: only the Owner and Admins give logins

Nobody can create their own account. The Owner or an Admin adds every person, and can lock them out at any time.

1. The first Owner account is created once from the server command line, not from the website.
2. The login page has no sign-up link and no sign-up route. The server rejects account creation from anyone but the Owner.
3. The Owner or an Admin opens Team, enters a person's email and role, and the app emails them a one-time invite link (valid 48 hours).
4. The person opens the link and either sets a password or connects Google. Google sign-in only works for an email the Owner added.
5. Every sign-in also asks for a 6-digit code sent to their email (10-minute expiry).
6. An unknown email gets the same "not authorised" message as a wrong password, so no one can probe for accounts.
7. The Owner or an Admin can disable a person, reset their password, or sign them out of all devices. Disabling takes effect immediately.
8. Admins can invite, disable and remove Users (agents). Only the Owner can add, change or remove Admins.
9. Every invite, sign-in, failed attempt and removal goes to the Audit log.

Build order

1. Repository, database, fake test provider, backups
2. Owner-controlled login and team
3. App shell and settings
4. Twilio channels and webhooks
5. Contacts, lists, import, opt-outs
6. Inbox, archive, trash, notes, assignment
7. Compose and templates
8. Bulk messaging
9. Auto actions, follow-ups, internal chat
10. Notifications, API, outgoing webhooks, reports
11. Security review and deploy to the VPS
12. Later: bulk calling, Telnyx, translation, Zapier

Step-by-step build prompts

Paste these into your coding agent one at a time, in order. Start the next one only after the previous step's preview works. The app does everything SocioCS does, but with its own name, logo and look; ask the agent for a design direction in Prompt 3.

Before Prompt 0: create an empty private GitHub repository, and export this doc as Markdown (you will save it as docs/SPEC.md).

## Workspaces: one number per account

A Workspace is one business account with exactly ONE sending phone number, named like "877-691-4284 Textla HQ".

- **One login, one workspace. Every user account belongs to exactly ONE workspace.** Nobody — not even the Owner or
  Admins — can see or open another workspace's inbox, conversations, contacts, lists, templates or campaigns. All access
  is filtered by the signed-in user's workspace on the server (and in the mock client): records from another workspace
  return 403.
- Optional: one bulk Messaging Service per workspace, used ONLY by Bulk messaging.
- Conversations, contacts, lists, segments, templates, campaigns, follow-ups, notes and internal chat all belong to one
  workspace. Nothing is shared.
- **No workspace switcher.** The top bar shows only the signed-in workspace's name and number.
- Inbox, Archive and Trash show only the signed-in workspace's conversations (no channel filter).
- Compose shows "From: <workspace number>" read-only. The Messaging Service never appears in Compose or inbox replies.
- Contacts, lists, segments, templates, imported sheets and uploaded files belong to the signed-in workspace only. The
  same phone number in two workspaces is two separate contacts. Search and exports cover the current workspace only.
- Settings › Number & bulk service (Owner or that workspace's Admin): number, provider, status; "Connect number" form
  (Twilio / Telnyx / SignalHouse) and optional "Connect bulk service". UI first.
- Workspace management lives in the separate admin panel (F8b): the Owner/Admin can create workspaces and invite logins
  into them, and see COUNTS ONLY — totals, charts and tables by workspace and by member. The admin panel never shows
  message text, conversation lists, contact names or phone numbers.
- The mock client enforces access: a member of workspace A gets 403 for workspace B.
