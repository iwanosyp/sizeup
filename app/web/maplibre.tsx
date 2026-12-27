// The parts of @maplibre/maplibre-react-native that Sizeup uses, for the browser build (S28, D44),
// on maplibre-gl: Map, Camera, GeoJSONSource, Layer, Marker and Images, with the same props and
// events, so the screens are the same code. The pmtiles:// files are read from browser storage.
import type * as GL from 'maplibre-gl';
import type { GeoJSONSource as GLSource, LayerSpecification, MapMouseEvent } from 'maplibre-gl';
import { PMTiles, Protocol, type RangeResponse, type Source } from 'pmtiles';
import { Asset } from 'expo-asset';
import { createContext, forwardRef, type ReactNode, useContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { View, type ViewStyle } from 'react-native';
import { blobOf } from './fileSystem.ts';

// ---- Files: pmtiles://file:///doc/... from browser storage, pmtiles://https://... as is.
class StoredFile implements Source {
  private blob: Promise<Blob>;
  constructor(private key: string) {
    this.blob = (key.startsWith('file:') ? blobOf(key) : fetch(key).then((r) => r.blob())).then((b) => { if (!b) throw new Error(`No map file ${key}`); return b; });
  }
  getKey() { return this.key; }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    return { data: await (await this.blob).slice(offset, offset + length).arrayBuffer() };
  }
}
// maplibre-gl is a module of its own, served beside the app at /maplibre/ with its worker and
// stylesheet: loaded once, before the app starts (web/App.tsx).
let maplibregl: typeof GL;
const protocol = new Protocol();
const load = new Function('u', 'return import(u)') as (u: string) => Promise<typeof GL>;
export async function loadMapLibre() {
  if (maplibregl) return;
  maplibregl = await load('/maplibre/maplibre-gl.mjs');
  maplibregl.setWorkerUrl(`${location.origin}/maplibre/maplibre-gl-worker.mjs`);
  maplibregl.addProtocol('pmtiles', protocol.tile);
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/maplibre/maplibre-gl.css'; document.head.appendChild(css);
}
const files = new Set<string>();
/** The style ready for the browser: map files registered, and asset:// (the fonts and sprites) served beside the app. */
function forWeb(style: object): GL.StyleSpecification {
  const st = JSON.parse(JSON.stringify(style).replaceAll('asset://', `${location.origin}/map/`)) as GL.StyleSpecification;
  for (const s of Object.values(st.sources) as { url?: string }[]) {
    const key = s.url?.startsWith('pmtiles://') ? s.url.slice('pmtiles://'.length) : null;
    if (key && !files.has(key)) { files.add(key); protocol.add(new PMTiles(new StoredFile(key))); }
  }
  return st;
}

// ---- The map, shared with what is drawn on it.
type Pressable = { layers: () => string[]; onPress: (e: PressEvent) => void };
type Ctx = { map: GL.Map; source?: string; presses: Set<Pressable> };
const MapCtx = createContext<Ctx | null>(null);
const useMap = () => { const c = useContext(MapCtx); if (!c) throw new Error('Inside a Map only'); return c; };
const live = (m: GL.Map) => !(m as unknown as { _removed?: boolean })._removed;

export type ViewStateChangeEvent = { center: [number, number]; zoom: number; bearing: number; pitch: number; userInteraction: boolean };
export type PressEventWithFeatures = { lngLat: [number, number]; point: [number, number]; features: GeoJSON.Feature[] };
type PressEvent = { nativeEvent: PressEventWithFeatures; stopPropagation: () => void; stopped?: boolean };
type Native<T> = { nativeEvent: T };
export type MapRef = { getCenter(): Promise<[number, number]>; getZoom(): Promise<number>; getBearing(): Promise<number> };
export type CameraRef = {
  easeTo(o: { center?: [number, number]; zoom?: number; bearing?: number; pitch?: number; duration?: number; padding?: object; easing?: string }): void;
  jumpTo(o: { center?: [number, number]; zoom?: number; bearing?: number; pitch?: number }): void;
  flyTo(o: { center?: [number, number]; zoom?: number; bearing?: number; duration?: number }): void;
  fitBounds(b: [number, number, number, number], o?: { padding?: number | object; duration?: number }): void;
};

type MapProps = {
  style?: ViewStyle; mapStyle: object; children?: ReactNode;
  logo?: boolean; attribution?: boolean; compass?: boolean; touchRotate?: boolean; touchPitch?: boolean; dragPan?: boolean; touchZoom?: boolean;
  onPress?: (e: PressEvent) => void; onDidFinishLoadingMap?: () => void;
  onRegionWillChange?: (e: Native<ViewStateChangeEvent>) => void;
  onRegionIsChanging?: (e: Native<ViewStateChangeEvent>) => void;
  onRegionDidChange?: (e: Native<ViewStateChangeEvent>) => void;
};

