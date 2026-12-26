// Spike S12: React Native (Expo) test app. The same steps as the Flutter app:
// install the data files (copy, checksum, swap), open SQLite and Valhalla,
// time water and routing queries, show the offline map with a route and the
// three nearest hydrants by driving time, and read how the app was opened.
import { Camera, GeoJSONSource, Layer, Map } from "@maplibre/maplibre-react-native";
import { Asset } from "expo-asset";
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import * as SQLite from "expo-sqlite";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import S12, { type Launch } from "./modules/s12-native";

const t0 = Date.now();
const station = [-38.17344, 144.57071]; // Drysdale fire station
const pack: Record<string, number> = {
  "basemap.pmtiles": require("./assets/pack/basemap.pmtiles"),
  "water.sqlite": require("./assets/pack/water.sqlite"),
  "routing.tar": require("./assets/pack/routing.tar"),
};
const manifest = require("./assets/pack/manifest.json");
const jobs: number[][] = require("./assets/pack/jobs.json");
const styleJson = require("./assets/pack/style.json");

const now = () => (globalThis.performance ? performance.now() : Date.now());

function coordsIn(s?: string | null): number[] | null {
  const m = s ? /(-3[4-9]\.\d+)\s*,\s*(14[0-9]\.\d+)/.exec(s) : null;
  return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
}

