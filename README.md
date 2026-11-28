![quran.in.th: read, listen and study the Quran with Thai meanings](.github/cover.png)

# quran.in.th

The home page of [quran.in.th](https://quran.in.th): a static Astro site in Thai and English, served by one Cloudflare Worker.

- Reading lives at [read.quran.in.th](https://read.quran.in.th) ([quran-th/read.quran.in.th](https://github.com/quran-th/read.quran.in.th)).
- Reading and listening (reciter selectable) both happen in the reader; listen links use `read.quran.in.th/1?play`. The old audio player ([quran-th/listen.quran.in.th](https://github.com/quran-th/listen.quran.in.th)) still answers at listen.quran.in.th but the home page no longer links to it.

## Develop

Node 24 is pinned in `mise.toml`.

```sh
git clone https://github.com/quran-th/quran.in.th.git
cd quran.in.th
npm install
npm run dev       # Astro dev server, pages at /th/ and /en/
npm run preview   # build, then run the real worker locally with wrangler
npm run check     # astro check + worker type-check
npm run deploy    # build and deploy to Cloudflare
```

Pushing to `main` deploys automatically (`.github/workflows/deploy.yml`: type check, build, `wrangler deploy`), using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets. `npm run deploy` still works for a manual deploy.

## How it is served

`astro build` writes two static pages, `dist/th/` and `dist/en/`, plus a Markdown copy of each (`index.md`). Workers Static Assets serves `dist/`; `worker/index.ts` runs first only for these paths:

| Path | Behaviour |
|------|-----------|
| `/` | Serves the Thai or English page. Language order: `?lang=th\|en` (also saved in a `lang` cookie), then the cookie, then the visitor's country (`TH` → Thai, everything else → English). `Accept: text/markdown` gets the Markdown copy. |
| `/th`, `/en` | 301 to `/?lang=th` / `/?lang=en`, the public URLs. |
| `/api/*` | 301 to listen.quran.in.th, for links and clients of the old audio site. |

`public/sw.js` replaces the old audio player's service worker for returning visitors: it clears its caches, unregisters and reloads the tab.

## Content

- Copy for both languages: `src/i18n/th.ts`, `src/i18n/en.ts` (`en` must match the shape of `th`).
- Surah list: `src/data/surahs.ts`, copied from `quran-api/src/data/surahs.ts`.
- SEO and agents: head tags and JSON-LD in `src/layouts/Base.astro`; `public/robots.txt`, `public/llms.txt`, `src/pages/sitemap.xml.ts`.
- `public/bismillah.svg` is the bismillah from the reader's Mushaf font (QCF V2, page 1, glyphs U+FC41–FC44), outlined and lightly smoothed.
- `public/previews/*.webp` are captures of read.quran.in.th (phone for Ayah and Mushaf, landscape tablet for the spread). `public/og-*.jpg` are captures of the hero at 1200×630. Retake them when the reader or hero changes.
