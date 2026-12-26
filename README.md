<p align="center">
  <a href="https://leoii22.com/google-scholar-citation-tracker/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/banner-dark.webp">
      <img src="docs/pictures/banner-light.webp" width="880" alt="Watch your citations grow. Five popups climb a plain wall from left to right, each drawn in a different style: a journal page, an oil-painted hill, a pixel staircase, ink bamboo and watercolor flowers. Then five more take their place.">
    </picture>
  </a>
</p>

<h3 align="center">Google Scholar Citation Tracker</h3>

<p align="center">A Chrome extension that keeps your citation total on the toolbar,<br>and draws how it got there in the style you like best.</p>

<p align="center"><a href="https://chromewebstore.google.com/detail/google-scholar-citation-t/mokndggbcedhfmjfjhjjoblbekaikepf"><img src="docs/pictures/add-to-chrome.png" width="220" alt="Add to Chrome"></a></p>

<p align="center"><a href="https://leoii22.com/google-scholar-citation-tracker/"><b>Try it in your browser</b></a> · ten styles · no account, no tracking · free</p>

<p align="center">
  <a href="https://github.com/Leolty/google-scholar-citation-tracker/releases/latest"><img src="https://img.shields.io/github/v/release/Leolty/google-scholar-citation-tracker?label=release&style=flat-square&labelColor=141413&color=6f6d66" alt="Latest release"></a>
  <a href="https://github.com/Leolty/google-scholar-citation-tracker/actions/workflows/main.yml"><img src="https://img.shields.io/github/actions/workflow/status/Leolty/google-scholar-citation-tracker/main.yml?branch=main&label=tests&style=flat-square&labelColor=141413" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Leolty/google-scholar-citation-tracker?style=flat-square&labelColor=141413&color=6f6d66" alt="MIT License"></a>
  <a href="https://claude.com/claude-code"><img src="https://img.shields.io/badge/built_by-Claude_Code_%C2%B7_Opus_5.6-6f6d66?style=flat-square&labelColor=141413&logo=claude&logoColor=white" alt="Built by Claude Code, Opus 5.6"></a>
</p>

## Ten styles

<table>
  <tr>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/garden.webp" width="150" alt=""><br><b>Garden</b><br>watercolor flowers</td>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/bloom.webp" width="150" alt=""><br><b>Bloom</b><br>a dot for every citation</td>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/arcade.webp" width="150" alt=""><br><b>Arcade</b><br>a pixel staircase</td>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/city.webp" width="150" alt=""><br><b>City</b><br>a screen-printed skyline</td>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/bamboo.webp" width="150" alt=""><br><b>Bamboo</b><br>ink and brush</td>
  </tr>
  <tr>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/hillside.webp" width="150" alt=""><br><b>Hillside</b><br>thick oil paint</td>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/simple.webp" width="150" alt=""><br><b>Simple</b><br>one number, one line</td>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/poster.webp" width="150" alt=""><br><b>Poster</b><br>big type</td>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/journal.webp" width="150" alt=""><br><b>Journal</b><br>your own Figure 1</td>
    <td align="center" valign="top" width="20%"><img src="docs/pictures/ticker.webp" width="150" alt=""><br><b>Ticker</b><br>your citations as a stock</td>
  </tr>
</table>

Each style is its own picture, made its own way. All of them pass one test: cover the numbers, and you can still see where your citations are heading. A button in the popup switches between them, and every one has a night version and works in eight colors.

The history in these pictures is made up. [Put in your own count](https://leoii22.com/google-scholar-citation-tracker/) to see what yours would look like.

## What it tells you

- **What’s new** since you last looked. New citations land as you open the popup: petals in Garden, leaves in Bamboo, coins in Arcade.
- **Where it’s going:** the gain over 10, 30 or 180 days or all time, whether that beats the period before, and roughly when you’ll reach the next round number.
- **Where it came from:** point at any picture, or use the arrow keys, to see what your total was at that point.
- **Something to post:** save any style as a picture.
- **All of it, any time:** a history you can edit, import and export, and a full backup with your settings.

## Install

1. [Add it to Chrome](https://chromewebstore.google.com/detail/google-scholar-citation-t/mokndggbcedhfmjfjhjjoblbekaikepf).
2. Click the puzzle piece in the toolbar and pin it, so your total stays in view.
3. Open the popup and paste the link to your Google Scholar profile.

<details>
<summary>Or run it from this folder</summary>

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose **Load unpacked** and select this folder. There is no build step.

An unpacked extension gets its ID from its folder path. Moving the folder, or removing the extension, leaves its saved data behind, so use **History → Full backup** first.

</details>

## Privacy

Your profile ID, history and settings stay in Chrome’s local storage on your computer. The extension requests your public Google Scholar page to read the total. If you pick a font other than System, it also loads that font from Google Fonts. That’s everything it connects to.

## How the pictures work

| Style | Made with | How it shows the trend |
| --- | --- | --- |
| Bloom | Dots | A dot for every citation, oldest at the centre (above 5,000, each dot stands for a few). The columns below climb with your total; slide along them to rewind the flower. |
| Garden | Watercolor | A row of flowers, each as tall as your total by then and as large as what it gained, with seeds for the citations |
| Arcade | Pixel art | A staircase with you on top of it. New citations are coins. |
| City | Screen print | Towers as tall as your total by then, with windows lit by the citations each one gained |
| Bamboo | Ink and brush | Stalks as tall as your total by then. Every joint is the same number of citations. |
| Hillside | Oil paint | The land is your history, under a sky that turns around the sun |
| Simple | One line | One number, one line |
| Poster | Type | Your count at a few moments, each as large as it was. Bigger number, bigger type. |
| Journal | A printed page | An abstract and a Figure 1, with your current pace carried forward |
| Ticker | A trading screen | Your citations as a stock, with the gain for each range and how it compares with the one before |

They are all drawn in code, on a canvas, with no image files and no libraries. The watercolor, ink, print and oil are mixed pixel by pixel in `paint.js`, then kept in the browser’s cache, so the popup opens at once.

| File | Purpose |
| --- | --- |
| `background.js` | Fetches the count, updates the badge and records history |
| `popup.*`, `history.*`, `options.*` | The three pages |
| `styles.js` | The ten styles |
| `paint.js` | How the watercolor, ink, print and oil are made, pixel by pixel |
| `stats.js` | Gains, trends, pace and milestones, worked out from the history |
| `palette.js` | Builds each theme's colors for each style |
| `common.js`, `ui.css`, `pages.css` | Shared storage, formatting and styles |
| `chart.js` | Line chart for the history page |
| `data.js` | Import, export and merge |
| `docs/` | The [project page](https://leoii22.com/google-scholar-citation-tracker/). It runs the real popup, with `docs/page/chrome.js` standing in for Chrome. |

[Contributing](CONTRIBUTING.md) explains how to try a change and add a style, and the [changelog](CHANGELOG.md) lists what’s new.

## Credits

Designed and written by [Claude Code](https://claude.com/claude-code) (Opus 5.6), directed by [Leolty](https://github.com/Leolty). [MIT License](LICENSE). Not made or endorsed by Google.
