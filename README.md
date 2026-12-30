# 🍸 Pour Planner

A party alcohol calculator. Enter guests, hours and the type of event, and get a shopping list in
the units stores sell: cases of beer, bottles of wine, handles of spirits, mixers, ice and cups.

**Live: <https://pour-planner.rushabhchiparikar5.workers.dev>**

<img src="docs/screenshot.png" alt="The Pour Planner calculator with a plan for a wedding with 80 guests: 490 drinks, and the start of its shopping list" width="480">

This is a personal project. It is a static site with no backend, and the calculator is plain
TypeScript with no UI framework.

## What it does

- Rounds up to what you can buy, with a rough cost estimate and a keg-or-cans comparison.
- Starts from one of 8 event types, or your own drink mix, drinker intensity, non-drinkers and
  signature cocktail.
- Recalculates only when you press **Calculate**. If you edit the form afterwards, the old result
  stays and is marked out of date.
- Copies, prints or shares the list. A shared link holds the whole plan, so opening it restores both
  the form and the result.
- Works with a keyboard, respects dark mode and reduced motion, and prints cleanly.

## Tech

- [Astro](https://astro.build) for static pages, [Tailwind CSS v4](https://tailwindcss.com) for
  styles, TypeScript in strict mode
- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) for
  hosting, deployed with Wrangler
- Tests on plain Node, [happy-dom](https://github.com/capricorn86/happy-dom), and a real Chrome
  driven over its DevTools protocol

## Run it

Needs Node 22.12 or newer.

```sh
npm install
npm run dev        # http://localhost:4321
```

| Command                  | What it does                                                    |
| :----------------------- | :-------------------------------------------------------------- |
| `npm run build`          | Build to `dist/`                                                |
| `npm run preview`        | Serve the build locally                                         |
| `npm run check`          | Type check                                                      |
| `npm test`               | Logic tests, build, then page tests in happy-dom                |
| `npm run test:browser`   | Checks that need a real Chrome. Run after a build               |
| `npm run test:analytics` | What Google Analytics is sent, and when. Needs Chrome, a build and a network connection |
| `npm run deploy`         | Build and deploy. Run `npx wrangler login` once first           |
| `npm run deploy:redirect` | Deploy the redirect from the site's old address                |

## Engineering decisions

**The calculator is an explicit state machine.** Every state it can be in (loading, failed, empty,
shown, stale, rejected, crashed) is one discriminated union with one pure transition function, in
[`calc-state.ts`](src/lib/calc-state.ts). A result can't be shown without the inputs that produced
it, because the types don't allow it.

**The URL is the only place a plan is saved.** That gives sharing, bookmarks and reload without a
database. Anything read from a link is checked and clamped, and links from older versions still give
the totals they gave then ([`url.ts`](src/lib/url.ts)). The cost: the web host sees the plan when a
link is opened.

**Analytics can't read the plan.** Google's script reads the address of the page it runs in, and
here the address holds the plan. So it runs in a hidden frame with an address of its own, and is
told only the page, the title, the referrer and any campaign tags
([`analytics.ts`](src/lib/analytics.ts)). It loads only after the visitor presses "Allow", and only
on the live site. `npm run test:analytics` runs Google's real script, captures every request it makes
and lets none through. The cost: engagement time and scrolling aren't measured.

**Clicks before the script loads still count.** The form is server-rendered, so people can use it
before the JavaScript arrives. A small inline script remembers what they did, and the main
script picks it up. The same inline script says so if the main one is slow or never arrives.

**All the numbers live in one file.** Serving sizes, package sizes, prices and event presets are in
[`calculator.config.ts`](src/config/calculator.config.ts). The math and the assumptions shown on the
page both read from it.

## Where things are

```text
src/config/      numbers, page copy, site address, settings
src/lib/         logic: the math, states, links, rendering, consent, analytics
src/scripts/     what connects the logic to the page
src/components/  parts of the page
src/pages/       one file per page
scripts/         tests and the social image generator
redirect/        sends the site's old address to the new one, plan included
```

## Using it yourself

- **Your own name and address:** set `SITE_NAME` and `SITE_URL` in
  [`site.config.mjs`](src/config/site.config.mjs), and `name` in [`wrangler.jsonc`](wrangler.jsonc). Canonical
  links, the sitemap, `robots.txt` and social tags all follow it.
- **Your own Analytics:** set `GA_ID` in [`analytics.config.ts`](src/config/analytics.config.ts). It
  only ever loads on `SITE_URL`.
- **Contact email:** [`contact.config.ts`](src/config/contact.config.ts).

Results are estimates. Please drink responsibly and follow your local laws.
