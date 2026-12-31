// What's new on sizeup.au, kept in step with what is released. The words are in site/whats-new.json.
//   node scripts/whats-new.mjs                  what is waiting, and whether the app has changed since the last release
//   node scripts/whats-new.mjs release          before a build goes out: the next version, in the app too, with the waiting lines
//   node scripts/whats-new.mjs release 1.0.0    the same, with the version you say
//   node scripts/whats-new.mjs release --small  the same when nothing is waiting: adds "Small fixes"
//   node scripts/whats-new.mjs check            stops if a build would go out with no entry (web/upload.sh runs it)
// "waiting" is what is merged and not out yet. Each release keeps the commit it was built from.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = join(root, 'site/whats-new.json');
/** What a member gets. Tests, tools and notes don't count. */
const APP = ['app', ':!app/test', ':!app/tools', ':!app/**/*.md', ':!app/*.md'];
const SMALL = { what: 'Small fixes', text: 'Nothing that changes how you use Sizeup.' };

/** The day in Victoria, as 2026-12-31. */
export const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Melbourne' }).format(now);

/** The next version: the last number for fixes and small changes, else the middle one. 1.0.0 only when asked for. */
export function nextVersion(now, lines) {
  const [major, minor, patch] = now.split('.').map(Number);
  return lines.every((c) => /^(Fixed\b|Small fixes$)/.test(c.what)) ? `${major}.${minor}.${patch + 1}` : `${major}.${minor + 1}.0`;
}
const isLater = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };

/** The waiting lines moved into a new release, under the next version or the one asked for. */
export function release(data, { date, commit, small = false, version }) {
  const lines = data.waiting.length ? data.waiting : small ? [SMALL] : null;
  if (!lines) throw new Error('Nothing is waiting. Add what changed to "waiting" in site/whats-new.json, or use --small.');
  const [last] = data.releases, next = version ?? nextVersion(last.version, lines);
  if (last.date > date) throw new Error(`The newest release is dated ${last.date}, after today.`);
  if (!/^\d+\.\d+\.\d+$/.test(next) || !isLater(next, last.version)) throw new Error(`${next} has to be three numbers, later than ${last.version}.`);
  return { waiting: [], releases: [{ version: next, date, commit, changes: lines }, ...data.releases] };
}

/** Where the app keeps its version, and Android's build number, which Google Play needs higher every time. */
const VERSION_FILES = {
  'app/app.json': (t, v) => t.replace(/("version": ")[^"]*/, `$1${v}`).replace(/("versionCode": )(\d+)/, (_, k, n) => `${k}${Number(n) + 1}`),
  'app/src/feedback.ts': (t, v) => t.replace(/(export const VERSION = ')[^']*/, `$1${v}`),
};
export const setVersion = (file, text, version) => VERSION_FILES[file](text, version);
/** The same file, but for its version: a release changes those itself. */
const noVersion = (t) => t.replace(/("version": "|export const VERSION = ')[^"']*/, '$1').replace(/("versionCode": )\d+/, '$1');
export const onlyVersion = (before, after) => noVersion(before) === noVersion(after);

/** Why a build can't go out yet, or null. changed: the app files that differ from the last release. */
export function blocked(data, changed, version) {
  if (data.waiting.length) return `${data.waiting.length} waiting in site/whats-new.json, not under a release yet`;
  if (changed.length) return `${changed.length} app files changed since the last release, and What's new doesn't say so`;
  if (version !== data.releases[0].version) return `the app says ${version} and What's new says ${data.releases[0].version}`;
  return null;
}

const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function changedSince(commit) {
  try { git('cat-file', '-e', `${commit}^{commit}`); } catch {
    // The public copy has its own history, so there is nothing to compare.
    if (git('rev-parse', '--is-shallow-repository') !== 'true') { console.log(`${commit} isn't in this repo, so changes since then weren't checked.`); return []; }
    throw new Error(`This copy has only recent history, without ${commit}. Run: git fetch --unshallow`);
  }
  return git('diff', '--name-only', commit, '--', ...APP).split('\n').filter(Boolean)
    .filter((f) => !(f in VERSION_FILES && onlyVersion(git('show', `${commit}:${f}`), readFileSync(join(root, f), 'utf8').trim())));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what = 'status', ...rest] = process.argv.slice(2);
  try {
    const data = JSON.parse(readFileSync(FILE, 'utf8'));
    if (what === 'release') {
      if (git('status', '--porcelain', '--', ...APP)) throw new Error('Commit the app changes first: the release keeps the commit it was built from.');
      const next = release(data, { date: today(), commit: git('rev-parse', '--short', 'HEAD'), small: rest.includes('--small'), version: rest.find((a) => !a.startsWith('--')) });
      writeFileSync(FILE, `${JSON.stringify(next, null, 2)}\n`);
      const { version, date } = next.releases[0];
      for (const f of Object.keys(VERSION_FILES)) writeFileSync(join(root, f), setVersion(f, readFileSync(join(root, f), 'utf8'), version));
      console.log(`Version ${version}, ${date}. Commit it, build and upload the app, then deploy the site.`);
    } else if (what === 'status' || what === 'check') {
      const why = blocked(data, changedSince(data.releases[0].commit), JSON.parse(readFileSync(join(root, 'app/app.json'), 'utf8')).expo.version);
      for (const c of data.waiting) console.log(`waiting: ${c.what}`);
      console.log(why ? `Not ready to go out: ${why}. Run: node scripts/whats-new.mjs release` : `What's new is up to date: ${data.releases[0].version}, ${data.releases[0].date}.`);
      if (why && what === 'check') process.exitCode = 1;
    } else throw new Error(`Unknown: ${what}. Use release or check.`);
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
