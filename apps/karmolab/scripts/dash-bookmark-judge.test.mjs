import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

/* 북마크 판정 규칙 (순수 함수), 방 화면 없이 규칙만
   TS 는 메모리에서 굽고 임시 파일로 불러옴 (dist 없음) */
const app = fileURLToPath(new URL('../', import.meta.url));
const out = await build({ entryPoints: [join(app, 'src/widgets/mydash/bookmark-judge.ts')], bundle: true, write: false, format: 'esm', logLevel: 'silent' });
const dir = await mkdtemp(join(tmpdir(), 'bm-judge-'));
await writeFile(join(dir, 'judge.mjs'), out.outputFiles[0].text);
const J = await import(pathToFileURL(join(dir, 'judge.mjs')).href);

const state = (over = {}) => ({ intent: [], priority: null, status: 'unsorted', verdict: null, vote: null, tagged: false, topicByUser: false, ...over });
const link = (over = {}) => ({ src: 'kakao-group', addedAt: '2026-12-03', subhead: '사람이 공유', ...over });

test('X 판정 대기는 우선순위만 정해도 풀린다', () => {
  const x = { src: 'x', pending: 'visual', addedAt: '2026-08-28' };
  assert.equal(J.isPending(x, state()), true);
  assert.equal(J.isPending(x, state({ priority: 'now' })), false);
  assert.equal(J.isPending(x, state({ priority: 'soon' })), false);
  assert.equal(J.isPending(x, state({ priority: 'someday' })), false);
});

test('버림과 승격과 사람이 정한 의도와 주제는 대기를 푼다 (기존 규칙 유지)', () => {
  const x = { src: 'x', pending: 'visual' };
  assert.equal(J.isPending(x, state({ status: 'dropped' })), false);
  assert.equal(J.isPending(x, state({ status: 'promoted' })), false);
  assert.equal(J.isPending(x, state({ intent: ['learn'] })), false);
  assert.equal(J.isPending(x, state({ topicByUser: true })), false);
});

test('새 사람 링크는 대기다 (카톡 단체방, 유튜브, 브라우저, 내 채팅, 메모)', () => {
  for (const src of ['kakao', 'kakao-group', 'youtube', 'edge', 'memo']) {
    assert.equal(J.isPending(link({ src }), state()), true, src);
  }
});

test('새 링크는 생성기가 채운 의도가 있어도 대기다. 사람이 정해야 푼다', () => {
  assert.equal(J.isPending(link(), state({ intent: ['learn'] })), true);
  assert.equal(J.isPending(link(), state({ intent: ['learn'], tagged: true })), false);
  assert.equal(J.isPending(link(), state({ priority: 'soon' })), false);
  assert.equal(J.isPending(link(), state({ status: 'dropped' })), false);
});

test('옛 링크, 봇 링크, X 가 아닌 다른 출처는 대기가 아니다', () => {
  assert.equal(J.isPending(link({ addedAt: '2026-12-01' }), state()), false);
  assert.equal(J.isPending(link({ addedAt: '2026-09-13' }), state()), false);
  assert.equal(J.isPending(link({ subhead: '봇이 올림' }), state()), false);
  assert.equal(J.isPending(link({ bot: true }), state()), false);
  assert.equal(J.isPending(link({ src: 'x' }), state()), false);
});

test('판정 셋: 좋아와 아님은 verdict, 지금은 priority', () => {
  assert.deepEqual(J.planJudge(state(), 'like'), [{ type: 'verdict', verdict: 'ok' }]);
  assert.deepEqual(J.planJudge(state(), 'no'), [{ type: 'verdict', verdict: 'no' }]);
  assert.deepEqual(J.planJudge(state(), 'now'), [{ type: 'priority', priority: 'now' }]);
});

test('같은 판정을 다시 누르면 취소', () => {
  assert.deepEqual(J.planJudge(state({ verdict: 'ok' }), 'like'), [{ type: 'verdict', verdict: null }]);
  assert.deepEqual(J.planJudge(state({ priority: 'now' }), 'now'), [{ type: 'priority', priority: null }]);
  assert.deepEqual(J.planJudge(state({ status: 'dropped', tagged: true }), 'no'), [{ type: 'status', status: 'tagged' }]);
});

