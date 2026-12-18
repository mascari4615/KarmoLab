/**
 * 모의 방 장비 스냅샷 만들기. 실제 응답 셋 (a, b, c, 닉네임 지움) 을 바탕으로 날짜별 사건을 넣어
 * fixtures/demo-equipment.json ({ [멤버 id]: StoredSnap[] }) 쓰기
 * 실행: node fixtures/equipment/make-demo.ts (apps/maple-room 에서)
 *
 * 사건 (날짜는 demo-room.json 의 마지막 주):
 * - 꾸준토끼 (비숍): 12-12 신발 21성, 12-15 모자 잠재 재설정 주스탯 30%, 12-17 무기 22성
 * - 주말전사 (아델): 12-13 무기 파괴 추정 (17성에서 0성, 잠재와 추옵 바뀜), 12-14 신발 추옵 급 상승, 12-16 장갑 재설정 하락
 * - 잠수함 (나이트로드): 12-11 과 12-17 같음 (소식 없음)
 * - 늦깎이 (카인): 12-12 장갑 레전드리 크뎀 3줄, 12-14 모자 18성, 12-17 모자가 사라짐 (파괴 추정)
 * - 뉴비샛별 (라라): 12-14 반지 상위 교체, 12-15 얼굴장식 유니크, 12-16 귀고리 17성, 12-17 상의 에디셔널 유니크
 * - 오늘시작 (메르세데스, Lv.10): 12-17 한 장뿐, 무기 하나 (비교 카드만)
 * 무기 종류는 직업에 맞춤 (원본 셋은 활, 건, 스태프뿐이라 나이트로드 아대, 아델 튜너, 카인 브레스 슈터로 바꿈)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprintOf, parseEquipment, parseOptionLine, type NormEquipment, type NormItem } from '../../src/derive/items.ts';
import { compactSnap, type StoredSnap } from '../../src/derive/equipment-news.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const load = (t: string): NormEquipment => {
  const e = parseEquipment(JSON.parse(fs.readFileSync(path.join(here, `${t}.json`), 'utf8')));
  // 모의 방은 프리셋 없이 착용 장비만 (파일 크기)
  return { ...e, presets: {} };
};
const clone = <T>(v: T): T => structuredClone(v);
const L = (...s: string[]) => s.map((x) => parseOptionLine(x)!);

function edit(e: NormEquipment, slot: string, fn: (it: NormItem) => void): NormEquipment {
  const next = clone(e);
  const it = next.current[slot];
  if (!it) throw new Error('no slot ' + slot);
  fn(it);
  it.fingerprint = fingerprintOf(it);
  return next;
}
function remove(e: NormEquipment, slot: string): NormEquipment {
  const next = clone(e);
  delete next.current[slot];
  return next;
}
/** 주스탯 바꾸기 (DEX 캐릭터 응답을 STR, LUK 캐릭터로) */
function swapMain(e: NormEquipment, from: string, to: string, cls: string): NormEquipment {
  const next = clone(e);
  next.cls = cls;
  for (const it of Object.values(next.current)) {
    for (const key of ['pot', 'add'] as const) it[key] = it[key].map((l) => (l.stat === from ? parseOptionLine(l.raw.replace(from, to))! : l));
    const lo = from.toLowerCase(), hi = to.toLowerCase();
    if (it.flame[lo] != null) {
      const v = it.flame[lo];
      delete it.flame[lo];
      it.flame[hi] = (it.flame[hi] ?? 0) + v;
    }
    it.fingerprint = fingerprintOf(it);
  }
  return next;
}
const withCls = (e: NormEquipment, cls: string): NormEquipment => ({ ...clone(e), cls });
/** 무기를 직업 무기 종류로 (부위 이름과 아이템 이름) */
const weapon = (e: NormEquipment, part: string): NormEquipment => edit(e, '무기', (it) => { it.part = part; it.name = `도전자의 ${part}`; });

const out: Record<string, StoredSnap[]> = {};
const put = (id: string, d: string, e: NormEquipment) => (out[id] ??= []).push(compactSnap(e, d));

