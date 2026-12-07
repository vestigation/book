# Bookcraft

**Turn any document into a book you can hold, flip, and listen to.**

Bookcraft is a single-file web app that takes a PDF, Word document, EPUB, or plain text and typesets it as a realistic hardback: a cloth cover, a hinged board that swings open, pages that curl or flip, a page-edge that thins as you read, and a back cover when you reach the end. It can also read the book aloud, play ambient music, take notes, and export the result.

There is no build step, no server, and no account. Open `index.html` in a browser and you are running the app.

---

## Table of contents

- [Quick start](#quick-start)
- [Phones and tablets](#phones-and-tablets)
- [Features](#features)
- [Books shelf and GitHub hosting](#books-shelf-and-github-hosting)
- [Supported formats](#supported-formats)
- [First-run defaults](#first-run-defaults)
- [Using the book](#using-the-book)
- [Customization](#customization)
- [Narration and music](#narration-and-music)
- [Exporting](#exporting)
- [Privacy and data](#privacy-and-data)
- [Optional AI features](#optional-ai-features)
- [Project structure](#project-structure)
- [External dependencies](#external-dependencies)
- [Browser support](#browser-support)
- [Known limitations](#known-limitations)
- [Contributing](#contributing)
- [License](#license)

---

## Quick start

1. Download `index.html`.
2. Open it in a modern browser (double-click, or serve it locally).
3. Click **Try a sample** to see a short demo book, or drop in one of your own files.

To serve it locally instead of opening the file directly:

```bash
# any static server works
python3 -m http.server 8080
# then visit http://localhost:8080/index.html
```

An internet connection is needed on first load, because the document parsers, fonts, icons, and the optional neural voice are loaded from CDNs (see [External dependencies](#external-dependencies)).

---

## Books shelf and GitHub hosting

Put PDFs in a `books/` folder next to `index.html` and they appear in a **Books** section in the left sidebar. Click it and your books are listed in the right sidebar (searchable, alphabetical). The same list also appears at the top of the **Library** dialog.

```
your-repo/
├── index.html
├── make-manifest.py
├── .github/workflows/books-manifest.yml
└── books/
    ├── books.json        # generated list of your PDFs
    ├── Atomic habits.pdf
    └── ...
```

### Publish it so it works from anywhere

1. Push the whole folder to a GitHub repository.
2. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, and save.
3. Visit `https://<your-username>.github.io/<repo-name>/`. Anyone with the link sees your shelf and can read any book.

### Adding or removing books

Add or delete PDFs in `books/` and push. The included GitHub Action regenerates `books/books.json` automatically. To do it by hand: `python3 make-manifest.py`.

If `books.json` is missing, the app falls back to listing the folder through the GitHub API (on `github.io`) or the server's directory listing (local servers), so the shelf still works.

### Why it stays fast

- Opening the page loads **one small JSON list**. No PDF is downloaded until you click it.
- A book is downloaded **once**, converted in the browser, and saved on that device. Opening it again is instant and makes no network request.
- Nothing is prefetched, so a large collection does not slow down the page or the computer.
- The first open of a long book takes a few seconds while it is typeset. Progress is shown.

### Categories

The Books panel opens on a grid of category tiles. Tap one to see its books, and use the **Categories** button (or Esc) to go back. Typing in the search box searches every book. Categories are worked out automatically from the title (Classics, Business, Self-Growth, History & Society, Romance, Sci-Fi & Fantasy, Mystery & Thriller), and anything unmatched goes to **More Books**.

To choose categories yourself, add an optional `books/categories.json`. Each name maps to words found in the file names:

```json
{
  "Classics": ["gatsby", "sherlock", "pride"],
  "Favorites": ["atomic habits", "naval"]
}
```

This file takes priority over the automatic rules, and it is not touched when you regenerate `books.json`. Every book also gets its own cover design (colors, layout, and typeface) chosen from its file name.

### Things to know

- **Reading position is per device.** The books are available everywhere, but each browser remembers its own page, bookmarks, and notes. Syncing progress across devices needs a backend, which this project does not have.
- **GitHub limits:** a single file over 100 MB cannot be pushed, and a Pages site should stay under about 1 GB.
- **Public means public.** A GitHub Pages site and the files in it can be downloaded by anyone who has the link. Only publish books you have the right to share.
- Scanned (image-only) PDFs are slower because each page is OCR'd.
- Opening `index.html` straight from disk (`file://`) cannot list the folder. Use GitHub Pages or any local server (`python3 -m http.server`).

---

## Phones and tablets

The layout adapts to the screen:

| Screen | Layout |
| --- | --- |
| Phone, portrait | Book fills the screen, a swipeable strip of sections along the bottom, panels open as a bottom sheet (drag down or tap outside to close), a **Library** button in the header |
| Phone, landscape | Book on the right, a slim section rail on the left, panels slide in from the side |
| Tablet, portrait | Section list on the left, panels slide in as a drawer |
| Tablet, landscape and desktop | Both sidebars visible and collapsible |

Tap the cover to open the book and tap a page edge (or swipe) to turn pages. Controls are touch-sized, text fields do not trigger iOS zoom, and the app respects notches and the home-bar area.

---

## Features

**A physical-feeling book**
- Hardcover with a hinged front board that swings open and closed, with a gloss pass, cloth spine, and gilt frame.
- Page-block thickness on both sides that grows and shrinks as you move through the book.
- A back cover you can flip to at the final page, built from your actual front cover so the colors, pattern, and title font match.
- Five page-turn styles: Page Curl, Hard Flip, Glide, Soft Fade, and Instant. Drag a page corner to curl it by hand.
- Spread (two-page) and single-page layouts, chosen automatically from the window size or set manually.

**Reading tools**
- Eight paper themes, from Ivory and Gallery White to True Black.
- Eight typefaces, including Literata, EB Garamond, Fraunces, and Atkinson Hyperlegible, with Arabic-capable fallbacks.
- Adjustable text size, leading, margins, justification, drop caps, and paper grain.
- Chapters, a contents panel, a page slider, bookmarks, and a reading-time estimate.
- A notes panel with Markdown export.

**Listening**
- Read-aloud narration with a neural voice (Kokoro) or your browser's built-in voices.
- Ambient music.
- Double-click a sentence to start narrating from that spot.

**Presentation**
- 15 camera presets for the cover, opening, and end of the book (the reading view always stays flat so page turns stay accurate).
- A set of desk backdrops, including solid colors and gradients.
- Fully customizable covers, plus a 3D cover editor.

**Library**
- A **Books** shelf that lists the PDFs hosted in your repository.
- Multiple books in a local library with saved reading position.
- Backup and restore of your whole library as JSON.

---

## Supported formats

**Import**

| Type | Extensions |
| --- | --- |
| Documents | `.pdf`, `.docx`, `.doc`, `.odt`, `.rtf`, `.pptx` |
| E-books | `.epub`, `.fb2` |
| Text and markup | `.txt`, `.md`, `.markdown`, `.html`, `.htm`, `.tex`, `.csv`, `.json`, `.xml`, `.log`, `.srt` |
| Images | Any image type, read with OCR |

Scanned PDFs and images are processed with OCR (Tesseract). OCR language is configurable.

**Export**

| Format | Notes |
| --- | --- |
| EPUB | Your typeset book as a standard e-book |
| Markdown | Plain-text version of the content |
| WAV | Chapter audio from the narration engine |
| JSON | Full backup that can be restored in the app |

---

## First-run defaults

New users start with a curated look so the first impression shows off the app:

| Setting | Default |
| --- | --- |
| Cover | Charcoal Gold |
| Desk backdrop | Dune |
| Page turn | Hard Flip |
| Camera | Flat (off) |

These only apply when nothing has been saved yet. Anything a user changes is stored in their browser and takes priority.

To change the defaults for your own deployment, edit the `DEFAULTS` object in `index.html`:

```js
const DEFAULTS = {
  ...TEMPLATES[0].st, cover: 'charcoal', backdrop: 'sand', turn: 'flip', margin: 46,
  layout: 'auto', turnMs: 780, sound: true, chapterBreak: true,
  // ...
};
```

Cover, backdrop, and turn IDs are listed in the `COVERS`, `BACKDROPS`, and `TURNS` arrays. The default camera is set where the camera director falls back with `App.st.camera || 'flat'`.

---

## Using the book

| Action | How |
| --- | --- |
| Open the cover | Click the cover, or press the play/next control |
| Turn a page | Tap or click the outer edge of a page, swipe, or use the arrow keys |
| Curl a page by hand | Drag a page corner |
| Go to the back cover | On the last page, use **Flip to back cover** or press the right arrow key |
| Return from the back cover | Click the back cover, press Esc or either arrow key, or use **Back to book** |
| Narrate from a sentence | Double-click the sentence |
| Jump anywhere | Use the page slider or the contents panel |

The control bar at the bottom provides first page, previous, play/pause narration, next, contents, music, bookmark, notes, and full screen.

---

## Customization

Everything is available from the right-hand **Variants** panel after picking a component on the left.

- **Page Turn:** choose the turn style and speed.
- **Themes and fonts:** paper color, ink, typeface, size, leading, margins.
- **Cover:** pick a preset or open the 3D cover editor to change title, subtitle, author, colors, pattern, finish, title font, artwork, spine text, emblem, back-cover blurb, barcode, and page-edge color.
- **Desk:** solid colors, gradients, or a custom gradient.
- **Camera:** 15 presets, plus an **Auto camera while reading** toggle. Choose **Flat (off)** to disable camera motion entirely.
- **Layout:** Auto, Spread, or Single.

---

## Narration and music

Narration supports two engines:

- **Kokoro** (default): a neural text-to-speech model loaded in the browser. It sounds natural but downloads a model on first use, so the first narration takes longer.
- **System voices:** your browser's built-in speech synthesis. Faster to start, quality depends on your operating system.

Rate and voice are adjustable. Chapter audio can be exported as WAV.

---

## Exporting

Open **Export** in the top-right corner, choose a file name and a format (EPUB, Markdown, WAV, or JSON), and download. Notes can be exported separately as Markdown from the notes panel.

---

## Privacy and data

- Documents are parsed **in your browser**. Files are not uploaded to any server by Bookcraft.
- Your library is stored locally using IndexedDB (`bookmax`), and settings in `localStorage` (`bookmax.settings`).
- Clearing site data for the page removes your library and settings. Use the JSON backup if you want to keep them.
- The only network traffic is loading libraries, fonts, and the Kokoro model from CDNs, plus requests made by the optional AI features if you enable them.

---

## Optional AI features

Bookcraft includes optional writing helpers, such as drafting cover copy and rewriting a paragraph. They call the Anthropic Messages API directly from the browser.

- Add your own API key in the app's AI settings. It is stored in `localStorage` under `bookmax.ai` and sent only to the endpoint you configure.
- Without a key, the app falls back to a simple offline draft.
- A key stored in the browser is visible to anyone with access to that browser profile. Use a key with a spending limit, or point the app at your own proxy by setting a custom URL.

---

## Project structure

Bookcraft is intentionally one file.

```
index.html   # markup, styles, and all application logic
README.md
```

Inside `index.html`, rough landmarks to search for:

| Area | What to look for |
| --- | --- |
| Constants | `THEMES`, `FONTS`, `TURNS`, `BACKDROPS`, `COVERS`, `TEMPLATES`, `DEFAULTS` |
| Book engine | the `View` object: `layout`, `frame`, `paint`, `begin`, `apply`, `go` |
| Cover hinge | the `bc-cover-hinge` style and `bc-fixes` script |
| Camera | `CAMS` and the `Camera` director |
| Back cover | the `bc-fix-v2` style and script |
| Parsers | the `LIBS` table of lazily loaded libraries |

Later style and script blocks intentionally override earlier ones (several use `!important`). When changing book visuals, check the **last** matching rule in the file.

---

## External dependencies

Loaded from CDNs at runtime; nothing is bundled.

| Library | Purpose |
| --- | --- |
| pdf.js | PDF parsing |
| mammoth | `.docx` parsing |
| JSZip | EPUB and other zipped formats, EPUB export |
| Tesseract.js | OCR for scans and images |
| kokoro-js | Neural text-to-speech |
| Tabler Icons | Interface icons |
| Google Fonts | Typefaces |

For offline or locked-down use, self-host these files and update the URLs in the `LIBS` table and the font and icon links.

---

## Browser support

Use a current version of Chrome, Edge, Firefox, or Safari. The 3D book relies on CSS 3D transforms, `backface-visibility`, and `color-mix()`. Kokoro narration needs a browser with WebAssembly and, for best speed, WebGPU; otherwise use a system voice.

Animations respect the `prefers-reduced-motion` setting.

---

## Known limitations

- A white line can appear along the bottom edge of the closed cover in some browsers. It has not been reproduced in testing, so it is still open. If you see it, please file an issue with your browser, window size, cover, and camera setting, and the class name of the element (right-click, Inspect).
- Very large PDFs can be slow to parse and may use significant memory.
- Complex layouts (multi-column PDFs, heavy tables, equations) are reflowed as text and may lose their original structure.
- Camera presets tilt the cover and end views only. The reading view is kept flat on purpose so page-turn hit areas stay accurate.
- The back-cover flip has been checked in spread layout; single-page layout works but has had less visual testing.

---

## Contributing

Issues and pull requests are welcome.

1. Fork the repository and create a branch.
2. Open `index.html` directly in a browser; there is nothing to build.
3. Test on both a wide window (spread layout) and a narrow one (single layout), with the camera set to a tilted preset and to Flat.
4. Include a screenshot or short clip for visual changes.

When reporting a bug, please include your browser and version, window size, the book format, and the cover, desk, camera, and page-turn settings in use.

---

## License

Add your license here (for example MIT) and include a `LICENSE` file in the repository.

---

## Offline mode (PWA)

Bookcraft can run fully offline after you opt in (header button with the cloud icon, or the burger menu). It must be served over HTTPS or `localhost` (not `file://`).

**Build `/vendor` (once, needs internet and Node 18+):**

```bash
node scripts/build-vendor.mjs          # fonts, icons, pdf.js, mammoth, jszip, tesseract, kokoro, icons, offline-manifest.json
node scripts/build-vendor.mjs --music  # also copy the 19 tracks into /music (use if incompetech.com has no CORS)
```

Commit `vendor/`, `icons/`, `offline-manifest.json` (and `music/`). Versions are pinned; font versions are frozen in `scripts/vendor.lock.json`.

**Release / cache version:** edit `const V = 'bc-v1'` in `sw.js` (for example `bc-v2`) on every release. Users see "Update ready"; old `bc-*` caches are deleted on activation.

**GitHub Pages / sub-path:** all URLs resolve against `document.baseURI`, so `https://user.github.io/repo/` works with no changes.

**Adding books:** add PDFs to `books/`, run `python3 make-manifest.py`, then `node scripts/build-vendor.mjs` is not needed; the Offline modal lists whatever `books/books.json` contains. Books are downloaded only when the user selects them.

**Voice:** the Kokoro model is not in the repo. The Offline modal downloads it (CPU about 90 MB or GPU about 330 MB) into the browser cache.
