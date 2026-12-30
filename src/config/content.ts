/**
 * On-page SEO copy, page metadata, the long-form guide, and the FAQ.
 *
 * SINGLE SOURCE so the visible content and the FAQPage / WebApplication JSON-LD
 * never drift apart. FAQ answers are authored HTML (trusted — never user input)
 * so the visible FAQ (set:html) and the JSON-LD `text` are byte-for-byte
 * identical.
 *
 * Primary keyword: "party alcohol calculator" / "alcohol calculator for a
 * party". Secondary cluster woven in naturally: how much alcohol for a party,
 * how much alcohol to buy for a party, how much beer wine and liquor for a
 * party, wedding alcohol calculator, how many bottles of wine per person,
 * how much alcohol for 50 / 100 guests.
 */

export const SITE = {
  name: 'How Much Booze',
  domain: 'howmuchbooze.com',
  url: 'https://howmuchbooze.com',
  tagline: 'The free party alcohol calculator that builds your shopping list.',
  description:
    'Free party & wedding alcohol calculator. Enter guests and hours, get an exact ' +
    'shopping list: cases of beer, bottles of wine, handles of spirits, kegs, ice and cups.',
};

/**
 * Dates the legal pages were last revised. Shown to visitors, so update one
 * whenever you actually change that content — do NOT wire it to
 * the build date.
 */
export const PRIVACY_LAST_UPDATED = 'December 30, 2026';
export const TERMS_LAST_UPDATED = 'June 20, 2026';

// ─────────────────────────────────────────────────────────────────────────
// Per-page <head> metadata. `description` doubles as the og:description and the
// meta description (kept identical on purpose). `ogTitle` may differ from the
// browser <title>.
// ─────────────────────────────────────────────────────────────────────────
export interface PageMeta {
  title: string;
  ogTitle: string;
  description: string;
}

export const PAGE: Record<'home' | 'wedding' | 'about' | 'privacy' | 'terms' | 'contact', PageMeta> = {
  home: {
    title: 'Party Alcohol Calculator | How Much Alcohol for a Party',
    ogTitle: 'Party Alcohol Calculator – How Much Alcohol to Buy for a Party',
    description: SITE.description,
  },
  wedding: {
    title: 'Wedding Alcohol Calculator | How Much Alcohol for a Wedding',
    ogTitle: 'Wedding Alcohol Calculator – How Much Alcohol to Buy for a Wedding',
    description:
      'Free wedding alcohol calculator. Enter your guest count and reception hours and get an ' +
      'exact bar shopping list: beer, wine, spirits, a signature cocktail, mixers, ice and cups.',
  },
  about: {
    title: 'About | How Much Booze Party Alcohol Calculator',
    ogTitle: 'About How Much Booze — the free party alcohol calculator',
    description:
      'How Much Booze is a free party & wedding alcohol calculator that turns your guest ' +
      'count into an exact shopping list. Learn what it does and why we built it.',
  },
  privacy: {
    title: 'Privacy Policy | How Much Booze',
    ogTitle: 'Privacy Policy — How Much Booze',
    description:
      'What How Much Booze does with your information: the math runs in your browser, your plan is ' +
      'kept in the page address, and Google Analytics counts visits without seeing your plan.',
  },
  terms: {
    title: 'Terms & Conditions | How Much Booze',
    ogTitle: 'Terms & Conditions — How Much Booze',
    description:
      'The terms for using How Much Booze. The calculator gives planning estimates only, with no ' +
      'guarantee of accuracy — please drink responsibly and follow your local laws.',
  },
  contact: {
    title: 'Contact | How Much Booze',
    ogTitle: 'Contact How Much Booze',
    description:
      'Get in touch with How Much Booze. Questions, feedback and corrections about the party & ' +
      'wedding alcohol calculator are welcome.',
  },
};

