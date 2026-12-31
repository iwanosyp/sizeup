// One change to the map library's Android code, run on install (package.json postinstall). Fails loudly
// if the code moves, so an upgrade is checked rather than quietly broken. Seen on
// @maplibre/maplibre-react-native as pinned in package.json, 31 Dec 2026:
// - A map whose style changes (the street map after the rough one, or the truck crossing into another
//   district) has everything drawn on it put back. The library does it from an unordered list, so the route
//   could go over the closures, and it leaves out layers that stand alone, so the contours went (X25).
//   Put back in the order the app drew them instead, and all of them.
import fs from 'node:fs';
const f = new URL('../node_modules/@maplibre/maplibre-react-native/android/src/main/java/org/maplibre/reactnative/components/mapview/MLRNMapView.kt', import.meta.url);
if (!fs.existsSync(f)) process.exit(0);
const bad = `    private fun addAllSourcesToMap() {
        if (sources.isEmpty()) {
            return
        }
        for (key in sources.keys) {
            val source = sources[key]
            source!!.addToMap(this)
        }
    }`;
const good = `    private fun addAllSourcesToMap() { // (Sizeup tools/patch-maplibre.mjs)
        for (child in children()) {
            val feature = (child as? MapChild.FeatureChild)?.feature
            if (feature is MLRNSource<*> || feature is MLRNLayer) {
                feature.addToMap(this)
            }
        }
    }`;
const s = fs.readFileSync(f, 'utf8');
if (!s.includes(good)) {
  if (s.split(bad).length !== 2) { console.error('patch-maplibre: the code has changed; check what a style change puts back on the map (X25)'); process.exit(1); }
  fs.writeFileSync(f, s.replace(bad, () => good));
  console.log('patch-maplibre: done');
}
