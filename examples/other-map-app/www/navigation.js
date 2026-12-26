// The navigation setting: the apps you already list, plus "Other app".
// Only the lines marked NEW are needed in an app that already uses the plugin.
/* global launchnavigator */
(function (root) {
  /** The choices to show: your own list, cut to what is installed, then "Other app". */
  function navigationChoices(ln, listed, available) {
    const choices = listed
      .filter((app) => available[app])
      .map((app) => ({ app, label: ln.getAppDisplayName(app) }));
    // NEW: Android only. GEO is not in availableApps(), so add it yourself.
    if (ln.APP.GEO) choices.push({ app: ln.APP.GEO, label: 'Other app' });
    return choices;
  }

  /** The navigate button. Unchanged: "Other app" is saved and passed like any other choice. */
  function navigateTo(ln, lat, lon, app, onError) {
    ln.navigate([lat, lon], { app, errorCallback: onError });
  }

  const api = { navigationChoices, navigateTo };
  if (typeof module !== 'undefined') module.exports = api; else root.nav = api;
})(this);
