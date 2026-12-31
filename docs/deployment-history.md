# Past deployments, and an account to back them up

Status: planned 27 Dec 2026, from Alex's ask. Past deployments is N24, the account is N25. N24 is built (27 Dec 2026) and waits on a phone run. N25 is not started. The middle of a deployment, crews sharing it on the fireground, is N23: `docs/strike-team-sharing.md` (not in the public copy).

## The whole life of a deployment

| Stage | What happens | Where it lives |
| --- | --- | --- |
| **Start** | One crew starts it and makes marks | That phone only |
| **Share** | They show a code; other trucks scan it | Every joined phone has a full copy |
| **On the fireground** | Marks and truck positions pass between phones by whatever link works | Every joined phone, plus a locked copy on the relay |
| **Finish** | Each crew leaves for itself; the others carry on | A past copy on each phone. The relay's goes 72 hours after the last update |
| **Later** | Look back at the map and timeline | That phone, plus a locked backup if they signed up |

**Sharing never needs an account.** Joining is by code only, so nobody has to sign up at staging with no signal.

## Decided (D51, D52, Alex, 27 Dec 2026)

| Question | Answer |
| --- | --- |
| What a past deployment shows | The final map plus a timeline of every mark, including ones moved or removed |
| Whose marks | Everyone's on a shared deployment. No truck positions |
| How long | Until you delete it |
| Moving phones | An optional account with a backup |
| Sign-up | Email with a code, **and** Google or Apple |
| Who can read the backup | Only the member. Locked on the phone, with a recovery code |
| What is backed up | Past deployments and settings. Never an open deployment, a job or page text |

## Past deployments (N24)

**Where it lives:** on each phone, one small file per deployment. For a shared one, every phone keeps its own copy. The relay's copy still goes 72 hours after the last update, and the shared key is deleted from the phone on leaving.

**Mock-up:** `docs/mockups/n24.html`. **Decided (D53):** Map and Timeline are two pages on the strip. Tapping a timeline line goes to its spot on the map, even for one since moved or removed, and tapping a mark goes to its line in the timeline.

**How it behaves**

- **End** or **Leave** becomes "Finish". It moves the deployment to **Past deployments** in the address screen's Menu. One with no marks and no water marked isn't kept.
- The list shows dates, number of marks and the nearest locality. You can rename or delete each one.
- Opening one shows the final map and the timeline: "14:10 Fire front seen, Tanker 2", "14:40 Staging moved", "15:05 Hazard removed".
- **It never looks current.** "Finished 27 Dec. Not current" stays at the top, every mark is an outline with its date, and there is no truck, wind, incidents or hotspots. Its marks and empty water never affect a job or a new deployment.
- **Undo** leaves no trace, as a mistake should. **Remove** stays in the timeline as removed. Any timeline entry can be deleted for good. A mark's removal goes with what it removed, because the removal deleted alone would read as if the mark had stayed.
- **Finished by mistake:** one that wasn't shared can be carried on within 24 hours (a starting figure). A shared one is rejoined by scanning.
- If that district's map has been removed from the phone, it says so, and the timeline still works.
- **When joining a shared deployment**, the app says other crews keep a copy of the marks you share.

**How it is built.** The parts, as planned; the pure logic is `app/src/pastDeployment.ts`, the files `pastStore.ts`, and the screens `PastScreen.tsx` and `PastMap.tsx`. The map is its own, not `DeploymentMap.tsx`, so nothing live can be on it.

- `app/src/deployment.ts`: file version 2 adds the moved, replaced and removed marks and water notes, with when and why. `addMark`, `moveMark`, `removeMark`, `markWater` and `clearWater` record them. `readDeployment` must still open version 1, so an update mid-deployment loses nothing. Undo already restores the whole earlier state through `Change.before`.
- `app/src/deploymentStore.ts`: `finish()` writes the past file, reads it back, and only then calls the existing `end()`. The name comes from the start time, so a crash partway is safe to repeat. `Disk` gains a way to list files, in `deploymentDisk.ts` and in the browser's `app/web/fileSystem.ts`.
- New wording wherever the app says marks go when the deployment ends: `safety.ts` (`LOCATION`, `PRIVACY`), the End question in `DeploymentScreen.tsx`, and the disclaimer version (`NOTICE`).

**Steps**

