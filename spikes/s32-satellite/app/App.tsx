// Spike S32: does the aerial photo ever leave the map blank on a real Android phone?
// A throwaway test app. It opens on a test place near Moriac, never a job, and sends nothing
// but requests for photo tiles to maps.sizeup.au. Steps: `docs/spikes/s32-satellite.md` (not in the public copy).
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StatusBar, StyleSheet, Text, View } from 'react-native';
import { Camera, type CameraRef, Layer, Map, NetworkManager, OfflineManager, RasterSource, TransformRequestManager } from '@maplibre/maplibre-react-native';
import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { useKeepAwake } from 'expo-keep-awake';
import * as Network from 'expo-network';
import { layered, UNDER_ROADS } from './style';

const HOST = 'https://maps.sizeup.au/test/s32';
const PLACE: [number, number] = [144.15, -38.25];
/** About 5 km each way: the patch that has a sharp photo. */
const PATCH = [0.057, 0.045];

/** Where the sharp photo comes from: the three ways the real app could do it. */
const WAYS = {
  file: 'One big file on our host',
  tiles: 'Separate tiles on our host',
  phone: 'Already on the phone',
} as const;
type Way = keyof typeof WAYS;

// The header our host will ask for (N21). Nothing else is sent it.
TransformRequestManager.addHeader({ id: 'sizeup', match: /^https:\/\/maps\.sizeup\.au\//, name: 'X-Sizeup-App', value: '1' });
OfflineManager.setMaximumAmbientCacheSize(300_000_000).catch(() => {});

async function carried(name: string, mod: number) {
  const asset = await Asset.fromModule(mod).downloadAsync();
  const src = new File(asset.localUri!), dest = new File(Paths.document, name);
  if (!dest.exists || dest.size !== src.size) {
    if (dest.exists) dest.delete();
    await src.copy(dest);
  }
  return `pmtiles://${dest.uri}`;
}

// The run: quick zooms and moves inside the 5 km that has a sharp photo. Offsets in degrees, zoom, ms.
const MOVES: [string, number, number, number, number][] = [
  ['Start', 0, 0, 14, 300],
  ['Zoom in', 0, 0, 17, 700],
  ['Move 1 km', 0.012, 0, 17, 500],
  ['Move 2 km', 0.012, 0.018, 17, 500],
  ['Zoom out', 0.012, 0.018, 12, 700],
  ['Far zoom in', -0.03, -0.02, 17, 900],
  ['Jump across', 0.03, 0.02, 17, 0],
  ['Out to the district', 0, 0, 10, 700],
  ['Straight in', -0.02, 0.025, 17, 900],
  ['Past the closest', -0.02, 0.025, 18.5, 500],
  ['Drive north', -0.02, 0.04, 16, 4000],
  ['Back to the start', 0, 0, 16, 700],
];
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export default function App() {
  useKeepAwake();
  const camera = useRef<CameraRef>(null);
  const [files, setFiles] = useState<{ base: string; state: string; wide: string; sharp: string } | null>(null);
  const [error, setError] = useState('');
  const [photo, setPhoto] = useState(true);
  const [wide, setWide] = useState(true);
  const [way, setWay] = useState<Way>('file');
  const [signal, setSignal] = useState(true);
  const [zoom, setZoom] = useState(14);
  const [doing, setDoing] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  /** When every tile on the screen was last drawn, or 0 while some are still coming. */
  const full = useRef(0);
  const [middle, setMiddle] = useState<number[]>(PLACE);

  useEffect(() => {
    Promise.all([
      carried('basemap.pmtiles', require('./assets/map/basemap.pmtiles')),
      carried('state.pmtiles', require('./assets/map/state.pmtiles')),
      carried('wide.pmtiles', require('./assets/map/wide.pmtiles')),
      carried('sharp.pmtiles', require('./assets/map/sharp.pmtiles')),
    ]).then(([base, state, w, sharp]) => setFiles({ base, state, wide: w, sharp }), (e) => setError(String(e)));
  }, []);
  const [style, setStyle] = useState<object | null>(null);
  useEffect(() => { // A pink ground: pink on the screen means nothing was drawn there.
    if (files) setStyle(layered(require('./assets/map/style.json'), files.base, files.state, '#FF00C8')); }, [files]);

  const say = (line: string) => setLog((l) => [...l, line]);

  async function network() {
    try { return String((await Network.getNetworkStateAsync()).type); } catch { return 'not known'; }
  }

  async function run(what = photo ? WAYS[way] : 'photo off') {
    setOpen(false);
    say(`RUN ${new Date().toLocaleTimeString()}: ${what}, wide ${wide ? 'on' : 'off'}, signal ${signal ? await network() : 'pretend none'}`);
    for (const [name, dy, dx, z, ms] of MOVES) {
      setDoing(name);
      const from = Date.now();
      const to = { center: [PLACE[0] + dx, PLACE[1] + dy] as [number, number], zoom: z };
      if (ms) camera.current?.easeTo({ ...to, duration: ms }); else camera.current?.jumpTo(to);
      await wait(ms + 250);
      // Drawn in full: the map says so once every tile on the screen is in. Up to 8 seconds, then on.
      const until = Date.now() + 8000;
      while (!full.current && Date.now() < until) await wait(50);
      say(full.current ? `  ${name}: all in ${Math.max(0, full.current - from - ms)} ms after stopping` : `  ${name}: not all in after 8 s`);
      await wait(400);
    }
    setDoing('');
    setOpen(true);
  }

  /** Today's map, then each way, starting each with nothing kept from the last. */
  async function runAll() {
    setWide(true);
    setPhoto(false);
    await wait(1500);
    await run('photo off');
    setPhoto(true);
    for (const w of Object.keys(WAYS) as Way[]) {
      setDoing('Getting ready');
      setWay(w);
      await OfflineManager.clearAmbientCache().catch(() => {});
      await wait(1500);
      await run(WAYS[w]);
    }
    await speed();
    say('ALL DONE');
  }

  /** 20 tiles, 4 at a time: what a screen of photo costs on this signal, without the map in the way. */
  async function speed() {
    say(`SPEED ${new Date().toLocaleTimeString()} on ${await network()}`);
    const n = 2 ** 17, x = Math.floor(((PLACE[0] + 180) / 360) * n), r = (PLACE[1] * Math.PI) / 180;
    const y = Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n);
    const urls = Array.from({ length: 20 }, (_, i) => `${HOST}/tiles/17/${x - 2 + (i % 4)}/${y - 2 + Math.floor(i / 4)}.webp`);
    const took: number[] = [];
    let bytes = 0, bad = 0;
    const t0 = Date.now();
    await Promise.all([0, 1, 2, 3].map(async () => {
      for (let u = urls.shift(); u; u = urls.shift()) {
        const t = Date.now();
        try {
          const res = await fetch(u, { headers: { 'X-Sizeup-App': '1', 'Cache-Control': 'no-store' } });
          if (res.ok) { bytes += (await res.arrayBuffer()).byteLength; took.push(Date.now() - t); } else bad++;
        } catch { bad++; }
      }
    }));
    took.sort((a, b) => a - b);
    say(took.length ? `  ${took.length} of 20 tiles, ${Math.round(bytes / 1000)} KB in ${Date.now() - t0} ms; middle one ${took[took.length >> 1]} ms, slowest ${took[took.length - 1]} ms` : '  No tiles: no signal?');
    if (bad) say(`  ${bad} failed`);
    setOpen(true);
  }

  async function clear() {
    try { await OfflineManager.clearAmbientCache(); say('Kept tiles cleared'); } catch (e) { say(`Clear failed: ${String(e)}`); }
    setOpen(true);
  }

  const sharp = files && (way === 'phone' ? { url: files.sharp } : way === 'file' ? { url: `pmtiles://${HOST}/sharp.pmtiles` } : { tiles: [`${HOST}/tiles/{z}/{x}/{y}.webp`] });

  if (error) return <Text style={s.error}>{error}</Text>;
  return (
    <View style={s.page}>
      <StatusBar barStyle="light-content" />
      {style && files && (
        <Map style={s.map} mapStyle={style as never} logo={false} attribution={false} compass={false}
          onDidFinishRenderingFrameFully={() => { full.current ||= Date.now(); }}
          onDidFinishRenderingFrame={() => { full.current = 0; }}
          onRegionDidChange={(e) => { setZoom(e.nativeEvent.zoom); setMiddle(e.nativeEvent.center); }}
          onDidFailLoadingMap={() => say('The map says it failed to load')}>
          <Camera ref={camera} initialViewState={{ center: PLACE, zoom: 14 }} />
          {photo && wide && (
            <RasterSource key="wide" id="wide" url={files.wide} tileSize={256}>
              <Layer type="raster" id="wide-photo" beforeId={UNDER_ROADS} paint={{ 'raster-fade-duration': 0 }} />
            </RasterSource>
          )}
          {photo && sharp && (
            <RasterSource key={way} id={`sharp-${way}`} {...sharp} tileSize={256} minzoom={14} maxzoom={17}>
              <Layer type="raster" id={`sharp-photo-${way}`} beforeId={UNDER_ROADS} paint={{ 'raster-fade-duration': 0 }} />
            </RasterSource>
          )}
        </Map>
      )}
      <View style={s.top} pointerEvents="none">
        <Text style={s.small}>Photo test. Zoom {zoom.toFixed(1)}{doing ? `. ${doing}` : ''}{Math.abs(middle[0] - PLACE[0]) > PATCH[0] || Math.abs(middle[1] - PLACE[1]) > PATCH[1] ? '. Outside the sharp photo: tap Back to the patch' : ''}</Text>
        <Text style={s.small}>Pink means blank. Aerial: State of Victoria (2026). Map: © OpenStreetMap contributors</Text>
      </View>
      {open && (
        <View style={s.log}>
          <ScrollView><Text style={s.mono} selectable testID="log">{log.join('\n') || 'Nothing run yet.'}</Text></ScrollView>
        </View>
      )}
      <View style={s.foot}>
        <Button label={`Photo: ${photo ? 'on' : 'off'}`} on={photo} onPress={() => setPhoto(!photo)} />
        <Button label={`Wide photo: ${wide ? 'on' : 'off'}`} on={wide} onPress={() => setWide(!wide)} />
        <Button label={signal ? 'Signal: as the phone' : 'Signal: pretend none'} on={signal} onPress={() => { NetworkManager.setConnected(!signal); setSignal(!signal); }} />
        <Button label={WAYS[way]} onPress={() => setWay(way === 'file' ? 'tiles' : way === 'tiles' ? 'phone' : 'file')} />
        <Button label={doing ? 'Running' : 'Run everything'} onPress={() => { if (!doing) runAll(); }} />
        <Button label={doing ? 'Running' : 'Run the moves'} onPress={() => { if (!doing) run(); }} />
        <Button label="Back to the patch" onPress={() => camera.current?.jumpTo({ center: PLACE, zoom: 15 })} />
        <Button label="Check speed" onPress={speed} />
        <Button label="Clear kept tiles" onPress={clear} />
        <Button label={open ? 'Hide results' : 'Results'} onPress={() => setOpen(!open)} />
        <Button label="Share results" onPress={() => { Share.share({ message: log.join('\n') || 'Nothing run yet.' }).catch(() => {}); }} />
      </View>
    </View>
  );
}

function Button({ label, onPress, on }: { label: string; onPress: () => void; on?: boolean }) {
  return (
    <Pressable style={[s.button, on === false && s.off]} onPress={onPress} accessibilityRole="button">
      <Text style={s.buttonText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#070707' },
  map: { flex: 1 },
  error: { color: '#FFFFFF', backgroundColor: '#070707', flex: 1, padding: 40, fontSize: 18 },
  top: { position: 'absolute', top: 44, left: 8, right: 8, backgroundColor: 'rgba(7,7,7,0.75)', padding: 8, borderRadius: 8 },
  small: { color: '#EFEFEF', fontSize: 13 },
  log: { position: 'absolute', top: 110, left: 8, right: 8, maxHeight: 340, backgroundColor: 'rgba(7,7,7,0.92)', padding: 12, borderRadius: 8 },
  mono: { color: '#EFEFEF', fontSize: 13, lineHeight: 19 },
  foot: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 8, paddingBottom: 40 },
  button: { backgroundColor: '#5A2D82', paddingHorizontal: 12, minHeight: 44, justifyContent: 'center', borderRadius: 8 },
  off: { backgroundColor: '#444444' },
  buttonText: { color: '#FFFFFF', fontSize: 15 },
});
