// The browser build's start (S28): browser storage is opened before the app, so the app's
// sync file calls find their files. Then it is the same app as on the phone.
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import App from '../App';
import { openFiles } from './fileSystem.ts';
import { loadMapLibre } from './maplibre.tsx';

export default function WebApp() {
  const [ready, setReady] = useState<true | string | null>(null);
  useEffect(() => {
    // Kept on the phone for no signal (S28); not on localhost while testing.
    if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('/sw.js').catch(() => {});
    Promise.all([openFiles(), loadMapLibre()]).then(() => setReady(true), (e) => setReady(String(e?.message ?? e)));
  }, []);
  if (ready === true) return <App />;
  return (
    <View style={{ flex: 1, backgroundColor: '#070707', padding: 24, justifyContent: 'center' }}>
      <Text style={{ color: '#efefef', fontSize: 18 }}>{ready ? `This browser could not start Sizeup: ${ready}. Private browsing can stop it using storage.` : 'Opening Sizeup…'}</Text>
    </View>
  );
}
