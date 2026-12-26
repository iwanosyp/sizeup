# Spike S12: platform test apps

The same small test app built twice, in Flutter and in React Native (Expo), for Android. Results and the phone test steps are in `docs/spikes/s12-platform.md` (not in the public copy).

| Folder | What it is |
| --- | --- |
| `shared/kotlin/S12Native.kt` | Native code both apps share: Valhalla (open, route, matrix), SHA-256 of a file, how the app was opened, memory use |
| `shared/assets/` | Map style, fonts, icons, the pack manifest and 40 sample job locations. The three data files are not committed (see below) |
| `flutter_app/` | Flutter app (`lib/main.dart`, plus `MainActivity.kt` for the platform channel) |
| `rn_app/` | Expo app (`App.tsx`, plus the local Expo module in `modules/s12-native`) |
| `central-mirror.gradle` | Gradle init script used on the build machine, where Maven Central returned HTTP 429. Not needed elsewhere |

## Data files

Put these three in `shared/assets/` first. They are the Bellarine test area from earlier spikes, and their SHA-256 values must match `shared/assets/manifest.json` (rebuilt files will differ, so update the manifest too):

- `basemap.pmtiles`: S1, `spikes/s1-offline-maps/extract.sh` (Bellarine, full detail, 4.2 MB)
- `water.sqlite`: S2, `spikes/s2-hydrant-pack/build_pack.py`, cut to the Bellarine (3.3 MB)
- `routing.tar`: S11, `spikes/s11-water-distance/build.sh` (Vicmap roads and speed zones, 6.2 MB)

## Build (Android, arm64)

Flutter 3.50, Android SDK 36, NDK 27, Java 21:

```sh
cp -r shared/assets flutter_app/assets
mkdir -p flutter_app/android/app/src/main/kotlin/io/github/iwanosyp/sizeup/s12
cp shared/kotlin/S12Native.kt flutter_app/android/app/src/main/kotlin/io/github/iwanosyp/sizeup/s12/
cd flutter_app && flutter build apk --release --target-platform android-arm64
```

Expo SDK 58, Node 22, Java 17 and 21:

```sh
cp -r shared/assets rn_app/assets/pack
mkdir -p rn_app/modules/s12-native/android/src/main/java/io/github/iwanosyp/sizeup/s12
cp shared/kotlin/S12Native.kt rn_app/modules/s12-native/android/src/main/java/io/github/iwanosyp/sizeup/s12/
cd rn_app && npm ci && npx expo prebuild -p android --no-install
mkdir -p android/app/src/main/assets && cp -r assets/pack/fonts assets/pack/sprites android/app/src/main/assets/
cd android && ./gradlew assembleRelease
```

Both builds are signed with the Android debug key. They are test builds, not for the Play Store.
