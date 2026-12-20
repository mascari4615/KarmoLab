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
  missingText: (reason: string | undefined, retiredAt?: number) => string;
  checkRooms: (list: Array<{ code: string }>, f: (code: string) => Promise<{ status: number; json: () => Promise<unknown> }>) => Promise<Map<string, unknown>>;
  rowState: (code: string, results: Map<string, unknown>) => { missing: boolean; text?: string };
  CHECK_MAX: number;
  roomPath: (text: string) => { path: string; cut: boolean };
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

describe('받은 방 링크 읽기', () => {
  const c = code(1);
  const at = 'https://karmogg.mascari4615.com/#';
  it('주소, 공유 주소, 옛 주소, 코드만, 글 속의 주소', () => {
    for (const t of [at + c, `https://maple.mascari4615.com/s/${c}`, ` ${c} `, `#${c}`, `주말 모임방, KarmoGG 메이플 성장 순위\n${at}${c}`, `${at}${c} 여기`, `(${at}${c}).`, `${at}${c}로 들어와`, `karmogg.mascari4615.com/#${c}`, `https://karmogg.mascari4615.com/s/${c}?utm=1`]) assert.deepEqual(m.roomPath(t), { path: c, cut: false }, t);
  });
  it('편집 키, 게임, 멤버 상세, 기간, 예시 방은 그대로', () => {
    for (const p of [`${c}/${KEY}`, `${c}/g/tft`, `${c}/${KEY}/g/tft/all/rank`, `${c}/m/ab12/daily`, `${c}?from=2026-12-01`, 'demo']) assert.equal(m.roomPath(at + p).path, p);
  });
  it('뒤가 잘린 편집 링크는 보기로 열지 않고 알림', () => {
    for (const p of [`${c}/${KEY.slice(1)}`, `${c}/${KEY}a`, `${c}/`]) assert.deepEqual(m.roomPath(at + p), { path: '', cut: true }, p);
  });
  it('방 링크가 아니면 빈 글자', () => {
    for (const t of ['', '주말 모임방', 'https://karmogg.mascari4615.com/', 'room00000', `javascript:${c}`, '<b>']) assert.deepEqual(m.roomPath(t), { path: '', cut: false }, t);
  });
});

describe('없는 방 이유와 줄 상태', () => {
  const res = (status: number, body: unknown = {}) => Promise.resolve({ status, json: async () => body });
  it('정리된 방은 날짜 (KST) 와 함께, 그 밖은 서버가 모르는 방 문구', () => {
    // 2026-12-18T16:00Z = KST 12-19 01:00
    assert.equal(m.missingText('retired', Date.parse('2026-12-18T16:00:00Z')), '장기간 미사용으로 정리된 방 (12월 19일)');
    assert.match(m.missingText('unknown'), /^서버에 없는 방/);
    // 시각이 빠진 retired 는 거짓 날짜 대신 모르는 방 문구
    assert.equal(m.missingText('retired'), m.missingText('unknown'));
  });
  it('확인 결과: 200 있음, 404 이유 그대로, 오류와 그 밖은 표시 안 함', async () => {
    const list = ['a', 'b', 'c', 'd', 'e'].map((c) => ({ code: c }));
    const out = await m.checkRooms(list, (c) => (c === 'a' ? res(200) : c === 'b' ? res(404, { reason: 'retired', retiredAt: 5 }) : c === 'c' ? res(404, { reason: 'x' }) : c === 'd' ? res(500) : Promise.reject(new Error('net'))));
    assert.equal(out.get('a'), 'ok');
    assert.deepEqual(out.get('b'), { reason: 'retired', retiredAt: 5 });
    assert.deepEqual(out.get('c'), { reason: 'unknown', retiredAt: undefined });
    assert.equal(out.has('d'), false);
    assert.equal(out.has('e'), false);
  });
  it('최대 10개만 확인', async () => {
    let n = 0;
    await m.checkRooms(Array.from({ length: 14 }, (_, i) => ({ code: code(i) })), () => { n++; return res(200); });
    assert.equal(n, m.CHECK_MAX);
  });
  it('줄 상태: 없는 방만 missing, 있거나 모르는 방은 그대로', () => {
    const results = new Map<string, unknown>([['a', 'ok'], ['b', { reason: 'unknown' }]]);
    assert.deepEqual(m.rowState('a', results), { missing: false });
    assert.deepEqual(m.rowState('z', results), { missing: false });
    assert.equal(m.rowState('b', results).missing, true);
    assert.match(m.rowState('b', results).text ?? '', /서버에 없는 방/);
  });
});
