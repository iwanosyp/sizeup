// The privacy policy and security page, in one place: the app shows them as pages of their own
// (F3), and sizeup.au (site/) builds the same words into privacy.html and security.html.
// A link is written [words](https://...) or [words](mailto:...), and bold **words**. A list item array is a list.

export const CONTACT = 'support@sizeup.au';
/** For the privacy policy only. */
export const PRIVACY_CONTACT = 'privacy@sizeup.au';
export const SECURITY_URL = 'https://sizeup.au/security';

export type Section = { h: string; p: (string | string[])[] };

const privacy = `[${PRIVACY_CONTACT}](mailto:${PRIVACY_CONTACT})`;
const contact = (subject: string) => `[${CONTACT}](mailto:${CONTACT}?subject=${encodeURIComponent(subject)})`;

export const PRIVACY_LEAD = 'What you type, the pager message, the job and where you are stay on your device, apart from the few things under What is sent. Nothing about you is sold or used for ads. There are no accounts.';

/** What Sizeup asks for, is given and sends (Alex's own words, 30 Dec 2026). How it works is a page on sizeup.au (site/pages.mjs). */
export const PRIVACY_PARTS: Section[] = [
  { h: 'What Sizeup asks your device for', p: [[
    '**Location.** Used for directions, for listing the nearest places first, and for showing where you are on the map. Sizeup uses it only while it is on the screen, never in the background. You can say no. The address search and maps still work, but directions can\'t follow you.',
    '**Internet.** Used to download maps, warnings, closures and weather. About once a day, Sizeup checks for newer maps in the background. That check doesn\'t use your location.',
    '**What you last copied.** When Sizeup opens or comes back to the screen with no job open, it checks the last thing you copied. If it reads as a job, Sizeup offers Paste the job. The check is done on your device, and what you copied isn\'t sent or saved by it.',
  ], 'Sizeup doesn\'t ask for your contacts, camera, microphone or messages.'] },
  { h: 'What you give Sizeup', p: [[
    '**The job.** This is the address or pager message you type, paste or share. It is read on your device, kept only while the job is open, and cleared when you finish it.',
    '**Your marks and notes.** On a deployment, Sizeup saves the marks you make, with their places and times. That includes marks you moved or removed, and water you marked empty or can\'t use. It also saves the names and notes you type. They all stay on your device until you delete them.',
    '**Your settings.** Your area, your station and your choices stay on your device.',
  ]] },
  { h: 'What is sent', p: ['Only these are sent, and only to the service named.', [
    '**Weather.** Open-Meteo gets an area rounded to about 10 km, never the exact point or the address. It is the area of the job. On a deployment or on Map, it can be the area you are in. The last few forecasts are kept on your device.',
    '**Satellite photo.** This is off until you turn it on. While it is on, Sizeup\'s server can see roughly where the map is looking. That can be where a job is, or where you are.',
    '**Street map of a district not on your device.** With signal, its street map is read in pieces from Sizeup\'s server. Sizeup\'s server can see roughly where the map is looking, which can be where a job is. A district on your device never asks. Download it to stop this, and for water, limits and directions there.',
    '**Google Maps.** Google gets what you typed if you tap Try Google Maps. It gets the job\'s point or address if you tap Open in Google Maps. If a job comes as a short Google Maps link, Sizeup sends Google the link to find where it points.',
    '**Crash reports.** If Sizeup closes by itself or stops answering, it sends Sizeup\'s server a short report the next time it opens with signal. In the browser version, an error on the page sends one too. The report has Sizeup\'s version, the hour, the kind of error, and where in Sizeup\'s code it stopped. It has your phone\'s model and its Android or iOS version. From a browser, it has the browser, its version and the kind of device. It never has the job, an address, where you are, what you typed or copied, or anything that identifies you or your phone. Reports are kept on Sizeup\'s server for 90 days. This is on unless you switch it off in Settings, under Crash reports. Switching it off also deletes any report that hasn\'t been sent.',
    '**Crash alerts.** The first report of each new kind of crash is also sent to Better Stack, the service that alerts us. Better Stack emails it to us, through Proton Mail, and posts it in our Slack. Those copies hold the same details as the report, and can be kept for longer than 90 days.',
    '**How did it go?** This is in test builds only. It opens a pre-filled email to Sizeup for you to check and send. An unticked box can add a short summary of the route, suburb, hydrant count and timing. Pager messages are never included. Only the volunteer who makes Sizeup reads it, and emails are deleted after the test group or within 90 days.',
    '**Signing in to the browser version.** While it is a trial, you sign in with your email address. Cloudflare gets it to check that you are invited, and keeps a record of sign-ins.',
    '**Your internet address.** Any service Sizeup downloads from can see it, as any website can. Those services are Cloudflare, Open-Meteo, the Victorian Government, Geoscience Australia and, only in the cases above, Google. Cloudflare hosts Sizeup\'s maps, closures, crash reports and website, and can see which district\'s maps you download.',
  ], 'Each service has its own privacy policy, and some are outside Australia. Sizeup keeps no log of who downloads its maps, or of which internet address sent a crash report.'] },
  { h: 'If you get in touch', p: ['If you email, we get your address and what you write. Our email is with Proton Mail. We use it to answer you and fix the problem, then delete it within 12 months. Please don\'t send names, addresses or anything from a pager message.',
    'If you join the waitlist, we keep your email address and which phone you have. We use them only to tell you when there is a version for your phone. We delete them once Sizeup is out for your phone, or sooner if you ask.'] },
  { h: 'Deleting your data', p: [[
    '**A job** is cleared when you finish it.',
    '**A finished deployment** stays in Past deployments until you delete it.',
    '**Everything else** goes when you uninstall Sizeup or clear its storage. In the browser version, clear the site\'s data for app.sizeup.au.',
  ], `Android backup is off for Sizeup, so nothing it saves is copied to a backup. To have an email deleted sooner, ask at ${privacy}.`] },
  { h: 'Questions', p: [
    `Ask or complain at ${privacy}. If you aren't happy with the answer, you can contact the [Office of the Australian Information Commissioner](https://www.oaic.gov.au/).`,
    'The website, sizeup.au, has no cookies, ads or analytics. If a new kind of data starts leaving your device, this page will say so in the same release.',
  ] },
];

