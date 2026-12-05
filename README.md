# Team SMS

Private, invite-only SMS inbox and campaign tool for our team. Mock-data frontend preview.

- Spec: [`docs/SPEC.md`](docs/SPEC.md) · Design: [`docs/DESIGN.md`](docs/DESIGN.md)
- Run it: [`PREVIEW.md`](PREVIEW.md) — `pnpm install && pnpm preview`, open http://localhost:3000
- Part 2 API contract: [`docs/API.md`](docs/API.md)

| Path | What |
|---|---|
| `apps/web` | Team app — inbox, compose, bulk messaging, contacts, channels (port 3000, rewrites `/admin/*`) |
| `apps/admin` | Admin panel — Owner/Admin only (`basePath: /admin`, port 3001) |
| `packages/shared` | Types for every entity + API request/response |
| `packages/ui` | Shared UI kit + Focus design tokens |
| `packages/mock` | Mock client (the executable API contract) |
| `apps/api`, `apps/worker` | Backend scaffolding for Part 2 (Prisma schema, FakeProvider, backups) |

Read `CLAUDE.md` before changing anything.
