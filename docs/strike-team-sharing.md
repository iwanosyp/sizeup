# N23: sharing on a deployment, the plan

Status: planned 27 Dec 2026, from Alex's ask. Nothing here is built. The main choices are decided (D48 to D50, at the end); the finer detail is the proposed design. It takes over B11 and follows N17 (`docs/strike-team-plan.md`).

## Goal

Trucks on the same deployment see each other's marks, and where each other's trucks are or were last seen, without depending on mobile coverage.

## What it changes

N17 was built on marks and positions never leaving the phone (D25, D28) and left live positions out (`docs/strike-team.md`, "Left out"). Three reasons were given, and they still need answers:

| Reason then | Answer in this plan |
| --- | --- |
| Live positions need signal | Several ways to carry them, and "last seen 2:10 pm" when none is working |
| A stale dot could be taken for crew accountability | Age always on the map, an old position never looks live, and Sizeup says it isn't for accountability |
| It is close to incident command | It shows where trucks and marks are. No tasking, messages, status or roll call |

CFA's newer radios are reported to have GPS and to show crews' locations to those running the incident (press reports from 2024, not checked with CFA). So there may already be an official picture. The gap Sizeup would fill is the crew in the truck seeing it. **To check with members first.**

## The whole life of a deployment

| Stage | What happens | Where it lives |
| --- | --- | --- |
| **Start** | One crew starts it and makes marks | That phone only |
| **Share** | They show a code; other trucks scan it | Every joined phone has a full copy |
| **On the fireground** | Marks and truck positions pass between phones by whatever link works | Every joined phone, plus a locked copy on the relay |
| **Finish** | Each crew leaves for itself; the others carry on | A past copy on each phone. The relay's goes 72 hours after the last update |
| **Later** | Look back at the map and timeline | That phone, plus a locked backup if they signed up |

**Sharing never needs an account.** Joining is by code only, so nobody has to sign up at staging with no signal.

## The main finding: no single link is enough

A mesh only works when each device is in range of the next. Phones reach tens to a few hundred metres. Trucks on a fireground can be much further apart.

| Way to carry it | Reach | Good for | Limits |
| --- | --- | --- | --- |
| **Internet**, through a small relay | Anywhere with coverage | Everything, live | Coverage |
| **Satellite to mobile**, same relay | Outdoors with a clear view of the sky | Small updates where there is no tower | Telstra opened it to selected light-data apps in 2026, on few phones and some plans. Android lets an app opt in by itself; whether Telstra also has to approve it is not known |
| **Phone to phone**, Bluetooth and Wi-Fi | About 100 m by Google's figure. Bluetooth tests by others range from 20 to 320 m | Convoy, staging, the fill point | Not across a fireground. Not iPhones in the browser |
| **LoRa radio in each truck**, paired to a phone | Kilometres. One suburban test got about 2 km; hills and bush will change it | A real mesh across the deployment, with no coverage at all | Hardware to buy, charge and mount. Very slow: about 1 kbps on the usual setting |
| **QR code**, screen to camera | Arm's length | Joining, and handing over marks when nothing else works. Works on iPhones too | By hand, and only a moment's copy |

So phone to phone is not live tracking. It is **pass it on when you meet**: each phone carries everything it has heard, and hands it over at staging or the fill point. That suits marks well. For positions it gives "last seen", not "is now".

**Marks travel further than any one phone reaches.** Tanker 1 meets Tanker 2 at the fill point, and Tanker 2 later meets Tanker 3. Tanker 3 now has Tanker 1's marks, though the two never met.

**Live positions with no coverage would need LoRa radios.** No phone-only design can promise them. "Last seen" is enough to start (D48).

## Recommended design

**One shared log, many carriers.** Every phone keeps the whole deployment. Two phones that meet by any route swap what the other is missing. The carriers don't know what they carry, so each can be added, tested or dropped alone.

- **Who sees it.** Only phones that joined by code ("Joining a deployment", below). No accounts.
- **A truck, not a person.** Each phone gives a truck name, such as "Tanker 2". No member names. Two phones in one truck show as one truck, using the newest position.
- **Encrypted and signed.** The relay and passing phones carry what they can't read, and one phone can't post as another. The truck name is only what its crew typed. The relay still sees internet addresses, times and sizes.

### Joining a deployment

The code is the deployment. Every phone holding it has the same one, and there is no owner or list of members kept anywhere else.

1. **Start.** Any crew starts a deployment as now. It stays private to that phone until they tap **Share this deployment**, which makes its secret key and shows a code.
2. **Join.** The others scan the code at staging. It works with no signal, because the key is in the code itself.
3. **Name the truck.** "Which truck are you in?" Type "Tanker 2", or pick one already on the list, so two phones in one cab show as one truck.
4. **Pass it on.** Any joined phone can show the code, so it spreads truck to truck without finding whoever started it.

