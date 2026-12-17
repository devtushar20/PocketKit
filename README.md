<p align="center">
  <img src="./public/logo.png" alt="PocketKit logo" width="96" height="96" />
</p>

<h1 align="center">PocketKit</h1>

<p align="center">
  <strong>50 free, private, browser-based tools. No uploads, no accounts, no tracking.</strong>
</p>

<p align="center">
  Files stay on your device &bull; Works offline as a PWA &bull; Light &amp; Dark themes &bull; 37 languages (with RTL)
</p>

---

## What is PocketKit?

**PocketKit** is an open-source suite of **50 client-side utilities** for everyday file, PDF, image, text, data, developer, business, and security tasks. Every tool runs directly in your browser using JavaScript, Canvas, WebAssembly, and standard Web APIs—meaning your documents, photos, spreadsheets, and keys never get uploaded to a server.

A built-in **privacy meter** monitors page network requests (`fetch`, `XMLHttpRequest`, `sendBeacon`) so you can verify **`0 bytes sent`** while using the tools.

## Highlights

- **100% Local Processing**: Compress images, merge PDFs, inspect `.xlsx`/`.csv` sheets, format SQL/JSON, and generate passwords directly in browser memory.
- **50 Built-in Tools across 7 Categories**:
  - **Images & Media (10)**: Image Compressor, Image Converter, Image Resizer, Image Crop, Rotate & Flip Image, Palette from Image, Favicon Generator, Photo Metadata Remover, Image Captioner *(on-device AI)*, Speech to Text *(on-device AI, Audio)*.
  - **Developer (10)**: JSON Studio, Regex Tester, Base64, JWT Decoder, URL Encode/Decode, UUID Generator, Timestamp Converter, Color Converter, Number Base Converter, SQL Formatter.
  - **Text (9)**: Word Counter, Text Diff, Case Converter, Line Tools, Lorem Ipsum, Markdown Preview, Markdown Editor, Slug Generator, AI Summarizer *(on-device AI)*.
  - **PDF (7)**: Merge PDF, Split PDF, Images to PDF, Rotate PDF, PDF Watermark, PDF Page Numbers, Optimize PDF.
  - **Data (6)**: JSON ↔ CSV, CSV Viewer, Excel Viewer (`.xlsx`), Unit Converter, Percentage Calculator, Date Difference.
  - **Business (6)**: QR Code Generator, EMI / Loan Calculator, Tip & Split, Timer & Stopwatch, Pomodoro Timer, Random Picker.
  - **Security (2)**: Password Generator, Hash Generator (`SHA-1` / `SHA-256` / `SHA-384` / `SHA-512`).
- **Quick Navbar Upload & Search (`Ctrl/⌘ + K` or `/`)**: Pick any file from the top header to launch matching local tools with your file preloaded, or search all 50 tools instantaneously.
- **Multilingual (i18n) with Coverage Tracking**: 37 languages configured (`8` complete at `100%`—English, Hindi, Spanish, French, German, Arabic RTL, Japanese, Simplified Chinese—plus `29` partial locales with automatic English fallback and lazy-loaded chunks).
- **Offline-Ready PWA**: Installable app manifest and service worker (`public/sw.js`) for offline use after initial load.
- **Responsive Minimalist UI**: Collapsible `265px` sidebar on desktop, slide-out drawer on mobile, responsive card grids, and persistent Light/Dark themes.

> **Note on On-Device AI Tools:** *Image Captioner*, *AI Summarizer*, and *Speech to Text* use [`@huggingface/transformers`](https://github.com/huggingface/transformers.js) lazily on demand. On their first run, open model weights download once directly into your browser cache and run locally offline afterward.

---

## Tech Stack

- **TypeScript + Vite 6** (vanilla DOM composition via zero-overhead helpers—no heavy UI framework)
- **`pdf-lib`** for client-side PDF manipulation
- **`@huggingface/transformers`** for optional on-device AI inference
- Custom binary builders/parsers in pure TS: QR encoder ([`src/qr.ts`](src/qr.ts)), ZIP writer & inflate reader for `.xlsx`/archive export ([`src/zip.ts`](src/zip.ts)), and `.ico` favicon generator

---

## Getting Started

```bash
# 1. Clone the repository
git clone https://github.com/devtushar20/PocketKit.git
cd PocketKit

# 2. Install dependencies
npm install

# 3. Start the local dev server
npm run dev
```

### Available Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start Vite development server with HMR |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run check:i18n` | Audit all 37 locale files & update `src/i18n/coverage.json` |
| `npm run build` | Type-check and output production static bundle to `dist/` |
| `npm run preview` | Preview the built `dist/` bundle locally |

---

## Project Structure

```text
├── public/                 # Static PWA manifest, service worker (sw.js), and app icons
├── scripts/
│   └── check-i18n.mjs      # Dev-time translation coverage audit & validation script
├── src/
│   ├── i18n/               # Locale metadata, lazy loaders, pluralization, and dictionaries
│   ├── tools/              # 50 self-contained browser tool modules
│   ├── icons.ts            # Unified outline SVG icon set
│   ├── main.ts             # App shell, sidebar/drawer, modals, routing, and home/list views
│   ├── privacy.ts          # Client-side network meter (fetch / XHR / sendBeacon)
│   ├── qr.ts               # Pure TypeScript QR code encoder
│   ├── registry.ts         # Central tool registry
│   ├── style.css           # Light/Dark themes, paper/ink cards, responsive layout, RTL rules
│   ├── support.ts          # Support page, sponsor slots, and structured footer
│   ├── types.ts            # Core Tool & Category interfaces
│   ├── ui.ts               # DOM builder, dropzone, file handoff, clipboard, and downloads
│   └── zip.ts              # Client-side ZIP packager and reader
├── index.html
├── package.json
└── vite.config.ts
```

---

## Adding a New Tool

1. Create `src/tools/my-tool.ts` exporting a `Tool` object (`id`, `name`, `description`, `category`, `keywords`, `mount(root)`).
2. Register it in [`src/registry.ts`](src/registry.ts) and add a matching outline icon in [`src/icons.ts`](src/icons.ts).
3. Add localized strings in `src/i18n/locales/en.ts` (and full locales) and verify with `npm run check:i18n && npm run build`.

---

## Deployment

`vite.config.ts` uses `base: './'` with hash-based routing (`#/...`), so the compiled `dist/` directory deploys directly to **GitHub Pages**, **Cloudflare Pages**, **Netlify**, **Vercel**, or any static host without custom rewrite rules.

---

## Repository & Support

- **GitHub**: [https://github.com/devtushar20/PocketKit](https://github.com/devtushar20/PocketKit)
- **In-app Support & Privacy**: Visit `#/privacy` and `#/support` inside the app.
