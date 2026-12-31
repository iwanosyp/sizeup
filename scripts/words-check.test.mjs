// The words check itself: node --test scripts/words-check.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, missing, MUST, pieces, problems, sentences, sources } from './words-check.mjs';

const rules = (code, file = 'app/src/X.tsx') => problems(file, pieces(code, file)).map((p) => p.rule);

test('reads words between tags, strings and templates, and leaves code alone', () => {
  assert.deepEqual(rules('const a = <Text>Download the pack now</Text>;'), ['word: pack']);
  assert.deepEqual(rules('const a = <Text accessibilityLabel="Open the pack now" />;'), ['word: pack']);
  assert.deepEqual(rules('const a = `The pack for ${name}`;', 'app/src/x.ts'), ['word: pack']);
  assert.deepEqual(rules("import a from './pack store here'; // a pack in a comment\nconst pack = 'pack';\nconst q = 'SELECT a FROM pack WHERE b';", 'app/src/x.ts'), []);
});

test('a screen has 20 words a sentence, and a reference page 25', () => {
  const said = (n) => `const a = '${Array(n).fill('word').join(' ')}.';`;
  assert.deepEqual(rules(said(20)), []);
  assert.deepEqual(rules(said(21)), ['long']);
  assert.deepEqual(rules(said(25), 'app/src/safety.ts'), []);
  assert.deepEqual(rules(said(26), 'app/src/safety.ts'), ['long']);
});

test('a dot in a number or a web address does not end a sentence, and a tag does', () => {
  assert.deepEqual(sentences('Low bridge 3.2 m. Ask sizeup.au. Go'), ['Low bridge 3.2 m.', 'Ask sizeup.au.', 'Go']);
  assert.deepEqual(sentences('<li>One <b>thing</b> more</li><li>Two</li>'), ['One thing more', 'Two']);
});

test('catches punctuation, raw errors, contractions, spelling and dropped wording', () => {
  assert.deepEqual(rules("const a = 'Wind \u2014 now';"), ['dash']);
  assert.deepEqual(rules("const a = 'All done!';"), ['shout']);
  assert.deepEqual(rules("const a = 'Opening Sizeup\u2026';"), ['dots']);
  assert.deepEqual(rules("const a = 'All good \u{1F525}';"), ['emoji']);
  assert.deepEqual(rules('const a = `No water data: ${String(e)}`;'), ['error']);
  assert.deepEqual(rules("const a = 'It could not open.';"), ['contraction']);
  assert.deepEqual(rules("const a = 'The map center';"), ['word: center']);
  assert.deepEqual(rules("const a = 'Unofficial and free';"), ['word: unofficial']);
  assert.deepEqual(rules("const a = 'Vicmap, \u00a9 State of Victoria (CC BY 4.0)';"), []);
});

test('a known one passes, a changed one is new, and a fixed one has to come off the list', () => {
  const at = (text) => problems('app/src/x.ts', [{ line: 1, text, raw: false }]);
  const known = ['app/src/x.ts | word: pack | Get the pack.'];
  assert.deepEqual([compare(at('Get the pack.'), known).fresh.length, compare(at('Get the pack.'), known).fixed.length], [0, 0]);
  assert.deepEqual([compare(at('Get this pack.'), known).fresh.length, compare(at('Get this pack.'), known).fixed.length], [1, 1]);
  assert.equal(compare(at('Get the map.'), known).fixed.length, 1);
});

test('wording that has to stay is missed when it goes', () => {
  const files = sources();
  assert.deepEqual(missing(files), []);
  assert.equal(missing(files.filter(([f]) => f !== 'app/src/safety.ts')).length, MUST.filter(([f]) => f === 'app/src/safety.ts').length);
});

test('every place with words is read: a file that stops giving any is a broken check', () => {
  const n = new Map(sources().map(([f, l]) => [f, l.length]));
  for (const f of ['app/App.tsx', 'app/src/safety.ts', 'app/src/JobScreen.tsx', 'app/src/nav/route.ts', 'site/pages.mjs', 'site/build.mjs', 'docs/store-listing.md', 'app/app.json']) assert.ok(n.get(f) > 0, f);
});
