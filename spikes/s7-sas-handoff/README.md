# S7 test app: SAS handoff

Throwaway Android app for spike S7 (`docs/spikes/s7-sas-handoff.md` (not in the public copy)). Not the Sizeup app. Built before the rename, so its name and package still say Firewise.

It accepts navigation links (`geo:`, `google.navigation:`, `waze://`, Google Maps and Waze web links) and shared text, logs exactly what opened it on the phone, and can pass the location on to Google Maps or Waze.

## Build

Needs JDK 17 or later and the Android SDK (platform 35, build tools 35.0.0).

```
echo "sdk.dir=/path/to/android-sdk" > local.properties
./gradlew assembleDebug
```

The APK is `app/build/outputs/apk/debug/app-debug.apk` (debug signed, for sideloading only).
