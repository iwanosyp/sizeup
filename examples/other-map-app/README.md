# An "Other app" choice for a Cordova navigation setting

A small Android example for apps that use the [launchnavigator](https://github.com/dpa99c/phonegap-launch-navigator) Cordova plugin and let people pick their navigation app from a set list.

It adds one fixed choice, **Other app**. Picking it hands the location to Android, which opens any map app on the phone that accepts standard `geo:` links. The plugin already supports this, so there is no plugin update and nothing specific to any one map app.

## The change

Two things, both in `www/navigation.js`:

1. Add the choice to your list. The plugin does not include it in `availableApps()`, so add it yourself:

   ```js
   if (launchnavigator.APP.GEO) choices.push({ app: launchnavigator.APP.GEO, label: 'Other app' });
   ```

2. Save it and pass it to the plugin like any other choice:

   ```js
   launchnavigator.navigate([lat, lon], { app: launchnavigator.APP.GEO });
   ```

The apps you already list stay as they are.

## Good to know

- **Android only.** `APP.GEO` does not exist on iPhone, so the check in step 1 leaves the choice out there.
- **What Android does next.** If the phone has several map apps, Android asks which to use. If the person has set a default map app, or has only one, it opens straight away. They can change the default in Android's settings.
- **Pass coordinates.** Given an address instead, the plugin looks up its coordinates online first, using your Google API key.
- **Why not list every app the plugin finds?** `availableApps()` also reports every installed app that accepts `geo:` links, by package name. Some of those are not map apps ([plugin issue 264](https://github.com/dpa99c/phonegap-launch-navigator/issues/264)). One "Other app" choice keeps your list tidy.
- **Permissions.** None added. The plugin (5.0.6 and later) already declares the `geo:` query Android 11 and later needs.

## Run it

Needs Node, a JDK and the Android SDK.

```
npm install
npm run setup
npm start      # on a connected phone or emulator
npm test       # the setting against the plugin's own JavaScript
```

Pick "Other app" and tap Navigate. The sample location is central Melbourne. The plugin asks for a Google API key when it is installed; this example passes only coordinates, so `package.json` gives it a placeholder.

Built with cordova-android 15.1.0 and launchnavigator 5.0.7. MIT licence.
