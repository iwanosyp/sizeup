// The words on sizeup.au. How it works, who makes it, privacy, security and sources come from the app's own files, so the two always say the same (D121).
import { readFileSync } from 'node:fs';
import { aboutPage, CANT, CHANGED, DOWNLOADS, HOW_DOWNLOADS, HOW_FIRST, HOW_PARTS, STAYS, WHAT, WHO_PARTS } from '../app/src/about.ts';
import { SHORT, VICEMERGENCY_URL } from '../app/src/safety.ts';
import { SOURCES } from '../app/src/sources.ts';
import { PRIVACY_LEAD, PRIVACY_PARTS, runs, SECURITY_LEAD, SECURITY_PARTS } from '../app/src/policy.ts';
import { CONTACT, LINKS, UPDATED } from './config.mjs';

export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const mail = (subject, body = '') => `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}${body ? `&amp;body=${encodeURIComponent(body)}` : ''}`;
const contact = (subject) => `<a href="${mail(subject)}">${CONTACT}</a>`;
const list = (rows) => `<dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
const top = (h, p) => `<header class="top"><h1>${h}</h1><p class="lead">${p}</p></header>`;
/** A policy section from the app's own words (policy.ts): links kept, everything else escaped. */
const words = (t) => runs(t).map((r) => (r.url ? `<a href="${esc(r.url.replace(/^https:\/\/sizeup\.au\/(\w+)$/, '$1.html'))}">${esc(r.text)}</a>` : r.bold ? `<b>${esc(r.text)}</b>` : esc(r.text))).join('');
const sec = ({ h, p }) => part(esc(h), p.map((x) => (Array.isArray(x) ? `<ul>${x.map((i) => `<li>${words(i)}</li>`).join('')}</ul>` : `<p>${words(x)}</p>`)).join(''));
const part = (h, body, id = '') => `<section${id ? ` id="${id}"` : ''}><h2>${h}</h2><div>${body}</div></section>`;

/** Newest first. The top one must be the app's own version (a test checks). */
const readJson = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
/** What's new, by release. Words and process: whats-new.json and scripts/whats-new.mjs. */
const RELEASES = readJson('./whats-new.json').releases;
const day = (d) => new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(d));

/** The waitlist (D108) is an email the visitor sends themselves, one button a phone: nothing is stored on the site. */
const join = (name) => `<p><a class="btn main" href="${mail(`Waitlist: ${name}`, `Please add me to the Sizeup waitlist for ${name}.`)}">Join the ${name} waitlist</a></p>`;
const store = (name, link, none) => `<div class="store"><h2>${name}</h2>${link ? `<a class="btn main" href="${esc(link)}">Get it for ${name}</a>` : `<p><b>Not out yet.</b> ${none}</p>${join(name)}`}</div>`;
const report = (title, text, subject, body) => `<div class="kind"><h3>${title}</h3><p>${text}</p><a class="btn" href="${mail(subject, body)}">Email about this</a></div>`;
const PHONE = '\n\nSizeup version (Menu, Sources and about):\nPhone model:\nDate it happened:\n';

/** The app's screens on the front page. The pictures are made by app/web/site-screens.mjs: run it again when a screen changes. */
export const SCREENS = [
  ['address', 'Find the job', 'Type, paste or share the address, then tap the right row.', 'The address screen, with a public hall typed in and found.'],
  ['directions', 'Directions', 'The next turn, the time left and what is on the way.', 'Directions on a tilted map, with the next turn at the top and 5 min, 3.2 km at the bottom.'],
  ['hydrant', 'Water', 'The nearest hydrants, with how far each one is and when it was checked.', 'The job map with numbered hydrants near the job, and the nearest one picked.'],
  ['job', 'The job page', 'Roads, water, wind and fires nearby, on one page.', 'The Job page, with a small map above rows for the way there, water and conditions.'],
  ['wind', 'Wind', 'Speed, gusts and direction now, and any change forecast.', 'The job map with the wind opened: 24 km/h north-westerly, gusts 38, and a change to come.'],
  ['offline', 'Offline maps', 'Download a district on Wi-Fi, and it works with no signal.', 'Offline maps, with Victoria\'s CFA districts to choose from on a map.'],
];
const carousel = `<section class="wide" id="screens"><h2>See the app</h2>
<ul class="shots" tabindex="0" aria-label="Screens from the app">${SCREENS.map(([f, name, text, alt]) => `<li><img src="screens/${f}.webp" alt="${esc(alt)}" width="390" height="780" loading="lazy"><h3>${name}</h3><p>${text}</p></li>`).join('')}</ul>
<div class="turn" hidden><button class="btn" type="button" data-by="-1">Back</button><button class="btn" type="button" data-by="1">Next</button></div>
<p class="q">The job and the wind are made up. The map and hydrants are the ones in the app.</p></section>`;

export const PAGES = [
  {
    id: 'index', nav: null, foot: 'Front page', title: 'Sizeup: the job on one screen',
    about: 'A free app for CFA members: directions, wind, hydrants and road issues for a job, on one screen that works without signal.',
    body: () => `