test('좋아와 아님은 서로 바꾸고, 지금은 아님과 같이 못 켬', () => {
  assert.deepEqual(J.planJudge(state({ verdict: 'ok' }), 'no'), [{ type: 'verdict', verdict: 'no' }]);
  assert.deepEqual(J.planJudge(state({ priority: 'now' }), 'no'), [{ type: 'priority', priority: null }, { type: 'verdict', verdict: 'no' }]);
  assert.deepEqual(J.planJudge(state({ verdict: 'no' }), 'now'), [{ type: 'priority', priority: 'now' }, { type: 'verdict', verdict: null }]);
  assert.deepEqual(J.pressedOf(state({ priority: 'now', verdict: 'ok' })), ['like', 'now']);
});

test('옛 기록: 개추는 좋아, 비추와 버림은 아님, 곧과 언젠가는 안 보임', () => {
  assert.deepEqual(J.pressedOf(state({ vote: 'up' })), ['like']);
  assert.deepEqual(J.pressedOf(state({ vote: 'down' })), ['no']);
  assert.deepEqual(J.pressedOf(state({ status: 'dropped', verdict: 'ok' })), ['no']);
  assert.deepEqual(J.pressedOf(state({ priority: 'soon' })), []);
  assert.deepEqual(J.planJudge(state({ vote: 'up' }), 'like'), [{ type: 'vote', vote: null }]);
  assert.deepEqual(J.planJudge(state({ vote: 'down' }), 'like'), [{ type: 'verdict', verdict: 'ok' }, { type: 'vote', vote: null }]);
});

test('되돌리기는 달라진 칸만 이전 값으로 돌리는 이벤트를 낸다', () => {
  const before = state();
  assert.deepEqual(J.planRestore(state({ priority: 'now' }), before), [{ type: 'priority', priority: null }]);
  assert.deepEqual(J.planRestore(state({ status: 'dropped' }), before), [{ type: 'status', status: 'unsorted' }]);
  assert.deepEqual(J.planRestore(state({ priority: 'soon', status: 'dropped' }), state({ priority: 'now', status: 'tagged' })),
    [{ type: 'priority', priority: 'now' }, { type: 'status', status: 'tagged' }]);
  assert.deepEqual(J.planRestore(state(), before), []);
});

test('지금 8칸 상한: 이미 지금인 것은 세지 않고 새로 지금이 될 때만 막는다', () => {
  assert.equal(J.nowBlocked(state({ priority: 'now' }), 'now', 8, 8), false);
  assert.equal(J.nowBlocked(state(), 'now', 7, 8), false);
  assert.equal(J.nowBlocked(state(), 'now', 8, 8), true);
  assert.equal(J.nowBlocked(state(), 'like', 8, 8), false);
});

test('생성기가 접은 항목: status 가 tagged 면 사람이 분류한 것이라 새 링크도 대기가 아니다', () => {
  const link2 = (axes) => ({ src: 'kakao-group', addedAt: '2026-12-03', subhead: '사람이 공유', axes });
  const folded = J.judgeStateOf({ intent: ['learn'], status: 'tagged' });
  assert.equal(folded.tagged, true);
  assert.equal(J.isPending(link2({ intent: ['learn'], status: 'tagged' }), folded), false);
  const fresh = J.judgeStateOf({ intent: ['learn'], status: 'unsorted' });
  assert.equal(fresh.tagged, false);
  assert.equal(J.isPending(link2({ intent: ['learn'], status: 'unsorted' }), fresh), true);
  assert.deepEqual(J.judgeStateOf(undefined), { intent: [], priority: null, status: 'unsorted', verdict: null, vote: null, tagged: false, topicByUser: false });
  assert.equal(J.judgeStateOf({ status: ['dropped'], priority: ['soon'] }).priority, 'soon');
});

test('날짜 검사는 13월 같은 없는 날짜를 던지지 않고 거절한다', () => {
  assert.equal(J.validDay('2026-12-03'), true);
  assert.equal(J.validDay('2026-13-45'), false);
  assert.equal(J.validDay('2026-02-30'), false);
  assert.equal(J.validDay('abc'), false);
});

test('사실 카드에서 대기는 AI 해석뿐. 좋아나 아님으로 풀림', () => {
  assert.equal(J.isPending({ fact: true }, state()), true);
  assert.equal(J.isPending({ fact: true }, state({ priority: 'now' })), true);
  assert.equal(J.isPending({ fact: true }, state({ vote: 'up' })), false);
  assert.equal(J.isPending({ fact: true }, state({ verdict: 'no' })), false);
  assert.equal(J.isPending({ fact: true, said: true, src: 'memo', addedAt: '2026-12-31' }, state()), false);
  assert.equal(J.isPending({ fact: true, old: true }, state()), false);
  assert.equal(J.isPending(link(), state({ verdict: 'ok' })), false, '링크도 좋아를 누르면 대기가 풀림');
});
