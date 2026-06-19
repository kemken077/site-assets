# site-assets

Extract and analyze the assets of a website or a local project — **images, icons,
fonts/typography, scripts, stylesheets, libraries, and animations** — and produce a
self-contained **HTML analytics report** (plus optional JSON).

## How it works

- **URL mode** loads the page in a headless Chromium browser (Playwright) and records
  every asset the page actually fetches via network interception, plus assets referenced
  in the DOM/CSS (srcset, `<use>`, background images, preloaded fonts). It also detects
  JS libraries via `window` globals and counts CSS `@keyframes` animations.
- **Local mode** walks a folder (skipping `node_modules`, `.git`, `dist`, …) and inventories
  every relevant file, sniffing Lottie JSON and detecting libraries by filename.

## Setup

```bash
npm install
npx playwright install chromium   # one-time, only needed for URL mode
npm run build                     # compiles to dist/
```

## Usage

```bash
# Analyze a live website
npx tsx src/cli.ts https://example.com -o report.html --json data.json

# Or after building:
node dist/cli.js https://example.com -o report.html

# Analyze a local folder
node dist/cli.js ./my-project -o report.html

open report.html
```

### Options

| Flag | Description |
|------|-------------|
| `-o, --out <file>` | HTML report path (default `site-assets-report.html`) |
| `-j, --json <file>` | Also write the raw extraction result as JSON |
| `--no-scroll` | URL mode: skip auto-scroll for lazy-loaded assets |
| `--settle <ms>` | URL mode: wait after load (default 2500) |
| `--timeout <ms>` | URL mode: navigation timeout (default 45000) |

## What you get

- KPI tiles: total assets, total size, category count, library count, external-asset count, CSS animations
- Per-category breakdown (count + size, with bars)
- Detected libraries & frameworks with versions and how they were found
- Format breakdown (by extension)
- Hosts table (same-origin vs external) — URL mode
- Largest assets
- Image & icon gallery — URL mode

## Extending

- Add library signatures in `src/detectLibs.ts` (`URL_PATTERNS` and the `GLOBALS_PROBE`).
- Adjust categorization in `src/classify.ts`.
- New analytics go in `src/analytics.ts`; new report sections in `src/report.ts`.
