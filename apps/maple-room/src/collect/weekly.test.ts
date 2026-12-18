/**
 * 주간 계정 수집 시험. 넥슨은 가짜 (호출 수만 셈)
 * - 문턱 아래면 0회, 캐릭터당 주 1회, 요일 분산은 멤버 id 로 고정, 순위 밖 null, 매일 수집 뒤에만
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clearClassTopCache, collectWeeklyMember, nexonWeeklySource, runWeeklyPass, weeklyDue, weeklySlot, WEEKLY_CALLS_PER_MEMBER, WEEKLY_RESERVE_CALLS, type WeeklySource } from './weekly.ts';
import { DailyCollector } from './daily-run.ts';
import { NexonMapleClient } from './nexon.ts';
import type { WeeklyLog } from '../derive/ranking.ts';

/** KST 날짜와 시 -> epoch ms */
const at = (d: string, hour = 3) => Date.parse(`${d}T00:00:00Z`) - 9 * 3600e3 + hour * 3600e3;

function fakeSource(left: number, opts: { ranked?: boolean } = {}) {
  const calls: string[] = [];
  const src: WeeklySource & { calls: string[]; left: number } = {
    calls,
    left,
    get callsLeft() {
      return this.left;
    },
    async overall(world) {
      calls.push('overall:' + world);
      this.left -= 1;
      return { ranking: opts.ranked === false ? [] : [{ ranking: 1234, class_name: '마법사', sub_class_name: '비숍' }] };
    },
    async jobRank(world, cls) {
      calls.push(`job:${world}:${cls}`);
      this.left -= 1;
      return { ranking: opts.ranked === false ? [] : [{ ranking: 42 }] };
    },
    async classTop(world, cls) {
      calls.push(`top:${world}:${cls}`);
      this.left -= 1;
      return { ranking: [{ ranking: 1, character_level: 290, character_exp: 1000 }] };
    },
    async raider() {
      calls.push('raider');
      this.left -= 1;
      return { union_block: [{ block_class: '비숍', block_level: '260' }, { block_class: '히어로', block_level: '210' }] };
    },
    async cashitem() {
      calls.push('cash');
      this.left -= 1;
      return { cash_item_equipment_base: [{ cash_item_equipment_part: '모자', cash_item_equipment_slot: '모자', cash_item_name: '모자 B' }, { cash_item_equipment_part: '한벌옷', cash_item_equipment_slot: '상의', cash_item_name: '옷 A' }] };
    },
    async replayIds() {
      calls.push('replay');
      this.left -= 1;
      return { replay_list: [{ period_no: 3, register_date: '2026-12-15T00:00+09:00', replay_id: 'rp1' }] };
    },
    async practiceResult(id) {
      calls.push('result:' + id);
      this.left -= 1;
      return { register_date: '2026-12-15T00:00+09:00', total_dps: 123456789, total_play_time: 180000, skill_statistic: [{ skill_name: 'A', damage_percent: '12.5%' }, { skill_name: 'B', damage_percent: '40%' }] };
    },
    async union() {
      calls.push('union');
      this.left -= 1;
      return { ranking: opts.ranked === false ? [] : [{ ranking: 5, union_level: 8000, union_power: 150000 }] };
    },
    async achievement() {
      calls.push('achievement');
      this.left -= 1;
      return { ranking: [{ ranking: 9, trophy_grade: '골드', trophy_score: 1000 }] };
    },
    async theseed() {
      calls.push('theseed');
      this.left -= 1;
      return null;
    },
    async popularity() {
      calls.push('popularity');
      this.left -= 1;
      return { popularity: 7 };
    },
    async ability() {
      calls.push('ability');
      this.left -= 1;
      return { ability_grade: '레전드리' };
    },
  };
  return src;
}

// 직업 1위 캐시는 프로세스 메모리 (모든 방 공유) 라 시험마다 비움
test.beforeEach(() => clearClassTopCache());

/** 슬롯이 n (목요일 + n) 인 id 하나 찾기 */
const idWithSlot = (slot: number) => {
  for (let i = 0; ; i++) if (weeklySlot('m' + i) === slot) return 'm' + i;
};

test('요일 분산: 같은 id 는 늘 같은 요일, 여러 id 는 여러 요일', () => {
  assert.equal(weeklySlot('abc'), weeklySlot('abc'));
  const slots = new Set(Array.from({ length: 50 }, (_, i) => weeklySlot('id' + i)));
  assert.ok(slots.size >= 5);
});

