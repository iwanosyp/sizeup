import { registerRootComponent } from 'expo';

import App from './App';
import { startDaily } from './src/backgroundUpdate.ts';
import { watchCrashes } from './src/crashStore.ts';

// First, so an error while the rest starts is noted too (B17).
watchCrashes();

// The daily map check in the background (D56): defined here, before the app, as Android needs.
startDaily();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
