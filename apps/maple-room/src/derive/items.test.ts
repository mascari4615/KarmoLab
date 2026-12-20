import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseEquipment, parseOptionLine, judgeOption, diffEquipment, newsFeed, compareItems,
  flameScore, flameUnit, lookupJob, inferJob, JOB_TABLE,
} from './items.ts';

const fx = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'equipment');
const raw = (slug: string) => JSON.parse(readFileSync(join(fx, `${slug}.json`), 'utf8'));
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
// 실제 응답 셋 (닉네임은 지움): a 배틀메이지, b 메카닉, c 보우마스터
const NAMES: Record<string, string> = { a: '친구A', b: '친구B', c: '친구C' };

/** 원본 응답의 현재 장비와 모든 프리셋에서 같은 이름 장비를 고친다 (실제 응답처럼 프리셋에도 반영). */
function editItem(r: any, slot: string, fn: (it: any) => void) {
  for (const key of ['item_equipment', 'item_equipment_preset_1', 'item_equipment_preset_2', 'item_equipment_preset_3']) {
    for (const it of r[key] ?? []) if (it.item_equipment_slot === slot) fn(it);
  }
}
function removeItem(r: any, slot: string) {
  for (const key of ['item_equipment', 'item_equipment_preset_1', 'item_equipment_preset_2', 'item_equipment_preset_3']) {
    r[key] = (r[key] ?? []).filter((it: any) => it.item_equipment_slot !== slot);
  }
}

// --- 파싱 -----------------------------------------------------------------

test('실제 응답의 모든 잠재 줄이 정규식으로 갈린다', () => {
  for (const slug of Object.keys(NAMES)) {
    const e = parseEquipment(raw(slug));
    assert.ok(Object.keys(e.current).length >= 20, `${slug} 슬롯 수`);
    for (const m of [e.current, ...Object.values(e.presets)]) {
      for (const it of Object.values(m)) {
        for (const l of [...it.pot, ...it.add]) {
          assert.notEqual(l.value, 0, `값 파싱 실패: ${l.raw}`);
        }
      }
    }
  }
});

test('줄 형식: 퍼센트, 고정값, 초, 렙당, 옛 콜론 형식', () => {
  assert.deepEqual(parseOptionLine('보스 몬스터 데미지 +40%'), { raw: '보스 몬스터 데미지 +40%', name: '보스 몬스터 데미지', stat: 'BOSS', value: 40, unit: '%' });
  assert.equal(parseOptionLine('공격력 +10')!.unit, '');
  assert.equal(parseOptionLine('공격력 +10')!.stat, 'ATT');
  const cd = parseOptionLine('스킬 재사용 대기시간 -2초')!;
  assert.equal(cd.stat, 'COOLDOWN'); assert.equal(cd.value, -2); assert.equal(cd.unit, '초');
  const pl = parseOptionLine('캐릭터 기준 10레벨 당 DEX +2')!;
  assert.equal(pl.perLevel, 10); assert.equal(pl.stat, 'DEX'); assert.equal(pl.value, 2);
  assert.equal(parseOptionLine('STR : +12%')!.value, 12);
  assert.equal(parseOptionLine('최대 HP +9%')!.stat, 'HP');
  assert.equal(parseOptionLine(null), null);
});

test('parseEquipment 정규화 값', () => {
  const n = parseEquipment(raw('a'));
  assert.equal(n.cls, '배틀메이지');
  assert.equal(n.presetNo, 1);
  const w = n.current['무기'];
  assert.equal(w.name, '도전자의 스펠링스태프');
  assert.equal(w.star, 18);
  assert.equal(w.level, 160);
  assert.equal(w.potGrade, '레전드리');
  assert.equal(w.addGrade, '유니크');
  assert.equal(w.add.length, 2);
  assert.deepEqual(w.flame, { magic_power: 98, boss_damage: 10, damage: 5, all_stat: 5 });
  assert.equal(w.total.magic_power, 573);
  assert.equal(n.current['반지1'].potGrade, null);
  assert.equal(n.title, '쑥쑥 새싹');
});

// --- 판정 -----------------------------------------------------------------

test('judgeOption: 실제 무기 보공 방무 마% = 3유효', () => {
  const w = parseEquipment(raw('a')).current['무기'];
  const j = judgeOption(w.pot, '배틀메이지', { slot: '무기', grade: w.potGrade });
  assert.deepEqual(j.labels, ['3유효']);
  assert.equal(j.tier, 'great');
  assert.equal(j.score, 3 * 10 + 40 + 30 + 9);
});

