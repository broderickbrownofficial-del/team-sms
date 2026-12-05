#!/usr/bin/env bash
# Opens a free temporary public link to the local preview using a
# Cloudflare Tunnel quick tunnel (cloudflared). No account, no config.
# Mock data only — nothing real is stored or sent.
# STOP: Ctrl+C (the tunnel closes with it).
set -euo pipefail

cd "$(dirname "$0")/.."

ARCH=$(uname -m)
case "$ARCH" in
  x86_64) CF_ARCH="amd64" ;;
  aarch64 | arm64) CF_ARCH="arm64" ;;
  *) echo "Unsupported architecture: $ARCH"; exit 1 ;;
esac
OS=$(uname -s | tr '[:upper:]' '[:lower:]')

BIN="/tmp/cloudflared"
if [ ! -x "$BIN" ]; then
  echo "Downloading cloudflared ($OS/$CF_ARCH)…"
  curl -sL -o "$BIN" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-$OS-$CF_ARCH"
  chmod +x "$BIN"
fi

WEB_PORT="${WEB_PORT:-3000}"
echo ""
echo "———————————————————————————————————————"
echo "  Public preview: opening tunnel to http://localhost:$WEB_PORT"
echo "  (Ctrl+C to stop; mock data only — nothing real is sent)"
echo "———————————————————————————————————————"
exec "$BIN" tunnel --url "http://localhost:$WEB_PORT" 2>&1 | grep --line-buffered -oE "https://[a-z0-9-]+\.trycloudflare\.com" | while read -r url; do
  echo ""
  echo "  ➜ Share this link: $url"
  echo ""
done
