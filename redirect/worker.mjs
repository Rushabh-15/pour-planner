/**
 * All that is left at the site's old address: send every visit to the same page
 * at the new one. The plan is in the query string, so old shared links still work.
 */
import { SITE_URL } from '../src/config/site.config.mjs';

export default {
  /** @param {Request} request */
  fetch(request) {
    const { pathname, search } = new URL(request.url);
    return Response.redirect(SITE_URL + pathname + search, 301);
  },
};