// ─────────────────────────────────────────────────────────────────────────
// Hero copy (home + wedding landing page)
// ─────────────────────────────────────────────────────────────────────────
export interface HeroCopy {
  eyebrow: string;
  title: string;
  subhead: string;
}

export const HERO: Record<'home' | 'wedding', HeroCopy> = {
  home: {
    eyebrow: 'Free alcohol calculator for parties & weddings',
    title: 'Party Alcohol Calculator',
    subhead:
      'How much alcohol do you need for a party? Enter your guests and hours, hit Calculate, and ' +
      'get an exact shopping list in real store units. Free, no sign-up.',
  },
  wedding: {
    eyebrow: 'Free wedding alcohol calculator',
    title: 'Wedding Alcohol Calculator',
    subhead:
      'How much alcohol do you need for a wedding? Enter your guest count and reception hours, ' +
      'hit Calculate, and get an exact bar shopping list rounded to what stores actually sell.',
  },
};

export interface HowStep {
  title: string;
  body: string;
}

export const HOW_IT_WORKS: HowStep[] = [
  {
    title: 'Enter the basics',
    body: 'Add your guest count and how long the party runs, then pick the event type that fits. That alone is enough for a solid estimate.',
  },
  {
    title: 'Customize if you want',
    body: 'Open Customize to set drinker intensity, the beer / wine / spirits mix, non-drinkers and a signature cocktail — or skip it and sensible defaults apply.',
  },
  {
    title: 'Calculate & shop',
    body: 'Hit Calculate for a shopping list rounded to what stores actually sell — cases, handles, kegs, bags of ice — then copy, print or share it.',
  },
];

// ─────────────────────────────────────────────────────────────────────────
// ~600-word long-form guide (rendered below the calculator by SeoGuide.astro).
// Plain prose; keywords woven naturally, no stuffing.
// ─────────────────────────────────────────────────────────────────────────
export interface GuideBlock {
  h: string;
  p: string[];
}

export const SEO_GUIDE_LEAD =
  'A party alcohol calculator takes the guesswork out of stocking the bar: tell it how many ' +
  'guests are coming and how long the event runs, and it turns how much alcohol to buy into a ' +
  'shopping list you can take to the store. Here is how the numbers behind it work, and how to ' +
  'adapt them to your crowd.';

export const SEO_GUIDE: GuideBlock[] = [
  {
    h: 'The one-drink-per-guest-per-hour rule',
    p: [
      'The planning rule almost every bartender uses is about one drink per guest per hour, with ' +
        'the first hour running a little heavier as people arrive and settle in. So for a 3–4 hour ' +
        'party that is roughly 3–5 drinks per drinker. This calculator applies that rule, treats the ' +
        'first hour as thirstier, then adds a 10% buffer on top so you do not run out — the single ' +
        'most common party-planning mistake.',
    ],
  },
  {
    h: 'How much beer, wine and liquor for a party',
    p: [
      'Once you know the total number of drinks, you split it across beer, wine and liquor. A ' +
        'balanced crowd lands near 50% beer, 30% wine and 20% spirits, but you should adjust it to ' +
        'the event: a backyard BBQ might be 70% beer, while a cocktail party flips toward spirits ' +
        'and a dinner leans on wine. The mix sliders let you set any ratio, and the totals always ' +
        'reconcile to 100%.',
      'In US standard drinks, a 12 oz beer (~5%), a 5 oz glass of wine (~12%) and a 1.5 oz shot of ' +
        'spirits (~40%) each count as one drink, so the calculator can move cleanly between them.',
    ],
  },
  {
    h: 'Real store units, not just a number',
    p: [
      'Most calculators stop at “you need 220 drinks.” This one keeps going and rounds up to what ' +
        'stores actually sell. Beer becomes cases (24), 12-packs and 6-packs, with a note when a ' +
        '30-rack or a half-barrel keg (about 165 twelve-ounce beers) is cheaper. Wine becomes 750 ml ' +
        'bottles and cases of 12 — a bottle pours about five 5 oz glasses, so plan on roughly half a ' +
        'bottle of wine per person for a few-hour event. Spirits become 750 ml “fifths” (about 16 ' +
        'cocktails) and 1.75 L handles (about 30–40 cocktails).',
    ],
  },
  {
    h: 'Weddings, BBQs and cocktail parties',
    p: [
      'Different events drink differently, so start from the preset that matches yours. Use the ' +
        'wedding alcohol calculator preset for a longer, wine-forward reception with a signature ' +
        'cocktail; it is an easy way to answer how much alcohol you need for 100 or 150 guests. A ' +
        'backyard BBQ is beer-heavy and casual, a cocktail party is spirits-forward, and a holiday ' +
        'dinner leans on wine. Each preset pre-fills a sensible duration, intensity and mix that you ' +
        'can still override.',
    ],
  },
  {
    h: 'Don’t forget ice, cups, mixers and non-drinkers',
    p: [
      'The extras are what people forget. Plan about 1–1.5 lb of ice per guest — closer to 2 lb in ' +
        'hot weather or if you are chilling bottles in coolers — and 2–3 disposable cups per guest. ' +
        'Cocktails need mixers (roughly 2–3 oz each) plus citrus and garnish. Assume around 20% of ' +
        'guests will not drink alcohol, so put out plenty of soft drinks and at least 1–2 cups of ' +
        'water per guest per hour. Enter your non-drinkers and designated drivers and the calculator ' +
        'lowers the alcohol while scaling up the soft drinks and water automatically.',
    ],
  },
];

