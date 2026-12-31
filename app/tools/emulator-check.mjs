// Opens an Android build on an emulator and walks its maps, before it reaches anyone's phone (X29,
// `docs/crash-alerts.md` (not in the public copy) layer 1). Fails if Sizeup closes, or a screen never comes.
//
//   node tools/emulator-check.mjs path/to/app-release.apk [folder for pictures]
//
// Needs `adb`, on the path or in $ANDROID_HOME, and one emulator already up (app/README.md, Emulator check).
// The job is made up. It takes Sizeup off the emulator first, so it refuses to run on a real phone.
// A pass says the app opens and draws. It says nothing about GPS, speech, speed or how it looks in a truck.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [apk, out] = process.argv.slice(2), APP = 'au.sizeup.app';
if (!apk || !fs.existsSync(apk)) { console.error('Which APK? node tools/emulator-check.mjs path/to/app-release.apk'); process.exit(2); }
const inSdk = path.join(process.env.ANDROID_HOME ?? '', 'platform-tools/adb'), ADB = fs.existsSync(inSdk) ? inSdk : 'adb';
const adb = (...a) => execFileSync(ADB, ['-e', ...a], { encoding: 'utf8', timeout: 600_000, maxBuffer: 1 << 28 });
const sh = (cmd) => adb('shell', cmd);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!/^emulator-/.test(adb('get-serialno').trim())) { console.error('Not an emulator, so nothing was done.'); process.exit(2); }
if (out) fs.mkdirSync(out, { recursive: true });