export const SECURITY_LEAD = 'Sizeup holds as little as it can. There are no accounts or passwords, and Sizeup\'s own servers are never sent a job, an address or a point.';

export const SECURITY_PARTS: Section[] = [
  { h: 'Report a security problem', p: [
    `Email ${contact('Security')} with what you found and how to repeat it. Please give us a fair chance to fix it before you tell others, and don't look at or change anyone else's data.`,
    'Sizeup is run by a volunteer, so there is no paid reward. We won\'t take action against anyone who looks in good faith and follows this page.',
  ] },
  { h: 'How it is protected', p: [[
    'The app\'s downloads and requests are encrypted on the way (HTTPS).',
    'Each map file is checked against the size and code published for it before it replaces the old one. A broken download is thrown away. The street map of a district that isn\'t on the phone is read in pieces, which can\'t be checked that way. They come only from maps.sizeup.au over HTTPS, and only until the district is downloaded.',
    'Job details are kept in memory and cleared when the job is finished. Android\'s cloud backup is turned off for Sizeup.',
    'The maps and closures it downloads are public data. No key is carried in the app.',
  ]] },
  { h: 'What it can\'t protect', p: ['Anyone holding your unlocked phone can see an open job. If you tap to open a job in Google Maps, Google receives it. Keep your phone locked and up to date.'] },
];

/** A paragraph as runs of plain words, links and **bold**, for the app and the site to draw their own way. */
export type Run = { text: string; url?: string; bold?: true };
export function runs(s: string): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const m of s.matchAll(/\[([^\]]+)\]\(((?:https:|mailto:)[^)\s]+)\)|\*\*([^*]+)\*\*/g)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push(m[3] ? { text: m[3], bold: true } : { text: m[1], url: m[2] });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}
