#!/bin/sh
# Puts the project page together in dist/site: the page from docs/, and in app/ the extension's
# own popup, unchanged except for docs/page/chrome.js, which stands in for Chrome.
set -e
cd "$(dirname "$0")"
version=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' manifest.json)
rm -rf dist/site
mkdir -p dist/site/app
cp -R docs/index.html docs/page docs/pictures dist/site/
cp icons/icon128.png dist/site/icon.png
cp palette.js paint.js styles.js common.js stats.js chart.js popup.js popup.css ui.css dist/site/app/
awk '{ print } /<title>/ { print "  <script src=\"../page/chrome.js\"></script>" }' popup.html > dist/site/app/popup.html
for file in index.html page/chrome.js; do
  sed "s/VERSION/$version/g" "docs/$file" > "dist/site/$file"
done
echo "dist/site"
