# Design: Focus

Extracted from `docs/SPEC.md` ("Design: Focus"). Mockup screenshots live in `docs/design/`.

The chosen look is mockup F ("Focus"): a quiet light app with a deep-black labelled sidebar, a narrow conversation list and a wide, centred conversation.

## Color tokens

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

These already exist as CSS custom properties in `apps/web/src/app/globals.css`.

## Type and shape

- Fonts: Geist for UI text, Geist Mono for phone numbers, times, counts and counters. Base 14px.
- Shape: radius 6px buttons and inputs, 8px sidebar items, 10–12px bubbles and composer. No shadows, gradients or emoji. Lucide icons, stroke 1.7.

## Layout metrics

- Sidebar (84px): logo, then icon + label below for Inbox, Archive, Compose, Bulk messaging, Bulk calling, Auto actions, Contacts, Internal chat, Trash, Admin (Owner/Admin only); Settings and avatar at the bottom. Active = charcoal background, white label, blue-soft icon; Inbox shows an unread badge.
- Conversation list (250px): 40px rows with unread dot, name (bold if unread), time in mono; selected row #EAF3FF.
- Conversation: 52px header (name, phone, assignee, Archive, Details, more), a context strip (tags, local time, consent, next follow-up), messages centred at max 760px with "Agent · time · status" under each bubble, composer with attach, templates, schedule, segment counter and Send (Ctrl+Enter).
- Details drawer: opens from the right with Details or I.

## Shortcuts

J/K next/previous, E archive, I details, C compose, / search.
