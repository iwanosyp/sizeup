// Spike S12: Flutter test app. The same steps as the React Native app:
// install the data files (copy, checksum, swap), open SQLite and Valhalla,
// time water and routing queries, show the offline map with a route and the
// three nearest hydrants by driving time, and read how the app was opened.
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:sqlite3/sqlite3.dart';

const ch = MethodChannel('s12');
const station = [-38.17344, 144.57071]; // Drysdale fire station
final t0 = DateTime.now();

void main() => runApp(const MaterialApp(debugShowCheckedModeBanner: false, home: Home()));

class Home extends StatefulWidget {
  const Home({super.key});
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  final log = <String>[];
  final results = <String, Object?>{'framework': 'Flutter'};
  String? style;
  List<double> job = [-38.2050, 144.6060];
  List<List<double>> route = [];
  List<List<double>> top3 = [];
  MapLibreMapController? map;
  DateTime? mapStart;
  bool mapIdleSeen = false;
  String? clip;

  void note(String k, Object? v) {
    results[k] = v;
    setState(() => log.add('$k: $v'));
  }

  double ms(Stopwatch s) => s.elapsedMicroseconds / 1000.0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => note('first frame ms', DateTime.now().difference(t0).inMilliseconds));
    ch.setMethodCallHandler((c) async {
      if (c.method == 'newIntent') await useLaunch(Map<String, dynamic>.from(c.arguments as Map), 'new intent');
    });
    run();
  }

  List<double>? coordsIn(String? s) {
    if (s == null) return null;
    final m = RegExp(r'(-3[4-9]\.\d+)\s*,\s*(14[0-9]\.\d+)').firstMatch(s);
    return m == null ? null : [double.parse(m.group(1)!), double.parse(m.group(2)!)];
  }

  Future<void> useLaunch(Map<String, dynamic> l, String how) async {
    note('opened by ($how)', '${l['action']} ${l['data'] ?? ''} ${l['text'] ?? ''}'.trim());
    final c = coordsIn(l['data'] as String?) ?? coordsIn(l['text'] as String?);
    if (c != null) {
      job = c;
      note('job from link', c);
      await planJob();
    }
  }

  Future<void> run() async {
    try {
      note('device', await ch.invokeMethod('device'));
      final dir = (await getApplicationSupportDirectory()).path;
      // 1. Install the pack: copy each file, check its SHA-256 against the manifest, then swap it in.
      final manifest = jsonDecode(await rootBundle.loadString('assets/manifest.json')) as Map<String, dynamic>;
      for (final name in ['basemap.pmtiles', 'water.sqlite', 'routing.tar']) {
        final sw = Stopwatch()..start();
        final data = await rootBundle.load('assets/$name');
        final tmp = File('$dir/$name.tmp');
        await tmp.writeAsBytes(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes), flush: true);
        final dartHash = sha256.convert(await tmp.readAsBytes()).toString();
        final ok = dartHash == manifest[name]['sha256'];
        if (!ok) throw 'checksum mismatch for $name';
        await tmp.rename('$dir/$name');
        note('install $name ms (copy, check, swap)', ms(sw).round());
      }
      final swh = Stopwatch()..start();
      final nativeHash = await ch.invokeMethod('sha256', '$dir/routing.tar');
      note('native sha256 routing.tar ms', ms(swh).round());
      note('native hash matches', nativeHash == manifest['routing.tar']['sha256']);

      // 2. Water pack in SQLite (bundled SQLite from the sqlite3 package).
      var sw = Stopwatch()..start();
      final db = sqlite3.open('$dir/water.sqlite', mode: OpenMode.readOnly);
      note('sqlite open ms', ms(sw));
      note('sqlite version', db.select('select sqlite_version() v').first['v']);
      note('water points', db.select('select count(*) n from water').first['n']);
      bool rtree = true;
      try {
        db.select('select count(*) from water_rtree');
      } catch (e) {
        rtree = false;
      }
      note('R-tree available', rtree);
      final jobs = (jsonDecode(await rootBundle.loadString('assets/jobs.json')) as List).map((e) => (e as List).cast<num>().map((x) => x.toDouble()).toList()).toList();
      final times = <double>[];
      for (var i = 0; i < 200; i++) {
        final j = jobs[i % jobs.length];
        final s = Stopwatch()..start();
        nearest(db, j[0], j[1], 50, rtree);
        times.add(ms(s));
      }
      times.sort();
      note('nearest 50 water ms (median, 95th)', [times[100].toStringAsFixed(2), times[190].toStringAsFixed(2)]);

      // 3. Valhalla on the phone.
      note('valhalla open ms', await ch.invokeMethod('openValhalla', '$dir/routing.tar'));
      final rt = <double>[], mt = <double>[];
      for (final j in jobs.take(20)) {
        var s = Stopwatch()..start();
        await ch.invokeMethod('route', jsonEncode({'locations': [{'lat': station[0], 'lon': station[1]}, {'lat': j[0], 'lon': j[1]}], 'costing': 'auto', 'units': 'km'}));
        rt.add(ms(s));
        final cand = nearest(db, j[0], j[1], 50, rtree);
        s = Stopwatch()..start();
        await ch.invokeMethod('matrix', jsonEncode({'sources': [{'lat': j[0], 'lon': j[1]}], 'targets': [for (final c in cand) {'lat': c[0], 'lon': c[1]}], 'costing': 'auto'}));
        mt.add(ms(s));
      }
      rt.sort();
      mt.sort();
      note('route ms (median, max) incl. bridge', [rt[10].round(), rt.last.round()]);
      note('matrix 50 ms (median, max) incl. bridge', [mt[10].round(), mt.last.round()]);
      this.db = db;
      this.rtree = rtree;
      note('memory MB after data', ((await ch.invokeMethod('memoryMb')) as double).round());

      // 4. Launch intent (geo: link or shared text) and clipboard.
      await useLaunch(Map<String, dynamic>.from(await ch.invokeMethod('launch') as Map), 'start');
      clip = (await Clipboard.getData('text/plain'))?.text;
      note('clipboard has coordinates', coordsIn(clip) != null);
      await planJob();

      // 5. Map: style from assets, basemap from the installed file.
      final st = (await rootBundle.loadString('assets/style.json'))
          .replaceAll('PMTILES_URL', 'pmtiles://file://$dir/basemap.pmtiles')
          .replaceAll('asset://', 'asset://flutter_assets/assets/');
      mapStart = DateTime.now();
      setState(() => style = st);
    } catch (e, s) {
      note('ERROR', '$e\n$s');
    }
  }

  Database? db;
  bool rtree = true;

  List<List<double>> nearest(Database db, double lat, double lon, int n, bool rtree) {
    var r = 500.0;
    while (true) {
      final dlat = r / 110540, dlon = r / (111320 * cos(lat * pi / 180));
      final args = [((lat - dlat) * 1e6).round(), ((lat + dlat) * 1e6).round(), ((lon - dlon) * 1e6).round(), ((lon + dlon) * 1e6).round()];
      final rows = rtree
          ? db.select('select w.lat_e6, w.lon_e6 from water_rtree t join water w on w.id = t.id where t.min_lat >= ? and t.max_lat <= ? and t.min_lon >= ? and t.max_lon <= ? and w.kind = 1', args)
          : db.select('select lat_e6, lon_e6 from water where lat_e6 between ? and ? and lon_e6 between ? and ? and kind = 1', args);
      final pts = [for (final x in rows) [(x['lat_e6'] as int) / 1e6, (x['lon_e6'] as int) / 1e6]];
      if (pts.length >= n || r > 50000) {
        double d(List<double> p) => pow((p[0] - lat) * 110540, 2) + pow((p[1] - lon) * 111320 * cos(lat * pi / 180), 2) + 0.0;
        pts.sort((a, b) => d(a).compareTo(d(b)));
        return pts.take(n).toList();
      }
      r *= 2;
    }
  }

  Future<void> planJob() async {
    if (db == null) return;
    try {
      final s = Stopwatch()..start();
      final r = jsonDecode(await ch.invokeMethod('route', jsonEncode({'locations': [{'lat': station[0], 'lon': station[1]}, {'lat': job[0], 'lon': job[1]}], 'costing': 'auto', 'units': 'km'})));
      final cand = nearest(db!, job[0], job[1], 50, rtree);
      final m = jsonDecode(await ch.invokeMethod('matrix', jsonEncode({'sources': [{'lat': job[0], 'lon': job[1]}], 'targets': [for (final c in cand) {'lat': c[0], 'lon': c[1]}], 'costing': 'auto'})));
      final row = (m['sources_to_targets'][0] as List).asMap().entries.where((e) => e.value['time'] != null).toList()
        ..sort((a, b) => (a.value['time'] as num).compareTo(b.value['time'] as num));
      top3 = [for (final e in row.take(3)) cand[e.key]];
      route = decode(r['trip']['legs'][0]['shape'] as String);
      final sum = r['trip']['summary'];
      note('job plan ms (route + 50 water + matrix)', ms(s).round());
      note('route', '${sum['length']} km, ${(sum['time'] / 60).toStringAsFixed(1)} min (Valhalla, before the x1.15 factor)');
      note('nearest hydrants by driving', [for (final e in row.take(3)) '${(e.value['distance'] * 1000).round()} m'].join(', '));
      await drawJob();
    } catch (e) {
      note('job plan ERROR', e);
    }
  }

  List<List<double>> decode(String s) {
    final out = <List<double>>[];
    var i = 0, lat = 0, lon = 0;
    int next() {
      var r = 0, sh = 0, b = 0;
      do {
        b = s.codeUnitAt(i++) - 63;
        r |= (b & 0x1f) << sh;
        sh += 5;
      } while (b >= 0x20);
      return (r & 1) != 0 ? ~(r >> 1) : (r >> 1);
    }
    while (i < s.length) {
      lat += next();
      lon += next();
      out.add([lat / 1e6, lon / 1e6]);
    }
    return out;
  }

  Future<void> drawJob() async {
    final c = map;
    if (c == null || route.isEmpty) return;
    await c.clearLines();
    await c.clearCircles();
    await c.addLine(LineOptions(geometry: [for (final p in route) LatLng(p[0], p[1])], lineColor: '#ff7a1a', lineWidth: 5));
    for (final h in top3) {
      await c.addCircle(CircleOptions(geometry: LatLng(h[0], h[1]), circleRadius: 8, circleColor: '#2f80ff', circleStrokeColor: '#ffffff', circleStrokeWidth: 2));
    }
    await c.addCircle(CircleOptions(geometry: LatLng(job[0], job[1]), circleRadius: 9, circleColor: '#e5322d', circleStrokeColor: '#ffffff', circleStrokeWidth: 2));
    await c.moveCamera(CameraUpdate.newLatLngZoom(LatLng(job[0], job[1]), 15));
  }

  @override
  Widget build(BuildContext context) {
    final text = const JsonEncoder.withIndent(' ').convert(results);
    return Scaffold(
      backgroundColor: const Color(0xff111418),
      appBar: AppBar(title: const Text('Sizeup S12: Flutter'), actions: [
        IconButton(icon: const Icon(Icons.copy), tooltip: 'Copy results', onPressed: () {
          Clipboard.setData(ClipboardData(text: text));
          ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Results copied')));
        }),
      ]),
      body: Column(children: [
        if (clip != null && coordsIn(clip) != null)
          MaterialBanner(content: Text('Use the location on the clipboard?\n${clip!.substring(0, min(80, clip!.length))}'), actions: [
            TextButton(onPressed: () async {
              job = coordsIn(clip)!;
              setState(() => clip = null);
              await planJob();
            }, child: const Text('USE')),
            TextButton(onPressed: () => setState(() => clip = null), child: const Text('NO')),
          ]),
        Expanded(
          flex: 3,
          child: style == null
              ? const Center(child: CircularProgressIndicator())
              : MapLibreMap(
                  styleString: style!,
                  initialCameraPosition: CameraPosition(target: LatLng(job[0], job[1]), zoom: 13),
                  onMapCreated: (c) => map = c,
                  onStyleLoadedCallback: () {
                    note('map style loaded ms', DateTime.now().difference(mapStart!).inMilliseconds);
                    drawJob();
                  },
                  onMapIdle: () {
                    if (!mapIdleSeen) {
                      mapIdleSeen = true;
                      note('map first idle ms', DateTime.now().difference(mapStart!).inMilliseconds);
                      ch.invokeMethod('memoryMb').then((v) => note('memory MB with map', (v as double).round()));
                    }
                  },
                ),
        ),
        Expanded(
          flex: 2,
          child: ListView(padding: const EdgeInsets.all(8), children: [
            for (final l in log) Text(l, style: const TextStyle(color: Colors.white, fontSize: 12, fontFamily: 'monospace')),
          ]),
        ),
      ]),
    );
  }
}
