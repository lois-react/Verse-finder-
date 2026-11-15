# Verse Finder

A church projection app for Mac and Windows: Bible verses in seven versions, songs and hymns, slides for announcements and testimonies, a running-order queue, and service notes. Works fully offline: the Bible texts and fonts ship inside the app.

## Tabs

- **Bible**: type a reference or search words (below). Pick the version at the top left.
- **Songs**: a built-in **hymn book** of 172 public-domain hymns (from the [Open Hymnal Project](http://openhymnal.org/)), plus the church's own songs. Search by title or any line. Leave an empty line between verses; a first line like `Chorus` or `Verse 2` names the part without projecting it. Editing a hymn saves the church's own copy.
  - **Getting the words:** in the song editor, type the title and click **Search lyrics**. A browser window opens; open a lyrics page, highlight the words, and click **Use highlighted words**. They come in tidied and split into parts. If the church has a CCLI licence, download songs from SongSelect (Lyrics .txt or .usr) and use **Import**; several files at once is fine. Title, writers and the CCLI song number come in automatically. Most modern worship songs are copyrighted: project them under the church's CCLI licence.
- **Slides**: anything else, such as a welcome message, announcements or the list of names for testimonies. An empty line starts a new slide.
- **Notes**: type notes during the service and click ☆ to highlight the preacher's key points. Verses and songs you put on screen are added automatically. **Copy notes** gives a tidy summary to paste into WhatsApp or email; **Save as file** saves it as a text file.

**Queue** (right side): before or during the service, pick a verse, song or slide and click **+ Queue** (or press Q). Click an item in the queue to send it live, then use the arrows as usual. Reorder with ↑ ↓.

Songs, slides, notes and the queue are saved on the computer automatically. **Export all** (Songs or Slides tab) saves every song and slide set to one file; **Import** on another computer adds them there.

## Bible versions

All seven are in the public domain, so the church may project them freely:

| Version | Notes |
| --- | --- |
| King James Version (KJV) | 1769 text |
| Berean Standard Bible (BSB) | Modern English; placed in the public domain in 2023 |
| New Heart English Bible (NHEB) | Modern English |
| American Standard Version (ASV) | 1901 |
| Bible in Basic English (BBE) | Very simple English |
| Young's Literal Translation (YLT) | Word-for-word |
| Darby Bible | 1889 |

Every version uses the KJV's verse numbering, so `jn 3 16` is the same verse in all of them. A few modern versions leave out some verses (for example Acts 8:37); the slide then says so. Texts come from [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases) and are converted with `scripts/convert-bible.js`.

### Publisher versions (NKJV, NIV, AMP…) through API.Bible

Versions owned by publishers can't be built in, but [API.Bible](https://api.bible) lets churches use many of them free with a key (the free plan allows up to 3 publisher versions and 5,000 chapter loads a month, non-commercial):

1. Sign up at api.bible, create an app and copy its API key.
2. In Verse Finder, open the version list and choose **More versions (NKJV, NIV, AMP…)**.
3. Paste the key, click **Check key**, tick the versions and click **Save**.

These versions need the internet during the service. Chapters load when you type the reference (about a second) and are kept in memory only, as the publishers require; the slide shows the publisher's copyright line. Word search finds verses using the KJV wording and shows them in the chosen version. The key is stored on the computer in the app's data folder (`apibible.json`).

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

Three backgrounds: night blue, black and paper. Songs and slides use the same keys; while one is on screen, typing a number jumps to that slide.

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
data/*.json            Bible texts (kjv, bsb, nheb, asv, bbe, ylt, darby): [[book, [[verse, …] chapter, …]], …]
main/main.js           Electron main: loads the Bible once, windows, displays, global shortcuts, menu
main/preload.js        Safe bridge between the windows and the main process
src/index.html, app.*  Operator window (search, list, preview, controls)
src/library-panel.js   Songs and Slides tabs, and the song editor
src/notes-panel.js     Notes tab
src/online-dialog.js   "More versions" window (API.Bible key and version choice)
src/shared/online-bible.js  Versions loaded from API.Bible, chapter by chapter
src/projector.*        Projector window (just the slide)
src/shared/bible.js    Reference parser, word search, verse/chapter stepping (also used by the tests)
src/shared/library.js  Splitting words into slides, song search, notes summary (also used by the tests)
src/shared/slide.*     Slide drawing and text fitting, shared by preview, projector and full-screen mode
src/fonts/             Figtree and Literata (SIL Open Font License)
test/*.test.js         Parser, versions, songs and notes tests
scripts/convert-bible.js  Converts a downloaded Bible into the app's format
scripts/convert-hymns.js  Builds data/hymns.json from the Open Hymnal Project
build/icon.png         App icon
```

The main process reads `data/kjv.json` once at launch (other versions the first time they are picked) and keeps them in memory. The operator window builds each version's search index once, so searches never reload anything. Songs, slides, notes and the queue are JSON files in the app's data folder (Mac: `~/Library/Application Support/Verse Finder`, Windows: `%APPDATA%\Verse Finder`).
