#!/bin/sh
# Builds the Chrome Web Store package in dist/ from an explicit list of files.
set -e
cd "$(dirname "$0")"
version=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' manifest.json)
out="dist/google-scholar-citation-tracker-$version.zip"
mkdir -p dist
rm -f "$out"
zip -qX "$out" manifest.json background.js common.js palette.js stats.js chart.js paint.js styles.js data.js \
  ui.css pages.css popup.html popup.css popup.js history.html history.js options.html options.js \
  icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png
echo "$out"