/** What is on the screen: each thing's words, its test id and where to tap it. */
let dumpSaid = '';
function screen() {
  const r = spawnSync(ADB, ['-e', 'exec-out', 'uiautomator dump /data/local/tmp/ui.xml 2>&1; cat /data/local/tmp/ui.xml; rm -f /data/local/tmp/ui.xml'], { encoding: 'utf8', timeout: 120_000 });
  dumpSaid = (r.stdout ?? '').split('<?xml')[0].trim();
  return [...(r.stdout ?? '').matchAll(/<node [^>]*>/g)].map(([n]) => {
    const get = (k) => (new RegExp(` ${k}="([^"]*)"`).exec(n)?.[1] ?? '').replace(/&#10;/g, ' ').replace(/&amp;/g, '&').replace(/&apos;/g, "'");
    const [x1, y1, x2, y2] = (get('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
    return { words: get('text') || get('content-desc'), id: get('resource-id'), x: (x1 + x2) >> 1, y: (y1 + y2) >> 1, seen: x2 > x1 && y2 > y1 };
  }).filter((n) => n.seen);
}
/** Words, a pattern, or a test id written as #id. */
const is = (want) => (n) => (want instanceof RegExp ? want.test(n.words) : want.startsWith('#') ? n.id === want.slice(1) : n.words === want);
let pid = null, step = 'opening Sizeup';
function alive() {
  const now = spawnSync(ADB, ['-e', 'shell', `pidof ${APP}`], { encoding: 'utf8' }).stdout.trim();
  if (now && !pid) pid = now;
  if (pid && now !== pid) throw new Error('Sizeup closed');
}
async function find(want, ms = 180_000) {
  const end = Date.now() + ms;
  do {
    alive();
    const all = screen(), wait = all.find(is('Wait')); // Android's own "isn't responding" on a slow emulator
    if (wait) { sh(`input tap ${wait.x} ${wait.y}`); continue; }
    const got = all.find(is(want)); if (got) return got;
    await sleep(1500);
  } while (Date.now() < end);
  throw new Error(`never showed ${want}. On the screen: ${screen().map((n) => n.words).filter(Boolean).slice(0, 25).join(' | ')}`);
}
const tap = async (want, ms) => { const n = await find(want, ms); sh(`input tap ${n.x} ${n.y}`); };
/** Scrolls a long page down to it first, as a person would. Never on a map, which would move. */
async function tapDown(want) {
  for (let i = 0; i < 8; i++) {
    try { return await tap(want, i ? 4000 : 30_000); } catch (e) { if (e.message === 'Sizeup closed') throw e; }
    sh('input swipe 500 1500 500 700 400'); await sleep(1500);
  }
  await tap(want, 30_000);
}
const picture = (name) => { if (out) fs.writeFileSync(path.join(out, `${name}.png`), execFileSync(ADB, ['-e', 'exec-out', 'screencap -p'], { maxBuffer: 1 << 28 })); };
/** Long enough to draw: a map that stops the app does it as it opens. */
const hold = async (name, s = 20) => { for (let i = 0; i < s; i += 4) { await sleep(4000); alive(); } picture(name); };
const part = async (name, f) => { step = name; const t = Date.now(); await f(); alive(); console.log(`ok  ${name} (${Math.round((Date.now() - t) / 1000)} s)`); };

/** What a person needs to see why, in the log: the job is made up, so nothing here is private. */
function why() {
  console.log(`Android's screen reader said: ${dumpSaid}`);
  // What each part of the app is waiting on. Only a test phone lets anyone ask.
  spawnSync(ADB, ['-e', 'root'], { timeout: 30_000 }); spawnSync(ADB, ['-e', 'wait-for-device'], { timeout: 60_000 });
  const p = sh('pidof au.sizeup.app || true').trim().split(' ')[0];
  if (p) {
    console.log(sh(`top -H -b -n 1 -m 12 -p ${p} || true`));
    const stacks = sh(`debuggerd -b ${p} 2>&1 || true`).split(/\n(?=")/);
    console.log(stacks.filter((t) => /valhalla|sizeup|DefaultDispatch|expo|mqt|location/i.test(t.split('\n')[0]) || /valhalla/i.test(t)).map((t) => t.split('\n').slice(0, 22).join('\n')).join('\n').slice(0, 30_000));
  }
  console.log(sh('dumpsys location | grep -A6 -i "gps provider" | head -30 || true'));
  sh('cmd location set-location-enabled false'); screen();
  console.log(`With the phone's location off: ${dumpSaid}. ${screen().map((n) => n.words).filter(Boolean).slice(0, 40).join(' | ')}`);
  console.log(adb('logcat', '-d', '-b', 'main').split('\n').filter((l) => /ReactNativeJS|valhalla|sizeup/i.test(l)).slice(-40).join('\n'));
  const png = execFileSync(ADB, ['-e', 'exec-out', 'screencap -p'], { maxBuffer: 1 << 28 }).toString('base64');
  for (let i = 0; i < png.length; i += 4000) console.log(`PICTURE ${png.slice(i, i + 4000)}`);
}

let failed = null;
try {
  spawnSync(ADB, ['-e', 'uninstall', APP]);
  adb('install', '-g', path.resolve(apk));
  adb('logcat', '-c');
  sh('settings put global hide_error_dialogs 1'); // Android's own programs are slow on an emulator; a crash still shows in its log
  // Moving windows keep Android's screen reader waiting.
  for (const k of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${k} 0`);
  sh('svc power stayon true'); // the download outlasts the screen's own time
  console.log(`screen: ${sh('wm size').trim()}`);
  adb('emu', 'geo', 'fix', '144.3700', '-38.2000');
  await part('first launch and setup', async () => {
    sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
    await tapDown('I understand');
    await tapDown('Next'); await tapDown('#setup-later');
    // The app carries no district (D119), so it gets one as a member does: about 70 MB, and 210 MB of directions.
    await tapDown('#way-pick'); await tapDown('Choose from a list');
    await tapDown('District 7'); await tap(/^Download, /); // it says so once the size is worked out
    if (await find(/^(Use mobile data|Where's the job\?)$/).then((n) => n.words === 'Use mobile data')) await tap('Use mobile data');
    await find("Where's the job?"); picture('1-address');
  });
  await part('District 7 downloads', async () => {
    await find(/ready offline\.$/, 900_000); // said on the address screen once the district and the directions are in
    picture('1b-downloaded');
  });
  await part('a job, its map and directions', async () => {
    sh(`am start -a android.intent.action.VIEW -d 'geo:0,0?q=-38.190000,144.380000' ${APP} >/dev/null`);
    await find(/^(Stop|Stop directions|Go|Directions|Finish job)$/); await hold('2-job');
    // Stop shows while the way is still being found: it only counts once Sizeup has asked the phone where it is.
    if (!/ProviderRequest\[@/.test(sh('dumpsys location | grep -A2 "gps provider:" | head -4'))) throw new Error('never asked the phone where it is');
  });
  await part('the Job page', async () => { await tap('Job'); await hold('3-job-page', 12); });
  await part('the deployment map', async () => {
    adb('shell', 'am', 'force-stop', APP); pid = null;
    sh(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
    await tap('#address-menu'); await tap('Start a deployment'); await hold('4-deployment');
  });
} catch (e) {
  failed = e;
  try { picture('failed'); why(); } catch { /* the emulator itself may be gone */ }
}
const log = adb('logcat', '-d', '-b', 'main,crash,system');
const crash = log.split('\n').findIndex((l) => /Process: au\.sizeup\.app|Fatal signal .*\(au\.sizeup|ANR in au\.sizeup/.test(l));
if (out) fs.writeFileSync(path.join(out, 'logcat.txt'), log);
if (failed || crash >= 0) {
  console.error(`FAILED at ${step}: ${failed?.message ?? 'Android recorded a crash'}`);
  if (crash >= 0) console.error(log.split('\n').slice(Math.max(0, crash - 1), crash + 25).join('\n'));
  process.exit(1);
}
console.log('Passed: Sizeup opened, drew its maps and stayed open.');
