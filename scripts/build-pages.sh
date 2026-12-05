#!/usr/bin/env bash
# Static GitHub Pages build: team app at the root, admin panel under /admin.
# PREVIEW_PAGES=1 switches both apps to output: export with basePath /<repo>.
set -euo pipefail
cd "$(dirname "$0")/.."

REPO_NAME="${REPO_NAME:-team-sms}"
export PREVIEW_PAGES="1"
export REPO_NAME

echo "▸ shared + mock"
pnpm --filter @sms/shared build
pnpm --filter @sms/mock typecheck

echo "▸ web (team app) → /${REPO_NAME}/"
# Static config swap (env-ternary configs get cached by jiti and silently
# keep the previous mode). Deep paths are gone in pages mode — ids travel in
# the query string — so the catch-alls only prerender their base paths.
cd apps/web
# jiti caches the transformed config — purge it so the pages config is always used fresh
rm -rf node_modules/.cache ../../node_modules/.cache
mv next.config.ts next.config.prod.ts
restore_web_cfg() { mv next.config.prod.ts next.config.ts; }
trap restore_web_cfg EXIT
cp next.config.pages.ts next.config.ts
pnpm exec next build
restore_web_cfg
trap - EXIT
cd ../..

echo "▸ admin panel → /${REPO_NAME}/admin/"
cd apps/admin
rm -rf node_modules/.cache ../../node_modules/.cache
mv next.config.ts next.config.prod.ts
restore_cfg() { mv next.config.prod.ts next.config.ts; }
trap restore_cfg EXIT
cp next.config.pages.ts next.config.ts
pnpm exec next build
restore_cfg
trap - EXIT
cd ../..

echo "▸ combine into site-out/"
rm -rf site-out
mkdir -p site-out/admin
# With distDir=.next-pages the export lands inside that distDir.
cp -r apps/web/.next-pages/* site-out/
cp -r apps/admin/.next-pages/* site-out/admin/
# Deep paths no longer exist in pages mode (ids travel in the query string),
# so 404.html is a plain page — no redirects, no loops.
cat > site-out/404.html <<HTML
<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page not found</title>
<style>body{font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#f1f4f8;color:#0b1220;margin:0}div{text-align:center;padding:2rem;border:1px solid #d7dee8;border-radius:16px;background:#fff}</style>
</head><body><div><h1>Page not found</h1><p>This preview only serves the routes linked in the app.</p><p><a href="/${REPO_NAME}/">Open the app</a></p></div></body></html>
HTML
touch site-out/.nojekyll

# The pages build clobbers apps/*/.next — restore the normal preview builds.
echo "▸ restore normal builds (next start previews)"
pnpm --filter @sms/web exec next build 2>&1 | tail -1 >/dev/null
pnpm --filter @sms/admin exec next build 2>&1 | tail -1 >/dev/null

echo "✓ site-out/ ready — preview with: npx serve site-out"
