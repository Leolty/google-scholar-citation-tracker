# Google Scholar Citation Tracker

A Chrome extension that turns your Google Scholar citations into a bloom: one dot per citation, oldest at the centre, newest at the rim.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/google-scholar-citation-t/mokndggbcedhfmjfjhjjoblbekaikepf)

## Features

- Total citations on the toolbar badge, refreshed on a schedule you choose
- A bloom of every citation, with what's new since your last visit arriving as you watch
- Hollow dots around the edge for what's left to the next milestone, and a date to expect it
- Gains over 10 days, 30 days, 180 days or all time; slide across them to rewind the bloom
- Point at any dot to see which citation it was and when it arrived
- Save the bloom as a picture
- An editable history, with CSV import and export
- Full backup of history and settings as JSON
- Light and dark mode, eight color themes, and a choice of fonts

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
| `bloom.js` | Draws and animates the bloom |
| `stats.js` | Gains, pace, milestones and arrival dates, worked out from the history |
| `palette.js` | Builds each theme's colors |
| `common.js`, `ui.css`, `pages.css` | Shared storage, formatting and styles |
| `chart.js` | Line chart on the history page |
| `data.js` | Import, export and merge |
