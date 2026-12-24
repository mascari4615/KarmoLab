/**
 * 굽기. 번들러 없이 src/ 를 dist/ 로 옮긴다 (브라우저가 모듈을 그대로 읽는다).
 * 배포는 .github/workflows/deploy-newyear.yml 이 dist/ 를 Cloudflare Pages 에 올림
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'src'), out, { recursive: true });
const count = fs.readdirSync(out, { recursive: true }).length;
console.log(`dist/ 에 ${count}개`);
