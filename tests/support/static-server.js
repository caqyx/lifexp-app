/* Minimal static file server for the test suite — no framework needed for a
   handful of html/js/css files. Serves the site as scripts/build-site.js lays it
   out on Pages (PLAN.md 9.1, C3), straight from the sources:
     /...     → v2/dist (the built v2: index.html, sw.js, manifest.json, assets,
                copies of the shell at old addresses),
                then site/ (the retiring workers of /v1/ and /v2/),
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

// The site when v1 was still there, as a test of its retirement sees it
// (tests/v2/cutover.spec.js): "root" = v1 at the site root (before stage C3), "folder" =
// v1 under /v1/ (until rel-4). v1 is played by tests/fixtures/old-v1.
const OLD_SITE_COOKIE = /(?:^|;\s*)lifexp-test-site=(root|folder)(?:;|$)/;
const OLD_V1 = path.join(ROOT, 'tests', 'fixtures', 'old-v1');

/** Where a URL path lives in the repo, in the order of the site's layout. */
function resolve(urlPath, req) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '').replace(/\/$/, '/index.html');
  const oldSite = OLD_SITE_COOKIE.exec(req.headers.cookie || '')?.[1];
  if (oldSite === 'folder' && rel.startsWith('v1/')) return path.join(OLD_V1, rel.slice(3));
  const bases = oldSite === 'root' ? [OLD_V1, ROOT] : [path.join(ROOT, 'v2', 'dist'), path.join(ROOT, 'site'), ROOT];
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
