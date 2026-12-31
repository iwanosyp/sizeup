// The safety wording (gate G3), kept in one place so the card, the notice and the About
// screen say the same thing.

/** Warnings are in (L2, `docs/warnings-spec.md` (not in the public copy)): a phone with none showing must still not read as there being none. NOTICE went up with this. */
export const WARNINGS = "Sizeup shows VicEmergency's warnings. They can be late or missing. For warnings, check VicEmergency.";
export const CHECK = 'Its information can be wrong or out of date. Each item says where it came from and when. Check before you rely on it.';
/** What the small print under the maps used to say, now said once in the disclaimer (D23). */
export const LIMITS = "Directions don't know traffic, turn bans or every closed road. Water, roads and fires come from public data, which can be out of date. Each item says where it is from and how old it is.";
/** The copied text is looked at when Sizeup opens (App.tsx, readClipboard), so this can't say it sees only what is pasted. */
export const PAGE_TEXT = 'If you paste, share or type a pager message, it is read on this phone. It is kept only until you finish the job, and never saved. It is not sent, unless you tap Try Google Maps or Open in Google Maps. If it has a short Google Maps link, that link goes to Google, to find where it points. When Sizeup opens, it checks what you last copied, so it can offer Paste the job.';
/** The short form, on the address screen and at the top of the menu (D23, D68). */
export const SHORT = 'For warnings, check VicEmergency.';
/** With strike team marks (D28, D30): the deployment map, the forecast's rounded area, and where a mark is. */
/** The location line on the first-launch notice (F1): short, with the rest on Privacy (policy.ts). */
export const LOCATION_SHORT = 'Sizeup uses your location only while it is on the screen. It is for directions, for listing the nearest places first, and for showing where you are on the map. Your exact point is never sent.';
/** Crash reports on the notice (B17, D107): on unless switched off, so it is said before anything is sent. */
export const CRASH_SHORT = 'If Sizeup closes by itself, it sends a short report so it can be fixed. The report never has a job, an address or where you are. You can switch this off in Settings.';
export const VICEMERGENCY_URL = 'https://emergency.vic.gov.au/';
/** The privacy policy on Sizeup's site (N18): policy.ts, for the store listing. */
export const PRIVACY_URL = 'https://sizeup.au/privacy';

/** The icons on the first-launch notice (LeaveIcons.tsx). */
export type LeaveIcon = 'info' | 'bell' | 'route' | 'type' | 'here' | 'search' | 'link' | 'weather' | 'download' | 'fire' | 'satellite' | 'share' | 'flag' | 'gear' | 'browser';
