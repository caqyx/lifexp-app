/* Minimal static file server for the test suite — no framework needed for a
   handful of html/js/css files. Serves the repo root so tests can load the
   real app.html/games.js/sw.js and the checked-in tests/fixtures/*.html. */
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

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(simulatedDeploy(req, filePath, data));
  });
});

server.listen(PORT, () => console.log('test static server listening on ' + PORT));