<div class="hero"><div>
<h1>Directions, wind and water for the job, on one screen</h1>
<p class="lead">${WHAT}</p>
<p><a class="btn main" href="get.html">Get the app</a></p>
<p class="flag">${SHORT}</p>
</div>
<figure><div id="demo" class="ph"><p>Turn on JavaScript to try the sample job here.</p></div><figcaption>Try it: tap a hydrant, or tap Job. The job, map and readings are made up.</figcaption></figure></div>
${carousel}
<section class="wide"><h2>What it shows</h2>
${list([
  ['Directions', 'Turn by turn, spoken, and worked out on the phone. Tell it your truck, and it avoids bridges and roads with a posted limit the truck is over.'],
  ['Water', 'The nearest hydrants by driving distance, with the date each was checked, up to 20 km past your district\'s border. Mapped tanks and dams are kept apart and marked Unverified.'],
  ['Wind', 'Speed, gusts and direction now, and any change forecast in the next 12 hours.'],
  ['Roads', 'Closures, gates, low bridges, unsealed roads and seasonal closures near the job.'],
  ['Fires nearby', 'CFA\'s public incidents, in CFA\'s own words with their time. Satellite hotspots are shown as estimates.'],
  ['No signal', 'Maps, addresses, hydrants and directions are downloaded a district at a time, so they are on the phone before you need them.'],
])}</section>
${sec(STAYS)}
${sec(CANT)}`,
  },
  {
    id: 'get', nav: 'Get the app', title: 'Get Sizeup', about: 'Where to get Sizeup for Android and iPhone, and what to do first.',
    body: () => `${top('Get Sizeup', 'Sizeup is free. It is being tested before a wider release.')}
<div class="stores">
${store('Android', LINKS.play, 'It will be on Google Play, for Android 8 and later. If you were invited to test it, use the link in your invitation.')}
${store('iPhone', LINKS.apple, 'Android comes first, and there is no iPhone app yet.')}
${LINKS.browser ? store('your browser', LINKS.browser) : ''}
</div>
${LINKS.play && LINKS.apple ? '' : `<p><b>How the waitlist works.</b> The button opens an email to us, and nothing is sent until you send it. We'll email you when there is a version for your phone, to test or to keep. If the button does nothing, email ${contact('Waitlist')} and say Android or iPhone. To come off the list, email us the same way.</p>`}
<p class="flag">Only install Sizeup from a link on this page or in your own invitation.</p>
${part('Before your first job', `<ol><li>Open Sizeup and read the notice.</li><li>Choose your truck and your station.</li><li>Download your district on Wi-Fi. Each one is about 27 to 151 MB. Sizeup comes with no district, and it needs one for addresses, water and directions.</li><li>Type an address you know. Check that the point and the directions look right.</li></ol><p><a href="help.html">More help</a></p>`)}
${part('On a job', `<p>Set it going before you leave, or have someone other than the driver use it. Use it alongside what you do now, not instead of it.</p>`)}`,
  },
  {
    id: 'how', nav: 'How it works', title: aboutPage('how').name, about: aboutPage('how').about,
    body: () => {
      const [first, ...rest] = HOW_DOWNLOADS.p;
      return `${top(aboutPage('how').name, aboutPage('how').lead)}
