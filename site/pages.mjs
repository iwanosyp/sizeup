// The words on sizeup.au. Privacy and sources come from the app's own files, so the two always say the same.
import { BROWSER_PRIVACY, CHECK, LIMITS, LOCATION, NOT_WARNINGS, PRIVACY, UNOFFICIAL, VICEMERGENCY_URL } from '../app/src/safety.ts';
import { SOURCES } from '../app/src/sources.ts';
import { CONTACT, LINKS, PRIVACY_CONTACT, UPDATED } from './config.mjs';

export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const mail = (subject, body = '') => `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}${body ? `&amp;body=${encodeURIComponent(body)}` : ''}`;
const privacy = `<a href="mailto:${PRIVACY_CONTACT}">${PRIVACY_CONTACT}</a>`;
const contact = (subject) => `<a href="${mail(subject)}">${CONTACT}</a>`;
const list = (rows) => `<dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`;
const top = (h, p) => `<header class="top"><h1>${h}</h1><p class="lead">${p}</p></header>`;
const part = (h, body, id = '') => `<section${id ? ` id="${id}"` : ''}><h2>${h}</h2><div>${body}</div></section>`;

/** What each thing is, where it starts, and both halves of "how fresh": the source's side and the phone's. */
export const FRESH = [
  ['Road closures', 'Every 2 minutes, from the Department of Transport and Planning', 'Every 5 minutes with a job or a deployment open. Hidden once the copy is over 3 hours old'],
  ['CFA incidents', 'By CFA, as they change', 'Every 2 minutes with a job, a deployment or the incidents map open'],
  ['Wind and weather', 'By Open-Meteo, as new forecasts are run', 'When a forecast is over 30 minutes old. Greyed after 3 hours'],
  ['Satellite hotspots', 'As satellites pass over. A new one can be hours old', 'Every 10 minutes with a job or a deployment open. Shows the last 12 hours'],
  ['Map, addresses, hydrants, roads and contours', 'Rebuilt by hand during testing. The plan is weekly', 'Once a day on Wi-Fi with no job open'],
];

/** Newest first. The top one must be the app's own version (a test checks). */
export const VERSIONS = [
  { version: '0.1.0', when: 'In testing since December 2026', changes: [
    'Spoken directions, worked out on the phone, that keep off posted limits your truck is over.',
    'The nearest hydrants by driving distance, with tanks and dams kept apart as Unverified.',
    'Wind now and any change in the next 12 hours, road closures, CFA incidents and satellite hotspots.',
    'Offline maps for every CFA district.',
    'Contours and tracks on the map, off until you turn them on.',
  ] },
];

const store = (name, link, none) => `<div class="store"><h2>${name}</h2>${link ? `<a class="btn main" href="${esc(link)}">Get it for ${name}</a>` : `<p><b>Not out yet.</b> ${none}</p>`}</div>`;
const report = (title, text, subject, body) => `<div class="kind"><h3>${title}</h3><p>${text}</p><a class="btn" href="${mail(subject, body)}">Email about this</a></div>`;
const PHONE = '\n\nSizeup version (Menu, Sources and about):\nPhone model:\nDate it happened:\n';