test('judgeOption: 주스탯 문턱 느슨하게 (레전드리 27, 유니크 18, 에픽 12, 33 이상 great), 올스탯은 1로', () => {
  const L = (...s: string[]) => s.map((x) => parseOptionLine(x)!);
  assert.deepEqual(judgeOption(L('INT +9%', 'INT +9%', 'INT +9%'), '배틀메이지', { slot: '모자', grade: '레전드리' }).labels, ['주스탯 27%']);
  assert.deepEqual(judgeOption(L('INT +9%', 'INT +9%', 'DEX +6%'), '배틀메이지', { slot: '모자', grade: '레전드리' }).labels, []);
  assert.deepEqual(judgeOption(L('INT +9%', 'INT +6%', 'INT +3%'), '배틀메이지', { slot: '상의', grade: '유니크' }).labels, ['주스탯 18%']);
  assert.deepEqual(judgeOption(L('INT +6%', 'INT +3%', 'INT +3%'), '배틀메이지', { slot: '하의', grade: '에픽' }).labels, ['주스탯 12%']);
  assert.deepEqual(judgeOption(L('INT +6%', 'INT +3%', 'STR +3%'), '배틀메이지', { slot: '하의', grade: '에픽' }).labels, []);
  const a = judgeOption(L('INT +12%', 'INT +9%', 'INT +9%'), '배틀메이지', { slot: '모자', grade: '레전드리' });
  assert.deepEqual(a.labels, ['주스탯 30%']); assert.equal(a.tier, 'good');
  const b = judgeOption(L('INT +12%', 'INT +12%', '올스탯 +9%'), '배틀메이지', { slot: '상의', grade: '레전드리' });
  assert.deepEqual(b.labels, ['주스탯 33%']); assert.equal(b.tier, 'great');
  const c = judgeOption(L('DEX +12%', 'DEX +9%', 'DEX +9%'), '배틀메이지', { slot: '모자', grade: '레전드리' });
  assert.equal(c.validCount, 0, '남의 주스탯은 무효');
});

test('judgeOption: 크뎀, 쿨감, 메획, 공%', () => {
  const L = (...s: string[]) => s.map((x) => parseOptionLine(x)!);
  assert.deepEqual(judgeOption(L('크리티컬 데미지 +8%', '크리티컬 데미지 +8%', '크리티컬 데미지 +8%'), '보우마스터', { slot: '장갑', grade: '레전드리' }).labels, ['크뎀 3줄']);
  assert.deepEqual(judgeOption(L('크리티컬 데미지 +8%', '크리티컬 데미지 +8%', 'DEX +9%'), '보우마스터', { slot: '장갑', grade: '레전드리' }).labels, ['쌍크뎀']);
  assert.deepEqual(judgeOption(L('스킬 재사용 대기시간 -2초', '스킬 재사용 대기시간 -2초', 'DEX +9%'), '보우마스터', { slot: '모자', grade: '레전드리' }).labels, ['쿨4']);
  assert.deepEqual(judgeOption(L('메소 획득량 +20%', '메소 획득량 +15%', '메소 획득량 +15%'), '보우마스터', { slot: '반지1', grade: '레전드리' }).labels, ['3메']);
  assert.deepEqual(judgeOption(L('공격력 +12%', '공격력 +9%', '공격력 +9%'), '보우마스터', { slot: '무기', grade: '레전드리' }).labels, ['3공']);
  assert.deepEqual(judgeOption(L('마력 +12%', '마력 +9%', '마력 +9%'), '배틀메이지', { slot: '무기', grade: '레전드리' }).labels, ['3마']);
});

test('judgeOption: 에디셔널 공 고정값과 주스탯%', () => {
  const L = (...s: string[]) => s.map((x) => parseOptionLine(x)!);
  const j = judgeOption(L('공격력 +12', '공격력 +10', 'DEX +6%'), '보우마스터', { slot: '장갑', grade: '유니크', kind: 'add' });
  assert.deepEqual(j.labels, ['에디 공 22']);
});

test('직업 표: 확인된 셋과 공백 차이, 미등록 직업은 잠재로 추정', () => {
  assert.deepEqual(lookupJob('메카닉'), { main: ['DEX'], atk: 'ATT' });
  assert.deepEqual(lookupJob('배틀메이지'), { main: ['INT'], atk: 'MATT' });
  assert.deepEqual(lookupJob('아크메이지(불, 독)'), { main: ['INT'], atk: 'MATT' });
  assert.equal(lookupJob('데몬어벤져')!.main[0], 'HP');
  assert.equal(lookupJob('제논')!.main.length, 3);
  const n = parseEquipment(raw('a'));
  assert.deepEqual(inferJob('미래의신직업', Object.values(n.current)), { main: ['INT'], atk: 'MATT' });
  // 최종 48 + 모험가 1~3차 37 (주스탯 없는 초보자 등은 뺌)
  assert.equal(Object.keys(JOB_TABLE).length, 85);
  assert.deepEqual(lookupJob('레테'), { main: ['INT'], atk: 'MATT' });
  assert.deepEqual(lookupJob('매지션'), { main: ['INT'], atk: 'MATT' });
  assert.deepEqual(lookupJob('위자드(썬,콜)'), { main: ['INT'], atk: 'MATT' });
  assert.deepEqual(lookupJob('세미듀어러'), { main: ['LUK'], atk: 'ATT' });
  assert.equal(lookupJob('초보자'), null);
  assert.equal(lookupJob('전사'), null, '전사는 class_name 묶음 이름이라 character_class 로 안 옴');
});