const viewOf = (m: GL.Map, e?: { originalEvent?: unknown }): Native<ViewStateChangeEvent> => {
  const c = m.getCenter();
  return { nativeEvent: { center: [c.lng, c.lat], zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch(), userInteraction: !!e?.originalEvent } };
};

export const Map = forwardRef<MapRef, MapProps>(function Map(p, ref) {
  const box = useRef<HTMLDivElement>(null);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const props = useRef(p); props.current = p;

  useLayoutEffect(() => {
    const m = new maplibregl.Map({
      container: box.current!, style: forWeb(p.mapStyle), attributionControl: false, center: [144.5, -38.2], zoom: 10,
      pitchWithRotate: p.touchPitch !== false, dragRotate: p.touchRotate !== false, touchPitch: p.touchPitch !== false, fadeDuration: 0,
    });
    if (p.touchRotate === false) m.touchZoomRotate.disableRotation();
    if (p.dragPan === false) m.dragPan.disable();
    const c: Ctx = { map: m, presses: new Set() };
    m.on('load', () => setCtx(c));
    m.on('movestart', (e) => props.current.onRegionWillChange?.(viewOf(m, e)));
    m.on('move', (e) => props.current.onRegionIsChanging?.(viewOf(m, e)));
    m.on('moveend', (e) => props.current.onRegionDidChange?.(viewOf(m, e)));
    m.on('click', (e: MapMouseEvent) => {
      // A tap on a marker is the marker's alone.
      if ((e.originalEvent.target as HTMLElement | null)?.closest?.('.sz-marker')) return;
      const at: [number, number] = [e.point.x, e.point.y];
      const evt = (features: GeoJSON.Feature[]): PressEvent => {
        const x: PressEvent = { nativeEvent: { lngLat: [e.lngLat.lng, e.lngLat.lat], point: at, features }, stopPropagation: () => { x.stopped = true; } };
        return x;
      };
      // Drawn last is on top, so it hears the tap first. A finger is wide: 12 px either way.
      for (const pr of [...c.presses].reverse()) {
        const layers = pr.layers().filter((id) => m.getLayer(id));
        if (!layers.length) continue;
        const f = m.queryRenderedFeatures([[at[0] - 12, at[1] - 12], [at[0] + 12, at[1] + 12]], { layers });
        if (!f.length) continue;
        const x = evt(f as unknown as GeoJSON.Feature[]); pr.onPress(x);
        if (x.stopped) return;
      }
      props.current.onPress?.(evt([]));
    });
    const seen = new ResizeObserver(() => m.resize()); seen.observe(box.current!);
    return () => { seen.disconnect(); m.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Told once what is on the map has been put there, as on the phone.
  useEffect(() => { if (ctx) props.current.onDidFinishLoadingMap?.(); }, [ctx]);

  useImperativeHandle(ref, () => ({
    async getCenter() { const c = ctx!.map.getCenter(); return [c.lng, c.lat]; },
    async getZoom() { return ctx!.map.getZoom(); },
    async getBearing() { return ctx!.map.getBearing(); },
  }), [ctx]);

  return (
    <View style={[{ overflow: 'hidden' }, p.style]}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {ctx && <MapCtx.Provider value={ctx}>{p.children}</MapCtx.Provider>}
    </View>
  );
});

// maplibre-gl copies a key that is there but undefined over its default.
// And this version can start a camera move with no easing at all, so one is always given.
const ease = (t: number) => 1 - (1 - t) ** 3;
const EASING: Record<string, (t: number) => number> = { linear: (t) => t, ease, fly: ease };
/** Undefined keys dropped, and the phone's named easings ('linear') as functions. */
const defined = <T extends object>(o: T): T => {
  const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T & { easing?: unknown };
  if (typeof out.easing === 'string') out.easing = EASING[out.easing] ?? ease;
  return out;
};

export const Camera = forwardRef<CameraRef, { initialViewState?: { center?: [number, number]; zoom?: number; bearing?: number; pitch?: number } }>(function Camera({ initialViewState }, ref) {
  const { map } = useMap();
  useLayoutEffect(() => { if (initialViewState) map.jumpTo(defined(initialViewState)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({
    easeTo: (o) => live(map) && map.easeTo({ easing: ease, ...defined(o) } as GL.EaseToOptions),
    jumpTo: (o) => live(map) && map.jumpTo(defined(o)),
    flyTo: (o) => live(map) && map.flyTo({ easing: ease, ...defined(o) }),
    fitBounds: ([w, s, e, n], o) => live(map) && map.fitBounds([[w, s], [e, n]], o as GL.FitBoundsOptions),
  }), [map]);
  return null;
});

export function GeoJSONSource({ id, data, onPress, children }: { id: string; data: object; onPress?: (e: PressEvent) => void; children?: ReactNode }) {
  const c = useMap(), { map } = c;
  const [ready, setReady] = useState(false);
  const press = useRef(onPress); press.current = onPress;
  useLayoutEffect(() => {
    map.addSource(id, { type: 'geojson', data: data as GeoJSON.GeoJSON });
    const pr: Pressable = { layers: () => map.getStyle().layers.filter((l) => (l as { source?: string }).source === id).map((l) => l.id), onPress: (e) => press.current?.(e) };
    c.presses.add(pr);
    setReady(true);
    return () => {
      c.presses.delete(pr);
      if (!live(map)) return;
      for (const l of pr.layers()) map.removeLayer(l);
      if (map.getSource(id)) map.removeSource(id);
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ready) (map.getSource(id) as GLSource | undefined)?.setData(data as GeoJSON.GeoJSON); }, [data, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return ready ? <MapCtx.Provider value={{ ...c, source: id }}>{children}</MapCtx.Provider> : null;
}

type LayerProps = { id: string; type: LayerSpecification['type']; source?: string; 'source-layer'?: string; sourceLayer?: string;
  paint?: Record<string, unknown>; layout?: Record<string, unknown>; filter?: unknown; minzoom?: number; maxzoom?: number; beforeId?: string };

export function Layer(p: LayerProps) {
  const { map, source } = useMap();
  const last = useRef<LayerProps>(p);
  useLayoutEffect(() => {
    const spec = { id: p.id, type: p.type, source: p.source ?? source, 'source-layer': p['source-layer'] ?? p.sourceLayer,
      paint: p.paint ?? {}, layout: p.layout ?? {}, filter: p.filter, minzoom: p.minzoom, maxzoom: p.maxzoom };
    for (const k of Object.keys(spec) as (keyof typeof spec)[]) if (spec[k] === undefined) delete spec[k];
    if (spec.type === 'background') delete spec.source;
    map.addLayer(spec as LayerSpecification, p.beforeId && map.getLayer(p.beforeId) ? p.beforeId : undefined);
    return () => { if (live(map) && map.getLayer(p.id)) map.removeLayer(p.id); };
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const was = last.current; last.current = p;
    if (was === p || !map.getLayer(p.id)) return;
    for (const [k, v] of Object.entries(p.paint ?? {})) if (JSON.stringify(was.paint?.[k]) !== JSON.stringify(v)) map.setPaintProperty(p.id, k as never, v as never);
    for (const [k, v] of Object.entries(p.layout ?? {})) if (JSON.stringify(was.layout?.[k]) !== JSON.stringify(v)) map.setLayoutProperty(p.id, k as never, v as never);
    if (JSON.stringify(was.filter) !== JSON.stringify(p.filter)) map.setFilter(p.id, p.filter as GL.FilterSpecification);
  });
  return null;
}

type Anchor = 'center' | 'top' | 'bottom' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export function Marker({ lngLat, anchor = 'center', offset, style, children }: { id?: string; lngLat: [number, number]; anchor?: Anchor; offset?: [number, number]; style?: { zIndex?: number }; onPress?: () => void; children?: ReactNode }) {
  const { map } = useMap();
  const [el] = useState(() => { const d = document.createElement('div'); d.className = 'sz-marker'; return d; });
  const mk = useRef<GL.Marker | null>(null);
  useLayoutEffect(() => {
    mk.current = new maplibregl.Marker({ element: el, anchor, offset }).setLngLat(lngLat).addTo(map);
    return () => { mk.current?.remove(); mk.current = null; };
  }, [anchor]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { mk.current?.setLngLat(lngLat); }, [lngLat[0], lngLat[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (offset) mk.current?.setOffset(offset); }, [offset?.[0], offset?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { el.style.zIndex = style?.zIndex ? String(style.zIndex) : ''; }, [el, style?.zIndex]);
  return createPortal(children, el);
}

/** Icons for symbol layers, by name: the app's PNGs at the screen's density. */
export function Images({ images }: { images: Record<string, number> }) {
  const { map } = useMap();
  useEffect(() => {
    let gone = false;
    for (const [name, mod] of Object.entries(images)) {
      if (map.hasImage(name)) continue;
      const a = Asset.fromModule(mod);
      const img = new Image();
      img.onload = () => {
        if (gone || !live(map) || map.hasImage(name)) return;
        map.addImage(name, img, { pixelRatio: a.width ? img.naturalWidth / a.width : 1 });
      };
      img.src = a.uri;
    }
    return () => { gone = true; };
  }, [images, map]);
  return null;
}

export default { Map, Camera, GeoJSONSource, Layer, Marker, Images };
