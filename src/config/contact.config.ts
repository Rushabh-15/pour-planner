/**
 * Contact details + the optional, no-backend contact form.
 *
 * Mirrors affiliate.config.ts: ships OFF. By default the /contact page shows
 * only the email address — no form, no third party. The whole site stays
 * static and client-only.
 *
 * The email here is also reused on /privacy and /terms, so this is the ONE
 * place to set how people reach you.
 */

/** Primary contact address — the ONE place to set how people reach you. */
export const CONTACT_EMAIL = 'buildstack15@gmail.com';

/** Roughly how fast you reply — shown on the contact page. */
export const CONTACT_REPLY_TIME = 'within 2–3 business days';

/**
 * Optional contact form. Ships OFF — the contact page shows only the email
 * until you flip this on. We have NO backend, so when enabled the form posts
 * directly to a free third-party form service (Web3Forms by default).
 *
 * To enable:
 *   1. Get a free access key at https://web3forms.com (it routes mail to your
 *      inbox without a backend).
 *   2. Paste it into CONTACT_FORM_ACCESS_KEY below.
 *   3. Set CONTACT_FORM_ENABLED = true.
 *   4. Privacy: /privacy automatically adds a note about the form processor
 *      once this flag is on — no extra edits needed.
 *
 * Prefer Formspree? Set CONTACT_FORM_ENDPOINT to 'https://formspree.io/f/<id>'
 * and leave the access key as-is (Formspree carries the id in the URL).
 */
export const CONTACT_FORM_ENABLED = false;
export const CONTACT_FORM_ENDPOINT = 'https://api.web3forms.com/submit';
export const CONTACT_FORM_ACCESS_KEY = 'YOUR_WEB3FORMS_ACCESS_KEY';

/** Name of the form processor, surfaced in the privacy note when the form is on. */
export const CONTACT_FORM_PROVIDER = 'Web3Forms';
