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
# Deep links (/inbox/<id>, /bulk/<id>, …) on static hosting: GitHub Pages
# serves this stub ONCE — it stashes the full path and forwards to the
# nearest prerendered ancestor (the route's own segment root); that page
# consumes the stash IN PLACE (no router navigation to un-prerendered URLs).
cat > site-out/404.html <<HTML
<!doctype html><meta charset="utf-8"><script>
(function(){
  var base = "/${REPO_NAME}";
  var segs = ["inbox","archive","trash","contacts","bulk","channels","calls","chat","auto-actions","follow-ups","login","accept-invite","settings","templates","admin","dev"];
  var p = location.pathname;
  // Never stash our own page (this file can be re-served by the router).
  if (p.indexOf(base) !== 0 || p.indexOf("404.html") !== -1) { location.replace(base + "/"); return; }
  var rest = p.slice(base.length);
  var seg = rest.split("/")[1];
  var ancestor = base + "/";
  for (var i = 0; i < segs.length; i++) {
    if (seg === segs[i]) { ancestor = base + "/" + seg + "/"; break; }
  }
  try { sessionStorage.setItem("__ghp", rest + location.search); } catch (e) {}
  location.replace(ancestor);
})();
</script>
HTML
touch site-out/.nojekyll

echo "✓ site-out/ ready — preview with: npx serve site-out"