- **The code is a link** (`app.sizeup.au/join#...`). The phone's own camera can read it. It opens Sizeup, or the browser version on an iPhone. The same link can be sent in the strike team's group chat to a crew still on the road. The part after `#` holds the key and is never sent to a website. The browser version opens it only for invited testers until the sign-in comes off (D45), and works with no signal only if it has been opened on that phone before.
- **Never read out over the radio:** others listen.
- **Late joiners get everything** from the relay or from the first joined phone they meet.
- **Already have your own deployment open?** Joining asks "Add your 6 marks to this one?" It never adds or drops them without asking. The same step fixes two trucks each starting one.
- **One at a time**, as in N17.
- **Leave, not end.** A crew leaves for itself: its position stops and the shared key is deleted from its phone. Its marks stay for the others with their times. The phone keeps a past copy, as it was on leaving (D51, `docs/deployment-history.md`); marks made after that don't reach it. Nobody can end it for everyone, so one tap can't wipe the map at a fire. The relay's copy goes 72 hours after the last update.
- **No account, ever.** Joining is by code only, so nobody has to sign up at staging with no signal. The backup account (N25) is separate, and the relay never learns about it.
- **Joining says it plainly:** "Other crews keep a copy of the marks you share."
- **Shift change.** The new crew scans the old crew's code and picks the same truck; the old crew leaves.
- **If the code gets out**, start a new deployment, bring the marks across, and scan again. Removing one phone from a shared key can't be done safely with no signal, so Sizeup doesn't pretend to. The list of trucks is always visible, so a stranger shows up if they share anything. Someone only reading would not show.

### With the phone locked

| | Phone locked | How |
| --- | --- | --- |
| **Android app** | Keeps sharing | An Android service, started when the crew turns sharing on, with a constant notification: "Sharing as Tanker 2. Stop" |
| **iPhone, browser version** | Stops | A web page can't run with the screen off. Nothing we build changes that |
| **iPhone app** (L3, not built) | Should keep sharing | Apple allows location with the phone locked, with a blue marker on screen. Some developers report it stopping by itself, so it needs its own test |

- **One Android phone per truck is enough.** Marks and position are the truck's, so an iPhone in the same cab is covered.
- **It starts only from a tap**, with Sizeup on the screen. That way Android doesn't need the "Allow all the time" location permission, which stays blocked. The cost: after the phone restarts, sharing stays off until Sizeup is opened, and Sizeup says so when it opens.
- **The notification names the truck and nothing else:** no marks, places or fire details on the lock screen.
- **It can't be forgotten.** It stops on Stop, on Leave, and after 12 hours (a starting figure) unless the crew says carry on. Nobody should be tracked home.
- **Battery.** A position about every 30 seconds while moving, far fewer when parked. Measured in S30.
- **Some phone makers stop background work anyway**, whatever Android's rules say. Xiaomi and Samsung both have reports. S30 tests it on the phones members carry. If sharing has been stopped, the crew is told next time Sizeup opens, and the other trucks see the position age.
- Location is used only for this, only while sharing is on. Without sharing, it stays on-screen only as in D28.

### Phone to phone, Android and iPhone

| Pair | Works with no signal? |
| --- | --- |
| Android and Android | Yes, locked too, if S30 passes |
| Android and iPhone **app** | Should: other apps do it over Bluetooth. With both locked, the iPhone has to find the Android, because a locked iPhone is close to invisible to Android |
| iPhone app and iPhone app, both locked | Unreliable. An Android phone nearby carries between them |
| Anything and the iPhone **browser version** | QR only. iPhone browsers have no Bluetooth |

- **Use plain Bluetooth Low Energy, not Google's Nearby Connections.** This changes the first draft. Google's library works well between Androids, but offline between Android and iPhone its own maintainers call it very slow and limited. Our own link is more work now, but the same one can go in an iPhone app later. Marks are tiny, so slow doesn't matter.
- **Android always announces itself; the iPhone always does the finding.** Fixing that rule now keeps the iPhone possible later.
- **Wi-Fi Aware** is on newer iPhones since iOS 26 and on some Androids. We found nobody who has shown the two working together, so it isn't in the plan. Worth another look in a year.
- **Until there is an iPhone app**, an iPhone gets the relay while its screen is on, and swaps by QR: show a code, scan a code, both ways. A big deployment takes several codes, shown one after another.

### Marks from other trucks

