// The browser build's start (S28): browser storage is opened before the app, so the app's
// sync file calls find their files. Then it is the same app as on the phone.
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import App from '../App';
import { openFiles } from './fileSystem.ts';
import { carriedBusy, onCarried } from '../src/builtIn.ts';
import { loadMapLibre } from './maplibre.tsx';

/**
 * Calls go once no carried file is downloading or waiting, for 3 s; or at most 5 minutes from now.
 * On a first visit the service worker's 13 MB would otherwise share the signal with the first map (P14).
 */
const KEEP_WAIT_MS = 5 * 60_000, QUIET_MS = 3000;
function onceQuiet(go: () => void) {
  let gone = false, quiet: ReturnType<typeof setTimeout> | null = null;
  const once = () => { if (!gone) { gone = true; stop(); clearTimeout(t); if (quiet) clearTimeout(quiet); go(); } };
  const look = () => {
    if (quiet) { clearTimeout(quiet); quiet = null; }
    if (!carriedBusy()) quiet = setTimeout(once, QUIET_MS);
  };
  const stop = onCarried(look);
  const t = setTimeout(once, KEEP_WAIT_MS);
  look();
}

export default function WebApp() {
  const [ready, setReady] = useState<true | string | null>(null);
  useEffect(() => {
    // Kept on the phone for no signal (S28); not on localhost while testing. On a first visit it
    // stores the whole app, 13 MB, so it waits for the first map's files (P14).
    const keep = () => { if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('/sw.js').catch(() => {}); };
    const files = openFiles();
    files.then(() => onceQuiet(keep), keep);
    Promise.all([files, loadMapLibre()]).then(() => setReady(true), () => setReady("This browser couldn't start Sizeup. Private browsing can stop it saving the maps. Try a normal window."));
  }, []);
  if (ready === true) return <App />;
  return (
    <View style={{ flex: 1, backgroundColor: '#070707', padding: 24, justifyContent: 'center' }}>
      <Text style={{ color: '#efefef', fontSize: 18 }}>{ready ?? 'Opening Sizeup...'}</Text>
    </View>
  );
}