// ─────────────────────────────────────────────────────────────────────────
// FAQ — answers are trusted HTML (wrapped in <p>) so the visible FAQ and the
// FAQPage JSON-LD stay identical. `id` lets a page pick a subset (e.g. wedding).
// ─────────────────────────────────────────────────────────────────────────
export interface FaqItem {
  id: string;
  q: string;
  a: string;
}

export const FAQ: FaqItem[] = [
  {
    id: 'party',
    q: 'How much alcohol do I need for a party?',
    a: '<p>Plan on about one drink per guest per hour, plus a buffer so you do not run out. For a typical 3–4 hour party that is roughly 3–5 drinks per drinker. Split that across beer, wine and liquor to taste, then round up to whole cases, bottles and handles — which is exactly what the calculator above does.</p>',
  },
  {
    id: 'guests-50',
    q: 'How much alcohol do I need for 50 guests?',
    a: '<p>For 50 guests at a 4-hour party, plan on roughly 250–300 drinks total (about one per guest per hour, plus a buffer). With a balanced mix that is in the ballpark of 6 cases of beer, 15–18 bottles of wine and 1–2 1.75 L handles of spirits. Enter 50 guests above for an exact, itemized list.</p>',
  },
  {
    id: 'guests-100',
    q: 'How much alcohol do I need for 100 guests?',
    a: '<p>Roughly double the 50-guest plan: for 100 guests at a 4-hour party, expect about 500–550 drinks. A common split is around 12 cases of beer, 30 bottles of wine and 2–3 1.75 L handles of spirits, plus mixers, ice and cups. Set guests to 100 in the calculator to size it precisely.</p>',
  },
  {
    id: 'beer',
    q: 'How much beer do I need for a party?',
    a: '<p>If beer is the main drink, plan about one beer per guest in the first hour and one more every couple of hours after. Buy by the case (24), 12-pack or 6-pack. For big, beer-heavy parties a 30-rack (30 cans) or a half-barrel keg — about 165 twelve-ounce beers — is usually the cheapest per beer.</p>',
  },
  {
    id: 'wine',
    q: 'How much wine do I need for a party?',
    a: '<p>A 750 ml bottle pours about five standard 5 oz glasses. Plan on roughly half a bottle per wine-drinking guest for a few-hour event, and buy by the case (12 bottles). For a wine-forward dinner or reception, plan closer to a full bottle per guest.</p>',
  },
  {
    id: 'liquor',
    q: 'How much liquor do I need for a party?',
    a: '<p>A 750 ml bottle (a “fifth”) makes about 16 cocktails at 1.5 oz each; a 1.75 L handle makes about 30–40. Estimate how many spirit drinks you expect, divide by those figures, and add mixers (tonic, soda, juice, cola), citrus and plenty of ice.</p>',
  },
  {
    id: 'bottles-per-person',
    q: 'How many bottles of wine per person?',
    a: '<p>Plan on about half a 750 ml bottle of wine per wine-drinking guest for a typical few-hour event — that is roughly 2–3 glasses each. Longer or wine-focused events, like a dinner or reception, push that toward a full bottle per person.</p>',
  },
  {
    id: 'ice',
    q: 'How much ice do I need for a party?',
    a: '<p>Plan about 1 to 1.5 lb of ice per guest for drinks, and closer to 2 lb per guest in hot weather or if you are chilling beer and wine in coolers. Ice usually comes in 10 lb bags, so divide your total by 10 and round up.</p>',
  },
  {
    id: 'wedding',
    q: 'How much alcohol do I need for a wedding (e.g. 100 or 150 guests)?',
    a: '<p>For a 100-guest, 5-hour reception, plan on roughly 550–650 drinks; for 150 guests, around 850–1,000. Weddings tend to run wine-forward with a signature cocktail, so a typical split is about 45% wine, 35% beer and 20% spirits. Use the wedding alcohol calculator to turn your guest count and reception hours into an exact bar list.</p>',
  },
  {
    id: 'handle',
    q: 'What is a handle of alcohol, and how many drinks is it?',
    a: '<p>A handle is a 1.75 L bottle of liquor — large enough to have a built-in handle. At a standard 1.5 oz pour it makes about 30–40 cocktails or mixed drinks, which is why handles are the go-to size for parties.</p>',
  },
  {
    id: 'fifth',
    q: 'What is a fifth of alcohol?',
    a: '<p>A fifth is a 750 ml bottle of liquor — historically about one-fifth of a gallon. It holds roughly 16 cocktails or shots at 1.5 oz each, or around 17 standard drinks.</p>',
  },
  {
    id: 'shots',
    q: 'How many shots are in a bottle, and how much alcohol is in a shot?',
    a: '<p>A US shot is 1.5 oz of spirits, which counts as one standard drink. That means a 750 ml fifth holds about 16 shots and a 1.75 L handle about 39. (One standard drink is also 12 oz of 5% beer or 5 oz of 12% wine.)</p>',
  },
  {
    id: 'wedding-ok',
    q: 'Is this alcohol calculator good for weddings too?',
    a: '<p>Yes. Pick the Wedding event preset for a longer, wine-forward reception with a signature cocktail, or open the dedicated wedding alcohol calculator. Enter your guest count and reception hours and you get a full bar shopping list with bottles, cases, mixers, ice and cups.</p>',
  },
  {
    id: 'best',
    q: 'What’s the best alcohol calculator for a party?',
    a: '<p>The best party alcohol calculator turns your guest count and hours into a real shopping list — not just a raw number of drinks. This one rounds up to what stores actually sell (cases, 12-packs, 30-racks, bottles, handles and kegs), covers mixers, ice, cups and non-drinkers, and is free with no sign-up.</p>',
  },
];

/** Wedding-page FAQ: a curated subset of the same items (answers stay identical). */
const WEDDING_FAQ_IDS = ['wedding', 'wedding-ok', 'wine', 'bottles-per-person', 'handle', 'ice'];
export const WEDDING_FAQ: FaqItem[] = WEDDING_FAQ_IDS.map(
  (id) => FAQ.find((f) => f.id === id)!,
).filter(Boolean);