test('남은 호출이 문턱 + 멤버 한 묶음 (11) 아래면 0회 (low_budget)', async () => {
  const id = idWithSlot(1);
  const src = fakeSource(WEEKLY_RESERVE_CALLS + WEEKLY_CALLS_PER_MEMBER - 1);
  const member: { id: string; weekly?: WeeklyLog } = { id };
  assert.equal(await collectWeeklyMember(member, 'ocid', '루나', at('2026-12-18'), src), 'low_budget');
  assert.equal(src.calls.length, 0);
  assert.equal(member.weekly, undefined);
});

test('캐릭터당 주 1회: 같은 주 두 번째는 0회, 다음 주 목요일 뒤 자기 요일에 다시', async () => {
  const id = idWithSlot(1);
  const src = fakeSource(900);
  const member: { id: string; weekly?: WeeklyLog } = { id };
  assert.equal(await collectWeeklyMember(member, 'ocid', '루나', at('2026-12-18'), src), 'saved');
  assert.equal(src.calls.length, WEEKLY_CALLS_PER_MEMBER);
  assert.equal(await collectWeeklyMember(member, 'ocid', '루나', at('2026-12-19'), src), 'already');
  assert.equal(await collectWeeklyMember(member, 'ocid', '루나', at('2026-12-23'), src), 'already');
  assert.equal(src.calls.length, WEEKLY_CALLS_PER_MEMBER);
  assert.equal(await collectWeeklyMember(member, 'ocid', '루나', at('2026-12-25'), src), 'saved');
  // 둘째 주는 같은 리플레이라 결과를 다시 안 부름 (최대 - 1)
  assert.equal(src.calls.length, WEEKLY_CALLS_PER_MEMBER * 2 - 1);
  assert.equal(src.calls.filter((c) => c.startsWith('result:')).length, 1);
  assert.deepEqual(member.weekly!.list.map((e) => e.w), ['2026-12-17', '2026-12-24']);
  const e = member.weekly!.list[0];
  assert.deepEqual([e.d, e.worldRank, e.unionPower, e.trophyGrade, e.seedFloor, e.popularity, e.ability], ['2026-12-17', 1234, 150000, '골드', null, 7, '레전드리']);
  // 8c 나머지: 순위 줄의 class_name, sub_class_name 으로 직업 순위 class 인자, 공격대, 캐시 장비, 연무장
  assert.ok(src.calls.includes('job:루나:마법사-비숍'));
  assert.deepEqual([e.jobRank, e.jobClass, e.raid?.sum, e.raid?.top, e.cash], [42, '마법사-비숍', 470, { cls: '비숍', lv: 260 }, ['모자 B', '옷 A']]);
  assert.deepEqual(e.practice, { id: 'rp1', period: 3, date: '2026-12-15', dps: 123456789, ms: 180000, skills: [{ name: 'B', pct: 40 }, { name: 'A', pct: 12.5 }] });
  // 순위 값의 기준일은 순위 API 에 부른 그제 (리뷰 4: 카드 「기준」 이 하루 늦던 것)
  assert.equal(e.rd, '2026-12-16');
});

test('자기 요일 전에는 not_yet, 지나면 그 주 안에 따라잡음. 새벽 2시 전은 안 부름', async () => {
  const id = idWithSlot(3);
  assert.equal(weeklyDue(undefined, id, at('2026-12-19')), false); // 목 + 2
  assert.equal(weeklyDue(undefined, id, at('2026-12-20')), true); // 목 + 3
  assert.equal(weeklyDue(undefined, id, at('2026-12-22')), true); // 밀려도 그 주 안
  assert.equal(weeklyDue(undefined, id, at('2026-12-20', 1)), false);
  const src = fakeSource(900);
  assert.equal(await collectWeeklyMember({ id }, 'ocid', '루나', at('2026-12-18'), src), 'not_yet');
  assert.equal(src.calls.length, 0);
});

test('순위 밖이면 null (순위 밖), 월드가 없으면 월드 순위를 안 부름', async () => {
  const id = idWithSlot(1);
  const src = fakeSource(900, { ranked: false });
  const member: { id: string; weekly?: WeeklyLog } = { id };
  await collectWeeklyMember(member, 'ocid', '', at('2026-12-18'), src);
  assert.equal(member.weekly!.list[0].worldRank, null);
  assert.equal(member.weekly!.list[0].unionRank, null);
  assert.ok(!src.calls.some((c) => c.startsWith('overall')));
  assert.ok(!src.calls.some((c) => c.startsWith('job')));
});

