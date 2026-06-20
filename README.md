# 🍸 How Much Booze

A free, single-purpose **party drink calculator** for [howmuchbooze.com](https://howmuchbooze.com).
Tell it your guests, hours and event type and it tells you exactly how much to buy —
beer, wine, spirits, mixers, ice, cups and non-alcoholic drinks — then turns it into a
**ready-to-shop list in real store units** (cases, handles, kegs, bags of ice, cup packs).

The shopping list is the hero. Everything else exists to make it accurate.

## Why it's better than the alternatives

Most calculators (e.g. Omnicalculator's) only spit out raw numbers. This one adds:

- ✅ A real **shopping list** rounded up to purchasable units (3 cases, 14 bottles, 1 handle…)
- ✅ **8 event presets** (wedding, BBQ, birthday, cocktail party, holiday, NYE, game day, graduation)
- ✅ **3 modes** — Quick (guests + hours), Custom Mix (beer/wine/spirits sliders), Build Your Bar (signature cocktail)
- ✅ **Event-based signature cocktail suggestions** — quick-pick the 5 most popular drinks for the chosen event
- ✅ **Keg-vs-cans** comparison and a rough **cost estimate**
- ✅ **Copy / Print / Share** — share encodes the whole state in the URL and restores it on load
- ✅ Non-drinkers / designated drivers lower alcohol and scale up soft drinks + water
- ✅ A dedicated **wedding alcohol calculator** landing page (`/wedding-alcohol-calculator/`)

## Constraints (by design)

- **100% free to run.** Static site, deployable to any free host. The only cost is the domain.
- **No backend, no database, no cookies, no localStorage.** All logic is client-side; sharing/saving
  uses URL params + in-memory state only.
- **Dependency-light.** No UI framework on the client — the calculator is one vanilla-TS island
  enhancing server-rendered HTML, so it works (and is SEO-readable) before JS loads.

## Tech stack

- [Astro](https://astro.build) (static output) + [Tailwind CSS v4](https://tailwindcss.com) (`@tailwindcss/vite`)
- Self-hosted [Inter](https://rsms.me/inter/) via `@fontsource-variable/inter` (no external font request)
- `@astrojs/sitemap` for `sitemap-index.xml`
- `sharp` (ships with Astro) to generate the OG image at build time

## Project structure

```text
src/
├── config/
│   ├── calculator.config.ts   # ⭐ SINGLE source of truth: every tunable number
│   ├── cocktails.config.ts    #    event → 5 signature-cocktail suggestions (editable)
│   ├── affiliate.config.ts    #    affiliate flag + link templates (OFF by default)
│   └── content.ts             #    page meta, hero copy, the guide + FAQ (also feeds JSON-LD)
├── lib/                       # pure, framework-free, unit-tested logic
│   ├── calculator.ts          #    the engine: inputs → drinks → purchasable units
│   ├── url.ts                 #    encode/decode + sanitize shareable state
│   ├── render.ts              #    HTML for the dynamic result regions (server + client)
│   ├── plaintext.ts           #    the "Copy list" text
│   ├── format.ts • types.ts
├── components/                # Header, Hero, Calculator, HowItWorks, Assumptions, SeoGuide, Faq, Footer
├── pages/                     # index.astro (home) + wedding-alcohol-calculator.astro
├── layouts/Layout.astro       # <head>, per-page SEO meta, OG/Twitter, JSON-LD, fonts, skip link
├── scripts/calculator.ts      # the only hydrating island (DOM ↔ engine, live updates)
└── styles/global.css          # DESIGN.md tokens → @theme, dark mode, print, a11y
scripts/
├── generate-og.mjs            # builds public/og.png + apple-touch-icon at prebuild
└── test-calc.mjs              # logic tests (npm test)
```

## Tweaking the numbers

**All** ratios, conversions, per-person rules, packaging sizes, prices and presets live in
**`src/config/calculator.config.ts`**. Change a value there and the calculator, the on-page
"assumptions" section, and the math all update together. No magic numbers elsewhere.

## Turning on affiliate links (later)

Ships off. In `src/config/affiliate.config.ts`:

1. Set `AFFILIATE_ENABLED = true`.
2. Set `AFFILIATE_TAG` and fill in `AFFILIATE_LINKS` per category, e.g.
   `beer: 'https://www.amazon.com/s?k={query}&tag={tag}'`.

A tasteful "Buy" link then renders next to each shopping-list item that has a template.
With the flag off, copy/print/share all work and no buy buttons or ad slots appear.

## Commands

| Command           | Action                                                  |
| :---------------- | :------------------------------------------------------ |
| `npm install`     | Install dependencies                                    |
| `npm run dev`     | Dev server at `localhost:4321`                          |
| `npm run build`   | Build to `./dist/` (runs the OG image generator first)  |
| `npm run preview` | Preview the production build locally                    |
| `npm run check`   | Type-check (`astro check`)                              |
| `npm test`        | Run the calculation logic tests                         |
| `npm run og`      | Regenerate `public/og.png` + icons                      |

## Deploy (pick any free host)

Build command `npm run build`, output directory `dist`.

- **Cloudflare Pages / Netlify:** connect the repo; set build = `npm run build`, output = `dist`.
  A `netlify.toml` is included.
- **GitHub Pages:** `.github/workflows/deploy.yml` builds and deploys on push to `main`/`master`.
  Add the `howmuchbooze.com` custom domain in repo Settings → Pages (a custom domain serves at the
  root, so no `base` change is needed). For a project page served at `/<repo>` instead, set
  `base: '/<repo>'` in `astro.config.mjs`.

## Accessibility & privacy

Semantic HTML, every input labelled, keyboard-operable sliders with ARIA, visible focus states,
`prefers-reduced-motion` and `prefers-color-scheme` (dark mode) respected, AA-contrast palette,
skip link. No tracking, no cookies, no data leaves the browser.

> Results are estimates — plan for your own crowd, drink and serve responsibly, and follow your
> local laws. Intended for adults of legal drinking age.
