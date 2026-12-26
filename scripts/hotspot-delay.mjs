// How late DEA Hotspots are (docs/hotspots.md): for every hotspot over Victoria in the
// feed's last three days, the time from the satellite seeing it to DEA loading it, by
// satellite, and whether the feed is still loading anything anywhere in Australia.
// Run: node scripts/hotspot-delay.mjs   (needs hotspots.dea.ga.gov.au; behind a proxy, add
// NODE_USE_ENV_PROXY=1 and NODE_EXTRA_CA_CERTS pointing at its certificate)
const WFS = 'https://hotspots.dea.ga.gov.au/geoserver/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=public:hotspots_three_days&outputFormat=application/json';
const VIC = "latitude BETWEEN -39.3 AND -33.8 AND longitude BETWEEN 140.8 AND 150.1";
const get = async (q) => (await (await fetch(`${WFS}&${q}`)).json()).features.map((f) => f.properties);

const rows = await get(`count=20000&propertyName=satellite,start_dt,load_dt&CQL_FILTER=${encodeURIComponent(VIC)}`);
const by = {};
for (const r of rows) if (r.load_dt) (by[r.satellite] ??= []).push((Date.parse(r.load_dt) - Date.parse(r.start_dt)) / 60_000);
console.log(`Victoria, last three days: ${rows.length} hotspots`);
for (const [s, v] of Object.entries(by).sort()) {
  v.sort((a, b) => a - b);
  const q = (f) => Math.round(v[Math.min(v.length - 1, Math.floor(f * v.length))]);
  console.log(`  ${s.padEnd(11)} ${String(v.length).padStart(5)}  seen to loaded: median ${q(0.5)} min, 90% within ${q(0.9)} min, longest ${q(1)} min`);
}
const vicNewest = rows.map((r) => r.start_dt).sort().at(-1);
const [any] = await get('count=1&propertyName=satellite,start_dt,load_dt&sortBy=load_dt+D');
const mins = (t) => Math.round((Date.now() - Date.parse(t)) / 60_000);
console.log(`Newest over Victoria: seen ${vicNewest ? `${mins(vicNewest)} min ago` : 'none'}`);
console.log(`Newest loaded anywhere: ${any ? `${any.satellite}, loaded ${mins(any.load_dt)} min ago` : 'none: the feed may have stopped'}`);