<p>${words(HOW_FIRST)}</p>
<section class="wide"><h2>${HOW_DOWNLOADS.h}</h2>
<p>${words(first)}</p>
<div class="scroll"><table class="stack"><thead><tr><th>What</th><th>Where it comes from</th><th>How often</th><th>When</th></tr></thead><tbody>${DOWNLOADS.map((r) => `<tr><td data-l="What"><b>${esc(r[0])}</b></td><td data-l="From">${esc(r[1])}</td><td data-l="How often">${esc(r[2])}</td><td data-l="When">${esc(r[3])}</td></tr>`).join('')}</tbody></table></div>
${rest.map((t) => `<p>${words(t)}</p>`).join('\n')}</section>
${HOW_PARTS.map(sec).join('\n')}`;
    },
  },
  {
    id: 'privacy', nav: 'Privacy', title: 'Sizeup privacy policy', about: aboutPage('privacy').about,
    body: () => `${top(aboutPage('privacy').name, PRIVACY_LEAD)}
<p class="q">Updated ${UPDATED}. Covers the Sizeup app, its browser version at app.sizeup.au, and this website.</p>
${PRIVACY_PARTS.map(sec).join('\n')}`,
  },
  {
    id: 'security', nav: 'Security', title: 'Sizeup security', about: aboutPage('security').about,
    body: () => `${top('Security', SECURITY_LEAD)}
${SECURITY_PARTS.map(sec).join('\n')}`,
  },
  {
    id: 'report', nav: 'Report a problem', title: 'Report a problem with Sizeup', about: 'Tell us about a wrong hydrant, a wrong location or something in the app that doesn\'t work.',
    body: () => `${top('Report a problem', 'A wrong location or hydrant matters most, so those come first.')}
<p class="flag stop">In an emergency, call Triple Zero (000). This inbox isn't watched around the clock.</p>
<p><b>Leave out job details:</b> no names, phone numbers, job addresses or anything from a pager message. Every button opens an email to <a href="${mail('Sizeup')}">${CONTACT}</a>, and nothing is sent until you send it.</p>
<div class="kinds">
${report('Wrong or missing hydrant', 'Say which street it is on and the nearest cross street. If a hydrant is broken or blocked, tell the water corporation as well: we can\'t fix it.', 'Hydrant', `What is wrong (not there, not working, missing from the map):\nStreet and nearest cross street of the hydrant:${PHONE}`)}
${report('Wrong location', 'Say how far off it was and what kind of place it was, such as a corner or a rural property. Leave out the address if it was a job.', 'Location', `How far off, and in which direction:\nKind of place (corner, rural property, unit, new estate):${PHONE}`)}
${report('Wrong turn or road', 'Name the road and what is different: a turn that isn\'t allowed, a gate, a bridge limit or a road that doesn\'t go through.', 'Road', `Road, and the nearest cross street:\nWhat is different on the ground:${PHONE}`)}
${report('Something doesn\'t work', 'Say what you tapped, what you expected and what happened. Check a screenshot for job details before you attach it.', 'App', `What I did:\nWhat I expected:\nWhat happened:${PHONE}`)}
</div>
${part('Something else', `<p>For a security problem, see <a href="security.html">Security</a>. For warnings and incidents, use <a href="${VICEMERGENCY_URL}">VicEmergency</a>.</p>`)}`,
  },
  {
    id: 'help', nav: 'Help', title: 'Sizeup help', about: 'How to get a job into Sizeup, read the map and fix the usual problems.',
    body: () => `${top('Help', 'The short version: put in the address, check the point, and go.')}
