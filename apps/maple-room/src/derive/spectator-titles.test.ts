// 구경만 멤버 (2차 B15) 는 오늘 1등 (머리 카드 todayLine, 메달판, MVP 칭호) 과 놀림 칭호에서 빠짐
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveBundle } from './bundle.ts';
import { demoSource } from '../routes/demo.ts';
import { demoPrefs } from '../routes/member-prefs.ts';
import { spectatorIds } from './member-prefs.ts';
import { todayTitles } from './titles.ts';
import { todayLine } from './room.ts';
import { buildRoom } from './exp.ts';

const demoPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../fixtures/demo-room.json');
const SPEC = 'demo00000007';

type Bundle = {
  todayLine: { kind: string; text: string };
  titles: { awards: Array<{ key: string; memberId: string }> };
  medals: { counts: Array<{ memberId: string }>; today: Array<{ memberId: string }> | null };
  members: Array<{ id: string }>;
};
const bundle = (v: string, spectators?: string[], hide: string[] = []) => {
  const src = demoSource(demoPath, v);
  const members = src.room.members.map((m) => ({ ...m, hidden: hide.includes(m.id) }));
  return deriveBundle({ name: src.room.name, members }, { seasonStart: src.seasonStart, spectators }) as unknown as Bundle;
};

test('모의 방 구경만 멤버: demo-prefs 에 구경만으로 있고, 빼지 않으면 오늘 1등', () => {
  assert.deepEqual([...spectatorIds(demoPrefs(demoPath).prefs)], [SPEC]);
  const raw = bundle('');
  assert.equal(raw.medals.today![0].memberId, SPEC);
  assert.ok(raw.titles.awards.some((a) => a.key === 'mvp' && a.memberId === SPEC));
});

test('구경만 제외: 오늘 1등은 다음 멤버, 메달판과 MVP 칭호와 머리 줄이 같은 사람', () => {
  const raw = bundle('');
  const b = bundle('', [SPEC]);
  assert.ok(b.members.some((m) => m.id === SPEC), '기록과 멤버 목록에는 그대로');
  assert.ok(!b.medals.counts.some((c) => c.memberId === SPEC));
  assert.ok(!b.medals.today!.some((r) => r.memberId === SPEC));
  assert.equal(b.medals.today![0].memberId, raw.medals.today![1].memberId);
  const mvp = b.titles.awards.filter((a) => a.key === 'mvp').map((a) => a.memberId);
  assert.deepEqual(mvp, [b.medals.today![0].memberId]);
  assert.doesNotMatch(b.todayLine.text, /구경꾼/);
  assert.ok(!b.titles.awards.some((a) => a.memberId === SPEC && ['mvp', 'idle', 'loginOnly', 'hell99'].includes(a.key)));
});

test('구경만 첫날 변형: 첫날 줄 그대로, 메달판은 비고 오류 없음', () => {
  const b = bundle('day1', [SPEC]);
  assert.equal(b.todayLine.kind, 'first_day');
  assert.equal(b.medals.today, null);
  assert.ok(!b.medals.counts.some((c) => c.memberId === SPEC));
});

test('구경만 멤버를 숨기면 그냥 빠지고, 숨긴 다른 멤버도 판에 없음', () => {
  const hidden = bundle('', [SPEC], [SPEC, 'demo00000001']);
  assert.ok(!hidden.members.some((m) => m.id === SPEC || m.id === 'demo00000001'));
  assert.ok(!hidden.medals.counts.some((c) => c.memberId === 'demo00000001'));
  assert.ok(hidden.medals.today!.length > 0);
});

test('놀림 칭호: 구경만 멤버의 잠수는 잠수왕이 안 되고 다음 잠수 멤버에게', () => {
  const day = (d: string, rate: number) => ({ d, lv: 250, rate, power: null, union: null });
  const flat = (rates: number[]) => rates.map((r, i) => day(`2026-12-${String(10 + i).padStart(2, '0')}`, r));
  const room = buildRoom({
    name: 't',
    members: [
      { id: 'a', name: '오래잠수', series: flat([10, 10, 10, 10, 10, 10]) },
      { id: 'b', name: '짧은잠수', series: flat([1, 5, 9, 9, 9, 9]) },
      { id: 'c', name: '성장', series: flat([1, 3, 5, 7, 9, 11]) },
    ],
  });
  const idleOf = (s?: Set<string>) => todayTitles(room, room.today, s).awards.filter((x) => x.key === 'idle').map((x) => x.memberId);
  assert.deepEqual(idleOf(), ['a']);
  assert.deepEqual(idleOf(new Set(['a'])), ['b']);
});

test('머리 줄 오늘 1등: 구경만 멤버가 가장 많이 올라도 다음 멤버 이름', () => {
  const pts = (rates: number[]) => rates.map((r, i) => ({ d: `2026-12-${String(10 + i).padStart(2, '0')}`, lv: 250, rate: r, power: null, union: null }));
  const room = buildRoom({ name: 't', members: [{ id: 's', name: '구경꾼', series: pts([1, 2, 60]) }, { id: 'r', name: '달리기', series: pts([1, 2, 10]) }] });
  assert.match(todayLine(room).text, /오늘 1등 구경꾼/);
  const line = todayLine(room, room.today, new Set(['s']));
  assert.equal(line.kind, 'mvp');
  assert.match(line.text, /오늘 1등 달리기/);
});
