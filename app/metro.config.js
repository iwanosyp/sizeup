const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('pmtiles', 'sqlite', 'tar', 'wasm');

// The browser build (S28, D44): the phone-only parts are swapped for the ones in web/,
// so the screens are the same code. The files in web/ get the real modules.
const WEB = path.join(__dirname, 'web');
const swaps = {
  '@maplibre/maplibre-react-native': 'maplibre.tsx',
  'expo-file-system': 'fileSystem.ts',
  'expo-sqlite': 'sqlite.ts',
  'expo-location': 'geolocation.ts',
};
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === 'web' && !context.originModulePath.startsWith(WEB + path.sep)) {
    if (swaps[name]) return { type: 'sourceFile', filePath: path.join(WEB, swaps[name]) };
    if (name === './App' && context.originModulePath === path.join(__dirname, 'index.ts')) return { type: 'sourceFile', filePath: path.join(WEB, 'App.tsx') };
    if (/^react-native-web\/dist\/(?:.*\/)?exports\/BackHandler/.test(name)) return { type: 'sourceFile', filePath: path.join(WEB, 'back.ts') };
    if (/modules\/sizeup-intent$/.test(name)) return { type: 'sourceFile', filePath: path.join(WEB, 'intent.ts') };
    if (/modules\/sizeup-notify$/.test(name)) return { type: 'sourceFile', filePath: path.join(WEB, 'notify.ts') };
    if (/modules\/sizeup-widgets$/.test(name)) return { type: 'sourceFile', filePath: path.join(WEB, 'widgets.ts') };
    if (/modules\/sizeup-routing$/.test(name)) return { type: 'sourceFile', filePath: path.join(WEB, 'routing.ts') };
  }
  return context.resolveRequest(context, name, platform);
};
module.exports = config;
