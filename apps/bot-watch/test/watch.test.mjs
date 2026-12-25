import test from 'node:test';
import assert from 'node:assert/strict';
import { embed, judge, report, settle, step } from '../src/watch.mjs';

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 25);
const FAIL = { ok: false, why: '봇이 답하지 않음 (HTTP 502)' };
const OK = { ok: true, why: null };

/** 1분에 하나씩 확인. '.' 정상, 'x' 실패. 나간 알림을 [분, 종류] 로 모음. lost 는 디스코드가 안 받는 분 */
function run(checks, { state, from = 0, lost = () => false } = {}) {
  const out = [];
  [...checks].forEach((c, i) => {
    const min = from + i;
    const now = T0 + min * MIN;
    const next = step(state, c === 'x' ? FAIL : OK, now);
    state = next.state;
    if (!next.notice) return;
    const error = lost(min) ? 'HTTP 500' : null;
    state = settle(state, next.notice, error, now);
    if (!error) out.push([min, next.notice.kind, next.notice]);
  });
  return { state, out, kinds: out.map(([min, kind]) => [min, kind]) };
}

test('200 과 ok:true 만 정상. 실패는 무엇이 꺼졌는지 구분', () => {
  assert.deepEqual(judge(200, '{"ok":true,"gateway":"connected"}'), { ok: true, why: null });
  assert.equal(judge(503, '{"ok":false,"gateway":"disconnected"}').why, '디스코드 연결 끊김 (HTTP 503)');
  assert.equal(judge(502, '<html>Bad gateway</html>').why, '봇이 답하지 않음 (HTTP 502)');
  assert.equal(judge(530, 'error code: 1033').why, '노트북 또는 터널 꺼짐 (HTTP 530)');
  for (const [status, text] of [[200, '{"ok":false}'], [200, '<html>'], [200, 'null'], [200, ''], [503, '{"ok":true}'], [302, '']]) {
    assert.equal(judge(status, text).ok, false, `${status} ${text}`);
  }
});

test('이어서 멎으면 처음 실패하고 6분 뒤 한 번만 알림', () => {
  const { out, kinds } = run('...' + 'x'.repeat(120));
  assert.deepEqual(kinds, [[9, 'down']]);
  assert.equal(out[0][2].since, T0 + 3 * MIN);
});

test('배포처럼 잠깐 멎는 것은 알리지 않음', () => {
  assert.deepEqual(run('..' + 'x'.repeat(6) + '.'.repeat(30)).kinds, []);
  assert.deepEqual(run('xxx...xxx' + '.'.repeat(30)).kinds, [], '배포 두 번이 이어질 때');
  assert.deepEqual(run('xxx............'.repeat(8)).kinds, [], '15분마다 배포할 때');
});

test('켜졌다 꺼지기를 되풀이해도 15분 안에 알리고, 그 사이 정상으로 바뀌지 않음', () => {
  const { out, kinds } = run('x.'.repeat(13 * 30));
  assert.deepEqual(kinds, [[12, 'down'], [732, 'still']]);
  for (const [, , notice] of out) assert.ok(embed(notice).description.endsWith(FAIL.why), '까닭이 빠진 알림');
});

test('계속 멎어 있으면 12시간마다 다시 알림', () => {
  assert.deepEqual(run('x'.repeat(26 * 60)).kinds, [[6, 'down'], [726, 'still'], [1446, 'still']]);
});

test('실패 없이 5분이 지나면 회복을 알리고, 다음 장애는 처음부터 다시 셈', () => {
  const { out, kinds, state } = run('x'.repeat(72) + '.'.repeat(10));
  assert.deepEqual(kinds, [[6, 'down'], [76, 'up']]);
  assert.equal(embed(out[1][2]).description, '**벼루 다시 정상** (prod/Mois2)\n1시간 12분 동안 응답 없었음');
  assert.deepEqual(run('x....' + 'x'.repeat(7), { state, from: 82 }).kinds, [[92, 'down']]);
});

test('디스코드가 안 받으면 받을 때까지 매분 다시 보냄', () => {
  const { out, kinds } = run('x'.repeat(20), { lost: (min) => min < 9 });
  assert.deepEqual(kinds, [[9, 'down']]);
  assert.equal(out[0][2].since, T0);
});

test('못 알린 채 돌아왔으면 얼마나 멎었는지만 알림', () => {
  assert.deepEqual(run('x'.repeat(10) + '.'.repeat(10), { lost: (min) => min < 12 }).kinds, [[14, 'up']]);
});

test('회복 알림이 안 갔는데 다시 멎으면 같은 장애로 이어짐', () => {
  const { kinds, state } = run('xxxxxxx.....xxx', { lost: (min) => min === 11 });
  assert.deepEqual(kinds, [[6, 'down']]);
  assert.equal(state.downSince, T0);
});

test('밖에서 보는 상태: 확인이 멎었거나 알림을 못 보내면 problem', () => {
  const at = (min) => T0 + min * MIN;
  assert.equal(report(undefined, at(0)).problem, '확인이 멎음');
  const fine = run('...').state;
  assert.deepEqual(report(fine, at(3)), {
    problem: null, checkedAt: '2026-12-25T00:02:00.000Z', bot: 'ok', why: null, downSince: null, toldAt: null, last: null,
  });
  assert.equal(report(fine, at(8)).problem, '확인이 멎음');

  const mute = run('x'.repeat(7), { lost: () => true }).state;
  assert.equal(report(mute, at(6)).problem, '알림을 못 보냄');
  const told = run('x', { state: mute, from: 7 }).state;
  const seen = report(told, at(7));
  assert.deepEqual([seen.problem, seen.bot, seen.downSince, seen.toldAt], [null, 'fail', '2026-12-25T00:00:00.000Z', '2026-12-25T00:07:00.000Z']);
});

test('알림 글: 언제부터 얼마나, 무엇이 꺼졌는지. 색은 봇 알림과 같음', () => {
  const since = T0;
  assert.deepEqual(embed({ kind: 'down', since, until: since + 6 * MIN, why: FAIL.why }), {
    color: 0xe74c3c, description: `**벼루 응답 없음** (prod/Mois2)\n<t:${T0 / 1000}:f>부터 6분째, 봇이 답하지 않음 (HTTP 502)`,
  });
  assert.match(embed({ kind: 'still', since, until: since + 50 * 60 * MIN, why: FAIL.why }).description, /계속 응답 없음.*\n.*부터 2일 2시간째/);
  assert.equal(embed({ kind: 'up', since, until: since + 8 * MIN }).color, 0x2ecc71);
});
