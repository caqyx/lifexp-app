/* Minimal static file server for the test suite — no framework needed for a
   handful of html/js/css files. Serves the site as scripts/build-site.js lays it
   out on Pages (PLAN.md 9.1, C3), straight from the sources:
     /v1/...  → v1/ (the fallback v1 app)
     /...     → v2/dist (the built v2: index.html, sw.js, manifest.json, assets),
                then site/ (redirects from v1's old addresses, the retired /v2/),
                then the repo root (tests/fixtures, node_modules, v2/dist/...). */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PORT = parseInt(process.env.PORT || '4173', 10);

const MIME = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.map': 'application/json', '.webmanifest': 'application/manifest+json',
};

// A deploy, as a test sees it (tests/support/deploy.js): with the cookie set, every
// sw.js comes back changed byte-wise, so the browser installs it as a new version.
// A cookie because the browser's own update check of a Service Worker script is not
// a page request Playwright can route, but it does carry the origin's cookies.
const DEPLOY_COOKIE = /(?:^|;\s*)lifexp-test-deploy=([\w-]+)/;
function simulatedDeploy(req, filePath, data) {
  const deploy = DEPLOY_COOKIE.exec(req.headers.cookie || '');
  if (!deploy || path.basename(filePath) !== 'sw.js') return data;
  return Buffer.concat([data, Buffer.from(`\n// test deploy ${deploy[1]}\n`)]);
}

// The site before the cutover, as a test of the migration sees it (tests/v2/cutover.spec.js):
// with this cookie, v1 is served at the root again, as it was until stage C3.
const OLD_SITE_COOKIE = /(?:^|;\s*)lifexp-test-site=v1-root(?:;|$)/;

/** Where a URL path lives in the repo, in the order of the site's layout. */
function resolve(urlPath, req) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '').replace(/\/$/, '/index.html');
  if (rel.startsWith('v1/')) return path.join(ROOT, rel);
  const oldSite = OLD_SITE_COOKIE.test(req.headers.cookie || '');
  const bases = oldSite ? [path.join(ROOT, 'v1'), ROOT] : [path.join(ROOT, 'v2', 'dist'), path.join(ROOT, 'site'), ROOT];
  for (const base of bases) {
    const candidate = path.join(base, rel);
    if (candidate.startsWith(base) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return path.join(ROOT, rel);
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const filePath = resolve(urlPath, req);
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(simulatedDeploy(req, filePath, data));
  });
});

server.listen(PORT, () => console.log('test static server listening on ' + PORT));
