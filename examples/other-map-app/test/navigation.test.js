// Runs the setting against the published plugin's own JavaScript, with Android's replies stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { navigationChoices, navigateTo } = require('../www/navigation.js');

const www = path.join(__dirname, '../node_modules/uk.co.workingedge.phonegap.plugin.launchnavigator/www');

/** Load the plugin the way Cordova does: common.js, then the Android file merged over it. */
function loadPlugin() {
  const calls = [];
  const cordova = { exec: (ok, fail, service, action, args) => calls.push({ action, args }) };
  const load = (file, launchnavigator) => {
    const module = { exports: {} };
    const wrap = vm.runInThisContext(`(function(module, exports, require, cordova, launchnavigator, document, window){${fs.readFileSync(path.join(www, file), 'utf8')}\n})`);
    wrap(module, module.exports, () => ({ createInstance: () => ({}), config() {} }), cordova, launchnavigator, { addEventListener() {} }, {});
    return module.exports;
  };
  const common = load('common.js');
  const ln = Object.assign(common, load('android/launchnavigator.js', common));
  return { ln, calls };
}

test('shows the installed listed apps, then Other app', () => {
  const { ln } = loadPlugin();
  const listed = [ln.APP.GOOGLE_MAPS, ln.APP.WAZE];
  const choices = navigationChoices(ln, listed, { google_maps: true, waze: false, 'app.organicmaps': true });
  assert.deepEqual(choices, [{ app: 'google_maps', label: 'Google Maps' }, { app: 'geo', label: 'Other app' }]);
});

test('no Other app where the plugin has no GEO option (iPhone)', () => {
  const ln = { APP: {}, getAppDisplayName: String };
  assert.deepEqual(navigationChoices(ln, ['apple_maps'], { apple_maps: true }), [{ app: 'apple_maps', label: 'apple_maps' }]);
});

test('Other app is passed to the plugin as geo, with the coordinates', () => {
  const { ln, calls } = loadPlugin();
  navigateTo(ln, -37.8136, 144.9631, ln.APP.GEO);
  const { args } = calls.find((c) => c.action === 'navigate');
  assert.equal(args[0], 'geo');
  assert.equal(args[1], 'pos');
  assert.deepEqual([...args[2]], [-37.8136, 144.9631]);
});
