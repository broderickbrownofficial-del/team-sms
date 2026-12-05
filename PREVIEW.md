# Running the preview

Mock data only — nothing is sent, nothing real is stored.

## Run it locally (one command)

```bash
pnpm install     # once
pnpm preview     # builds both apps, then serves:
```

- Team app + admin panel: **http://localhost:3000** (the admin panel is at `/admin`, same sign-in session)
- Sign in: `mike@example.com` (Owner), `sara@example.com` (Admin), `dan@example.com` (Agent) — password `password123` for all. The 6-digit code appears in a blue "Dev mock email" banner on the sign-in page.
- Role switcher: sign in, open the avatar menu (top right) → "Dev: view as" → Owner / Admin / Agent.

`pnpm preview` rebuilds both apps first, so it always serves the current code. After any rebuild, restart the preview (`next start` serves the build manifest from startup).

## Share it with your team (temporary public link)

```bash
pnpm preview &            # keep the local preview running
pnpm preview:share
```

- Downloads `cloudflared` (free, no account) and prints a temporary `https://…trycloudflare.com` link — send it to anyone.
- **Stop it**: Ctrl+C in the terminal where `preview:share` runs (the link dies with it).
- Mock data only — nothing real is stored or sent. Do not enter real numbers or credentials.

## GitHub Pages preview

`pnpm build:pages` produces a static export in `site-out/` (team app at the root, admin panel under `/admin`).
GitHub Actions publishes it on every push to `main` (see `.github/workflows/pages.yml`):

- One-time setup: GitHub repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**. The next push to `main` (or a manual "Run workflow" on the `pages` workflow) publishes it.
- URL: `https://<github-username>.github.io/<repo-name>/`
- The Pages build is a PREVIEW ONLY: static export, mock client with data saved in each tester's browser localStorage (a "Reset preview data" item in the user menu clears it), a "Preview — test data only, nothing is sent" banner on every page, FakeProvider only. The normal build and production config are unchanged.

## Ports in development

| App | Port |
|---|---|
| `apps/web` (team app, rewrites `/admin/*`) | 3000 |
| `apps/admin` (admin panel, `basePath: /admin`) | 3001 |
