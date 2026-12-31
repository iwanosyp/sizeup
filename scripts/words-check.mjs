// Checks the words on screen, on the website and in the store listing against docs/words.md.
//   node scripts/words-check.mjs          list what breaks a rule and isn't already on the known list
//   node scripts/words-check.mjs --all    list everything, the known ones too
//   node scripts/words-check.mjs --tidy   take fixed ones off the known list (it never adds any)
// The known list, scripts/words-known.json, holds what was there when the rules came in. It should only
// get shorter: new words follow the rules, and a sentence on the list has to follow them once it is edited.
// Needs `npm ci` in app/ first, for its TypeScript.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const KNOWN = join(root, 'scripts/words-known.json');
const ts = createRequire(join(root, 'app/package.json'))('typescript');

/** Long reference pages, read sitting down: 25 words a sentence. Everything else is a screen: 20. */
const REFERENCE = /^(app\/src\/(about|sources|policy|safety)\.ts|site\/|docs\/store-listing)/;
export const LIMIT = { screen: 20, reference: 25 };

/** Words with a plainer one, or one we have settled on. The reasons are in docs/words.md. */
export const SWAPS = [
  [/\bpack host\b/i, 'the map server, or say what to do: "Check your signal"'],
  [/\b(?:pack|packs)\b(?! host)/i, 'map, or offline map'],
  [/\bchecksum\b/i, 'say the download was damaged'],
  [/\bHTTP\b/, 'say what failed and what to try'],
  [/\brouting file\b/i, 'directions file, or directions for all of Victoria'],
  [/\bfeed\b/i, 'name the source: VicEmergency, CFA'],
  [/\blocality\b/i, 'suburb, or suburb or town'],
  [/\bpage text\b/i, 'pager message'],
  [/\bpage details\b/i, 'details from a pager message'],
  [/\bby way of\b/i, 'from'],
  [/\bvia\b/i, 'from, or through'],
  [/(?<!could |couldn't )\b(?:not read|last read)\b/i, 'loaded'],
  [/\b(?:keeps?|kept) off\b/i, 'avoid (W25)'],
  [/\bfetched\b/i, 'loaded (W24)'],
  [/, read (?:\u0001|\d)/, 'loaded (W24)'],
  [/\bnudge\b|\bplace the job\b/i, 'move the pin, place the pin (W28)'],
  [/\bwind box\b/i, 'wind dot (D75)'],
  [/\bTopo\b/, 'Contours and tracks (W26)'],
  [/\b(?:utilise|prior to|in order to|commence|obtain|regarding|additional)\b/i, 'use, before, to, start, get, about, more'],
  [/\b(?:oops|sorry|successfully)\b/i, 'say what happened'],
  [/\b(?:unofficial|not a warning service)\b/i, '"For warnings, check VicEmergency." (D68)'],
  [/\b(?:color|colors|center|centers|meters|kilometers|gray|license[sd]?|organize[sd]?|canceled|favorite)\b/i, 'Australian spelling'],
];

/** Words that have to stay however the copy is rewritten. A rewrite that loses one fails. */
export const MUST = [
  ['app/src/safety.ts', /For warnings, check VicEmergency\./, 'where to go for warnings (D68)'],
  ['app/src/safety.ts', /late or missing/, 'warnings can be late or missing'],
  ['app/src/safety.ts', /Check before you rely on it/, 'check before you rely on it'],
  ['app/src/safety.ts', /turn bans/, 'what directions do not know'],
  ['app/src/policy.ts', /rounded to about 10 km/, 'what the weather service is sent (G5)'],
  ['app/src/sources.ts', /OpenStreetMap contributors.*ODbL/, 'the OpenStreetMap credit'],
  ['app/src/sources.ts', /Vicmap Address.*© State of Victoria.*CC BY 4\.0/, 'the Vicmap credit'],
  ['app/src/sources.ts', /Vicmap Features of Interest, © State of Victoria.*CC BY 4\.0/, 'the places credit'],
  ['app/src/sources.ts', /© Commonwealth of Australia \(Geoscience Australia\) \(CC BY 4\.0\)/, 'the power lines credit'],
  ['app/src/sources.ts', /Open-Meteo\.com \(CC BY 4\.0\)/, 'the weather credit'],
  ['app/src/sources.ts', /Department of Transport and Planning.*CC BY 4\.0/, 'the closures credit'],
  ['app/src/sources.ts', /DEA Hotspots, Geoscience Australia \(CC BY 4\.0\)/, 'the hotspots credit'],
  ['app/src/sources.ts', /VicEmergency warnings, © State of Victoria, Australia \(CC BY 3\.0 AU\)/, 'the VicEmergency credit (D69)'],
  ['app/src/sources.ts', /© Country Fire Authority, CC BY 4\.0/, 'the CFA credit (D34)'],
  ['app/src/WarningParts.tsx', /© State of Victoria, Australia \(CC BY 3\.0 AU\), under EMV's Emergency data notice/, 'the credit beside a warning (D69)'],
  ['app/src/Water.tsx', /Unverified: .*never checked/, 'tanks and dams were never checked (D8)'],
  ['app/src/Water.tsx', /working before you rely on it/, 'check a hydrant works'],
  ['app/src/JobPage.tsx', /not to use hotspots for safety-of-life decisions/, "Geoscience Australia's limit on hotspots"],
  ['app/src/glance.ts', /Council closures may be missing/, 'council closures may be missing (D81)'],
  ['app/src/warnings.ts', /There may be some Sizeup isn't showing/, "warnings that can't be read are not none"],
  ['docs/store-listing.md', /not from CFA or EMV/, 'who it is not from (G3)'],
  ['docs/store-listing.md', /does not represent any government/, 'what Google Play asks for (G3)'],
  ['site/build.mjs', /not from CFA or EMV/, 'who it is not from, on every web page (G3)'],
];

const HOLE = '\u0001';
/** Text meant for a person, not SQL, a picture, a style or a key. */
export const isCopy = (t) => /[A-Za-z]{2,}[^A-Za-z]+[A-Za-z]{2,}/.test(t) && /\s/.test(t.trim())
  && !/=>|\bfunction\b/.test(t) && !/^\s*(SELECT|PRAGMA|INSERT|CREATE|UPDATE|DELETE|AND|M-?\d|<svg|<path|<rect|<circle|<text)\b/.test(t) && !/\b(FROM|BETWEEN) [a-z0-9]/.test(t);

/** Every piece of text in a source file: strings, templates and words between tags, with a hole for each value. */
export function pieces(code, name = 'x.tsx') {
  const sf = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, /x$/.test(name) ? ts.ScriptKind.TSX : /js$/.test(name) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const out = [];
  const add = (n, text, raw = false) => out.push({ line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, text, raw });
  const visit = (n) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isLiteralTypeNode(n)) return;
    if (ts.isJsxText(n)) add(n, n.text);
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n, n.text);
    else if (ts.isTemplateExpression(n)) {
      add(n, n.head.text + n.templateSpans.map((s) => HOLE + s.literal.text).join(''), n.templateSpans.some((s) => /^String\((e|err|error)\)$/.test(s.expression.getText())));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out.filter((p) => isCopy(p.text));
}

const plain = (t) => t
  .replace(/<\/(p|li|h[1-6]|dt|dd|td|th|title|div|section)>/g, '\n').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
/** The sentences in a piece of text. A dot inside 000. or 3.2 or sizeup.au doesn't end one. */
export const sentences = (t) => plain(t).split(/(?<=[.!?]["')]?)\s+|\n\s*/).map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => /[A-Za-z]/.test(s));
export const wordCount = (s) => s.split(/\s+/).filter((w) => /[A-Za-z0-9\u0001]/.test(w)).length;

/** What breaks a rule in one file's pieces: { file, line, rule, text, say }. */
export function problems(file, list) {
  const out = [], max = REFERENCE.test(file) ? LIMIT.reference : LIMIT.screen;
  for (const p of list) for (const s of sentences(p.text)) {
    const text = s.replaceAll(HOLE, '{}'), hit = (rule, say) => out.push({ file, line: p.line, rule, text, say });
    const n = wordCount(s);
    if (n > max) hit('long', `${n} words, ${max} at most here`);
    if (/[\u2013\u2014]/.test(s)) hit('dash', 'use a full stop, comma or colon');
    if (/!(?!=)/.test(s)) hit('shout', 'no exclamation marks');
    if (/\u2026/.test(s)) hit('dots', 'three full stops, as everywhere else');
    if (/\p{Emoji_Presentation}/u.test(s)) hit('emoji', 'no emoji');
    if (p.raw && /\u0001$/.test(s)) hit('error', 'a raw error message: say what failed and what to try');
    if (/^app\//.test(file) && /\b(could|did|does|do|can) not\b|\bcannot\b/i.test(s)) hit('contraction', "couldn't, didn't, doesn't, don't, can't");
    for (const [re, say] of SWAPS) { const m = s.match(re); if (m) hit(`word: ${m[0].toLowerCase()}`, say); }
  }
  return out;
}

/** The files with words in them, as [file, pieces]. */
export function sources() {
  const read = (f) => readFileSync(join(root, f), 'utf8');
  const code = [
    ...readdirSync(join(root, 'app/src'), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).sort().map((f) => `app/src/${f.replaceAll('\\', '/')}`),
    'app/App.tsx', 'app/web/App.tsx', 'site/pages.mjs', 'site/build.mjs', 'site/static/demo.js',
  ].map((f) => [f, pieces(read(f), f)]);
  const listing = [...read('docs/store-listing.md').matchAll(/```text\n([\s\S]*?)\n```/g)].map((m) => ({ line: 0, text: m[1], raw: false }));
  const permission = [...read('app/app.json').matchAll(/"locationWhenInUsePermission": "([^"]*)"/g)].map((m) => ({ line: 0, text: m[1], raw: false }));
  const { waiting, releases } = JSON.parse(read('site/whats-new.json'));
  const news = [...waiting, ...releases.flatMap((r) => r.changes)].map((c) => ({ line: 0, text: `${c.what}. ${c.text}`, raw: false }));
  return [...code, ['site/whats-new.json', news], ['docs/store-listing.md', listing], ['app/app.json', permission]];
}

const key = (p) => `${p.file} | ${p.rule} | ${p.text}`;
/** Split into what is new, what is known, and what is on the known list but gone. */
export function compare(found, known) {
  const have = new Set(found.map(key)), list = new Set(known);
  return { fresh: found.filter((p) => !list.has(key(p))), old: found.filter((p) => list.has(key(p))), fixed: known.filter((k) => !have.has(k)) };
}
export const missing = (files, must = MUST) => {
  const text = new Map(files.map(([f, l]) => [f, l.map((p) => p.text.replaceAll(HOLE, '{}').replace(/\s+/g, ' ')).join('\n')]));
  return must.filter(([f, re]) => !re.test(text.get(f) ?? ''));
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = sources(), found = files.flatMap(([f, l]) => problems(f, l));
  let known = existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, 'utf8')) : [];
  let { fresh, old, fixed } = compare(found, known);
  if (process.argv.includes('--tidy') && fixed.length) {
    const gone = new Set(fixed);
    known = known.filter((k) => !gone.has(k));
    writeFileSync(KNOWN, `${JSON.stringify(known, null, 1)}\n`);
    console.log(`${fixed.length} fixed, taken off the known list.`);
    fixed = [];
  }
  const show = (p) => console.log(`${p.file}${p.line ? `:${p.line}` : ''}  ${p.rule} (${p.say})\n    ${p.text}`);
  if (process.argv.includes('--all')) old.forEach(show);
  fresh.forEach(show);
  const lost = missing(files);
  for (const [f, , what] of lost) console.log(`${f}  no longer says: ${what}. It has to stay (docs/words.md)`);
  for (const k of fixed) console.log(`Fixed, still on the known list: ${k}`);
  if (fixed.length) console.log('Run: node scripts/words-check.mjs --tidy');
  console.log(`${fresh.length} new, ${lost.length} missing, ${old.length} known, ${fixed.length} to tidy. The rules: docs/words.md`);
  process.exitCode = fresh.length || lost.length || fixed.length ? 1 : 0;
}
