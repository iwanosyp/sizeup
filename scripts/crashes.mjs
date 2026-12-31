// Lists the crash reports kept by worker/reports/ (B17, `docs/crash-alerts.md` (not in the public copy)), newest first.
// node scripts/crashes.mjs [VERSION]. Needs CLOUDFLARE_API_TOKEN. In a cloud session:
// NODE_USE_ENV_PROXY=1 CLOUDFLARE_API_TOKEN=placeholder node scripts/crashes.mjs
const [version = ''] = process.argv.slice(2);
const { readFileSync } = await import('node:fs');
const account = readFileSync(new URL('../worker/wrangler.jsonc', import.meta.url), 'utf8').match(/"account_id": *"([0-9a-f]{32})"/)?.[1];
if (!account) { console.error('No Cloudflare account id in worker/wrangler.jsonc'); process.exit(1); }
const API = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/sizeup-reports/objects`;
const get = async (u) => {
  const r = await fetch(u, { headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? 'placeholder'}` } });
  if (!r.ok) { console.error(`Cloudflare answered ${r.status}`); process.exit(1); }
  return r.json();
};
const keys = [];
for (let cursor = ''; ;) {
  const page = await get(`${API}?per_page=1000&prefix=${encodeURIComponent(`kinds/${version}`)}${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
  keys.push(...page.result.map((o) => o.key));
  cursor = page.result_info?.cursor ?? '';
  if (!cursor || !page.result_info?.is_truncated) break;
}
const kinds = await Promise.all(keys.map((k) => get(`${API}/${k.split('/').map(encodeURIComponent).join('/')}`)));
if (!kinds.length) console.log('No crash reports.');
for (const k of kinds.sort((a, b) => b.last.localeCompare(a.last)))
  console.log(`${k.app} ${k.build}: ${k.name}, about ${k.count} (${k.first}:00 to ${k.last}:00 UTC)${k.told ? '' : ', no alert sent yet'}\n  ${k.on.join(', ')}\n${k.frames.slice(0, 10).map((f) => `    ${f}`).join('\n')}\n`);
