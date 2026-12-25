// 런처 화면을 브라우저에서 보기. 실제 ui/ 를 그대로 주고 가짜 백엔드 (fake.js) 만 끼움. CSP 도 앱과 같음.
// 사용: node scripts/ui/serve.mjs [포트]. 주소 뒤에 붙이는 것은 fake.js 머리말
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '../..');
const UI = path.join(APP, 'ui');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };
const { csp } = JSON.parse(fs.readFileSync(path.join(APP, 'src-tauri/tauri.conf.json'), 'utf8')).app.security;

/** 이 PC 에서만 열리는 서버. 포트 0 이면 빈 포트 */
export function serve(port = 0) {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = name === '/' ? path.join(UI, 'index.html') : name === '/fake.js' ? path.join(HERE, 'fake.js') : name === '/manifest.json' ? path.join(APP, 'manifest.json') : path.join(UI, name);
    if (!file.startsWith(APP + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    let body = fs.readFileSync(file);
    /* 앱의 창은 투명. 브라우저에서는 바탕화면 대신 회청색 */
    if (name === '/') body = String(body).replace('<head>', '<head><script src="/fake.js"></script><style>html { background: #2b3342; }</style>');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store', ...(name === '/' ? { 'content-security-policy': csp } : {}) });
    res.end(body);
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => done(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await serve(Number(process.argv[2] || 8931));
  console.log('http://127.0.0.1:' + server.address().port + '/');
}
