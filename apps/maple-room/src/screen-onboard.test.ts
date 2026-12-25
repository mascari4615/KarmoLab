/**
 * 처음 쓰는 사람의 길 시험 (public/js/onboard.js, index.html 첫 화면).
 * - 닉네임 여러 개 붙여 넣기 나누기, 첫 화면 주된 행동 하나, 안내 칸 자리, 오류 문구 표기 규칙
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const { parseNicknames, nextUserOpen, freeSeats } = (await import(pathToFileURL(path.join(pub, 'js', 'onboard.js')).href)) as { parseNicknames: (t: string) => string[]; nextUserOpen: (r: { st: string }[]) => boolean; freeSeats: (room: object, here: string, shown: object[]) => Record<string, number> };
const { ERR } = (await import(pathToFileURL(path.join(pub, 'js', 'core.js')).href)) as { ERR: Record<string, string> };
const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');

describe('닉네임 붙여 넣기', () => {
  it('쉼표, 띄어쓰기, 줄바꿈, 전각 쉼표로 나누고 대소문자 무시 중복은 하나', () => {
    assert.deepEqual(parseNicknames('꾸준토끼, 주말전사\n늦깎이  Abc，abc\t@뉴비샛별;오늘시작'), ['꾸준토끼', '주말전사', '늦깎이', 'Abc', '뉴비샛별', '오늘시작']);
  });
  it('빈 글은 빈 목록', () => {
    assert.deepEqual(parseNicknames('  ,\n '), []);
  });
  it('형식 밖 이름도 목록에 남김 (화면이 「형식 확인」 으로 보임, 서버에 안 보냄)', () => {
    assert.deepEqual(parseNicknames('이상한-닉'), ['이상한-닉']);
  });
});

it('남은 자리: 닉네임이 바뀌어 멈춘 친구가 있는 게임은 다른 게임을 보고 있어도 서버에 물음', () => {
  const room = (warning?: string) => ({ games: [{ id: 'maple', count: 12 }, { id: 'lol', count: 3 }], roster: [{ game: 'maple', ...(warning ? { warning } : {}) }, { game: 'lol' }] });
  assert.deepEqual(freeSeats(room(), 'lol', [{}, {}, {}]), { maple: 0, lol: 9 });
  assert.deepEqual(freeSeats(room('identity'), 'lol', [{}, {}, {}]), { maple: Infinity, lol: 9 });
  assert.deepEqual(freeSeats({ games: [{ id: 'maple', count: 2 }] }, 'maple', [{ warning: 'identity' }, {}]), { maple: Infinity });
});

describe('첫 화면과 안내 칸 자리', () => {
  const start = html.slice(html.indexOf('<section id="start"'), html.indexOf('</section>', html.indexOf('<section id="start"')));
  it('첫 화면의 주된 버튼은 방 만들기 하나, 예시 방 링크', () => {
    assert.equal((start.match(/class="primary/g) ?? []).length, 1);
    assert.match(start, /id="make"[^>]*>방 만들기</);
    assert.match(start, /href="#demo"/);
  });
  it('시작하는 길이 예시보다 먼저: 받은 링크 칸은 늘 보임', () => {
    assert.deepEqual([...start.matchAll(/name="game" value="(\w+)"/g)].map((m) => m[1]), ['maple', 'tft', 'lol', 'steam', 'loa']);
    assert.doesNotMatch(start, /준비 중/);
    for (const id of ['obMine', 'obCreate']) assert.ok(start.indexOf('id="obOpen"') < start.indexOf(`id="${id}"`), '링크 칸이 맨 앞');
    // 예시 카드는 고른 게임 하나만. 처음에는 메이플
    assert.deepEqual([...start.matchAll(/class="ob-preview" data-game="(\w+)"( hidden)?/g)].map((m) => [m[1], Boolean(m[2])]), [['maple', false], ['tft', true], ['lol', true], ['steam', true], ['loa', true]]);
    assert.match(start, /<form id="obOpen" class="ob-open">/);
    for (const id of ['obMine', 'obCreate', 'obOpen']) assert.ok(start.indexOf(`id="${id}"`) < start.indexOf('ob-previews'), id);
    // 안내 글은 숨는 만들기 칸 밖 (운영에서 없는 방 이유가 안 보이던 것)
    assert.ok(start.indexOf('id="startMsg"') > start.indexOf('id="obOpen"'));
  });
  it('안내 칸은 방 머리 안 (셸이 #room 바로 아래 section 을 탭으로 옮기므로 section 이 아님)', () => {
    const head = html.slice(html.indexOf('<header class="room-head">'), html.indexOf('</header>'));
    assert.match(head, /<div id="onboard" class="ob hide"><\/div>/);
    assert.match(html, /css\/onboarding\.css/);
    assert.match(html, /js\/onboard\.js/);
  });
});

describe('오류 문구', () => {
  it('긴 줄표, 가운뎃점, 겹낫표, 곡선 따옴표 없음', () => {
    for (const [k, v] of Object.entries(ERR)) assert.doesNotMatch(v, /[—–·「」『』‘’“”]/, k);
  });
  it('한도와 못 찾음은 언제 다시 되는지, 무엇을 확인할지 말함', () => {
    assert.match(ERR.budget, /자정/);
    assert.match(ERR.add_quota, /자정/);
    assert.match(ERR.not_found, /확인/);
    assert.match(ERR.full, /12명/);
  });
  it('넣기를 마친 뒤 칸: 하나라도 들어왔거나 못 넣은 이름이 있으면 열어 둠', () => {
    assert.equal(nextUserOpen([{ st: 'ok' }, { st: 'ok' }]), true);
    assert.equal(nextUserOpen([{ st: 'ok' }, { st: 'missing' }]), true);
    assert.equal(nextUserOpen([{ st: 'held' }]), true);
    assert.equal(nextUserOpen([{ st: 'dup' }]), false);
    assert.equal(nextUserOpen([]), false);
  });
});
