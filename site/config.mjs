// What changes between now and going live. `node build.mjs --live` refuses to build until CONTACT_WORKS is true.
export const SITE = 'https://sizeup.au';
/** The date on the privacy policy. Change it whenever the policy's words change. */
export const UPDATED = '31 December 2026';
export { CONTACT, PRIVACY_CONTACT } from '../app/src/policy.ts';
/** True once mail to both has been sent and received. */
export const CONTACT_WORKS = true;
/** Store and browser links. A null one shows as not out yet, and never as a dead button. */
export const LINKS = { play: null, apple: null, browser: null };