${part('Getting a job in', `<ul><li><b>Type it.</b> Two letters are enough to start the list. Tap the right row. The same street in two suburbs is always two rows.</li><li><b>Paste it.</b> Copy the job from a message, then tap Paste the job. Sizeup checks what you last copied when it opens, so it can offer this.</li><li><b>Share it.</b> Share text or a map link to Sizeup from another app, or open a geo: map link with Sizeup.</li><li><b>Place the pin.</b> If the address isn't in the data, pick the point on the map.</li></ul><p>The SAS pager app can't open Sizeup from its navigation setting. Copy the address and paste it instead.</p>`)}
${part('Checking the point', `<p>An exact address starts directions straight away. So does an estimate or a corner, but Sizeup asks you to check the point. If only the suburb is found, you place the pin first.</p>`)}
${part('Reading the map', `<ul><li><b>Pin:</b> the job.</li><li><b>Numbered dots:</b> the nearest hydrants, with how far by road. Tap one for its distance and directions to it.</li><li><b>Dashed ring and the word Unverified:</b> a mapped tank or dam that nobody has checked.</li><li><b>Wind dot:</b> the forecast for the area, not the wind at the fire. Tap it for the full forecast.</li><li><b>Map and Job:</b> swipe along the strip at the bottom, or tap a name.</li></ul>`)}
${part('Setting your truck', `<p>In Settings, choose your truck and check its weight and height against the compliance plate. Directions then avoid roads and bridges with a posted limit under it. With no truck set, they only warn you.</p>`)}
${part('If something looks wrong', `<ul><li><b>No map, addresses or water:</b> download the district in Offline maps. Sizeup comes with none, and says so on the address screen until you have one.</li><li><b>No directions:</b> check the district is on the phone and location is allowed for Sizeup. To go from one district to another, open Offline maps. If it offers Get directions, tap it.</li><li><b>Old wind or no closures:</b> they need signal. Sizeup shows the age, and hides closures over 3 hours old.</li><li><b>No spoken turns:</b> check the phone's volume, and Spoken turns in the map's actions, bottom left.</li></ul><p><a href="report.html">Still wrong? Report it</a></p>`)}`,
  },
  {
    id: 'new', nav: null, foot: 'What\'s new', title: 'What\'s new in Sizeup', about: 'What changed in Sizeup, by date.',
    body: () => `${top('What\'s new', 'What changed, newest first.')}
${part('About these dates', `<p>Each date is when the browser version was updated. The Android app gets the same changes in its next test build. To see which version you have, open the menu, then Sources and about.</p>`)}
${RELEASES.map((r) => part(day(r.date), `<p class="q">Version ${r.version}</p><ul>${r.changes.map((c) => `<li><b>${esc(c.what)}.</b> ${esc(c.text)}</li>`).join('')}</ul>`)).join('')}`,
  },
  {
    id: 'about', nav: 'About', foot: aboutPage('about').name, title: aboutPage('about').name, about: aboutPage('about').about,
    body: () => `${top(aboutPage('about').name, aboutPage('about').lead)}
${WHO_PARTS.map(sec).join('\n')}`,
  },
  {
    // Kept at /data, where the store listing points: the licences ask for these credits.
    id: 'data', nav: null, foot: 'Sources and licences', title: aboutPage('data').name, about: aboutPage('data').about,
    body: () => `${top(aboutPage('data').name, aboutPage('data').lead)}
<section class="wide">${list(SOURCES.map(([a, b]) => [esc(a), esc(b)]))}
<p>${esc(CHANGED)}</p></section>`,
  },
  { id: '404', nav: null, title: 'Page not found', about: 'This page does not exist.', body: () => `${top('That page isn\'t here', 'The link may be old or mistyped.')}<p><a class="btn main" href="/">Go to the front page</a></p>` },
];

/** The pages under About in the header: each lists the three at its top. */
export const UNDER_ABOUT = ['about', 'new', 'data'];

/** The footer's list of every page, by group. A test checks none is left out. */
export const SITEMAP = [
  ['Sizeup', ['index', 'get', 'how']],
  ['Help', ['help', 'report']],
  ['Your data', ['privacy', 'security']],
  ['About', UNDER_ABOUT],
];
