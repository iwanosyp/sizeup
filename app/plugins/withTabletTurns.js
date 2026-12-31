// Lets a tablet turn (N27, D94). app.json locks the app upright, which suits a phone in the hand but
// would open Sizeup on its side in a tablet's dock. On a screen at least 600 dp across its short
// side, the lock is lifted as the app opens; the tablet's own rotation lock still counts.
const { withMainActivity } = require('expo/config-plugins');

const MARK = '// sizeup-tablet-turns';

module.exports = function withTabletTurns(config) {
  return withMainActivity(config, (c) => {
    const m = c.modResults;
    if (m.contents.includes(MARK)) return c;
    const next = m.contents.replace(/^(\s*)super\.onCreate\(/m, `$1${MARK}
$1if (resources.configuration.smallestScreenWidthDp >= 600) {
$1  requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_FULL_USER
$1}
$1super.onCreate(`);
    if (m.language !== 'kt' || next === m.contents) throw new Error('withTabletTurns: MainActivity did not look as expected');
    m.contents = next;
    return c;
  });
};