test('직업 순위: 순위 줄이 빈 배열이어도 basic 직업 이름으로 class 인자, 빈 응답은 null', async () => {
  const id = idWithSlot(1);
  const src = fakeSource(900, { ranked: false });
  const member: { id: string; weekly?: WeeklyLog } = { id };
  await collectWeeklyMember(member, 'ocid', '루나', at('2026-12-18'), src, WEEKLY_RESERVE_CALLS, '아란');
  assert.ok(src.calls.includes('job:루나:아란-전체 전직'));
  assert.equal(member.weekly!.list[0].jobRank, null);
  assert.equal(member.weekly!.list[0].jobClass, '아란-전체 전직');
});

test('한 바퀴: 문턱에 닿으면 멈추고 저장, 숨긴 멤버와 ocid 없는 멤버 건너뜀', async () => {
  const ids = Array.from({ length: 300 }, (_, i) => 'z' + i).filter((x) => weeklySlot(x) === 1).slice(0, 4);
  assert.equal(ids.length, 4);
  const members = ids.map((id) => ({ id, ocid: 'o-' + id, world: '루나', series: [] as Array<{ world?: string }>, weekly: undefined as WeeklyLog | undefined }));
  members.push({ id: 'hidden', ocid: 'o', world: '', series: [], weekly: undefined, hidden: true } as never);
  members.push({ id: 'noocid', world: '', series: [], weekly: undefined } as never);
  let saves = 0;
  // 두 명분만 남은 예산
  const src = fakeSource(WEEKLY_RESERVE_CALLS + WEEKLY_CALLS_PER_MEMBER * 2);
  const lines: string[] = [];
  const done = await runWeeklyPass({ dailyOrder: () => ['r1'], getRoom: () => ({ members }), persist: () => void (saves += 1) }, at('2026-12-18'), (l) => lines.push(l), () => false, src);
  assert.equal(done, 2);
  // 둘째 멤버는 같은 월드, 같은 직업 1위를 캐시에서 (넥슨 1회 덜)
  assert.equal(src.calls.length, WEEKLY_CALLS_PER_MEMBER * 2 - 1);
  assert.equal(src.calls.filter((c) => c.startsWith('top:')).length, 1);
  assert.equal(saves, 1);
  assert.match(lines[0], /주간 계정 2026-12-18: 멤버 2명, 넥슨 호출 23회, 멈춤 budget/);
});

test('처음부터 문턱 아래면 한 번도 안 부름, 저장소에 nexon 이 없으면 (가짜) 건너뜀', async () => {
  const src = fakeSource(WEEKLY_RESERVE_CALLS);
  const members = [{ id: idWithSlot(1), ocid: 'o', world: '루나', series: [] }];
  assert.equal(await runWeeklyPass({ dailyOrder: () => ['r1'], getRoom: () => ({ members }), persist: () => {} }, at('2026-12-18'), () => {}, () => false, src), 0);
  assert.equal(src.calls.length, 0);
  assert.equal(await runWeeklyPass({ dailyOrder: () => ['r1'] }, at('2026-12-18'), () => {}, () => false), 0);
});

test('요일은 금요일부터 수요일 (1..6), 목요일은 안 씀', () => {
  const slots = new Set(Array.from({ length: 200 }, (_, i) => weeklySlot('s' + i)));
  assert.deepEqual([...slots].sort(), [1, 2, 3, 4, 5, 6]);
});

test('일시 오류: 그 주 두 번 실패하면 그 주는 건너뜀, 키 없는 저장소는 안 부름', async () => {
  const id = idWithSlot(1);
  const src = fakeSource(900);
  src.union = async () => {
    src.left -= 1;
    throw new Error('transient');
  };
  const members = [{ id, ocid: 'o', world: '루나', series: [] as Array<{ world?: string }>, weekly: undefined as WeeklyLog | undefined }];
  const host = { dailyOrder: () => ['r1'], getRoom: () => ({ members }), persist: () => {} };
  await runWeeklyPass(host, at('2026-12-18'), () => {}, () => false, src);
  assert.equal(members[0].weekly!.fetchedWeek, undefined);
  await runWeeklyPass(host, at('2026-12-19'), () => {}, () => false, src);
  assert.equal(members[0].weekly!.fetchedWeek, '2026-12-17');
  const before = src.left;
  await runWeeklyPass(host, at('2026-12-20'), () => {}, () => false, src);
  assert.equal(src.left, before);
  // 진짜 저장소 모양이지만 키가 없으면 0
  assert.equal(await runWeeklyPass({ ...host, nexon: { hasKey: false } as never }, at('2026-12-18'), () => {}, () => false), 0);
});

