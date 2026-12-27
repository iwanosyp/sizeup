// The safety wording (gate G3), kept in one place so the card, the notice and the About
// screen say the same thing.

export const UNOFFICIAL = 'Sizeup is unofficial. It is not from CFA or EMV, and they have not checked it.';
export const NOT_WARNINGS = 'It is not a warning service. For warnings, use VicEmergency.';
export const CHECK = 'Its information can be wrong or out of date. Each item says where it came from and when. Check before you rely on it.';
/** What the small print under the maps used to say, now said once in the disclaimer (D23). */
export const LIMITS = "Directions don't know traffic, turn bans or every closed road. Water, roads and fires come from public data that can be out of date: each item says where it is from and how old it is.";
export const PAGE_TEXT = 'Page text stays on this phone.';
/** The short form, on the address screen and at the top of the menu (D23). */
export const SHORT = 'Unofficial. Not a warning service.';
/** With strike team marks (D28, D30): the deployment map, the forecast's rounded area, and where a mark is. */
export const LOCATION = 'Sizeup asks for your location to give directions, to put the nearest places first when you look up an address, and to show the truck on a deployment. It is used only while Sizeup is on the screen, never in the background. The point is never sent: on a deployment, the forecast is asked for the area of your Staging mark, or of the truck, rounded to about 10 km. A mark keeps where it was made, on this phone, until you delete it.';
export const VICEMERGENCY_URL = 'https://emergency.vic.gov.au/';
/** The privacy policy on Sizeup's site (N18): the same list as PRIVACY below, for the store listing. */
export const PRIVACY_URL = 'https://sizeup.au/privacy';

/** What goes off the phone, and what stays: for the About screen (gate G5). */
export const PRIVACY: { what: string; detail: string }[] = [
  { what: 'What you type, page text, addresses and job points', detail: 'Read on this phone and kept in memory only while the job is open. The address list comes from the maps on this phone. Never sent or saved. Open in Google Maps, shown only when Sizeup can\'t give directions itself, hands over the point (or the address) when tapped.' },
  { what: 'Where you are', detail: 'Used on this phone for directions while a job is open, to show the truck while a deployment is open, and once on the address screen to put the nearest places first, only while Sizeup is on the screen. The point is never sent: on a deployment the forecast is asked for a rounded area (Weather, below). Saved only as where a mark was made. Turns are read out by this phone\'s own voice.' },
  { what: 'Try Google Maps', detail: 'Shown when an address is not in the maps on this phone. What you typed is sent to Google only if you tap it.' },
  { what: 'Google Maps short links', detail: 'When a job comes as a maps.app.goo.gl link, Sizeup asks Google where the link points. Only the link is sent.' },
  { what: 'Weather', detail: 'Open-Meteo is sent the job\'s area rounded to about 10 km, never the point or address. On a deployment, it is sent the area of your Staging mark, or of the truck if there is none, rounded the same way. The last few forecasts are kept on the phone.' },
  { what: 'Offline maps and road closures', detail: 'Whole districts and one statewide closures file are downloaded from maps.sizeup.au and live.sizeup.au. Each request carries a fixed label saying it comes from Sizeup, the same on every phone. The closures file is read again every 5 minutes while a job or a deployment is open. Nothing about you, the job or where you are is sent.' },
  { what: 'CFA incidents', detail: 'While a job or a deployment is open, or the incidents map is, Sizeup reads CFA\'s public incidents feed for the whole state every 2 minutes: for the maps, and for fires and washaways on the way. Nothing about the job, the truck or where you are is sent. Kept in memory only.' },
  { what: 'Satellite hotspots', detail: 'While a job or a deployment is open, Sizeup reads DEA Hotspots for the whole of Victoria every 10 minutes. Nothing about the job or where you are is sent. Kept in memory only.' },
  { what: 'How did it go?', detail: 'In test builds only. The answers go only where you share them, through the phone\'s share sheet. No job point, address, page text or time, and anything in the comment that looks like an address, coordinate, phone number or job number is taken out.' },
  { what: 'Strike team marks', detail: 'The marks you make on a deployment, and the water you mark empty or can\'t use, are kept in one file on this phone with their times, including ones you moved or removed. When you finish the deployment it moves to Past deployments, named for the nearest place unless you change it, and stays there until you delete it. You can delete one line of it, or all of it. Never sent. Android backup is off for Sizeup, so they are not copied off the phone.' },
  { what: 'Settings', detail: 'Your area, your station and these choices are kept on this phone only.' },
];

/** Added to PRIVACY in the browser version only (S28, D44, D45). */
export const BROWSER_PRIVACY = { what: 'The browser version', detail: 'Sizeup and its maps are downloaded from app.sizeup.au and kept in this browser\'s storage. While it is a trial, signing in sends your email address to Cloudflare, which runs the sign-in, to email you a code. CFA\'s incidents feed is read from Sizeup\'s own copy at live.sizeup.au, because CFA\'s site doesn\'t let a browser read it. Nothing about a job is sent.' };
