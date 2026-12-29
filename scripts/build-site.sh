#!/bin/sh
set -eu

# Keep dependencies outside the public static output directory.
export PAGEFIND_PREFIX=/tmp/pf
export SHARE_PREFIX="$PAGEFIND_PREFIX"
npm install --prefix "$PAGEFIND_PREFIX" pagefind@1.6.0 @napi-rs/canvas@0.1.100 pretendard@1.3.9 --no-save --no-audit --no-fund
node scripts/build-archive-index.mjs
node scripts/prepare-home-routes.mjs
node scripts/build-share-images.mjs
node scripts/build-report-thumbs.mjs
