import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { accountNews, memberAccountNews, type AccountMember, type AccountPoint } from './account-news.ts';
import { deriveBundle } from './bundle.ts';
import { demoInput, SEASON_START } from './test-helpers.ts';
import { attachDemoAccount } from '../collect/weekly.ts';

const m = (series: AccountPoint[], extra: Partial<AccountMember> = {}): AccountMember => ({ id: 'a', name: '토끼', series, ...extra });
const kinds = (list: Array<{ kind: string }>) => list.map((x) => x.kind).sort();
const FROM = '2026-12-01';
const TO = '2026-12-31';

test('해방: 단계가 오른 날만, 감소는 무시', () => {
  const news = memberAccountNews(m([{ d: '2026-12-10', lib: 2 }, { d: '2026-12-11', lib: 1 }, { d: '2026-12-12', lib: 2 }, { d: '2026-12-13', lib: 3 }]), FROM, TO);
  // 2 -> 1 은 무시, 1 -> 2 는 흔들림 회복이지만 증가로 셈, 2 -> 3
  assert.deepEqual(news.map((x) => [x.d, x.kind]), [['2026-12-12', 'account:liberation'], ['2026-12-13', 'account:liberation']]);
  assert.match(news[1].text, /해방 3단계 \(2 -> 3\)/);
});

test('길드: 빈 문자열에서 가입, 빈 문자열로 탈퇴, 이름 바뀌면 이동', () => {
  const news = memberAccountNews(m([{ d: '2026-12-10', guild: '' }, { d: '2026-12-11', guild: '단풍' }, { d: '2026-12-12', guild: '은행' }, { d: '2026-12-13', guild: '' }]), FROM, TO);
  assert.deepEqual(news.map((x) => x.kind), ['account:guild_join', 'account:guild_move', 'account:guild_leave']);
  assert.match(news[1].text, /단풍 -> 은행/);
});

test('필드 없는 점 (옛 저장본) 은 건너뛰고 앞의 값과 비교', () => {
  const news = memberAccountNews(m([{ d: '2026-12-10', guild: '단풍', lib: 1 }, { d: '2026-12-11' }, { d: '2026-12-12', guild: '단풍', lib: 1 }]), FROM, TO);
  assert.equal(news.length, 0);
  // 필드가 처음 생긴 날은 비교 대상이 없어 사건 아님
  assert.equal(memberAccountNews(m([{ d: '2026-12-10' }, { d: '2026-12-11', guild: '단풍', lib: 3, clv: 6, world: '루나' }]), FROM, TO).length, 0);
});

test('6차 전직: 5 -> 6 만. 6 -> 6, 4 -> 5 는 아님', () => {
  assert.deepEqual(kinds(memberAccountNews(m([{ d: '2026-12-10', clv: 5 }, { d: '2026-12-11', clv: 6 }]), FROM, TO)), ['account:sixth_job']);
  assert.equal(memberAccountNews(m([{ d: '2026-12-10', clv: 4 }, { d: '2026-12-11', clv: 5 }, { d: '2026-12-12', clv: 5 }]), FROM, TO).length, 0);
  assert.equal(memberAccountNews(m([{ d: '2026-12-10', clv: 6 }, { d: '2026-12-11', clv: 6 }]), FROM, TO).length, 0);
});

test('월드 리프: 월드 이름이 바뀐 날', () => {
  const news = memberAccountNews(m([{ d: '2026-12-10', world: '루나' }, { d: '2026-12-11', world: '루나' }, { d: '2026-12-12', world: '엘리시움' }]), FROM, TO);
  assert.deepEqual(news.map((x) => [x.d, x.kind, x.text]), [['2026-12-12', 'account:world_leap', '토끼 월드 리프 (루나 -> 엘리시움)']]);
});

test('기념일: 생성 100일과 n주년, 기간 경계 포함, 방에 들어오기 전 날은 안 냄', () => {
  // 2026-09-02 + 100일 = 2026-12-11
  const a = memberAccountNews(m([{ d: '2026-12-01' }], { created: '2026-09-02' }), FROM, TO);
  assert.deepEqual(a.map((x) => [x.d, x.text]), [['2026-12-11', '토끼 캐릭터 생성 100일']]);
  // 기간 끝 날과 같은 날 포함, 하루 넘으면 제외
  assert.equal(memberAccountNews(m([{ d: '2026-12-01' }], { created: '2026-09-02' }), FROM, '2026-12-11').length, 1);
  assert.equal(memberAccountNews(m([{ d: '2026-12-01' }], { created: '2026-09-02' }), FROM, '2026-12-10').length, 0);
  // 1주년, 2주년
  const y = memberAccountNews(m([{ d: '2024-01-01' }], { created: '2024-12-20' }), '2025-12-01', '2026-12-31');
  assert.deepEqual(y.map((x) => x.text), ['토끼 캐릭터 1주년', '토끼 캐릭터 2주년']);
  // 첫 기록이 기념일 뒤면 안 냄
  assert.equal(memberAccountNews(m([{ d: '2026-12-12' }], { created: '2026-09-02' }), FROM, TO).length, 0);
});

test('숨긴 멤버 제외, 기간 밖 제외', () => {
  const list = [m([{ d: '2026-12-10', lib: 1 }, { d: '2026-12-11', lib: 2 }], { hidden: true }), m([{ d: '2026-11-10', lib: 1 }, { d: '2026-11-11', lib: 2 }], { id: 'b' })];
  assert.equal(accountNews(list, FROM, TO).length, 0);
});

test('모의 방: 소식 피드에 계정 사건 (해방, 길드 가입, 이동, 월드 리프, 6차 전직) 과 주간 사건이 섞임', () => {
  const input = demoInput() as any;
  attachDemoAccount(input.members, path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-account.json'));
  const b = deriveBundle(input, { seasonStart: SEASON_START }) as any;
  const all = b.news.flatMap((g: any) => g.items);
  const has = (kind: string, name: string) => all.some((x: any) => x.kind === kind && x.text.includes(name));
  assert.ok(has('account:liberation', '늦깎이'));
  assert.ok(has('account:world_leap', '늦깎이'));
  assert.ok(has('account:guild_join', '뉴비샛별'));
  assert.ok(has('account:sixth_job', '뉴비샛별'));
  assert.ok(has('account:guild_move', '주말전사'));
  assert.ok(has('weekly:world_rank', '잠수함'));
  assert.ok(has('weekly:world_rank_enter', '뉴비샛별'));
  assert.ok(has('weekly:ability', '주말전사'));
  assert.ok(has('weekly:popularity', '꾸준토끼'));
  // 월드 리프한 주의 순위 차이는 소식이 아님
  assert.ok(!has('weekly:world_rank', '늦깎이'));
});
