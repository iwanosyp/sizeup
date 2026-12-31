// The Satellite switch and the photo on a map (N26). One switch for every map: each one reads it
// from here, so none can differ. With it off nothing is mounted, so nothing is asked for.
import { Layer, OfflineManager, RasterSource, TransformRequestManager } from '@maplibre/maplibre-react-native';
import * as Network from 'expo-network';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { StackItem } from './MapStack.tsx';
import { labelFor, PACKS_URL } from './packs.ts';
import { photoOf, SHARP_TOP, SHARP_ZOOM, WIDE_TOP } from './satellite.ts';

/** Not in the browser version yet (`docs/satellite-plan.md` (not in the public copy)). */
export const HAS_SATELLITE = Platform.OS !== 'web';

type Sat = { on: boolean; set: (on: boolean) => void; /** The first-time line has been shown. */ told: boolean; onTold: () => void; online: boolean; /** Goes up each time signal comes back. */ back: number };
const Ctx = createContext<Sat>({ on: false, set: () => {}, told: true, onTold: () => {}, online: true, back: 0 });
export const useSatellite = () => useContext(Ctx);

export function SatelliteProvider({ on: wanted, set, told, onTold, children }: { on: boolean; set: (on: boolean) => void; told: boolean; onTold: () => void; children: ReactNode }) {
  const on = wanted && HAS_SATELLITE;
  const [net, setNet] = useState({ online: true, back: 0 });
  const calls = useRef({ set, onTold }); calls.current = { set, onTold };
  useEffect(() => {
    if (!on) return;
    let live = true;
    const read = (s: Network.NetworkState) => {
      if (!live) return;
      const online = s.isConnected !== false;
      setNet((n) => (n.online === online ? n : { online, back: online ? n.back + 1 : n.back }));
    };
    Network.getNetworkStateAsync().then(read, () => {});
    const sub = Network.addNetworkStateListener(read);
    return () => { live = false; sub.remove(); };
  }, [on]);
  const value = useMemo(() => ({ on, told, ...net, set: (x: boolean) => calls.current.set(x), onTold: () => calls.current.onTold() }), [on, told, net]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The switch in the layers stack, for the maps that have one. */
export function useSatelliteItem(): StackItem[] {
  const { on, set } = useSatellite();
  return HAS_SATELLITE ? [{ key: 'satellite', label: 'Satellite', icon: 'satellite', on, onPress: () => set(!on) }] : [];
}

let labelled = false;
/** Sizeup's own server wants its label on each request (N21), the photo's too. */
function label() {
  if (labelled) return;
  labelled = true;
  const [[name, value]] = Object.entries(labelFor(`${PACKS_URL}/`));
  TransformRequestManager.addHeader({ id: 'sizeup', match: /^https:\/\/maps\.sizeup\.au\//, name, value });
}

const paint = { 'raster-fade-duration': 0 } as const;

/** The photo as taken (D89), night and day. On every map with a style from useMapStyle, beside TopoLayer. */
export function SatelliteLayer({ style }: { style: object }) {
  const { on, back } = useSatellite();
  const photo = photoOf(style);
  if (!on || !photo) return null;
  label();
  return (
    <>
      <RasterSource id="photo-wide" url={photo.wide} tileSize={256}>
        <Layer type="raster" id="photo-wide" beforeId={WIDE_TOP} paint={paint} />
      </RasterSource>
      {/* Made again when signal comes back: tiles that failed without it are asked for afresh. */}
      {photo.sharp && (
        <RasterSource key={back} id={`photo-sharp-${back}`} tiles={[photo.sharp]} minzoom={SHARP_ZOOM[0]} maxzoom={SHARP_ZOOM[1]} tileSize={256}>
          <Layer type="raster" id={`photo-sharp-${back}`} beforeId={SHARP_TOP} paint={paint} />
        </RasterSource>
      )}
    </>
  );
}

/** A finished job leaves no photo behind (D86): the map's own cache of what it fetched is emptied. */
export function forgetPhotos() {
  if (HAS_SATELLITE) OfflineManager?.clearAmbientCache?.()?.catch?.(() => {});
}
