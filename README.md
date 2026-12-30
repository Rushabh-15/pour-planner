# 🍸 How Much Booze

A free, single-purpose **party alcohol calculator** , live at
<https://howmuchbooze.rushabhchiparikar5.workers.dev>.
Enter your guests, hours and event type, hit **Calculate**, and it turns that into an exact
**shopping list in real store units** — cases of beer, bottles of wine, handles of spirits,
mixers, ice, cups and non-alcoholic drinks.

The shopping list is the hero. Everything else exists to make it accurate.

## Why it's better than the alternatives

Most calculators only give you a raw number of drinks. This one adds:

- ✅ A real **shopping list** rounded up to purchasable units (3 cases, 14 bottles, 1 handle…)
- ✅ **8 event presets** (wedding, BBQ, birthday, cocktail party, holiday, NYE, game day, graduation)
- ✅ **Minimal by default** — just guests + hours + event type and one clear **Calculate** button.
  The extras (drinker intensity, beer/wine/spirits sliders, non-drinkers, signature cocktail) live
  in a **Customize** section that is collapsed by default.
- ✅ **Explicit Calculate flow** — nothing is computed on load or while you type. Change an input
  after a result and it shows a "recalculate" cue instead of silently updating or resetting.
- ✅ **Event-based signature cocktail suggestions** — quick-pick the 5 most popular drinks per event
- ✅ **Keg-vs-cans** comparison and a rough **cost estimate**
- ✅ **Copy / Print / Share** — Share encodes the whole plan in the URL; opening that link restores
  the inputs **and** their result
- ✅ Non-drinkers / designated drivers lower the alcohol and scale up soft drinks + water
- ✅ A dedicated **wedding alcohol calculator** landing page (`/wedding-alcohol-calculator/`)

## Constraints (by design)

- **Free to run.** Static site on Cloudflare Workers Static Assets (asset requests are unmetered on
  the free plan). The only real cost is the domain.
- **No backend, no database, no cookies for state, no localStorage.** The calculator logic is
  client-side; sharing/saving uses URL params + in-memory state only. No
  code of ours receives a plan, but the host sees the URL whenever a plan link is opened.
- **Dependency-light.** No UI framework on the client — the calculator is one vanilla-TS island
  enhancing server-rendered HTML. The page content (hero, guide, FAQ) is SEO-readable without JS;
  the calculator itself needs JS to compute.

## Tech stack

- [Astro](https://astro.build) (static output) + [Tailwind CSS v4](https://tailwindcss.com) (`@tailwindcss/vite`)
- Self-hosted [Inter](https://rsms.me/inter/) via `@fontsource-variable/inter` (no external font request)
- `@astrojs/sitemap` for `sitemap-index.xml`
- `sharp` (ships with Astro) to generate the OG image at build time
- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) for hosting, via Wrangler

## Project structure

```text
src/
├── config/
│   ├── calculator.config.ts   # ⭐ SINGLE source of truth: every tunable number
│   ├── cocktails.config.ts    #    event → 5 signature-cocktail suggestions
│   ├── site.config.mjs        #    the site's address, in one place
│   ├── content.ts             #    page meta, hero copy, the guide + FAQ (also feeds JSON-LD)
│   ├── contact.config.ts      #    contact email + optional (off-by-default) contact form
│   ├── analytics.config.ts    #    Google Analytics ID + what it may see in an address
│   └── affiliate.config.ts    #    affiliate flag + link templates (OFF by default)
├── lib/                       # pure, framework-free, unit-tested logic
│   ├── calculator.ts          #    the engine: inputs → drinks → purchasable units
│   ├── calc-state.ts          #    lifecycle: empty / shown / stale / rejected / crashed
│   ├── url.ts                 #    encode/decode + sanitize shareable state
│   ├── render.ts              #    HTML for the dynamic result regions (server + client)
│   ├── plaintext.ts           #    the "Copy list" text
│   ├── share.ts               #    copy / share, each with one named outcome
│   ├── format.ts • types.ts
├── components/                # Analytics (gtag, minus the plan), Header, Hero, PageHero, Calculator, HowItWorks, Assumptions, SeoGuide, Faq, Footer
├── pages/                     # home, wedding-alcohol-calculator, about, contact, privacy, terms, 404, 500
├── layouts/Layout.astro       # <head>, per-page SEO meta, OG/Twitter, JSON-LD, fonts, skip link
├── scripts/calculator.ts      # the only hydrating island (DOM ↔ engine, explicit Calculate flow)
└── styles/global.css          # DESIGN.md tokens → @theme, dark mode, print, a11y
scripts/
├── generate-og.mjs            # builds public/og.png + apple-touch-icon at prebuild
├── test-calc.mjs              # pure logic tests
├── test-browser.mjs           # checks that need a real Chrome (optional)
├── test-analytics.mjs         # what the real gtag.js sends (needs Chrome + network)
└── test-dom.mjs               # island integration tests (happy-dom)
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

| Command           | Action                                                      |
| :---------------- | :---------------------------------------------------------- |
| `npm install`     | Install dependencies                                        |
| `npm run dev`     | Dev server at `localhost:4321`                              |
| `npm run build`   | Build to `./dist/` (runs the OG image generator first)      |
| `npm run preview` | Preview the production build locally                        |
| `npm run check`   | Type-check (`astro check`)                                  |
| `npm test`        | Logic tests + build + island integration tests              |
| `npm run test:browser` | Extra checks in an installed Chrome (after a build) |
| `npm run test:analytics` | Prove no plan data reaches Google Analytics (after a build) |
| `npm run deploy`  | Build and deploy to Cloudflare Workers (`wrangler deploy`)  |
| `npm run og`      | Regenerate `public/og.png` + icons                          |

## Deploy

Hosted on **Cloudflare Workers Static Assets** — config is in `wrangler.jsonc`, which serves the
built `./dist` directory directly (no Worker code, no SSR).

```
npx wrangler login   # once, to authenticate
npm run deploy       # = npm run build && wrangler deploy
```

Because it's a plain static build (`npm run build` → `dist/`), it can also be hosted on any static
host (Cloudflare Pages, Netlify, GitHub Pages, …) by pointing the host at build command
`npm run build`, output directory `dist`.

## Accessibility & privacy

Semantic HTML, every input labelled, keyboard-operable sliders with ARIA, visible focus states,
`prefers-reduced-motion` and `prefers-color-scheme` (dark mode) respected, AA-contrast palette,
skip link.

The math runs in the browser. The plan lives in the page address, so opening, reloading or leaving a
plan URL sends it to the web host (Cloudflare) like any other address.

The site loads Google Analytics on every page, which sets two cookies (`_ga`, `_ga_<id>`). It never
gets any part of a plan: `src/components/Analytics.astro` reports only the path, `utm_*` tags and the
ad click IDs listed in `src/config/analytics.config.ts`. `npm run test:analytics` proves it by
running the real gtag.js and inspecting every request. If you add a parameter, cookie or tool, update
`src/pages/privacy.astro` too. For no analytics at all, remove `<Analytics />` from
`src/layouts/Layout.astro`.

> Results are estimates — plan for your own crowd, drink and serve responsibly, and follow your
> local laws. Intended for adults of legal drinking age.
