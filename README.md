# Where's My Ride?

A color-matching parking puzzle. You're the dispatcher: send cars, vans and buses out of a crowded lot to the curb, where each picks up riders of its own color. Run out of loading spaces and you're gridlocked.

**Play it: https://xangregg.github.io/wheres-my-ride/**

![Level 4 in play: riders in line along the curb, two buses in the loading spaces, and a parking lot with a deck over part of it](image/game-play-capture.png)

Plain HTML, CSS and JavaScript. There is no build step, and nothing to install to play or to run the main tests.

## Install it

It can run as an app of its own, in its own window and without a connection. Open the address above, then:

- **Mac:** in Safari, File > Add to Dock. In Chrome, the install button in the address bar.
- **iPhone or iPad:** in Safari, Share > Add to Home Screen.

Open the installed game once while online; after that it needs no connection. The app may keep its own saved game and scores, apart from the browser's.

## Run it

Open `index.html` in a browser, or serve the folder:

    python3 -m http.server

Run the tests (Node 20 or later):

    npm test

Play through the coins, power-ups, saving and phone layout in Chrome, about half a minute (run `npm install` once first):

    npm run test:play

Check the traffic in Chrome, about eleven minutes:

    npm run test:browser

## Files

| File | What's in it |
|---|---|
| `index.html` | The page, its styles and the control panel |
| `rules.js` | Game rules, level generator and solver. No drawing, so it also runs in Node |
| `sound.js` | The sounds, made with Web Audio. No files |
| `ui.js` | Drawing, animation, traffic, power-ups, achievements, high scores, stats and saving |
| `sw.js` | Stores the game's files, so that it opens without a connection. A new file has to be added to its list |
| `manifest.webmanifest` | The name, icons and colors of the installed game |
| `font/` | Overpass, the typeface, and its license |
| `favicon.svg`, `apple-touch-icon.png` | The browser tab icon, and the same one for a phone's home screen |
| `preview.png` | The picture in link previews |
| `image/` | The picture shown above, and the icons of the installed game |
| `test/` | Tests for `rules.js`, and for the list in `sw.js` |
| `browser/` | Tests that play the game in Chrome |
| `CLAUDE.md` | Design decisions and working notes, for Claude Code and anyone else picking this up |

## Things to know before changing it

- **Levels come from the venue name and level number.** Any change to the generator in `rules.js` changes the levels for every venue. When you make one, raise `GEN`, so that a saved game in the middle of a level restarts that level instead of loading into the wrong lot.
- **Levels are built backwards from an answer**, so each one can be won with 4 spaces and no power-ups. `level.plan` holds that answer, and the tests replay it. That order exists, but a player can't always work it out: vehicles under a deck and riders far back in the line are out of sight.
- **The rules run ahead of the animation.** A click updates the game state at once, and `ui.js` then plays back a log of what happened.
- **Prices, difficulties and achievements** are the constants at the top of `ui.js`.
- **Saved games, scores and stats** are in the browser's local storage, under `loading-zone-1`, `loading-zone-scores` and `loading-zone-stats` (the game's first name). Renaming the keys would lose them.

## Notes

- The app includes minimal usage tracking with Plausible, which doesn't use cookies. Its [data policy](https://plausible.io/data-policy) describes what is collected.
- Most of the code was written by Claude Opus.

## License

[0BSD](LICENSE), except the font, which has [its own](font/OFL.txt)