test('매일 수집은 주간 계정을 방을 다 돈 뒤에 부르고, 가짜 저장소 (getRoom 없음) 에서는 그냥 끝남', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-weekly-'));
  const order: string[] = [];
  const store = { dailyOrder: () => ['a', 'b'], runDaily: async (c: string) => (order.push(c), 'ok' as const), budgetLeft: 900 };
  const daily = new DailyCollector(store, path.join(dir, 'daily.json'), () => at('2026-12-17', 4), () => {});
  await daily.tick();
  assert.deepEqual(order, ['a', 'b']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('직업 1위 (2차 B6): 같은 주 같은 월드, 같은 직업은 모든 방이 한 번만, 다른 직업은 따로, 1위 아닌 첫 줄은 null', async () => {
  const id = idWithSlot(1);
  const src = fakeSource(900);
  const a: { id: string; weekly?: WeeklyLog } = { id };
  const b: { id: string; weekly?: WeeklyLog } = { id };
  await collectWeeklyMember(a, 'o1', '루나', at('2026-12-18'), src);
  await collectWeeklyMember(b, 'o2', '루나', at('2026-12-18'), src);
  assert.deepEqual(src.calls.filter((c) => c.startsWith('top:')), ['top:루나:마법사-비숍']);
  assert.deepEqual(a.weekly!.list[0].jobTop, { lv: 290, exp: 1000, rd: '2026-12-16' });
  assert.deepEqual(b.weekly!.list[0].jobTop, { lv: 290, exp: 1000, rd: '2026-12-16' });
  // 다른 월드는 다른 열쇠
  const c: { id: string; weekly?: WeeklyLog } = { id };
  await collectWeeklyMember(c, 'o3', '스카니아', at('2026-12-18'), src);
  assert.equal(src.calls.filter((x) => x.startsWith('top:')).length, 2);
  // 1위가 아닌 응답 (빈 배열) 은 null 로 저장하고 같은 주에 다시 안 부름
  clearClassTopCache();
  src.classTop = async () => (src.left--, src.calls.push('top:x'), { ranking: [] });
  const d: { id: string; weekly?: WeeklyLog } = { id };
  const e: { id: string; weekly?: WeeklyLog } = { id };
  await collectWeeklyMember(d, 'o4', '루나', at('2026-12-18'), src);
  await collectWeeklyMember(e, 'o5', '루나', at('2026-12-18'), src);
  assert.equal(d.weekly!.list[0].jobTop, null);
  assert.equal(src.calls.filter((x) => x === 'top:x').length, 1);
  // 빈 응답은 그날만: 다음 날 다른 멤버는 다시 부름
  const f: { id: string; weekly?: WeeklyLog } = { id };
  await collectWeeklyMember(f, 'o6', '루나', at('2026-12-19'), src);
  assert.equal(src.calls.filter((x) => x === 'top:x').length, 2);
});

test('직업 1위 기준일: 같은 주 뒤 요일 멤버도 처음 받은 날의 rd', async () => {
  const src = fakeSource(900);
  const a: { id: string; weekly?: WeeklyLog } = { id: idWithSlot(1) };
  const b: { id: string; weekly?: WeeklyLog } = { id: idWithSlot(3) };
  await collectWeeklyMember(a, 'o1', '루나', at('2026-12-18'), src);
  await collectWeeklyMember(b, 'o2', '루나', at('2026-12-20'), src);
  assert.equal(b.weekly!.list[0].jobTop!.rd, '2026-12-16');
  assert.equal(b.weekly!.list[0].rd, '2026-12-18');
});

test('코디 (2차 B22): 프리셋 칸이 먼저, 프리셋에 없는 슬롯만 기본에서. 코디는 가장 최근 주에만 남김', async () => {
  const id = idWithSlot(1);
  const src = fakeSource(900);
  src.cashitem = async () => {
    src.left -= 1;
    return {
      preset_no: 2,
      cash_item_equipment_base: [{ cash_item_equipment_part: '눈장식', cash_item_equipment_slot: '눈장식', cash_item_name: '투명 안경' }, { cash_item_equipment_part: '반지', cash_item_equipment_slot: '반지1', cash_item_name: '명찰 반지' }],
      cash_item_equipment_preset_1: [{ cash_item_equipment_part: '모자', cash_item_equipment_slot: '모자', cash_item_name: '안 입은 모자' }],
      cash_item_equipment_preset_2: [{ cash_item_equipment_part: '신발', cash_item_equipment_slot: '신발', cash_item_name: '별빛 걸음' }, { cash_item_equipment_part: '눈장식', cash_item_equipment_slot: '눈장식', cash_item_name: '매력 안경' }, { cash_item_equipment_part: '모자', cash_item_equipment_slot: '모자', cash_item_name: '로얄 모자' }],
    };
  };
  const m: { id: string; weekly?: WeeklyLog } = { id };
  await collectWeeklyMember(m, 'o', '루나', at('2026-12-18'), src);
  const e = m.weekly!.list[0];
  assert.deepEqual(e.outfit, [{ p: '모자', n: '로얄 모자' }, { p: '눈장식', n: '매력 안경' }, { p: '신발', n: '별빛 걸음' }, { p: '반지', n: '명찰 반지' }]);
  // 패션왕 비교도 입은 것 기준 (프리셋을 쓰는 캐릭터의 기본 칸만 보던 것)
  assert.deepEqual(e.cash, ['로얄 모자', '매력 안경', '명찰 반지', '별빛 걸음']);
  await collectWeeklyMember(m, 'o', '루나', at('2026-12-25'), src);
  assert.equal(m.weekly!.list[0].outfit, undefined);
  assert.equal(m.weekly!.list[1].outfit!.length, 4);
});

test('코디: 이번 주 캐시 장비 응답이 없으면 (4xx) 앞 주 코디를 이어 받음', async () => {
  const src = fakeSource(900);
  const m: { id: string; weekly?: WeeklyLog } = { id: idWithSlot(1) };
  await collectWeeklyMember(m, 'o', '루나', at('2026-12-18'), src);
  src.cashitem = async () => (src.left--, null);
  await collectWeeklyMember(m, 'o', '루나', at('2026-12-25'), src);
  assert.equal(m.weekly!.list[0].outfit, undefined);
  assert.deepEqual(m.weekly!.list[1].outfit, [{ p: '모자', n: '모자 B' }, { p: '한벌옷', n: '옷 A' }]);
  assert.equal(m.weekly!.list[1].cash, null);
});

test('429 가 몰려도 멤버 하나가 쓰는 예산은 문턱 (12) 안 (점검 7차 하4: 시도마다 다시 불러 최대 48)', async () => {
  const id = idWithSlot(1);
  let fetches = 0;
  const client = new NexonMapleClient('k', async () => {
    fetches += 1;
    return { status: 429, json: async () => ({}), headers: new Headers({ 'retry-after': '0.001' }) };
  }, 0, 900, '');
  const src = nexonWeeklySource(client);
  // 주간 호출 하나 = 넥슨 한 번 (429 를 다시 부르지 않음)
  await assert.rejects(src.overall('루나', 'ocid', '2026-12-16'));
  assert.equal(fetches, 1);
  fetches = 0;
  const member: { id: string; weekly?: WeeklyLog } = { id };
  await assert.rejects(collectWeeklyMember(member, 'ocid', '루나', at('2026-12-18'), src, 0));
  assert.ok(fetches >= 1 && fetches <= WEEKLY_CALLS_PER_MEMBER, String(fetches));
  assert.equal(900 - client.callsLeft, fetches + 1);
  // 다른 경로 (매일 수집, 상세) 는 429 재시도 그대로
  let n = 0;
  const daily = new NexonMapleClient('k', async () => ({ status: n++ < 2 ? 429 : 200, json: async () => ({ ok: 1 }), headers: new Headers({ 'retry-after': '0.001' }) }), 0, 900, '');
  assert.deepEqual(await daily.get('/x', {}), { ok: 1 });
  assert.equal(900 - daily.callsLeft, 3);
});
