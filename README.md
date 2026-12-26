# Google Scholar Citation Tracker

A Chrome extension that shows your Google Scholar citations growing, in the style you like best.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/google-scholar-citation-t/mokndggbcedhfmjfjhjjoblbekaikepf)

## Features

- Total citations on the toolbar badge, refreshed on a schedule you choose
- Six styles, switched from the popup or in Settings
- What's new since your last visit, your pace, and when to expect the next milestone
- Gains over 10 days, 30 days, 180 days or all time; point at any style to look back in time
- Save any style as a picture
- An editable history, with CSV import and export
- Full backup of history and settings as JSON
- Light and dark mode, eight color themes, and a choice of fonts

## Styles

| Style | What it shows |
| --- | --- |
| Bloom | A dot for every citation, oldest at the centre. Hollow dots are what's left to the next milestone. Slide across the bars to rewind it. |
| Simple | One number, one line |
| Calendar | Days, months or years shaded by citations gained |
| Ridges | A mountain line per month, with a peak for every busy day |
| Poster | The number as large as it goes, filled by its growth curve |
| Journal | A title, an abstract and a Figure 1 |

To add one, write a scene in `styles.js`, list it in `STYLES` and `SCENES`, and give it colors in `palette.js`.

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
| `styles.js` | The six styles |
| `bloom.js` | Draws and animates the bloom |
| `stats.js` | Gains, pace, milestones and arrival dates, worked out from the history |
| `palette.js` | Builds each theme's colors for each style |
| `common.js`, `ui.css`, `pages.css` | Shared storage, formatting and styles |
| `chart.js` | Line chart for the history page and the Simple style |
| `data.js` | Import, export and merge |