// --- 추옵 -----------------------------------------------------------------

test('추옵 단계당 수치가 실제 응답과 맞다 (160제 3단계 DEX 42 = 27 + 15)', () => {
  const u = flameUnit(160);
  assert.equal(u.single, 9); assert.equal(u.double, 5);
  const shoe = parseEquipment(raw('b')).current['신발'];
  assert.equal(shoe.flame.dex, u.single * 3 + u.double * 3);
  assert.equal(shoe.flame.str, u.double * 3);
  const hat150 = parseEquipment(raw('a')).current['모자'];
  assert.equal(hat150.flame.int, flameUnit(150).single * 5 + flameUnit(150).double * 5);
});

test('flameScore: 환산과 급 판정, 무기는 수치만', () => {
  const n = parseEquipment(raw('a')).current;
  const s = flameScore(n['신발'], '배틀메이지');
  assert.equal(s.score, 70 + 5 * 4 + 5 * 10); assert.equal(s.tier, 'great');
  const t = flameScore(parseEquipment(raw('b')).current['신발'], '메카닉');
  assert.equal(t.score, 42 + 3 * 4 + 3 * 10); assert.equal(t.tier, 'none');
  const w = flameScore(n['무기'], '배틀메이지');
  assert.equal(w.score, null); assert.deepEqual(w.weapon, { atk: 98, boss: 10, dmg: 5 });
  assert.equal(flameScore(n['신발'], '데몬어벤져').score, null);
});

// --- 변화 감지 --------------------------------------------------------------

test('같은 응답끼리는 사건 0개 (세 명 모두)', () => {
  for (const slug of Object.keys(NAMES)) {
    assert.deepEqual(diffEquipment(parseEquipment(raw(slug)), parseEquipment(raw(slug))), []);
  }
});

test('프리셋 교체는 사건 아님 (친구A 1번에서 2번, 실제로 반지1, 펜던트2, 훈장이 다름)', () => {
  const y = raw('a');
  const t = clone(y);
  t.preset_no = 2;
  t.item_equipment = clone(t.item_equipment_preset_2);
  const ev = diffEquipment(parseEquipment(y), parseEquipment(t));
  assert.deepEqual(ev, []);
});

test('프리셋 정보가 없는 응답에서 슬롯 맞바꿈 (반지2 와 반지3) 은 사건 아님', () => {
  const y = raw('b');
  for (const k of [1, 2, 3]) delete y[`item_equipment_preset_${k}`];
  const t = clone(y);
  const r2 = t.item_equipment.find((i: any) => i.item_equipment_slot === '반지2');
  const r3 = t.item_equipment.find((i: any) => i.item_equipment_slot === '반지3');
  r2.item_equipment_slot = '반지3'; r3.item_equipment_slot = '반지2';
  assert.deepEqual(diffEquipment(parseEquipment(y), parseEquipment(t)), []);
});

test('프리셋이 있는 응답에서도 반지 맞바꿈은 사건 아님', () => {
  const y = raw('a');
  const t = clone(y);
  for (const key of ['item_equipment', 'item_equipment_preset_1']) {
    for (const it of t[key]) {
      if (it.item_equipment_slot === '반지3') it.item_equipment_slot = '반지4';
      else if (it.item_equipment_slot === '반지4') it.item_equipment_slot = '반지3';
    }
  }
  assert.deepEqual(diffEquipment(parseEquipment(y), parseEquipment(t)), []);
});

test('스타포스 파괴 추정 (b): 같은 이름, 별 급락, 잠재와 추옵 모두 바뀜', () => {
  const y = raw('a');
  const t = clone(y);
  editItem(t, '무기', (it) => {
    it.starforce = '0';
    it.potential_option_grade = '레어'; it.potential_option_1 = '마력 +3%'; it.potential_option_2 = 'INT +6'; it.potential_option_3 = null;
    it.item_add_option.magic_power = '40';
  });
  const ev = diffEquipment(parseEquipment(y), parseEquipment(t));
  assert.equal(ev[0].kind, 'destroy_suspect');
  assert.equal(ev[0].score, 90);
  const news = newsFeed('친구A', ev);
  assert.equal(news[0].text, '친구A 무기 파괴 추정 (도전자의 스펠링스태프 18성, 지금 0성)');
});

