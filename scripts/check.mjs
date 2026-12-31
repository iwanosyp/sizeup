// Every check, in one command: node scripts/check.mjs
// Runs the parts side by side, then lists each one. Exits 1 if any failed.
// Needs `npm ci` in app/ and worker/ first. Uses made-up data only, no live service.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const parts = [
  ['app types', 'app', 'typecheck'],
  ['app logic tests', 'app', 'test'],
  ['app screen tests', 'app', 'test:ui'],
  ['browser routing', 'app', 'test:routing-web'],
  ['browser build', 'app', 'test:web'],
  ['worker types', 'worker', 'typecheck'],
  ['worker tests', 'worker', 'test'],
  ['site tests', 'site', 'test'],
  ['words', 'app', 'test:words'],
];

const run = ([name, folder, script]) =>
  new Promise((done) => {
    const started = Date.now();
    let output = '';
    const child = spawn(`npm run --silent ${script}`, { cwd: join(root, folder), shell: true });
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    // Exit 3: could not run here (no browser, say). Shown as not run, never as a pass.
    const finish = (ok, skipped = false) => done({ name, ok, skipped, output, seconds: ((Date.now() - started) / 1000).toFixed(1) });
    child.on('error', (error) => { output += error; finish(false); });
    child.on('close', (code) => finish(code === 0 || code === 3, code === 3));
  });

const results = await Promise.all(parts.map(run));
for (const r of results.filter((r) => !r.ok)) console.log(`\n--- ${r.name} ---\n${r.output}`);
for (const r of results) console.log(`${r.skipped ? 'NOT RUN' : r.ok ? 'pass' : 'FAIL'}  ${r.name} (${r.seconds} s)${r.skipped ? `: ${r.output.trim()}` : ''}`);
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
