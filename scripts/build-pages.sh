#!/usr/bin/env bash
# Static build for GitHub Pages: temporarily moves server-only API routes aside.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .pages-tmp
mv src/app/api .pages-tmp/api
trap 'mv .pages-tmp/api src/app/api; rmdir .pages-tmp' EXIT
node maps/build.mjs
# Field Intelligence: its workspace, and dated copies of the agency files that answer no browser.
# A file that can't be fetched never holds up a release. With the feature switched off neither goes along.
rm -rf public/intelligence
if [ "${NEXT_PUBLIC_FIELD_INTELLIGENCE:-}" = off ]; then
  rm -rf public/field-data
else
  if [ -f scripts/build-field.mjs ]; then node scripts/build-field.mjs
  else node field/build.mjs && mkdir -p public/intelligence && cp field/dist/index.html public/intelligence/; fi
  if [ -f scripts/field/copies.mjs ]; then node scripts/field/copies.mjs || echo "The agency copies weren't refreshed."; fi
fi
export NEXT_PUBLIC_BUILD_ID="$(git rev-parse --short HEAD 2>/dev/null || echo local)-$(date -u +%m%d%H%M)"
PAGES=1 npx next build
touch out/.nojekyll
printf '{"build":"%s"}\n' "$NEXT_PUBLIC_BUILD_ID" > out/build.json
node scripts/stamp-sw.cjs
if [ "${NEXT_PUBLIC_PREVIEW:-}" = 1 ]; then node scripts/preview/finish.mjs; fi
echo "Static site in ./out"
