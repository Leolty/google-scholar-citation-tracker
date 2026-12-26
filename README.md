# Google Scholar Citation Tracker

A Chrome extension that tracks your Google Scholar citation count, shows it on the toolbar badge, and charts it over time.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/google-scholar-citation-t/mokndggbcedhfmjfjhjjoblbekaikepf)

## Features

- Total citations on the toolbar badge, refreshed on a schedule you choose
- Charts for 10 days, 30 days, 180 days or all time
- An editable history, with CSV import and export
- Full backup of history and settings as JSON
- Light and dark mode, eight accent colors, and a choice of fonts

## Run it locally

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose **Load unpacked** and select this folder.
3. Open the extension's settings and paste your Google Scholar profile link.

There is no build step. To make a package for the Chrome Web Store, run `./package.sh`.

An unpacked extension gets its ID from its folder path. Moving the folder, or removing the extension, leaves its saved data behind, so use **History → Full backup** first.

## Data

Your profile ID, history and settings stay in Chrome's local storage. The extension requests your public Google Scholar page. If you pick a font other than System, it also loads that font from Google Fonts.

## Files

| File | Purpose |
| --- | --- |
| `background.js` | Fetches the count, updates the badge and records history |
| `popup.*`, `history.*`, `options.*` | The three pages |
| `common.js`, `ui.css` | Shared storage, formatting, theme and styles |
| `chart.js` | SVG line chart |
| `data.js` | Import, export and merge |
