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
# Pages mode: deep paths come from the 404 fallback + client router, so the
# catch-alls prerender the base path only.
for f in apps/web/src/app/\(app\)/inbox/\[\[...id\]\]/page.tsx \
         apps/web/src/app/\(app\)/archive/\[\[...id\]\]/page.tsx \
         apps/web/src/app/\(app\)/trash/\[\[...id\]\]/page.tsx \
         apps/web/src/app/\(app\)/contacts/\[\[...path\]\]/page.tsx; do
  sed -i 's|export function generateStaticParams|export const dynamicParams = false;\nexport function generateStaticParams|' "$f"
done
pnpm --filter @sms/web build
for f in apps/web/src/app/\(app\)/inbox/\[\[...id\]\]/page.tsx \
         apps/web/src/app/\(app\)/archive/\[\[...id\]\]/page.tsx \
         apps/web/src/app/\(app\)/trash/\[\[...id\]\]/page.tsx \
         apps/web/src/app/\(app\)/contacts/\[\[...path\]\]/page.tsx; do
  sed -i 's|export const dynamicParams = false;\n||' "$f"
  sed -i '/^export const dynamicParams = false;$/d' "$f"
done

echo "▸ admin panel → /${REPO_NAME}/admin/"
cd apps/admin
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
cp -r apps/web/out/* site-out/
cp -r apps/admin/out/* site-out/admin/
# Deep links (/inbox/<id>, /bulk/<id>, …) on static hosting: the client
# router takes over when GitHub Pages serves the fallback.
cp site-out/index.html site-out/404.html
touch site-out/.nojekyll

echo "✓ site-out/ ready — preview with: npx serve site-out"
