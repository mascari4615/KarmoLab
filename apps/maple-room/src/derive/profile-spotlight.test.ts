/** 레벨 없는 부호 게임 방도 /spotlight 묶음 전체가 던지지 않고 만들어짐 (구역별 의미는 화면 쪽이 가림) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spotlightBody } from '../routes/spotlight.ts';
import { buildProfile } from './profile.ts';
import { mk } from './test-helpers.ts';

const adapter = { progress: (p: { lv: number }) => p.lv, formatProgress: (p: { lv: number }) => `Score ${p.lv}`, levelLabel: (p: { lv: number }) => `Score ${p.lv}` };
const days = Array.from({ length: 21 }, (_, i) => `2026-12-${String(1 + i).padStart(2, '0')}`);
const rows = (base: number, step: number) => days.map((d, i): [string, number, number] => [d, base + i * step + (i % 4 === 0 ? -9 : 0), 0]);

test('부호 게임 방: spotlightBody 가 던지지 않음, 주 마감 합이 음수 가능', () => {
  const room = { name: 'LP', members: [mk('가', rows(1500, 5)), mk('나', rows(700, 2))] } as never;
  const body = spotlightBody(room, days[0], {}, days[20], buildProfile('tft', adapter)) as any;
  assert.equal(body.today, days[20]);
  assert.equal(body.week.rows.length, 2);
  assert.equal(body.form.rows.every((r: any) => !r.metrics.some((m: any) => m.key === 'ups')), true);
});

test('roomProfile: 메이플은 프로필 없음, 다른 게임은 어댑터로, 어댑터를 못 받는 비메이플은 game_unavailable', async () => {
  const { roomProfile } = await import('../routes/derived.ts');
  const store = { adapter: (g: string) => { if (g !== 'tft') throw new Error('game_unavailable'); return adapter as never; } } as never;
  assert.equal(roomProfile(store, {}), undefined);
  assert.equal(roomProfile(store, { game: 'maple' }), undefined);
  const p = roomProfile(store, { game: 'tft' })!;
  assert.equal(p.gainKind, 'signed');
  assert.equal(p.hasLevels, false);
  assert.throws(() => roomProfile({ adapter: () => { throw new Error('game_unavailable'); } } as never, { game: 'tft' }), /game_unavailable/);
});
