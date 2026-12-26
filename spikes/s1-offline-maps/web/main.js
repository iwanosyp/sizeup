import * as maplibregl from 'maplibre-gl';
import { PMTiles, Protocol, FileSource } from 'pmtiles';
import { layers, namedFlavor } from '@protomaps/basemaps';
if (maplibregl.setWorkerUrl) maplibregl.setWorkerUrl(location.origin + '/node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs');
window.start = async (url, center, zoom) => {
  const t0 = performance.now();
  const blob = await (await fetch(url)).blob();
  const p = new PMTiles(new FileSource(new File([blob], 'area.pmtiles')));
  const protocol = new Protocol(); maplibregl.addProtocol('pmtiles', protocol.tile); protocol.add(p);
  const map = new maplibregl.Map({ container: 'map', center, zoom, attributionControl: { compact: false },
    style: { version: 8, glyphs: location.origin + '/assets/fonts/{fontstack}/{range}.pbf', sprite: location.origin + '/assets/sprites/light',
      sources: { protomaps: { type: 'vector', url: 'pmtiles://area.pmtiles', attribution: '© OpenStreetMap contributors, Protomaps' } },
      layers: layers('protomaps', namedFlavor('dark'), { lang: 'en' }) } });
  window.map = map;
  map.on('error', e => (window.errs = (window.errs || []).concat(String(e.error && e.error.message))));
  await new Promise(r => map.once('idle', r));
  window.firstMs = performance.now() - t0;
};
window.zoomTo = async (center, zoom) => { const t = performance.now(); window.map.jumpTo({ center, zoom }); await new Promise(r => window.map.once('idle', r)); return performance.now() - t; };
