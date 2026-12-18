import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grewOn, pokeView, wokeNews } from './poke.ts';
import { COMMENT_RULES, commentView, lineOpen, parseLineKey } from './comments.ts';

const room = buildRoom({
  name: 'r',
  members: [
    { id: 'a', name: '가', series: [{ d: '2026-12-16', lv: 250, rate: 10, power: null, union: null }, { d: '2026-12-17', lv: 250, rate: 20, power: null, union: null }] },
    { id: 'b', name: '나', series: [{ d: '2026-12-16', lv: 250, rate: 10, power: null, union: null }, { d: '2026-12-17', lv: 250, rate: 10, power: null, union: null }] },
    { id: 'c', name: '다', series: [{ d: '2026-12-17', lv: 200, rate: 1, power: null, union: null }] },
  ],
});

describe('찌르기 판정 (B1)', () => {
  it('오늘 증가가 있어야 오름. 증가 0, 첫 점, 기록 없는 날은 아직', () => {
    const [a, b, c] = room.tracks;
    assert.equal(grewOn(a, '2026-12-17'), true);
    assert.equal(grewOn(b, '2026-12-17'), false);
    assert.equal(grewOn(c, '2026-12-17'), false);
    assert.equal(grewOn(a, '2026-12-18'), false);
  });

  it('오늘 받은 수는 기기 수, 7일 수는 횟수. 내 기기 표시', () => {
    const pokes = [
      { d: '2026-12-17', v: 'x', to: 'b' },
      { d: '2026-12-17', v: 'y', to: 'b' },
      { d: '2026-12-16', v: 'x', to: 'b' },
      { d: '2026-12-01', v: 'x', to: 'b' },
    ];
    const v = pokeView(room, pokes, '2026-12-17', 'x');
    const b = v.rows.find((r) => r.memberId === 'b')!;
    assert.deepEqual([b.up, b.today, b.week, b.mine], [false, 2, 3, true]);
    assert.equal(v.rows.find((r) => r.memberId === 'a')!.up, true);
  });

  it('찔린 날 오르면 찔리고 일어남, 안 오르면 없음', () => {
    const pokes = [
      { d: '2026-12-17', v: 'x', to: 'a' },
      { d: '2026-12-17', v: 'y', to: 'a' },
      { d: '2026-12-17', v: 'x', to: 'b' },
    ];
    const w = wokeNews(room, pokes, '2026-12-11', '2026-12-17');
    assert.equal(w.length, 1);
    assert.deepEqual([w[0].memberId, w[0].pokes, w[0].text], ['a', 2, '가 찔리고 일어남 (2명이 찔렀어요)']);
  });
});

describe('소식 줄 열쇠 (B25)', () => {
  it('모양 확인', () => {
    assert.deepEqual(parseLineKey('2026-12-17|title:mvp|demo00000001|0'), { d: '2026-12-17', kind: 'title:mvp', memberId: 'demo00000001', n: 0 });
    assert.deepEqual(parseLineKey('2026-12-17|milestone||1'), { d: '2026-12-17', kind: 'milestone', memberId: '', n: 1 });
    for (const bad of ['', '2026-13-40|x|a|0', '2026-12-17|<b>|a|0', '2026-12-17|x|a', '2026-12-17|x|a|0|', 42, null]) assert.equal(parseLineKey(bad), null, String(bad));
  });

  it('최근 7일과 보이는 멤버만 열림', () => {
    const vis = new Set(['a']);
    const key = (d: string, m = 'a') => parseLineKey(`${d}|level_up|${m}|0`)!;
    assert.equal(lineOpen(key('2026-12-17'), '2026-12-17', vis), true);
    assert.equal(lineOpen(key('2026-12-11'), '2026-12-17', vis), true);
    assert.equal(lineOpen(key('2026-12-10'), '2026-12-17', vis), false);
    assert.equal(lineOpen(key('2026-12-18'), '2026-12-17', vis), false);
    assert.equal(lineOpen(key('2026-12-17', 'z'), '2026-12-17', vis), false);
    assert.equal(lineOpen(parseLineKey('2026-12-17|overtake||0')!, '2026-12-17', vis), true);
    assert.equal(COMMENT_RULES.keepDays, 7);
  });

  it('화면 묶음: 숨긴 멤버 줄 빼고, 기기 해시는 안 냄, 오래된 것부터', () => {
    const v = commentView(
      [
        { id: '2', k: '2026-12-17|x|a|0', v: 'me', name: '나', text: '둘', at: 2 },
        { id: '1', k: '2026-12-17|x|a|0', v: 'you', name: '너', text: '하나', at: 1 },
        { id: '3', k: '2026-12-17|x|hidden|0', v: 'you', name: '너', text: '숨김', at: 3 },
      ],
      new Set(['a']),
      'me',
    );
    assert.deepEqual(v, { '2026-12-17|x|a|0': [{ id: '1', name: '너', text: '하나', mine: false }, { id: '2', name: '나', text: '둘', mine: true }] });
    assert.ok(!JSON.stringify(v).includes('you'));
  });
});