| Step | What | Done when |
| --- | --- | --- |
| 1 (built 27 Dec 2026) | The saved file keeps what was moved, replaced and removed | A version 1 file still opens; every move and removal is there; Undo leaves none |
| 2 (built 27 Dec 2026) | Finish: the past file, the list, rename and delete | A crash at each point of finishing loses nothing; delete leaves no file behind |
| 3 (built 27 Dec 2026, phone run to do) | The past map and timeline, and the new wording | Past marks never touch a job or a new deployment; on a phone, finish, restart, and open it in flight mode |

## Account and backup (N25)

**Always optional.** Everything works with no account. It is offered from Past deployments and Settings, never at first launch or during a job.

**Signing up**

- **Email:** type it, get a six-digit code. No password.
- **Google:** on Android and in the browser.
- **Apple:** comes with the iPhone app (L3), because it needs the Apple developer account. Until then iPhones use email or Google.
- Two sign-in ways join to one account only from inside that account, never by guessing from a matching email.

**The lock**

- The phone makes a random key and locks everything before sending. Sizeup holds only locked files.
- A **recovery code** is shown once at sign-up, and the member types part of it back to show it's saved.
- **New phone:** sign in, then type the recovery code or scan the old phone's screen.
- **Lose the old phone and the code, and the backup can't be opened by anyone.** Said plainly before sign-up. Signing in again only allows starting fresh.
- What Sizeup can still see: email address, sign-in times, internet address, and how many files and how big.

**Backing up**

- Runs when a deployment is finished, renamed or deleted, or settings change, and catches up when there is signal. It never holds up the screen.
- Shows "Backed up 27 Dec, 16:20" or "Not backed up yet".
- With two phones on one account, both end up with everything. Deleting on one deletes on both and in the backup, and the app says so first.
- **Delete account** in the app and on `sizeup.au`, as Google Play requires. It deletes the server's copy and leaves the phone's.

**The service**

- A separate small Worker on Sizeup's own Cloudflare account, with D1 for accounts and R2 for locked files. Kept apart from the sharing relay, so the relay never learns who anyone is.
- **Cost:** sending email to members needs Cloudflare's paid plan, from US$5 a month, with 3,000 emails included. Its email service was still listed as beta.
- Limits on code requests and wrong codes, to stop guessing and email abuse.
- This ends "no accounts" (discovery, architecture) and adds a database, which D7 ruled out. It is also the first time Sizeup holds personal details, apart from support emails and the browser trial's sign-in.

**Before anyone but Alex uses it:** privacy policy, Sources and about, the site pages and store listing that now say "no accounts" (`site/pages.mjs`, `docs/store-listing.md`), Play's data form and deletion link, a check of what Australian privacy law asks of us, and a security review.

**Steps**

| Step | What | Done when |
| --- | --- | --- |
| 1 | The lock, on the phone only: key, recovery code, locked files | What would be sent can't be read; a wrong recovery code fails cleanly |
| 2 | The service, with email sign-in, and delete account | Codes expire and can't be guessed; deleting leaves nothing on the server |
| 3 | Backing up and moving phones | A real move from one phone to another, and to the browser on an iPhone; two phones agree after deletes |
| 4 | Google sign-in | The same account by either way in, joined only from inside it |

New parts that need a yes at their own step: a Google sign-in library, an encryption library if the phone's own won't do, and Cloudflare's paid plan.

## Order

1. S29 and S30 for sharing (asking members, and the two-phone test) can go alongside anything.
2. **N24, past deployments.** Built. It lays down the list of records that sharing needs. N17 step 4 is built.
3. **N23, sharing**, steps 1 to 4.
4. **N25, account and backup.** The largest new service, and the only one with a monthly cost. It doesn't depend on N23, so it can move up.

## Risks

| Risk | What the plan does |
| --- | --- |
| An old map is read as a current one | "Not current" at the top, outlines and dates, nothing live on it |
| A lost phone shows old fire and water places | They are behind the phone's own lock. Delete any at any time |
| Another crew's marks are kept by people they don't know | Said when joining. No truck positions are kept |
| Someone loses the recovery code | Typed back at sign-up. Said plainly before sign-up. The old phone can still show the new one its key |
| The server is broken into | Only locked files, email addresses and sign-in times are there |
| An account puts people off | Never needed, never asked for at first launch or on a job |

## Sources

Read as search extracts on 27 Dec 2026, not in full. Check them before building.

- [Cloudflare Email Service pricing](https://developers.cloudflare.com/email-service/platform/pricing/)
- [Google Play's account deletion rules](https://support.google.com/googleplay/android-developer/answer/13327111)
