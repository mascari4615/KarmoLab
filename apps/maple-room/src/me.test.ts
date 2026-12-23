/** 「이게 나」 고르기 (me.ts): 묶음과 같은 라이엇 계정까지, 본인 확인과의 관계, 계정 합치기와 지우기 */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ME_ACCOUNTS, mineOf, moveMe, pickMe, type MeRoom } from './me.ts';

const room = (): MeRoom => ({
  members: [{ pid: 'maple' }, { pid: 'alt' }, { pid: 'tft', riotId: 'Me#KR1' }, { pid: 'lol', riotId: 'me#kr1' }, { pid: 'steam' }, { pid: 'gone', hidden: true }],
  people: [{ id: 'p', name: '나', members: ['maple', 'tft', 'gone'] }],
});
const ids = (r: MeRoom, who = 'a') => [...mineOf(r, who).ids].sort();

it('하나만 골라도 묶음과 같은 라이엇 계정이 같이 나. 남에게는 안 보임. 끄면 같이 꺼짐', () => {
  const r = room();
  assert.equal(pickMe(r, 'a', 'maple', true), 'ok');
  assert.deepEqual([ids(r), ids(r, 'b')], [['lol', 'maple', 'tft'], []], '숨긴 멤버는 빠짐');
  assert.equal(pickMe(r, 'a', 'steam', true), 'ok');
  assert.equal(pickMe(r, 'a', 'lol', false), 'ok');
  assert.deepEqual([ids(r), r.me], [['steam'], { a: ['steam'] }]);
  assert.equal(pickMe(r, 'a', 'steam', false), 'ok');
  assert.equal(r.me, undefined, '빈 칸은 안 남김');
  assert.deepEqual([pickMe(r, 'a', 'gone', true), pickMe(r, 'a', 'steam', false)], ['no_member', 'same']);
});

it('고른 뒤 숨긴 멤버: 이어진 것을 끄면 되돌려도 다시 켜지지 않음', () => {
  const r = room();
  pickMe(r, 'a', 'maple', true);
  r.members[0]!.hidden = true;
  assert.deepEqual(ids(r), []);
  assert.deepEqual([pickMe(r, 'a', 'tft', true), pickMe(r, 'a', 'tft', false)], ['ok', 'ok']);
  delete r.members[0]!.hidden;
  assert.deepEqual([ids(r), r.me], [[], undefined]);
});

it('본인 확인한 계정은 안 골라도 나이고 못 끔. 남이 확인한 계정은 못 고르고 묶여 있어도 빠짐', () => {
  const r = room();
  r.members[2]!.claim = { accountId: 'a', at: 1 };
  assert.deepEqual(ids(r), ['lol', 'maple', 'tft']);
  assert.equal(pickMe(r, 'a', 'maple', false), 'verified');
  assert.deepEqual([pickMe(r, 'b', 'tft', true), pickMe(r, 'b', 'lol', true)], ['taken', 'taken'], '같은 라이엇 계정의 다른 게임도');
  assert.equal(pickMe(r, 'b', 'maple', true), 'ok');
  assert.deepEqual(ids(r, 'b'), ['maple']);
});

it('계정이 합쳐지면 옮기고 지워지면 사라짐', () => {
  const r = room();
  r.members[2]!.claim = { accountId: 'a', at: 1 };
  pickMe(r, 'a', 'steam', true);
  pickMe(r, 'b', 'alt', true);
  assert.equal(moveMe(r, 'a', 'b'), true);
  assert.deepEqual([ids(r), ids(r, 'b')], [[], ['alt', 'lol', 'maple', 'steam', 'tft']]);
  r.members[2]!.claim!.joined = true;
  assert.equal(moveMe(r, 'b', null), true);
  assert.deepEqual(r.people?.map((p) => p.members), [['maple', 'gone']], '확인으로 들어간 묶음에서 빠짐');
  assert.deepEqual([r.me, r.members[2]!.claim, moveMe(r, 'b', null)], [undefined, undefined, false]);
});

it('저장하는 계정 수 상한', () => {
  const r = room();
  for (let i = 0; i < MAX_ME_ACCOUNTS; i++) assert.equal(pickMe(r, `u${i}`, 'alt', true), 'ok');
  assert.equal(pickMe(r, 'late', 'alt', true), 'me_full');
  assert.equal(pickMe(r, 'u1', 'steam', true), 'ok');
});