function decode(s: string): number[][] {
  const out: number[][] = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => {
    let r = 0, sh = 0, b = 0;
    do { b = s.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < s.length) { lat += next(); lon += next(); out.push([lat / 1e6, lon / 1e6]); }
  return out;
}

function nearest(db: SQLite.SQLiteDatabase, lat: number, lon: number, n: number, rtree: boolean): number[][] {
  let r = 500;
  for (;;) {
    const dlat = r / 110540, dlon = r / (111320 * Math.cos((lat * Math.PI) / 180));
    const args = [Math.round((lat - dlat) * 1e6), Math.round((lat + dlat) * 1e6), Math.round((lon - dlon) * 1e6), Math.round((lon + dlon) * 1e6)];
    const rows = db.getAllSync<{ lat_e6: number; lon_e6: number }>(
      rtree
        ? "select w.lat_e6, w.lon_e6 from water_rtree t join water w on w.id = t.id where t.min_lat >= ? and t.max_lat <= ? and t.min_lon >= ? and t.max_lon <= ? and w.kind = 1"
        : "select lat_e6, lon_e6 from water where lat_e6 between ? and ? and lon_e6 between ? and ? and kind = 1",
      args);
    const pts = rows.map((x) => [x.lat_e6 / 1e6, x.lon_e6 / 1e6]);
    if (pts.length >= n || r > 50000) {
      const kx = 111320 * Math.cos((lat * Math.PI) / 180);
      const d = (p: number[]) => ((p[0] - lat) * 110540) ** 2 + ((p[1] - lon) * kx) ** 2;
      return pts.sort((a, b) => d(a) - d(b)).slice(0, n);
    }
    r *= 2;
  }
}

export default function App() {
  const [log, setLog] = useState<string[]>([]);
  const results = useRef<Record<string, unknown>>({ framework: "React Native (Expo)" });
  const [style, setStyle] = useState<object | null>(null);
  const [job, setJob] = useState([-38.205, 144.606]);
  const [route, setRoute] = useState<number[][]>([]);
  const [top3, setTop3] = useState<number[][]>([]);
  const [clip, setClip] = useState<string | null>(null);
  const db = useRef<SQLite.SQLiteDatabase | null>(null);
  const rtree = useRef(true);
  const mapStart = useRef(0);
  const idleSeen = useRef(false);

  const note = (k: string, v: unknown) => {
    results.current[k] = v;
    setLog((l) => [...l, `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`]);
  };

  async function planJob(j: number[]) {
    if (!db.current) return;
    try {
      const s = now();
      const r = JSON.parse(await S12.route(JSON.stringify({ locations: [{ lat: station[0], lon: station[1] }, { lat: j[0], lon: j[1] }], costing: "auto", units: "km" })));
      const cand = nearest(db.current, j[0], j[1], 50, rtree.current);
      const m = JSON.parse(await S12.matrix(JSON.stringify({ sources: [{ lat: j[0], lon: j[1] }], targets: cand.map((c) => ({ lat: c[0], lon: c[1] })), costing: "auto" })));
      const row = (m.sources_to_targets[0] as { time: number | null; distance: number }[])
        .map((v, i) => ({ v, i })).filter((e) => e.v.time != null).sort((a, b) => a.v.time! - b.v.time!);
      setTop3(row.slice(0, 3).map((e) => cand[e.i]));
      setRoute(decode(r.trip.legs[0].shape));
      setJob(j);
      const sum = r.trip.summary;
      note("job plan ms (route + 50 water + matrix)", Math.round(now() - s));
      note("route", `${sum.length} km, ${(sum.time / 60).toFixed(1)} min (Valhalla, before the x1.15 factor)`);
      note("nearest hydrants by driving", row.slice(0, 3).map((e) => `${Math.round(e.v.distance * 1000)} m`).join(", "));
    } catch (e) {
      note("job plan ERROR", String(e));
    }
  }

  async function useLaunch(l: Launch, how: string) {
    note(`opened by (${how})`, `${l.action} ${l.data ?? ""} ${l.text ?? ""}`.trim());
    const c = coordsIn(l.data) ?? coordsIn(l.text);
    if (c) { note("job from link", c); await planJob(c); }
  }

  useEffect(() => {
    note("first effect ms", Date.now() - t0);
    const sub = S12.addListener("newIntent", (l) => useLaunch(l, "new intent"));
    (async () => {
      try {
        note("device", S12.device());
        const dir = Paths.document;
        // 1. Install the pack: copy each file, check its SHA-256 against the manifest, then swap it in.
        for (const name of Object.keys(pack)) {
          const s = now();
          const a = await Asset.fromModule(pack[name]).downloadAsync();
          const tmp = new File(dir, `${name}.tmp`);
          if (tmp.exists) tmp.delete();
          await new File(a.localUri!).copy(tmp);
          const hash = await tmp.digest("SHA-256");
          if (hash !== manifest[name].sha256) throw new Error(`checksum mismatch for ${name}`);
          const dest = new File(dir, name);
          if (dest.exists) dest.delete();
          tmp.moveSync(dest);
          note(`install ${name} ms (copy, check, swap)`, Math.round(now() - s));
        }
        const path = (n: string) => new File(dir, n).uri.replace("file://", "");
        let s = now();
        const nativeHash = await S12.sha256(path("routing.tar"));
        note("native sha256 routing.tar ms", Math.round(now() - s));
        note("native hash matches", nativeHash === manifest["routing.tar"].sha256);

        // 2. Water pack in SQLite (expo-sqlite, its own bundled SQLite).
        s = now();
        const d = SQLite.openDatabaseSync("water.sqlite", { useNewConnection: true }, path("").replace(/\/$/, ""));
        note("sqlite open ms", now() - s);
        note("sqlite version", d.getFirstSync<{ v: string }>("select sqlite_version() v")?.v);
        note("water points", d.getFirstSync<{ n: number }>("select count(*) n from water")?.n);
        try { d.getFirstSync("select count(*) from water_rtree"); } catch { rtree.current = false; }
        note("R-tree available", rtree.current);
        const times: number[] = [];
        for (let i = 0; i < 200; i++) {
          const j = jobs[i % jobs.length];
          const t = now();
          nearest(d, j[0], j[1], 50, rtree.current);
          times.push(now() - t);
        }
        times.sort((a, b) => a - b);
        note("nearest 50 water ms (median, 95th)", [times[100].toFixed(2), times[190].toFixed(2)]);

        // 3. Valhalla on the phone.
        note("valhalla open ms", await S12.openValhalla(path("routing.tar")));
        const rt: number[] = [], mt: number[] = [];
        for (const j of jobs.slice(0, 20)) {
          let t = now();
          await S12.route(JSON.stringify({ locations: [{ lat: station[0], lon: station[1] }, { lat: j[0], lon: j[1] }], costing: "auto", units: "km" }));
          rt.push(now() - t);
          const cand = nearest(d, j[0], j[1], 50, rtree.current);
          t = now();
          await S12.matrix(JSON.stringify({ sources: [{ lat: j[0], lon: j[1] }], targets: cand.map((c) => ({ lat: c[0], lon: c[1] })), costing: "auto" }));
          mt.push(now() - t);
        }
        rt.sort((a, b) => a - b); mt.sort((a, b) => a - b);
        note("route ms (median, max) incl. bridge", [Math.round(rt[10]), Math.round(rt[19])]);
        note("matrix 50 ms (median, max) incl. bridge", [Math.round(mt[10]), Math.round(mt[19])]);
        db.current = d;
        note("memory MB after data", Math.round(S12.memoryMb()));

        // 4. Launch intent (geo: link or shared text) and clipboard.
        const l = S12.launch();
        note("opened by (start)", `${l.action} ${l.data ?? ""} ${l.text ?? ""}`.trim());
        const c = coordsIn(l.data) ?? coordsIn(l.text);
        const text = await Clipboard.getStringAsync();
        note("clipboard has coordinates", coordsIn(text) != null);
        if (coordsIn(text)) setClip(text);
        await planJob(c ?? job);

        // 5. Map: style from the app, basemap from the installed file.
        const st = JSON.parse(JSON.stringify(styleJson).replace("PMTILES_URL", `pmtiles://file://${path("basemap.pmtiles")}`));
        mapStart.current = Date.now();
        setStyle(st);
      } catch (e) {
        note("ERROR", String(e));
      }
    })();
    return () => sub.remove();
  }, []);

  const routeGeo = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route.map((p) => [p[1], p[0]]) } };
  const pointsGeo = {
    type: "FeatureCollection",
    features: [
      ...top3.map((h) => ({ type: "Feature", properties: { k: "hydrant" }, geometry: { type: "Point", coordinates: [h[1], h[0]] } })),
      { type: "Feature", properties: { k: "job" }, geometry: { type: "Point", coordinates: [job[1], job[0]] } },
    ],
  };

  return (
    <View style={st.root}>
      <View style={st.bar}>
        <Text style={st.title}>Sizeup S12: React Native</Text>
        <Pressable onPress={() => Clipboard.setStringAsync(JSON.stringify(results.current, null, 1))}><Text style={st.btn}>COPY RESULTS</Text></Pressable>
      </View>
      {clip && (
        <View style={st.banner}>
          <Text style={st.text}>Use the location on the clipboard?{"\n"}{clip.slice(0, 80)}</Text>
          <Pressable onPress={() => { const c = coordsIn(clip)!; setClip(null); planJob(c); }}><Text style={st.btn}>USE</Text></Pressable>
          <Pressable onPress={() => setClip(null)}><Text style={st.btn}>NO</Text></Pressable>
        </View>
      )}
      <View style={{ flex: 3 }}>
        {style && (
          <Map style={{ flex: 1 }} mapStyle={style as never}
            onDidFinishLoadingStyle={() => note("map style loaded ms", Date.now() - mapStart.current)}
            onDidFinishRenderingMapFully={() => {
              if (idleSeen.current) return;
              idleSeen.current = true;
              note("map first full render ms", Date.now() - mapStart.current);
              note("memory MB with map", Math.round(S12.memoryMb()));
            }}>
            <Camera center={[job[1], job[0]]} zoom={15} />
            <GeoJSONSource id="route" data={routeGeo as never}>
              <Layer type="line" id="route-line" paint={{ "line-color": "#ff7a1a", "line-width": 5 }} />
            </GeoJSONSource>
            <GeoJSONSource id="points" data={pointsGeo as never}>
              <Layer type="circle" id="points-circle" paint={{ "circle-radius": 8, "circle-color": ["match", ["get", "k"], "job", "#e5322d", "#2f80ff"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 }} />
            </GeoJSONSource>
          </Map>
        )}
      </View>
      <ScrollView style={{ flex: 2, padding: 8 }}>
        {log.map((l, i) => <Text key={i} style={st.text}>{l}</Text>)}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#111418", paddingTop: 36 },
  bar: { flexDirection: "row", justifyContent: "space-between", padding: 10 },
  title: { color: "#fff", fontSize: 18 },
  btn: { color: "#7fb3ff", fontWeight: "bold", padding: 6 },
  banner: { backgroundColor: "#22303c", padding: 8 },
  text: { color: "#fff", fontSize: 12, fontFamily: "monospace" },
});
