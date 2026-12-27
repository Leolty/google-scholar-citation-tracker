# Contributing

Bug reports, ideas, new styles and pull requests are all welcome.

## Reporting a bug

[Open an issue](https://github.com/Leolty/google-scholar-citation-tracker/issues/new/choose) and say what you did, what you saw and what you expected. The version is on the extension’s card in `chrome://extensions`. A screenshot helps a lot.

## Trying it out

The extension is plain JavaScript, HTML and CSS, with no dependencies and no build step, and it should stay that way.

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose **Load unpacked** and select this folder.
3. After a change, click **Reload** on the extension’s card.

```sh
node --test tests/        # runs the tests
./site.sh                 # puts the project page together in dist/site
./package.sh              # makes the Web Store package in dist/
```

The project page runs the same popup in the browser, with `docs/page/chrome.js` standing in for Chrome. To see it, run `./site.sh`, then `python3 -m http.server -d dist/site`. That is also the quickest way to try a style with different histories.

## Adding a style

A style needs its own subject and its own technique: no two should look like the same picture drawn differently. It also has to pass one test. Cover the numbers, and you should still see whether citations are speeding up, steady or slowing down.

1. Write a scene in `styles.js`. `plan` works out where everything goes, and `paint` draws it.
2. List it in `STYLES`, with its kind, and in `SCENES`. The menu shows four of each kind, so a new one means rethinking a row.
3. Give it colors for day and night in `palette.js`, a layout in `popup.css` if it needs one, a small picture in `MINI_CHARTS`, and a line in `ABOUT` in `docs/page/page.js`.
4. Try it with a handful of citations and with tens of thousands, in every range.

## Releasing

1. Put the new version into `manifest.json`, and what is new into `CHANGELOG.md`.
2. Run `./package.sh`, upload the zip to the Chrome Web Store, and attach it to a GitHub release.