- Labelled with who and when: "Front seen 2:10 pm, Tanker 2". The age counts from when it was **seen**, not when it arrived. A mark that arrives an hour late arrives old.
- Drawn differently from your own marks.
- Only the truck that made a mark can move or remove it. Others can add "Gone, 2:40 pm, Tanker 4", which shows beside it. Nobody can wipe a fire mark from everyone's map.
- Working stays each truck's own. Staging is shared: the newest shows, with who marked it, and the one before can be brought back.
- Empty water is shared as a report: "Marked empty 1:50 pm, Tanker 3". The newest wins.
- Phone clocks differ. Times come from GPS where there is a fix. A time in the future shows with no age, as now.

### Truck positions

- Off until the crew turns it on for this deployment, with one tap to stop. Whether it is on always shows on the map.
- Only the latest position is kept. No trail, on the phone or the relay.
- Solid while under 2 minutes old (a starting figure), then an outline with "last seen 2:10 pm". It never disappears by itself and is never moved along by guesswork.
- "Not for crew accountability. Use the radio." It goes where positions are turned on, and in Sources and about.
- **Sharing keeps going with the phone locked** (D49). See "With the phone locked", below.

### The relay

- One small Worker on Sizeup's own Cloudflare account, one room per deployment, holding encrypted records only.
- Deleted 72 hours after the last update.
- Cost: six trucks sending every 30 seconds is about 17,000 messages a day. Cloudflare's free plan allows 100,000 requests a day across the account, so about five deployments at once. Slower updates when parked would stretch that.
- It is a server that can fail at 2 am. The app must lose nothing but speed when it does.

### LoRa radios

- Suggested route: off-the-shelf Meshtastic radios, spoken to over Bluetooth. Nothing to design or solder.
- Our estimate: six trucks, each update repeated by all six, fills 20% of the channel at one update every 2 minutes on the usual setting. Meshtastic starts holding back at 20%. A faster, shorter-range setting takes that to about 6%, or 12% at one a minute.
- Records must be tiny (about 50 bytes), so the record format is designed for LoRa from the start.
- Its message definitions are GPL-3 and Sizeup is MIT. Work out how to talk to the radio without mixing the two before writing any code. Its name can't be used in our branding.
- The Australian power limit needs reading in the current 2025 class licence. The sources found disagree.

## Order of work

Prove the radios before building on them.

