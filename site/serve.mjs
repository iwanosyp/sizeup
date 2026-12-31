// Answers a request from the built files. No logs, no storage, no cookies.
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; img-src 'self'; font-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

export function serve(files, request) {
  const url = new URL(request.url);
  if (url.hostname === 'www.sizeup.au' || (url.hostname === 'sizeup.au' && url.protocol === 'http:')) return new Response(null, { status: 301, headers: { ...HEADERS, Location: `https://sizeup.au${url.pathname}` } });
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET, HEAD' } });
  const path = url.pathname.replace(/\.html$/, '').replace(/^\/index$/, '/').replace(/(.)\/$/, '$1');
  const found = Object.hasOwn(files, path) && path !== '/404';
  const [body, type] = files[found ? path : '/404'];
  // no-transform stops Cloudflare adding its analytics script to the pages: the policy says there is none.
  // Pages for 5 minutes, so a fix shows quickly. Fonts for a month: they don't change. Pictures for a day.
  const age = path.endsWith('.ttf') ? 2592000 : path.endsWith('.webp') ? 86400 : 300;
  return new Response(request.method === 'HEAD' ? null : body, { status: found ? 200 : 404, headers: { ...HEADERS, 'Content-Type': type, 'Cache-Control': `public, no-transform, max-age=${found ? age : 60}` } });
}
