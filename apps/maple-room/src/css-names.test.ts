/** 화면마다 접두가 다른 클래스가 두 CSS 파일에서 따로 정해지지 않게. 명장면의 s-hero 가 스팀 홈을 500px 로 자른 적이 있음 (2026-12-24) */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'css');
/** 일부러 다른 파일에서 덧칠하는 것. 새로 겹치면 여기 넣지 말고 이름을 바꿀 것 */
const SHARED = new Set(['room-head', 'room-foot', 'ob-games', 'ob-av', 'c-who', 'h-sec']);

it('접두 있는 클래스는 한 파일에서만 정함', () => {
  const own = new Map<string, Set<string>>();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.css'))) {
    const css = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, sel] of css.matchAll(/([^{}]+)\{/g)) for (const part of sel!.replace(/\([^()]*\)/g, '').split(',')) {
      const name = /^\s*(?:#home )?\.([a-z]+-[\w-]+)(?:::?[\w-]+)?\s*$/.exec(part)?.[1];
      if (name) own.set(name, (own.get(name) ?? new Set()).add(file));
    }
  }
  assert.ok(own.size > 100);
  assert.deepEqual([...own].filter(([name, files]) => files.size > 1 && !SHARED.has(name)).map(([name, files]) => `${name}: ${[...files].join(', ')}`), []);
});
