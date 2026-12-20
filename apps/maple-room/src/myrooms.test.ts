/**
 * 내 방 보관 시험 (public/js/myrooms.js). 목록 순서, 10개 상한, 잊기, 형식 밖 거르기
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };
type Entry = { code: string; editKey: string; name: string; savedAt: number };
const m = (await import(pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js', 'myrooms.js')).href)) as {
  readMine: (s: Store) => Entry[];
  rememberRoom: (s: Store, e: { code: string; editKey: string; name?: string }, now?: number) => Entry[];
  forgetRoom: (s: Store, code: string) => Entry[];
  agoLabel: (t: number, now?: number) => string;
  MINE_MAX: number;
};
const mem = (): Store => { const o = new Map<string, string>(); return { getItem: (k) => o.get(k) ?? null, setItem: (k, v) => void o.set(k, v) }; };
const code = (i: number) => `room${String(i).padStart(6, '0')}`;
const KEY = 'a'.repeat(32);

describe('내 방 보관', () => {
  it('새로 연 방이 맨 앞, 같은 방은 하나로 갱신', () => {
    const s = mem();
    m.rememberRoom(s, { code: code(1), editKey: KEY, name: '가' }, 1);
    m.rememberRoom(s, { code: code(2), editKey: KEY, name: '나' }, 2);
    const l = m.rememberRoom(s, { code: code(1), editKey: KEY, name: '가2' }, 3);
    assert.deepEqual(l.map((e) => [e.code, e.name, e.savedAt]), [[code(1), '가2', 3], [code(2), '나', 2]]);
  });
  it('최대 10개, 오래된 것부터 밀림', () => {
    const s = mem();
    for (let i = 0; i < 13; i++) m.rememberRoom(s, { code: code(i), editKey: KEY, name: 'r' }, i);
    const l = m.readMine(s);
    assert.equal(l.length, m.MINE_MAX);
    assert.equal(l[0].code, code(12));
    assert.equal(l[9].code, code(3));
  });
  it('잊기는 그 방만', () => {
    const s = mem();
    m.rememberRoom(s, { code: code(1), editKey: KEY }, 1);
    m.rememberRoom(s, { code: code(2), editKey: KEY }, 2);
    assert.deepEqual(m.forgetRoom(s, code(1)).map((e) => e.code), [code(2)]);
  });
  it('형식 밖 코드나 키는 저장 안 함, 깨진 저장값은 빈 목록', () => {
    const s = mem();
    assert.deepEqual(m.rememberRoom(s, { code: 'demo', editKey: KEY }), []);
    assert.deepEqual(m.rememberRoom(s, { code: code(1), editKey: '' }), []);
    s.setItem('maple-room-mine', '{깨짐');
    assert.deepEqual(m.readMine(s), []);
  });
  it('며칠 전 표기', () => {
    const d = 86400000;
    assert.equal(m.agoLabel(1000, 1000 + 3600000), '오늘');
    assert.equal(m.agoLabel(0, d + 1), '어제');
    assert.equal(m.agoLabel(0, 5 * d), '5일 전');
  });
  it('savedAt 이 유한한 숫자가 아닌 줄은 버림 (NaN일 전 방지)', () => {
    const s = mem();
    const mk = (i: number, savedAt: unknown) => ({ code: code(i), editKey: KEY, name: 'x', savedAt });
    s.setItem('maple-room-mine', JSON.stringify([mk(1, 5), mk(2, 'abc'), mk(3, null), { code: code(4), editKey: KEY, name: 'x' }]));
    assert.deepEqual(m.readMine(s).map((e) => e.code), [code(1)]);
  });
});