export const PAGES = [
  {
    id: 'index', nav: null, title: 'Sizeup: the job on one screen',
    about: 'A free, unofficial app for CFA members: directions, wind, hydrants and road issues for a job, on one screen that works without signal.',
    body: () => `
<div class="hero"><div>
<h1>Directions, wind and water for the job, on one screen</h1>
<p class="lead">Sizeup is a free app for CFA members on the way to a job. Paste the address and it shows the way there, the nearest hydrants, the wind and the road issues. It keeps working without signal.</p>
<p><a class="btn main" href="get.html">Get the app</a></p>
<p class="flag">${UNOFFICIAL} ${NOT_WARNINGS}</p>
</div>
<figure><div id="demo" class="ph"><p>Turn on JavaScript to try the sample job here.</p></div><figcaption>Try it: tap a hydrant, or tap Job. The job, map and readings are made up.</figcaption></figure></div>
<section class="wide"><h2>What it shows</h2>
${list([
  ['Directions', 'Turn by turn, spoken, and worked out on the phone. Tell it your truck, and it keeps off bridges and roads with a posted limit the truck is over.'],
  ['Water', 'The nearest hydrants by driving distance, with the date each was checked. Mapped tanks and dams are kept apart and marked Unverified.'],
  ['Wind', 'Speed, gusts and direction now, and any change forecast in the next 12 hours.'],
  ['Roads', 'Closures, gates, low bridges, unsealed roads and seasonal closures near the job.'],
  ['Fires nearby', 'CFA\'s public incidents, in CFA\'s own words with their time. Satellite hotspots are shown as estimates.'],
  ['No signal', 'Maps, addresses, hydrants and directions are downloaded a district at a time, so they are on the phone before you need them.'],
])}</section>
${part('What stays on your phone', `<p>The address, the page text and where you are stay on the phone. There are no accounts, ads or tracking.</p><p><a href="privacy.html">What does leave the phone, and why</a></p>`)}
${part('What it can\'t do', `<p>${CHECK}</p><p>${LIMITS}</p><p>It covers Victoria only. It doesn't give advice on tactics: it shows information, and the crew decides.</p>`)}`,
  },
  {
    id: 'get', nav: 'Get the app', title: 'Get Sizeup', about: 'Where to get Sizeup for Android and iPhone, and what to do first.',
    body: () => `${top('Get Sizeup', 'Sizeup is free. It is being tested before a wider release.')}
<div class="stores">
${store('Android', LINKS.play, 'It will be on Google Play, for Android 8 and later. If you were invited to test it, use the link in your invitation.')}
${store('iPhone', LINKS.apple, 'Android comes first, and there is no iPhone app yet.')}
${LINKS.browser ? store('your browser', LINKS.browser) : ''}
</div>
<p class="flag">Only install Sizeup from a link on this page or in your own invitation.</p>
${part('Before your first job', `<ol><li>Open Sizeup and read what it is and isn't.</li><li>In the menu, open Offline maps and download your district on Wi-Fi. They run from about 23 to 116 MB.</li><li>In Settings, choose your area, your station and your truck.</li><li>Type an address you know, and check the point and the directions look right.</li></ol><p><a href="help.html">More help</a></p>`)}
${part('On a job', `<p>Set it going before you leave, or have someone other than the driver use it. Use it alongside what you do now, not instead of it.</p>`)}`,
  },
  {
    id: 'data', nav: 'Data', title: 'Where Sizeup gets its data', about: 'Every source Sizeup uses, its licence, and how often it is updated.',
    body: () => `${top('Where the data comes from', 'Everything on the screen says its source and how old it is. This is the full list, with how often each one is updated.')}
<section class="wide"><h2>How often it is updated</h2>
<div class="scroll"><table class="stack"><thead><tr><th>What</th><th>Updated at the source</th><th>Read by your phone</th></tr></thead><tbody>${FRESH.map((r) => `<tr><td data-l="What"><b>${r[0]}</b></td><td data-l="At the source">${r[1]}</td><td data-l="Your phone">${r[2]}</td></tr>`).join('')}</tbody></table></div>
<p>All of this needs signal, apart from what is already on the phone. Without it, Sizeup keeps what it has and shows its age.</p></section>
<section class="wide"><h2>Sources and licences</h2>${list(SOURCES.map(([a, b]) => [esc(a), esc(b)]))}
<p>Sizeup changes some of this data: it is cut to a district, joined and put in a form a phone can search. The agencies named here haven't checked or endorsed Sizeup.</p></section>
${part('How far to trust it', `<p>A hydrant in the data may be missing, buried or not working, and one on the street may not be in the data. Check it before you rely on it.</p><p>An address the data doesn't have can be estimated from its neighbours. Sizeup says so, and asks you to check the point.</p><p><a href="report.html">Report something that is wrong</a></p>`)}`,
  },
  {
    id: 'privacy', nav: 'Privacy', title: 'Sizeup privacy policy', about: 'What Sizeup reads, what leaves your phone and who receives it.',
    body: () => `${top('Privacy policy', 'What you type, the page text, the job and where you are stay on your phone. Nothing about you is sold or used for ads.')}
<p class="q">Updated ${UPDATED}. Covers the Sizeup app, its browser version at app.sizeup.au, and this website. ${UNOFFICIAL}</p>
<section class="wide"><h2>What the app uses, and what leaves the phone</h2>${list(PRIVACY.map((p) => [esc(p.what), esc(p.detail)]))}</section>
${part('The browser version', `<p>${esc(BROWSER_PRIVACY.detail)}</p><p>It is the same app, so everything above applies to it too. While it is a trial for invited testers, Cloudflare Access keeps a record of each sign-in (your email address, the time and your internet address) in Sizeup's Cloudflare account. Sizeup uses that only to decide who can test. A sign-in lasts 30 days. Once the browser version is open to everyone, there is no sign-in.</p><p>The job, the page text and where you are stay in the browser, as they stay on the phone. Your browser asks before Sizeup can use your location.</p>`)}
${part('Location', `<p>${esc(LOCATION)}</p><p>You can say no, or turn it off later in your phone's settings. The address search, job map and offline maps still work. Directions can't follow you without it.</p>`)}
${part('Who can see a request', `<p>When the app downloads something, the service it asks sees your phone's internet address, as any website does. Those services are Cloudflare (which hosts Sizeup's maps, closures and this website), Open-Meteo, the Victorian Government's incident feed, Geoscience Australia and, only in the cases above, Google. The browser version reads the incident feed from Sizeup's own copy at Cloudflare instead.</p><p>Downloading a district's maps shows Cloudflare which district you asked for. It doesn't show the job. Sizeup keeps no log of who downloads its maps. Each service handles requests under its own privacy policy, and some are outside Australia.</p>`)}
${part('Permissions', `<p>Location, only while Sizeup is on the screen and never in the background, and internet for the downloads above. Sizeup doesn't ask for your contacts, camera, microphone or messages. In the browser version, your browser asks for location in the same way, and Sizeup stores its maps in the browser's own storage.</p>`)}
${part('Sharing and selling', `<p>Nothing about you is sold, rented or shared for advertising.</p>`)}
${part('If you get in touch', `<p>If you email, we get your address and whatever you write. It is used to answer you and fix the problem, then deleted within 12 months. Please don't send names, addresses or page details from a job.</p><p>Members of the test group can also share answers from How did it go? through an app they choose. They are kept without names.</p>`)}
${part('This website', `<p>It has no cookies, ads or analytics, and loads nothing from other companies.</p>`)}
${part('Deleting your data', `<p>Finishing a job clears it from the phone. A finished deployment stays on the phone, in Past deployments, until you delete it there. Uninstalling Sizeup, or clearing its storage in Android's settings, removes its settings and maps. In the browser version, clearing the site's data for app.sizeup.au does the same. There is no account and no copy held elsewhere. To have an email deleted sooner, ask at ${privacy}.</p>`)}
${part('Questions and changes', `<p>Ask or complain at ${privacy}. If you aren't happy with the answer, you can contact the <a href="https://www.oaic.gov.au/">Office of the Australian Information Commissioner</a>.</p><p>If a new kind of data starts leaving the phone, this page and the list in the app will say so in the same release.</p>`)}`,
  },
  {
    id: 'security', nav: 'Security', title: 'Sizeup security', about: 'How Sizeup is kept secure, and how to report a security problem.',
    body: () => `${top('Security', 'Sizeup holds as little as it can. There are no accounts or passwords, and no server that sees a job.')}
${part('Report a security problem', `<p>Email ${contact('Security')} with what you found and how to repeat it. Please give us a fair chance to fix it before you tell others, and don't look at or change anyone else's data.</p><p>Sizeup is run by a volunteer, so there is no paid reward. We won't take action against anyone who looks in good faith and follows this page.</p>`)}
${part('How it is protected', `<ul><li>The app's downloads and requests are encrypted on the way (HTTPS).</li><li>Each map file is checked against its published size and checksum before it replaces the old one, so a broken download is thrown away.</li><li>Job details are kept in memory and cleared when the job is finished. Android's cloud backup is turned off for Sizeup.</li><li>The maps and closures it downloads are public data. No key is carried in the app.</li></ul>`)}
${part('What it can\'t protect', `<p>Anyone holding your unlocked phone can see an open job. If you tap to open a job in Google Maps, Google receives it. Keep your phone locked and up to date.</p>`)}`,
  },
  {
    id: 'report', nav: 'Report a problem', title: 'Report a problem with Sizeup', about: 'Tell us about a wrong hydrant, a wrong location or something in the app that does not work.',
    body: () => `${top('Report a problem', 'A wrong location or hydrant matters most, so those come first.')}
<p class="flag stop">In an emergency, call Triple Zero (000). This inbox isn't watched around the clock.</p>
<p><b>Leave out job details:</b> no names, phone numbers, job addresses or page text. Every button opens an email to <a href="${mail('Sizeup')}">${CONTACT}</a>, and nothing is sent until you send it.</p>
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
${part('Getting a job in', `<ul><li><b>Type it.</b> Two letters are enough to start the list. Tap the right row. The same street in two suburbs is always two rows.</li><li><b>Paste it.</b> Copy the job from a message, then tap Paste the job.</li><li><b>Share it.</b> Share text or a map link to Sizeup from another app.</li><li><b>Place it.</b> If the address isn't in the data, pick the point on the map.</li></ul><p>Sizeup can't be picked in SAS's navigation setting.</p>`)}
${part('Checking the point', `<p>An exact address starts directions straight away. Anything less certain, such as an estimated number, a corner or a suburb on its own, stops at Check the point first. Move the map under the pin if it is wrong.</p>`)}
${part('Reading the map', `<ul><li><b>Pin:</b> the job.</li><li><b>Numbered dots:</b> the nearest hydrants, with how far by road. Tap one for its distance and directions to it.</li><li><b>Dashed ring and the word Unverified:</b> a mapped tank or dam that nobody has checked.</li><li><b>Wind box:</b> the forecast for the area, not the wind at the fire. Tap it to turn the arrows on the map on or off.</li><li><b>Map and Job:</b> swipe along the strip at the bottom, or tap a name.</li></ul>`)}
${part('Setting your truck', `<p>In Settings, choose your truck and check its weight and height against the compliance plate. Directions then keep off roads and bridges with a posted limit under it. With no truck set, they only warn you.</p>`)}
${part('If something looks wrong', `<ul><li><b>No map or addresses:</b> download the district in Offline maps.</li><li><b>No directions:</b> check the district is on the phone and location is allowed for Sizeup. Directions cover one district at a time.</li><li><b>Old wind or no closures:</b> they need signal. Sizeup shows the age, and hides closures over 3 hours old.</li><li><b>No spoken turns:</b> check the phone's volume, and Spoken turns in the map's actions, bottom left.</li></ul><p><a href="report.html">Still wrong? Report it</a></p>`)}`,
  },
  {
    id: 'new', nav: null, foot: 'What\'s new', title: 'What\'s new in Sizeup', about: 'What changed in each version of Sizeup.',
    body: () => `${top('What\'s new', 'What changed in each version, newest first.')}
${VERSIONS.map((v) => part(`Version ${v.version}`, `<p class="q">${v.when}</p><ul>${v.changes.map((c) => `<li>${c}</li>`).join('')}</ul>`)).join('')}`,
  },
  {
    id: 'about', nav: null, foot: 'Who makes Sizeup', title: 'Who makes Sizeup', about: 'Who makes Sizeup, why, and what it is not.',
    body: () => `${top('Who makes Sizeup', 'Sizeup is made by a CFA volunteer in their own time.')}
${part('Why', `<p>On the way to a job, the address, the way there, the water, the wind and the road closures are in different places. Sizeup puts them on one screen, and keeps working when the signal doesn't.</p>`)}
${part('What it isn\'t', `<p>${UNOFFICIAL} ${NOT_WARNINGS}</p>`)}
${part('What it costs', `<p>Nothing. There are no ads, and nothing in the app to buy. Your data isn't sold.</p>`)}
${part('Get in touch', `<p>${contact('Sizeup')}. For something wrong in the app, <a href="report.html">Report a problem</a> says what to include.</p>`)}`,
  },
  { id: '404', nav: null, title: 'Page not found', about: 'This page does not exist.', body: () => `${top('That page isn\'t here', 'The link may be old or mistyped.')}<p><a class="btn main" href="/">Go to the front page</a></p>` },
];
