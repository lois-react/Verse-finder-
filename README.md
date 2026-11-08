# Verse Finder

A desktop Bible verse projector (King James Version) for Mac and Windows. Works fully offline: the Bible text and fonts ship inside the app.

## Using it

Type a reference in the box and press **Enter** to put it on screen.

| Type | Gets you |
| --- | --- |
| `jn 3 16`, `John 3:16`, `rev 21:4` | A verse |
| `ps 23` | A whole chapter (verse 1 selected) |
| `1 cor 13 4-7` | A range |
| `17` | Verse 17 of the current chapter |
| `5:3` | Chapter 5, verse 3 of the current book |
| `living water` | Word search (start with `"` to force a word search) |

While presenting:

| Key | Does |
| --- | --- |
| ← → (or Page Up / Page Down, Space) | Previous / next verse |
| Shift + ← → | Previous / next chapter |
| A number | Jump to that verse (full-screen mode) |
| B | Blank the screen (press again to bring it back) |
| Esc | Stop presenting |

Three backgrounds: night blue, black and paper.

### Two screens

When a projector or second monitor is connected, **Present** (or Enter) opens the verse full screen on it automatically, and this window stays on the laptop so you can keep searching. The header shows which screen is the projector. To choose a different one, use **Present › Projector Screen**. Plugging the projector in while you are already presenting moves the verse onto it.

With only one screen, Present fills the laptop screen instead, like the original page. Esc brings you back.

On a Mac, set the displays to **Extend**, not **Mirror** (System Settings › Displays). With mirroring, the Mac reports one screen and Verse Finder uses full-screen mode, which also works.

### Shortcuts that work from any app

These work even when another app (slides, a browser) is in front:

| Shortcut | Does |
| --- | --- |
| Ctrl + Alt + → / ← (Mac: ⌃⌥→ / ⌃⌥←) | Next / previous verse |
| Ctrl + Alt + Shift + → / ← | Next / previous chapter |
| Ctrl + Alt + B (Mac: ⌃⌥B) | Blank / unblank |

If another app already uses one of these, Verse Finder says so under the preview. To change them, edit `GLOBAL_SHORTCUTS` at the top of `main/main.js`.

## Installing

Download the installer from the **Actions** tab on GitHub (the latest **Build installers** run, under *Artifacts*):

- **Mac:** `Verse Finder-1.0.0-universal.dmg` (Apple silicon and Intel). Open it and drag Verse Finder into Applications.
- **Windows:** `Verse Finder Setup 1.0.0.exe`.

The builds are not code-signed, so the first launch shows a warning:

- **Mac:** "Verse Finder can't be opened" / "unidentified developer". Control-click the app in Applications, choose **Open**, then **Open** again. If there is no Open button, go to System Settings › Privacy & Security and click **Open Anyway**.
- **Windows:** SmartScreen says "Windows protected your PC". Click **More info**, then **Run anyway**.

To get rid of these warnings you need an Apple Developer ID certificate and a Windows code-signing certificate; electron-builder picks them up through the `CSC_LINK` / `CSC_KEY_PASSWORD` environment variables.

## Development

Needs Node.js 22 or newer.

```sh
npm install
npm start          # run the app
npm test           # parser tests
npm run dist:mac   # build the .dmg (must run on a Mac)
npm run dist:win   # build the .exe (on Windows; on Mac/Linux it needs Wine)
```

`npm run dist:*` runs the tests first and stops if any fail. Installers land in `dist/`.

### Layout

```
data/kjv.json          Bible text: [[book, [[verse, …] chapter, …]], …]
main/main.js           Electron main: loads the Bible once, windows, displays, global shortcuts, menu
main/preload.js        Safe bridge between the windows and the main process
src/index.html, app.*  Operator window (search, list, preview, controls)
src/projector.*        Projector window (just the slide)
src/shared/bible.js    Reference parser, word search, verse/chapter stepping (also used by the tests)
src/shared/slide.*     Slide drawing and text fitting, shared by preview, projector and full-screen mode
src/fonts/             Figtree and Literata (SIL Open Font License)
test/parser.test.js    Parser and search tests
build/icon.png         App icon
```

The main process reads `data/kjv.json` once at launch and keeps it in memory. The operator window gets it once at startup and builds the search index then, so searches never reload anything.