| Step | What | Done when |
| --- | --- | --- |
| S29 | **Ask.** Walk through a past deployment with Alex and four or five members: how far apart were the trucks, what coverage, what did they need to see, what do CFA's radios and vehicles already show them? Which trucks would have no Android phone? | We know whether "last seen" is enough, or it has to be live, and whether an iPhone app is needed |
| S30 | **Phone to phone.** A throwaway app on two Android phones: range in the open, cab to cab and through bush, time to swap 50 marks. Then an hour in a pocket, locked: does sharing keep going, and what battery does it use? On the phones members carry | A table of real distances, and go or no-go |
| S31 | **LoRa.** Two borrowed or bought radios in two vehicles, in hilly country: range, lost messages, licence question answered | The same |
| 1 | **The shared log.** Join, leave, records, merging, signing. No carrier but QR | Tests: any order, repeats, late arrivals, wrong clocks and forged records all end in the same map on every phone |
| 2 | **Marks through the relay** | Two phones agree after an hour apart; with the relay off, nothing is lost |
| 3 | **Truck positions through the relay**, with the phone locked | An old position never looks live; stopping works at once; an hour locked in a pocket on a real phone with no gap over 2 minutes |
| 4 | **Phone to phone** (if S30 passes) | Flight mode with Bluetooth on: two trucks meet, swap and part, and a third gets the first's marks from the second |
| 5 | **LoRa** (if S29 says it's needed and S31 passes) | Positions between two trucks 2 km apart with no coverage |

N17 steps 3 and 4 (marks and empty water) are built. **N24, past deployments, comes before step 1** (`docs/deployment-history.md`): it keeps every change as its own record, and sharing adds the truck and signature to each one. S29 and S30 can go alongside. Step 1 must still open a deployment saved by an earlier version.

The browser version gets the relay and QR only: iPhone browsers have no Bluetooth access.

## Before anyone but Alex uses it

1. **Wording.** The location wording, disclaimer (agreed again), permission text, Sources and about, the site's privacy policy and the Play data form all say today that marks and the point are never sent. All change in the same step as the code.
2. **Page data stays out.** A job opened on top of a deployment is never shared (G5).
3. **A trial on a training day**, not a fire.

## Risks

| Risk | What the plan does |
| --- | --- |
| Someone relies on a dot to know a crew is safe | Age always shown, outline when old, the accountability wording, no roll call |
| No news read as no trucks or no fire | The map says how many trucks were heard from and when: "3 of 5 heard in the last 10 min" |
| A wrong or mistaken mark spreads | Truck and time on every one, "Gone" beside it, only joined phones can post |
| A crew is tracked after they've gone home | Constant notification, stops after 12 hours, Stop and Leave |
| The join code gets out | Trucks listed, start again with a new code, relay's copy deleted after 72 hours |
| Battery | Measured in S30 before anything is promised |
| Too much for one part-time developer | Each step is useful alone. Stopping after step 2 still leaves shared marks |

## Decided (D48, Alex, 27 Dec 2026)

1. **Who can see it:** only phones that joined this deployment by code. Not every Sizeup user nearby.
2. **With no coverage:** "last seen" is enough to start, on phones only. LoRa radios stay last, and only if S29 shows positions have to be live.
3. **Phone locked:** sharing continues. Changed the same day (D49): stopping would mean not sharing most of the time.
4. **The relay:** yes, a small one on Sizeup's own Cloudflare account, encrypted so Sizeup can't read the marks or positions.
5. **Joining** (D50): as in "Joining a deployment". Share, scan, name the truck, leave. Nobody can end it for everyone.
6. **iPhone** (D50): Android first. The Bluetooth link is built so an iPhone app can use it later, and whether to bring that app (L3) forward is decided after S29 shows how many trucks would have no Android phone.

CFA's rules on sharing don't need a separate check (Alex, D49).

New parts that need a yes at their own step: a Bluetooth library, or our own module (step 4), and Meshtastic radios (S31, step 5).

## Sources

Read 27 Dec 2026. Only the Android pages were opened in full; the rest were read as search extracts, because this environment blocks those sites. Check them before building on them.

- iPhone: [advertising from a locked iPhone](https://github.com/davidgyoung/ios-overflow-area), [Bluetooth between iPhone and Android](https://www.offlineprotocol.com/learning/bluetooth-le/how-do-iphone-and-android-message-over-bluetooth), [Nearby on iPhone, maintainers' answer](https://github.com/google/nearby/issues/1720), [Wi-Fi Aware between the two](https://www.offlineprotocol.com/learning/resilience/can-iphone-and-android-connect-directly), [location with the phone locked](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background), [reports of it stopping](https://developer.apple.com/forums/thread/844579), [bitchat, an app that does both](https://github.com/permissionlesstech/bitchat)
- Android locked: [location service rules](https://developer.android.com/develop/background-work/services/fgs/service-types), [Google Play's rules](https://support.google.com/googleplay/android-developer/answer/16909972), [Bluetooth stopping on some phones](https://devzone.nordicsemi.com/f/nordic-q-a/117280/android-problem-with-ble-scanning-stopped-while-screen-is-off-on-newer-phones/515318)
- Phone to phone: [Nearby strategies](https://developers.google.com/nearby/connections/strategies), [Nearby overview](https://developers.google.com/nearby/connections/overview), [Android to Android range test](https://devzone.nordicsemi.com/f/nordic-q-a/79044/nrf-connect-android-poor-distance-even-with-coded-phy-s8-long-range), [Bluetooth SIG on long range](https://bluetooth.com/blog/how-bluetooth-technology-enables-reliable-long-range-solutions)
- Android: [apps on satellite networks](https://developer.android.com/develop/connectivity/satellite/constrained-networks), [foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types)
- Telstra satellite: [Telstra](https://www.telstra.com.au/exchange/satellite-to-mobile-lite-data-), [EFTM on phones and plans](https://eftm.com/2026/07/telstra-satellite-data-expansion-whatsapp-starlink-maps-rural-no-coverage-278649)
- Meshtastic: [radio settings](https://meshtastic.org/docs/overview/radio-settings/), [hop scaling](https://meshtastic.org/docs/development/reference/hop-scaling-internals/), [licence and trademark](https://meshtastic.org/docs/legal/licensing-and-trademark/), [encryption limits](https://meshtastic.org/docs/about/overview/encryption/limitations/), [suburban range](https://sarc.org.au/meshtastic/)
- LoRa in Australia: [ACMA class licence](https://www.acma.gov.au/licences/low-interference-potential-devices-lipd-class-licence)
- CFA radios: [Wildfire Today](https://wildfiretoday.com/new-24-6-million-gps-radio-system-to-make-victorias-firefighters-safer/), [GovTech Review](https://www.govtechreview.com.au/content/gov-mobility/news/cfa-victoria-deploying-motorola-smart-radios-for-first-responders-1150604142)
- Relay: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
