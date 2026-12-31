// District 7's published maps for the browser checks (tools/test-maps.sh): the app carries no
// district (D119), so a check downloads one through setup, as a member does, from a stand-in for
// maps.sizeup.au that answers from test-maps/.
import fs from 'node:fs';
import path from 'node:path';

export const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), '../test-maps');
export const HAVE = fs.existsSync(path.join(DIR, 'd07-manifest.json'));
export const NEED = 'not run: no District 7 maps here (bash tools/test-maps.sh, from app/)';
/** One of the pack's files, such as routing.tar. */
export const mapFile = (name) => path.join(DIR, JSON.parse(fs.readFileSync(path.join(DIR, 'd07-manifest.json'), 'utf8')).files[name].path);

/** Answers for the map server on this browser context. Call after any route that blocks everything else. */
export const serveMaps = (c) => c.route('https://maps.sizeup.au/**', (r) => {
  const p = path.join(DIR, path.basename(new URL(r.request().url()).pathname));
  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' };
  return fs.existsSync(p) && fs.statSync(p).isFile() ? r.fulfill({ path: p, headers, contentType: p.endsWith('.json') ? 'application/json' : 'application/octet-stream' }) : r.fulfill({ status: 404, headers, body: '' });
});

/** On setup's maps step: picks District 7, downloads it, and waits on the address screen until it is there. */
export async function getDistrict7(q, timeout = 60000) {
  await q.getByTestId('way-pick').click();
  await q.getByText('Choose from a list').click();
  await q.getByRole('checkbox', { name: 'District 7', exact: true }).click();
  await q.getByTestId('setup-download').click({ timeout });
  await q.getByText('Download now', { exact: true }).or(q.getByText(/^(Use mobile data|Yes)/)).first().click({ timeout: 10000 });
  await q.getByTestId('no-maps').waitFor({ timeout }); // the address screen, still without one
  await q.getByTestId('no-maps').waitFor({ state: 'detached', timeout });
}
