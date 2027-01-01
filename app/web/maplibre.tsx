// The parts of @maplibre/maplibre-react-native that Sizeup uses, for the browser build (S28, D44),
// on maplibre-gl: Map, Camera, GeoJSONSource, Layer, Marker and Images, with the same props and
// events, so the screens are the same code. The pmtiles:// files are read from browser storage.
import type * as GL from 'maplibre-gl';
import type { GeoJSONSource as GLSource, LayerSpecification, MapMouseEvent } from 'maplibre-gl';
import { FetchSource, PMTiles, Protocol, type RangeResponse, type Source } from 'pmtiles';
import { Asset } from 'expo-asset';
import { createContext, forwardRef, type ReactNode, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { View, type ViewStyle } from 'react-native';
import { onPacksChanged } from '../src/packStore.ts';
import { blobOf } from './fileSystem.ts';

// ---- Files: pmtiles://file:///doc/... from browser storage; pmtiles://https://... read in pieces as
// the map needs them, for a district that isn't stored (D96), with no header but the range asked for.
class StoredFile implements Source {
  private blob: Promise<Blob> | null = null;
  constructor(private key: string) {}
  getKey() { return this.key; }
  private load(): Promise<Blob> {
    if (!this.blob) {
      this.blob = blobOf(this.key).then((b) => { if (!b) throw new Error(`No map file ${this.key}`); return b; });
      this.blob.catch(() => { this.blob = null; files.delete(this.key); });
    }
    return this.blob;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    return { data: await (await this.load()).slice(offset, offset + length).arrayBuffer() };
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
onPacksChanged(() => { files.clear(); });
/** The style ready for the browser: map files registered, and asset:// (the fonts and sprites) served beside the app. */
function forWeb(style: object): GL.StyleSpecification {
  const st = JSON.parse(JSON.stringify(style).replaceAll('asset://', `${location.origin}/map/`)) as GL.StyleSpecification;
  for (const s of Object.values(st.sources) as { url?: string }[]) {
    const key = s.url?.startsWith('pmtiles://') ? s.url.slice('pmtiles://'.length) : null;
    if (key && !files.has(key)) { files.add(key); protocol.add(new PMTiles(/^https?:\/\//.test(key) ? new FetchSource(key) : new StoredFile(key))); }
  }
  return st;
}

// ---- The map, shared with what is drawn on it.
type Pressable = { layers: () => string[]; onPress: (e: PressEvent) => void };
type Ctx = { map: GL.Map; source?: string; layers?: Set<string>; presses: Set<Pressable> };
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
  onPress?: (e: PressEvent) => void; onLongPress?: (e: PressEvent) => void; onDidFinishLoadingMap?: () => void;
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
  // Until the camera has been put where the map opens, it is on the place below, which is nobody's:
  // a tap or a hold then would be a spot or a mark kilometres out, so it does nothing.
  const placed = useRef(false);

  useLayoutEffect(() => {
    const m = new maplibregl.Map({
      container: box.current!, style: forWeb(p.mapStyle), attributionControl: false, center: [144.5, -38.2], zoom: 10,
      pitchWithRotate: p.touchPitch !== false, dragRotate: p.touchRotate !== false, touchPitch: p.touchPitch !== false, fadeDuration: 0,
    });
    if (p.touchRotate === false) m.touchZoomRotate.disableRotation();
    if (p.dragPan === false) m.dragPan.disable();
    const c: Ctx = { map: m, presses: new Set() };
    // For web/speed.mjs only: it puts an empty list on the page first. The app never does, so this records nothing.
    const timed = (globalThis as { __sizeupMaps?: { made: number; load?: number; gone?: number; idles: number[] }[] }).__sizeupMaps;
    const rec: { made: number; load?: number; gone?: number; idles: number[] } | null = timed ? { made: performance.now(), idles: [] } : null;
    if (rec) { timed!.push(rec); m.on('idle', () => rec.idles.push(performance.now())); }
    m.on('load', () => { if (rec) rec.load = performance.now(); setCtx(c); });
    m.on('movestart', (e) => props.current.onRegionWillChange?.(viewOf(m, e)));
    m.on('move', (e) => props.current.onRegionIsChanging?.(viewOf(m, e)));
    m.on('moveend', (e) => props.current.onRegionDidChange?.(viewOf(m, e)));
    m.on('click', (e: MapMouseEvent) => {
      if (!placed.current) return;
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
    // A long press: held still for 600 ms on a touch screen, or a right click with a mouse.
    const held = (x: number, y: number) => {
      if (!placed.current) return;
      const ll = m.unproject([x, y]);
      props.current.onLongPress?.({ nativeEvent: { lngLat: [ll.lng, ll.lat], point: [x, y], features: [] }, stopPropagation: () => {} });
    };
    let hold: ReturnType<typeof setTimeout> | null = null, start: [number, number] | null = null;
    const stop = () => { if (hold) clearTimeout(hold); hold = null; };
    m.on('touchstart', (e) => {
      stop();
      // Not one that began before the map was in place, either: it was aimed at a map not yet there.
      if (!placed.current || e.originalEvent.touches.length !== 1) return;
      start = [e.point.x, e.point.y];
      hold = setTimeout(() => { hold = null; if (start) held(start[0], start[1]); }, 600);
    });
    m.on('touchmove', (e) => { if (start && Math.hypot(e.point.x - start[0], e.point.y - start[1]) > 10) stop(); });
    m.on('touchend', stop); m.on('touchcancel', stop); m.on('movestart', stop);
    m.on('contextmenu', (e) => { if ((e.originalEvent as PointerEvent).pointerType !== 'touch') held(e.point.x, e.point.y); });
    const seen = new ResizeObserver(() => m.resize()); seen.observe(box.current!);
    return () => { seen.disconnect(); m.remove(); if (rec) rec.gone = performance.now(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A style made again (speed plan): the contours once stored (P3) are a new source, added to the
  // same map; the rough state map turning into the street map (P13) has the same layers on other
  // files, swapped in place with the app's own sources and layers kept where they were. Done in
  // render, before the layers that use them are drawn (a child's effects run before its parent's).
  const styled = useRef(p.mapStyle);
  if (ctx && styled.current !== p.mapStyle && live(ctx.map)) {
    const was = forWeb(styled.current), next = forWeb(p.mapStyle);
    styled.current = p.mapStyle;
    const ids = (st: GL.StyleSpecification) => st.layers.map((l) => l.id).join('\n');
    const moved = Object.entries(next.sources).some(([id, src]) => was.sources[id] && JSON.stringify(was.sources[id]) !== JSON.stringify(src));
    if (moved && ids(was) === ids(next)) {
      const baseLayers = new Set(was.layers.map((l) => l.id)), baseSources = new Set(Object.keys(was.sources));
      const fresh = new globalThis.Map(next.layers.map((l) => [l.id, l]));
      ctx.map.setStyle(next, {
        diff: true,
        transformStyle: (prev, nxt) => prev ? ({
          ...nxt,
          sources: { ...Object.fromEntries(Object.entries(prev.sources).filter(([id]) => !baseSources.has(id))), ...nxt.sources },
          layers: prev.layers.map((l) => (baseLayers.has(l.id) ? fresh.get(l.id)! : l)),
        }) : nxt,
      });
    } else for (const [id, src] of Object.entries(next.sources)) if (!ctx.map.getSource(id)) ctx.map.addSource(id, src);
  }

  // Told once what is on the map has been put there, as on the phone.
  useEffect(() => { if (ctx) { props.current.onDidFinishLoadingMap?.(); placed.current = true; } }, [ctx]);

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
  const given = useRef<object | null>(null);
  const layers = useMemo(() => new Set<string>(), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const sub = useMemo(() => ({ ...c, source: id, layers }), [c, id, layers]);
  useLayoutEffect(() => {
    map.addSource(id, { type: 'geojson', data: data as GeoJSON.GeoJSON }); given.current = data;
    const pr: Pressable = { layers: () => [...layers], onPress: (e) => press.current?.(e) };
    c.presses.add(pr);
    setReady(true);
    return () => {
      c.presses.delete(pr);
      if (!live(map)) return;
      for (const l of [...layers]) if (map.getLayer(l)) map.removeLayer(l);
      layers.clear();
      if (map.getSource(id)) map.removeSource(id);
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Not the data it was added with, again straight after (speed plan, P8): every shape was loaded twice.
  useEffect(() => {
    if (!ready || given.current === data) return;
    given.current = data; (map.getSource(id) as GLSource | undefined)?.setData(data as GeoJSON.GeoJSON);
  }, [data, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return ready ? <MapCtx.Provider value={sub}>{children}</MapCtx.Provider> : null;
}

type LayerProps = { id: string; type: LayerSpecification['type']; source?: string; 'source-layer'?: string; sourceLayer?: string;
  paint?: Record<string, unknown>; layout?: Record<string, unknown>; filter?: unknown; minzoom?: number; maxzoom?: number; beforeId?: string };

export function Layer(p: LayerProps) {
  const { map, source, layers } = useMap();
  const last = useRef<LayerProps>(p);
  useLayoutEffect(() => {
    const spec = { id: p.id, type: p.type, source: p.source ?? source, 'source-layer': p['source-layer'] ?? p.sourceLayer,
      paint: p.paint ?? {}, layout: p.layout ?? {}, filter: p.filter, minzoom: p.minzoom, maxzoom: p.maxzoom };
    for (const k of Object.keys(spec) as (keyof typeof spec)[]) if (spec[k] === undefined) delete spec[k];
    if (spec.type === 'background') delete spec.source;
    map.addLayer(spec as LayerSpecification, p.beforeId && map.getLayer(p.beforeId) ? p.beforeId : undefined);
    if (!p.source && layers) layers.add(p.id);
    return () => { layers?.delete(p.id); if (live(map) && map.getLayer(p.id)) map.removeLayer(p.id); };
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
