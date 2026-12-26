# Google Scholar Citation Tracker

A Chrome extension that shows your Google Scholar citations growing, in the style you like best.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/google-scholar-citation-t/mokndggbcedhfmjfjhjjoblbekaikepf)

## Features

- Total citations on the toolbar badge, refreshed on a schedule you choose
- Nine styles, switched from the popup or in Settings
- What's new since your last visit, how that compares with the period before, and when to expect the next milestone
- Gains over 10 days, 30 days, 180 days or all time; point at any style to look back in time
- Save any style as a picture
- An editable history, with CSV import and export
- Full backup of history and settings as JSON
- Light and dark mode, eight color themes, and a choice of fonts

## Styles

Every style has to pass one test: cover the numbers, and you can still see where your citations are heading.

| Style | How it shows the trend |
| --- | --- |
| Bloom | A dot for every citation, oldest at the centre (above 5,000, each dot stands for a few). The columns below climb with your total; slide along them to rewind the flower. |
| Garden | A flower for each stretch of time. Its height is your total by then, its size is what that stretch added, and every seed is a citation. |
| Simple | One number, one line |
| Summit | Your total is the mountain. Each band of color is the same number of citations, and the next peak is waiting. |
| Poster | Your count at a few moments, each as large as it was. Bigger number, bigger type. |
| Arcade | A staircase with you on top. New citations are coins. |
| City | A tower for each stretch of time, as tall as your total by then. Its lit windows are what that stretch added. |
| Journal | An abstract and a Figure 1, with your current pace carried forward |
| Ticker | Your citations as a stock, with the gain for each range and how it compares with the one before |

Point at any of them, or use the arrow keys, to look back in time.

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
| `styles.js` | The nine styles |
| `stats.js` | Gains, trends, pace and milestones, worked out from the history |
| `palette.js` | Builds each theme's colors for each style |
| `common.js`, `ui.css`, `pages.css` | Shared storage, formatting and styles |
| `chart.js` | Line chart for the history page |
| `data.js` | Import, export and merge |
