// Local static server for development and tests:  node tools/serve.js [port]
// Serves the repository root (the site is fully static; GitHub Pages serves the same files).
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), PORT = +process.argv[2] || 8765;
const TYPES = { '.mp4': 'video/mp4', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8' };
http.createServer((req, res) => {
  let f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (e, st) => {
    if (!e && st.isDirectory()) f = path.join(f, 'index.html');
    fs.readFile(f, (e2, buf) => {
      if (e2) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('404'); }
      const type = TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream';
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');      // byte ranges, so a video can be played and seeked
      if (m && (m[1] || m[2])) {
        const a = m[1] ? +m[1] : buf.length - +m[2], b = m[1] && m[2] ? Math.min(+m[2], buf.length - 1) : buf.length - 1;
        res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${a}-${b}/${buf.length}`, 'accept-ranges': 'bytes', 'content-length': b - a + 1, 'cache-control': 'no-store' });
        return res.end(buf.subarray(a, b + 1));
      }
      res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-store' });
      res.end(buf);
    });
  });
}).listen(PORT, '127.0.0.1', () => console.log(`JAZ Grand Marsa: http://127.0.0.1:${PORT}/`));
