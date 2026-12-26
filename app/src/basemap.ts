// The offline map: the downloaded district pack that holds the point (N3), else the
// Geelong and Bellarine test area carried inside the app.
import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import type { Point } from './location.ts';
import { type District, districtOf, packFor } from './packs.ts';
import { fileOf, type Installed, installed } from './packStore.ts';
import type { Mode } from './theme.ts';
import { TOPO, TOPO_FORMAT, topoSource } from './topo.ts';

const styles: Record<Mode, object> = { night: require('../assets/map/style.json'), day: require('../assets/map/style-day.json') };
export const districts: District[] = require('../assets/districts.json').districts;

/** The map for a point: which file, and a key that changes when the file does. */
export type MapSource = { key: string; pack: Installed | null; /** No offline map holds the point: the district to download. */ missing: string | null };

/** The Geelong and Bellarine test area carried inside the app: the box the files in assets/map are built for (README, Build). */
export const BUILT_IN = [144.20, -38.40, 144.75, -38.02];
export const inBox = (p: Point, [x0, y0, x1, y1]: number[]) => p.lon >= x0 && p.lon <= x1 && p.lat >= y0 && p.lat <= y1;

export async function mapSource(point: Point | null): Promise<MapSource> {
  const packs = await installed();
  const pack = packFor(packs, districts, point, null);
  const d = point ? districtOf(districts, point) : null;
  const held = !point || (pack ? pack.district === d : inBox(point, BUILT_IN));
  return { key: pack ? `${pack.district}:${pack.version}` : 'built-in', pack, missing: held ? null : d };
}

async function builtIn(name: string, mod: number): Promise<File> {
  const dest = new File(Paths.document, name);
  const asset = await Asset.fromModule(mod).downloadAsync();
  const src = new File(asset.localUri!);
  if (!dest.exists || dest.size !== src.size) {
    const tmp = new File(Paths.document, name + '.tmp');
    if (tmp.exists) tmp.delete();
    await src.copy(tmp);
    if (dest.exists) dest.delete();
    tmp.moveSync(dest);
  }
  return dest;
}

export async function mapStyle(src: MapSource, mode: Mode): Promise<object> {
  const p = src.pack;
  const file = p ? fileOf(p, 'basemap.pmtiles') : await builtIn('basemap.pmtiles', require('../assets/map/basemap.pmtiles'));
  const st = JSON.parse(JSON.stringify(styles[mode]).replace('PMTILES_URL', 'pmtiles://' + file.uri)) as { sources: Record<string, object> };
  if (!p || p.format >= TOPO_FORMAT) {
    const lines = p ? fileOf(p, 'topo.pmtiles') : await builtIn('topo.pmtiles', require('../assets/map/topo.pmtiles'));
    st.sources[TOPO] = topoSource('pmtiles://' + lines.uri);
  }
  return st;
}
