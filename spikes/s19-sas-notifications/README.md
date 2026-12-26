# S19 test apps: SAS notifications

Two throwaway Android apps for spike S19, step 3 (`docs/spikes/s19-sas-notifications.md` (not in the public copy)). Not the Sizeup app. Built 25 Dec 2026, when Alex said go.

- **S19 test** (`listener/`, `io.github.iwanosyp.sizeup.s19`). With notification access on, Android hands it every notification. It drops every app's but SAS's (`au.gov.vic.emv.sas`) and the made-up page app's before reading anything. For those it keeps, on the phone: the time, how long each text field was, how long the notification stayed up and how it went (tapped, swiped), and yes or no for each part of a page (`Check.java`): ALERT, a road or a corner, map page, grid reference, the event number at the end, a cancellation, a strike team, and whether Android hid the text. It also keeps the category word (EMERGENCY, NON-EMERGENCY, ADMIN) and the event code's letters (such as STRU C1). It never keeps the text, the address or the event number, and it has no internet permission, so it can't send anything.
- **S19 made-up pages** (`poster/`). Each button posts a notification shaped like a SAS page with every detail made up, so the test app can be tried with no real job. One is mostly numbers, to see whether Android 15 or later takes it for a login code and hides it.

## Install and turn on (Alex)

1. Install both APKs. Android may warn about apps from outside the Play Store.
2. Open **S19 test**, tap **Notification access settings**, and turn it on for S19 test.
   - If Android says it's a restricted setting (Android 13 and later, for apps from outside the Play Store): open Settings, Apps, S19 test, the three-dot menu at the top right, **Allow restricted settings**. Then try again. Write down the exact steps on your phone: testers would need them too.
3. Open **S19 made-up pages**, allow notifications, and tap a few buttons. The S19 test log should show each one as "test", with "alert, road" for the jobs.
4. Tick "Post 30 seconds after", tap one, and lock the phone. Check it was caught.
5. Leave S19 test alone for a week, with the battery setting as it comes. After a night idle, look at the counts.

## What to look at after a week

| On the S19 test screen | Compare with | Pass if |
| --- | --- | --- |
| jobs | SAS's own event list for the week | the same number |
| text hidden by Android | | 0 |
| jobs cut short | | Fine if it's only the units and event number. If "road" is missing on a job, the idea needs a rethink |
| stopped by Android | | 0, or it started again straight after |
| "SAS tapped after N s" lines | | Shows how long a page stays up: the reason Sizeup has to listen all the time |

Then try it with the battery setting changed, and on a second make of phone. Send the counts and the lengths in the chat: they hold no page text. Don't send screenshots of SAS.

## Build

Needs JDK 17 or later and the Android SDK (platform 36). It uses the same Gradle as the app.

```
echo "sdk.dir=/path/to/android-sdk" > local.properties
./gradlew assembleDebug
```

The APKs are `listener/build/outputs/apk/debug/listener-debug.apk` and `poster/build/outputs/apk/debug/poster-debug.apk` (debug signed, for sideloading only).

## Check the checker

`Check.java` is plain Java, so it can be tried on made-up pages with no phone:

```
mkdir -p out && javac -d out listener/src/main/java/io/github/iwanosyp/sizeup/s19/Check.java listener/src/check/java/io/github/iwanosyp/sizeup/s19/CheckRun.java && java -cp out io.github.iwanosyp.sizeup.s19.CheckRun
```

All 11 pass (25 Dec 2026).