// 1 꾸준토끼 (비숍) <- a
{
  const id = 'demo00000001';
  let e = withCls(load('a'), '비숍');
  put(id, '2026-12-11', e);
  e = edit(e, '신발', (it) => { it.star = 21; });
  put(id, '2026-12-12', e);
  e = edit(e, '모자', (it) => { it.pot = L('INT +12%', 'INT +9%', 'INT +9%'); });
  put(id, '2026-12-15', e);
  e = edit(e, '무기', (it) => { it.star = 22; });
  put(id, '2026-12-17', e);
}
// 2 주말전사 (아델) <- b, DEX 를 STR 로
{
  const id = 'demo00000002';
  let e = weapon(swapMain(load('b'), 'DEX', 'STR', '아델'), '튜너');
  put(id, '2026-12-11', e);
  e = edit(e, '무기', (it) => { it.star = 0; it.potGrade = '레어'; it.pot = L('공격력 +3%', 'STR +3%', '최대 HP +3%'); it.flame = { attack_power: 12, boss_damage: 2 }; });
  put(id, '2026-12-13', e);
  e = edit(e, '신발', (it) => { it.flame = { str: 72, attack_power: 7, all_stat: 6 }; });
  put(id, '2026-12-14', e);
  e = edit(e, '장갑', (it) => { it.pot = L('STR +3%', '최대 HP +3%', '방어력 +3%'); });
  put(id, '2026-12-16', e);
}
// 3 잠수함 (나이트로드) <- c, DEX 를 LUK 로. 변화 없음
{
  const id = 'demo00000003';
  const e = weapon(swapMain(load('c'), 'DEX', 'LUK', '나이트로드'), '아대');
  put(id, '2026-12-11', e);
  put(id, '2026-12-17', e);
}
// 4 늦깎이 (카인) <- c
{
  const id = 'demo00000004';
  let e = weapon(withCls(load('c'), '카인'), '브레스 슈터');
  put(id, '2026-12-11', e);
  e = edit(e, '장갑', (it) => { it.potGrade = '레전드리'; it.pot = L('크리티컬 데미지 +8%', '크리티컬 데미지 +8%', '크리티컬 데미지 +8%'); });
  put(id, '2026-12-12', e);
  e = edit(e, '모자', (it) => { it.star = 18; });
  put(id, '2026-12-14', e);
  e = remove(e, '모자');
  put(id, '2026-12-17', e);
}
// 5 뉴비샛별 (라라) <- a
{
  const id = 'demo00000005';
  let e = withCls(load('a'), '라라');
  put(id, '2026-12-11', e);
  e = edit(e, '반지1', (it) => { it.name = '마이스터링'; it.level = 140; it.potGrade = '에픽'; it.pot = L('INT +6%', 'INT +3%', 'INT +3%'); });
  put(id, '2026-12-14', e);
  e = edit(e, '얼굴장식', (it) => { it.potGrade = '유니크'; it.pot = L('INT +9%', 'INT +6%', 'INT +3%'); });
  put(id, '2026-12-15', e);
  e = edit(e, '귀고리', (it) => { it.star = 17; });
  put(id, '2026-12-16', e);
  e = edit(e, '상의', (it) => { it.addGrade = '유니크'; it.add = L('INT +6%', 'INT +4%', '마력 +10'); });
  put(id, '2026-12-17', e);
}
// 6 오늘시작 (메르세데스) <- c, 한 장뿐
{
  // Lv.10 이라 160제 장비는 못 낌. 무기 하나만, 강화 없음
  const e = withCls(load('c'), '메르세데스');
  const w = e.current['무기'];
  Object.assign(w, { part: '듀얼보우건', name: '듀얼보우건', level: 10, star: 0, potGrade: null, pot: [], addGrade: null, add: [], flame: {}, scroll: 0 });
  w.fingerprint = fingerprintOf(w);
  put('demo00000006', '2026-12-17', { ...e, current: { '무기': w } });
}

const target = path.join(here, '..', 'demo-equipment.json');
fs.writeFileSync(target, JSON.stringify(out));
console.log('wrote', target, fs.statSync(target).size, 'bytes');
