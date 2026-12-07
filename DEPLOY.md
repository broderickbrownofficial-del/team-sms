# Deploying to a fresh Ubuntu VPS

One 4 GB VPS, Docker Compose, Caddy for HTTPS. The team app lives at
`app.<your-domain>`, the admin panel at `app.<your-domain>/admin`, the bare
domain redirects to the sign-in.

---

## 0. Prerequisites

- A Ubuntu 22.04/24.04 VPS (4 GB RAM minimum), root SSH access.
- A domain you control. Two DNS records:
  - `A <your-domain> → <server IP>`
  - `A app.<your-domain> → <server IP>`
- A Twilio account with at least one SMS number (or Telnyx / SignalHouse).

## 1. Base setup (5 minutes)

```bash
ssh root@<server-ip>

apt update && apt upgrade -y
apt install -y git curl ufw
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable

# Docker (official repo)
curl -fsSL https://get.docker.com | sh

mkdir -p /srv/team-sms && cd /srv/team-sms
git clone https://github.com/broderickbrownofficial-del/team-sms.git .
```

## 2. Configure

```bash
cp .env.example .env
nano .env
```

Fill in:

| Var | What |
|---|---|
| `DOMAIN` | `your-domain.com` (Caddy gets HTTPS for it automatically) |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
| `ENCRYPTION_KEY` | `openssl rand -hex 32` — encrypts the provider credentials in the DB. **Never lose this**: backups are unreadable without it |
| `WEB_URL` | `https://app.your-domain.com` |
| `ADMIN_ALLOWED_IPS` | *(optional)* your IP(s) to lock `/admin` down, space-separated — find yours with `curl ifconfig.me` |
| `SMTP_HOST/PORT/USER/PASSWORD/MAIL_FROM` | your SMTP (sign-in codes + campaign emails) |
| `SENTRY_DSN` | *(optional)* error tracking — off when empty |
| `HEARTBEAT_URL` | *(optional)* a Healthchecks.io/UptimeRobot heartbeat URL |
| `RCLONE_REMOTE` | *(optional)* off-site backup copy, e.g. `r2:team-sms-backups` |

## 3. First boot

```bash
docker compose up -d --build       # builds web, admin, api, worker + starts caddy, postgres, redis, backup, uptime
docker compose exec api pnpm exec prisma migrate deploy
docker compose exec api pnpm exec prisma db seed
docker compose exec api pnpm --filter @sms/api create-owner --email you@your-domain.com --name "Your Name" --password '<temp>'
```

Caddy gets the certificates automatically (ports 80/443 must be open — done above).

**Verify**: `https://app.your-domain.com` loads the sign-in; `https://app.your-domain.com/api/health` returns `{"ok":true,...}`; `https://your-domain.com` redirects to the sign-in; `/admin` asks for your session (and 403s for anyone outside `ADMIN_ALLOWED_IPS` when set).

## 4. Connect your Twilio numbers

1. Sign in at `https://app.your-domain.com` with the temp password (change it in Settings › My profile).
2. Settings › Channels → **Connect a new channel** → SMS (with Twilio).
3. Paste the **Account SID** (`AC…`) and **Auth Token**. The API validates them against Twilio before storing, then encrypts them (AES-256-GCM with `ENCRYPTION_KEY`).
4. Pick your number from the account (the numbers are listed from Twilio).
5. The API sets the inbound + status-callback webhook URLs on the number **automatically** — nothing to configure in the Twilio console. (If you want to check: Twilio console → the number → Messaging shows our `/api/v1/webhooks/twilio/<channel>` URLs.)
6. Repeat for a **Messaging Service** (bulk) if you use one — same credentials.
7. Telnyx: API key + (optional) public key; SignalHouse: API key — same screen.

## 5. Backups (nightly, off-site) + the restore test

- The `backup` container dumps the DB nightly at 02:00 UTC into `./backups/`, prunes after `RETENTION_DAYS` (14), and copies to `RCLONE_REMOTE` when set (e.g. a Backblaze B2 / Cloudflare R2 remote: `docker compose exec backup rclone config`).
- **Test the restore monthly**:

```bash
docker compose exec backup bash /usr/local/bin/backup.sh   # take a fresh dump
docker compose run --rm backup bash /usr/local/bin/restore.sh backups/<dump>.sql.gz  # into the live DB, when needed
# and the VERIFIED test (restores into a throwaway DB and checks the counts):
./scripts/restore-test.sh backups/<dump>.sql.gz
```

Restore on a fresh server = copy `.env` + `backups/`, `docker compose up -d`, then `restore.sh`.

## 6. Monitoring

- **Uptime**: the `uptime` container pings `/api/health` every minute and logs downtime; set `HEARTBEAT_URL` to a Healthchecks.io/UptimeRobot URL to get paged when the box is down. Also add an external HTTP monitor on `https://app.your-domain.com/api/health`.
- **Error tracking**: set `SENTRY_DSN` — API/worker errors and client errors (window.onerror → the API's error sink) land in Sentry.
- **Logs**: `docker compose logs -f api worker`.

## 7. Updating

```bash
cd /srv/team-sms && git pull
docker compose up -d --build
docker compose exec api pnpm exec prisma migrate deploy
```

## 8. Security notes

- Sessions are httpOnly + secure cookies with CSRF double-submit tokens.
- Every admin route re-checks the role server-side; every query filters by the signed-in workspace.
- Provider credentials are AES-256-GCM encrypted in the DB; the key lives only in `.env`.
- `/admin` can be IP-locked (`ADMIN_ALLOWED_IPS`); the DB/Redis are not exposed.
- CI runs `pnpm audit` + the full test suite on every push.
