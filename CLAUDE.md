# CLAUDE.md

Private, invite-only SMS inbox and campaign tool for our team.
Functional reference: SocioCS — workflows only. The name, logo, colors and layout are our own; nothing connects to SocioCS.

## Before changing anything

Read `docs/SPEC.md`, `docs/DESIGN.md` and this file first.

## Working rules

- One prompt (step) at a time. Smallest change that works. Do not rewrite working code.
- Every step ends with: lint and tests passing, a "how to preview" note with screenshots, a git commit.
- Never put secrets in code. Use `.env` (git-ignored) and `.env.example`.

## Stack

- pnpm monorepo.
- `apps/web` = Next.js (App Router) + React + TypeScript + Tailwind.
- `packages/shared` = TypeScript types for every entity and API request/response.
- `apps/api` (NestJS) comes later in Part 2. Note: backend scaffolding from backend step 1 already exists (`apps/api`, `apps/worker`, `docker/`, `scripts/`, `docker-compose*.yml`) — Prisma schema, FakeProvider, backups. Leave it in place; Part 2 wires the web app to it.

## Frontend-first rule

All screens get data only through one typed client in `apps/web/lib/api`. For now that client returns fake data from `apps/web/mocks` (in-memory, with fake delays and fake errors). Never call `fetch` from a component directly. Later we swap the mock client for the real API without touching screens.

## Layout

- `docs/SPEC.md` — full feature specification (source of truth for scope).
- `docs/DESIGN.md` — "Focus" design system: colors, fonts, shapes, layout metrics.
- `docs/design/` — mockup screenshots (drop files here).
- `packages/shared/src/entities.ts` — entity types (User, Channel, Contact, Conversation, Message, BulkJob, AdminStats, …).
- `apps/web/lib/api/` — the single typed data client screens are allowed to use (`getApiClient()`).
- `apps/web/mocks/` — in-memory seed (2 channels, 5 team members, 300 contacts, 40 conversations, 5 templates, 3 past campaigns) and the mock client that implements `ApiClient` with fake delays and fake errors.
- `apps/api/prisma/schema.prisma` — PostgreSQL schema (backend step 1).