test('스타포스 파괴 추정 (a): 18성 모자가 모든 프리셋에서 사라짐', () => {
  const y = raw('a');
  const t = clone(y);
  removeItem(t, '모자');
  const ev = diffEquipment(parseEquipment(y), parseEquipment(t));
  assert.equal(ev.length, 1);
  assert.equal(ev[0].kind, 'destroy_suspect');
  assert.equal(newsFeed('친구A', ev)[0].text, '친구A 모자 파괴 추정 (도전자의 모자 18성, 지금 비어 있음)');
});

test('스타포스 하락 (같은 개체, 잠재 그대로)', () => {
  const y = raw('b');
  const t = clone(y);
  editItem(t, '장갑', (it) => { it.starforce = '16'; });
  const ev = diffEquipment(parseEquipment(y), parseEquipment(t));
  assert.deepEqual(ev.map((e) => [e.kind, e.before, e.after]), [['star_down', 17, 16]]);
});

test('스타포스 22성 고지와 잠재 레전드리 달성 소식', () => {
  const y = raw('b');
  const t = clone(y);
  editItem(t, '장갑', (it) => { it.starforce = '22'; });
  editItem(t, '무기', (it) => {
    it.potential_option_grade = '레전드리';
    it.potential_option_1 = '공격력 +12%'; it.potential_option_2 = '보스 몬스터 데미지 +35%'; it.potential_option_3 = '몬스터 방어율 무시 +30%';
  });
  const ev = diffEquipment(parseEquipment(y), parseEquipment(t));
  const news = newsFeed('친구B', ev);
  assert.deepEqual(news.map((n) => [n.text, n.score]), [
    ['친구B 장갑 22성', 100],
    ['친구B 무기 레전드리 달성, 3유효', 80],
  ]);
});

test('잠재 재설정: 크뎀 3줄과 점수 하락 놀림', () => {
  const y = raw('c');
  const t = clone(y);
  editItem(t, '장갑', (it) => {
    it.potential_option_grade = '레전드리';
    it.potential_option_1 = '크리티컬 데미지 +8%'; it.potential_option_2 = '크리티컬 데미지 +8%'; it.potential_option_3 = '크리티컬 데미지 +8%';
  });
  const y2 = clone(t);
  const ev = diffEquipment(parseEquipment(y), parseEquipment(t));
  assert.equal(newsFeed('친구C', ev)[0].text, '친구C 장갑 레전드리 달성, 크뎀 3줄');
  // 다음 날 같은 등급에서 나쁜 줄로 재설정
  const t2 = clone(y2);
  editItem(t2, '장갑', (it) => { it.potential_option_1 = '방어력 +12%'; it.potential_option_2 = '최대 MP +9%'; it.potential_option_3 = 'DEX +9%'; });
  const ev2 = diffEquipment(parseEquipment(y2), parseEquipment(t2));
  assert.deepEqual(ev2.map((e) => [e.kind, e.score]), [['pot_reset', 20]]);
  assert.equal(newsFeed('친구C', ev2)[0].text, '친구C 장갑 잠재 재설정');
});

test('추옵 변경과 상위 장비 교체', () => {
  const y = raw('b');
  const t = clone(y);
  editItem(t, '신발', (it) => { it.item_add_option.dex = '90'; it.item_add_option.all_stat = '6'; });
  editItem(t, '보조무기', (it) => { it.item_name = '새 매그넘'; it.item_base_option.base_equipment_level = 140; });
  const ev = diffEquipment(parseEquipment(y), parseEquipment(t));
  const kinds = ev.map((e) => e.kind).sort();
  assert.deepEqual(kinds, ['flame_change', 'replace_up']);
  const f = ev.find((e) => e.kind === 'flame_change')!;
  assert.equal(f.before, 84); assert.equal(f.after, 90 + 12 + 60); assert.equal(f.score, 50);
  assert.ok(newsFeed('친구B', ev).some((n) => n.text === '친구B 신발 추옵 84추에서 162추'));
});

// --- 비교 -----------------------------------------------------------------

test('compareItems: 친구A 대 친구B', () => {
  const r = compareItems(parseEquipment(raw('a')), parseEquipment(raw('b')));
  const weapon = r.slots.find((s) => s.slot === '무기')!;
  assert.equal(weapon.winner, 'a'); assert.equal(weapon.reason, '잠재 등급');
  assert.deepEqual(weapon.a!.labels, ['3유효']);
  assert.equal(r.slots[0].slot, '무기');
  assert.ok(r.a.starSum > r.b.starSum);
  assert.equal(r.a.legendary, 4);
});

test('compareItems: 같은 장비면 무승부', () => {
  const r = compareItems(parseEquipment(raw('b')), parseEquipment(raw('c')));
  assert.equal(r.slots.find((s) => s.slot === '모자')!.winner, 'tie');
});
