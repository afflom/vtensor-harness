import graph from './prism/harness-model.json' with { type:'json' };
import { buildSync } from 'esbuild';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);

// Serve the same telemetry module as Pages to the unbundled browser benchmark.
const browserTelemetry = buildSync({
  entryPoints: [path.join(__dirname, 'src/telemetry.mjs')],
  platform: 'browser', format: 'esm', bundle: true, minify: true, write: false,
}).outputFiles[0].contents;

const MIME = {
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.uorc': 'application/octet-stream',
};

const server = http.createServer((req, res) => {
  // Required for SharedArrayBuffer and high-resolution timers in browser workers
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

  const urlPath = new URL(req.url, `http://127.0.0.1:${server.address().port}`).pathname;
  if (urlPath === '/src/telemetry.mjs') {
    res.writeHead(200, { 'Content-Type': MIME['.mjs'] });
    res.end(browserTelemetry);
    return;
  }
  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(__dirname, relPath);

  // Keep local model packs and runtime files outside the benchmark web surface.
  const relative = path.relative(__dirname, fullPath);
  const isAsset = ['index.html','config.json','build.json','service-worker.js','manifest.webmanifest','prism/qwen.json'].includes(relative)
    || /^(favicon[-a-z]*\.(ico|svg)|[a-zA-Z0-9-]+\.png)$/.test(relative)
    || /^(_app|recommended-mcp|web|src|schemas|node_modules|dist\/packed-sample)\//.test(relative)
    || relative === 'prism/harness-model.json' || relative === 'prism/emission.json' || relative === 'prism/flow.json' || relative === 'prism/substrate.json'
    || relative === 'dist/sweep-receipt.json' || relative === 'dist/harness.wasm';
  if (!isAsset || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const stat = fs.statSync(fullPath);
  const ext = path.extname(fullPath);
  const contentType = MIME[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
    });
    fs.createReadStream(fullPath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Content-Length': stat.size,
  });
  fs.createReadStream(fullPath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`${graph.title} dev server listening on http://127.0.0.1:${server.address().port} (COOP/COEP + Range enabled)`);
});
