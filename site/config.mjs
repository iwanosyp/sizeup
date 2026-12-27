// What changes between now and going live. `node build.mjs --live` refuses to build until CONTACT_WORKS is true.
export const SITE = 'https://sizeup.au';
/** The date on the privacy policy. Change it whenever the policy's words change. */
export const UPDATED = '27 December 2026';
export const CONTACT = 'support@sizeup.au';
/** For the privacy policy only. */
export const PRIVACY_CONTACT = 'privacy@sizeup.au';
/** True once mail to both has been sent and received. */
export const CONTACT_WORKS = true;
/** Store and browser links. A null one shows as not out yet, and never as a dead button. */
export const LINKS = { play: null, apple: null, browser: null };
