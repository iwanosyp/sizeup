// The words behind Sources and about, in one place (D121): the app shows them, and sizeup.au (site/pages.mjs)
// builds its pages from them, so the two always say the same. Privacy and security are in policy.ts, the
// sources in sources.ts. Links and bold are written as in policy.ts. A link to one of sizeup.au's own
// pages opens the app's page of the same name, where it has one.
import { CONTACT, type Section } from './policy.ts';
import { CHECK, LIMITS, SHORT } from './safety.ts';

const SITE = 'https://sizeup.au';

/** The top of the website's front page, and of Sources and about. */
export const WHAT = 'Sizeup is a free app for CFA members on the way to a job. Paste the address and it shows the way there, the nearest hydrants, the wind and the road issues. It keeps working without signal.';

export const CANT: Section = { h: 'What it can\'t do', p: [
  CHECK,
  `${LIMITS.split('. ')[0]}.`,
  'It covers Victoria only. It doesn\'t give advice on tactics: it shows information, and the crew decides.',
] };

export const STAYS: Section = { h: 'What stays on your device', p: [
  'The address, the pager message and where you are stay on your device, apart from a few things. There are no accounts, ads or tracking.',
  `[What is sent, and to whom](${SITE}/privacy)`,
] };

/** The pages, by the website's own names. `id` is the address after sizeup.au/, `about` the line under the name. */
export type AboutPage = 'how' | 'data' | 'privacy' | 'security' | 'about';
export const ABOUT_PAGES: { id: AboutPage; name: string; about: string; lead: string }[] = [
  { id: 'how', name: 'How Sizeup works', about: 'What Sizeup downloads, how often, what it keeps, and what it works out on your device.', lead: 'Most of Sizeup works on your device with no signal.' },
  { id: 'data', name: 'Sources and licences', about: 'Every source Sizeup uses, and its licence.', lead: 'Every source Sizeup uses, and its licence.' },
  { id: 'privacy', name: 'Privacy policy', about: 'What Sizeup asks your device for, what is sent and who receives it.', lead: '' },
  { id: 'security', name: 'Security', about: 'How Sizeup is kept secure, and how to report a security problem.', lead: '' },
  { id: 'about', name: 'Who makes Sizeup', about: 'Who makes Sizeup, why, and what it is not.', lead: 'Sizeup is made by a CFA volunteer in their own time.' },
];
export const aboutPage = (id: AboutPage) => ABOUT_PAGES.find((p) => p.id === id)!;

/** What Sizeup downloads: what, where it comes from, how often, and when. A test holds the times to the code's. */
export const DOWNLOADS: [string, string, string, string][] = [
  ['Maps, addresses, water, roads and directions', 'Sizeup (maps.sizeup.au)', 'Checked once a day', 'Also in the background'],
  ['Road closures', 'Sizeup (live.sizeup.au), from the Department of Transport and Planning', 'Every 5 minutes', 'With a job, a deployment or Map open'],
  ['Warnings, fire danger ratings and Total Fire Bans', 'VicEmergency', 'Every 2 minutes', 'With a job, a deployment, Map or the address screen open'],
  ['Burn areas', 'DEECA, through VicEmergency', 'Every 15 minutes', 'With the warnings'],
  ['CFA incidents', 'CFA\'s public incidents', 'Every 2 minutes', 'With a job, a deployment, Map, the warnings list or the address screen open'],
  ['Satellite hotspots', 'DEA Hotspots, Geoscience Australia', 'Every 10 minutes', 'With a job, a deployment or Map open'],
];

/** How Sizeup works. DOWNLOADS goes in the second part, after its first paragraph. */
export const HOW_FIRST = 'Maps, addresses, hydrants and directions are downloaded a district at a time, so they are there before you need them. The rest needs signal. Without it, Sizeup keeps what it has and shows how old it is.';
export const HOW_DOWNLOADS: Section = { h: 'What Sizeup downloads', p: [
  'These downloads are the same for everyone who asks for them. They carry nothing about you, the job, or where you are.',
  'In the browser version, CFA incidents come from Sizeup\'s own copy, because CFA\'s site doesn\'t let a browser load them.',
  `Three things aren't in this list, because they depend on an area. Weather loads every 30 minutes with a job, a deployment or Map open. The satellite photo loads as you look around the map with Satellite on. So does the street map of a district you haven't downloaded. The [privacy page](${SITE}/privacy) says what is sent for each.`,
] };
export const HOW_PARTS: Section[] = [
  { h: 'How old it can be', p: [[
    '**Road closures** are updated every 2 minutes at the source. Sizeup hides them once its copy is over 3 hours old.',
    '**Weather** is greyed once the forecast is over 3 hours old.',
    '**Satellite hotspots** can be hours old when they arrive. Sizeup shows the last 12 hours.',
    '**Fire danger ratings and Total Fire Bans** are set by CFA each day.',
    '**District maps** are rebuilt every Sunday night, from 3 January 2027. A new copy downloads on Wi-Fi, with no job open.',
  ]] },
  { h: 'What Sizeup keeps', p: [[
    '**Warnings** are kept for up to 24 hours, so they still show with no signal.',
    '**CFA incidents and satellite hotspots** are kept for up to 24 hours too, with the time they were loaded.',
    '**Satellite photos** are cleared from the map when you finish the job.',
    '**A finished deployment** moves to Past deployments, named for the nearest place unless you change it. You can delete one line of it, or all of it.',
  ]] },
  { h: 'How it does it', p: [[
    '**Addresses** are found in the maps on your device. If an address isn\'t there, you can choose to try Google Maps.',
    '**Directions** are worked out on your device, and its own voice reads out the turns.',
    '**Open in Google Maps** shows only when Sizeup can\'t give directions itself.',
  ]] },
  { h: 'How far to trust it', p: [
    'A hydrant in the data may be missing, buried or not working, and one on the street may not be in the data. Check it before you rely on it.',
    'An address the data doesn\'t have can be estimated from its neighbours. Sizeup says so, and asks you to check the point.',
    `[Report something that is wrong](${SITE}/report)`,
  ] },
  { h: 'Where the data comes from', p: [`Every item in the app says its source and how old it is. [Sources and licences](${SITE}/data) has the full list.`] },
];

/** After the list of sources. */
export const CHANGED = 'Sizeup changes some of this data: it is cut to a district, joined and put in a form a phone can search. The agencies named here haven\'t checked or endorsed Sizeup.';

export const WHO_PARTS: Section[] = [
  { h: 'Why', p: ['On the way to a job, the address, the way there, the water, the wind and the road closures are in different places. Sizeup puts them on one screen, and keeps working when the signal doesn\'t.'] },
  { h: 'What it isn\'t', p: [`Sizeup is not from CFA or EMV, and they have not checked it. ${SHORT}`] },
  { h: 'What it costs', p: ['Nothing. There are no ads, and nothing in the app to buy. Your data isn\'t sold.'] },
  { h: 'Get in touch', p: [`[${CONTACT}](mailto:${CONTACT}?subject=Sizeup). For something wrong in the app, [Report a problem](${SITE}/report) says what to include.`] },
];

/** Pages only the website has. */
export const ON_SITE: [string, string][] = [['Help', `${SITE}/help`], ['Report a problem', `${SITE}/report`], ['What\'s new', `${SITE}/new`]];
/** sizeup.au/privacy to 'privacy', for a page the app has too. */
export const ownPage = (url: string): AboutPage | null => ABOUT_PAGES.find((p) => url === `${SITE}/${p.id}`)?.id ?? null;
