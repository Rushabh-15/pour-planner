/**
 * Links to a section of the calculator pages, for the header and footer.
 *
 * On a page that has the section, the link must stay on that page: once a plan is
 * in the address, "/#faq" is a different address, so it would reload the page and
 * lose the plan.
 */

export type Section = 'calculator' | 'how-it-works' | 'guide' | 'faq';

/** `here`: the sections the current page has. Anything else is on the home page. */
export const sectionHref = (section: Section, here: readonly Section[]): string =>
  here.includes(section) ? `#${section}` : `/#${section}`;
