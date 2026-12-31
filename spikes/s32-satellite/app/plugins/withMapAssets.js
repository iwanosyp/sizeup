// Copies the map's fonts and icons into the Android app's assets during prebuild,
// where the map style finds them as asset://fonts/... and asset://sprites/...
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withMapAssets(config) {
  return withDangerousMod(config, ['android', async (cfg) => {
    const from = path.join(cfg.modRequest.projectRoot, 'assets', 'map');
    const to = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'assets');
    for (const dir of ['fonts', 'sprites']) {
      fs.cpSync(path.join(from, dir), path.join(to, dir), { recursive: true });
    }
    return cfg;
  }]);
};
