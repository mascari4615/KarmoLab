/**
 * 그마 최소 세팅과 견주기 (gear-goal.ts) 시험. 기준은 브하 영상 12:06 화면
 * - 영상의 세팅 그대로면 모두 통과하고 순서가 끝남
 * - 하나라도 모자라면 그 칸과 그 단계에서 멈춤
 * - 에디 1.5줄은 영상 5:07 의 셋
 * - 제논과 데몬어벤져, 빈 칸, 한벌옷에서도 깨지지 않음
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { gearGoal, oneHalf } from './gear-goal.ts';
import { parseOptionLine, type NormEquipment, type NormItem } from './items.ts';

const lines = (list: string[]) => list.map((x) => parseOptionLine(x)!);
const item = (slot: string, name: string, level: number, star: number, pot: [string, string[]] | null = null, add: [string, string[]] | null = null, part = slot, flame = {}): NormItem => ({
  slot, part, name, level, star, starScroll: false, potGrade: (pot?.[0] ?? null) as never, pot: lines(pot?.[1] ?? []), addGrade: (add?.[0] ?? null) as never, add: lines(add?.[1] ?? []),
  flame, total: {}, scroll: 0, exceptional: 0, soul: null, soulOption: null, goldenHammer: false, fingerprint: '',
});
const gear = (list: NormItem[], cls = '아란'): NormEquipment => ({ date: null, cls, presetNo: 1, current: Object.fromEntries(list.map((x) => [x.slot, x])), presets: {}, title: null });

const U15: [string, string[]] = ['유니크', ['STR +9%', 'STR +6%', '방어력 +100']];
const HALF: [string, string[]] = ['에픽', ['STR +2%', '공격력 +10']];
/** 영상 12:06 의 세팅 (아란) */
const video = (): NormItem[] => [
  item('무기', '제네시스 폴암', 200, 22, ['레전드리', ['보스 몬스터 데미지 +40%', 'DEX +6%', '공격력 +9%']], ['레전드리', ['공격력 +12%']]),
  item('보조무기', '천룡추', 100, 0, ['레전드리', ['공격력 +12%', '보스 몬스터 데미지 +30%', '몬스터 방어율 무시 +30%']], ['에픽', ['공격력 +6%', '공격력 +3%']]),
  item('엠블렘', '골드 메이플리프 엠블렘', 100, 0, ['유니크', ['공격력 +9%', '공격력 +6%']], ['에픽', ['공격력 +6%', '공격력 +3%']]),
  ...['모자', '상의', '하의', '신발', '장갑', '망토', '어깨장식'].map((s) => item(s, `도전자의 ${s}`, 200, 22)),
  item('얼굴장식', '트와일라이트 마크', 140, 18, U15, HALF), item('눈장식', '파풀라투스 마크', 145, 18, U15, HALF), item('귀고리', '에스텔라 이어링', 160, 18, U15, HALF), item('벨트', '분노한 자쿰의 벨트', 150, 18, U15, HALF),
  item('펜던트', '데이브레이크 펜던트', 140, 18, U15, HALF, '펜던트', { str: 60, attack_power: 3, all_stat: 4 }), item('펜던트2', '도미네이터 펜던트', 140, 18, U15, HALF, '펜던트'),
  item('반지1', '여명의 가디언 엔젤 링', 160, 18, U15, HALF, '반지'), item('반지2', '어웨이크 링', 120, 0, ['레전드리', ['STR +12%', 'STR +9%']], HALF, '반지'), item('반지3', '글로리온 링 : 슈프림', 120, 0, ['레전드리', ['STR +12%', 'STR +9%']], HALF, '반지'), item('반지4', '챌린저스 리스트레인트 링', 110, 0, null, null, '반지'),
  item('기계 심장', '플라즈마 하트', 130, 18, ['레전드리', ['STR +12%', 'STR +6%']], HALF), item('포켓 아이템', '핑크빛 성배', 140, 0),
];
const without = (slot: string, next?: NormItem) => [...video().filter((x) => x.slot !== slot), ...(next ? [next] : [])];
const cellOf = (list: NormItem[], k: string, cls?: string) => gearGoal(gear(list, cls), '2026-12-28').cells.find((c) => c.k === k)!;

it('영상의 세팅 그대로면 22칸 모두 통과, 순서 끝', () => {
  const g = gearGoal(gear(video()), '2026-12-28');
  assert.deepEqual(g.cells.filter((c) => !c.ok).map((c) => c.k), []);
  assert.deepEqual([g.done, g.cells.length, g.step, g.armor], [22, 22, 0, [7, 7]]);
  assert.equal(cellOf(video(), '펜던트 2').flame, 109); // 60 + 3x3 + 4x10
});

it('모자란 칸에서 그 단계로', () => {
  const at = (list: NormItem[]) => gearGoal(gear(list), '').step;
  assert.equal(at(without('포켓 아이템')), 1);
  assert.equal(at(without('엠블렘', item('엠블렘', '골드 메이플리프 엠블렘', 100, 0, ['유니크', ['공격력 +6%']], ['에픽', ['공격력 +6%']]))), 2);
  assert.equal(at(without('보조무기', item('보조무기', '블랙 메달', 100, 0))), 3);
  assert.equal(at(without('펜던트', item('펜던트', '데이브레이크 펜던트', 140, 16, U15, HALF))), 4);
  assert.equal(at(without('기계 심장', item('기계 심장', '리튬 하트', 30, 5))), 5);
  assert.equal(at(without('벨트', item('벨트', '골든 클로버 벨트', 140, 15, ['에픽', ['STR +6%']]))), 6);
  assert.equal(at(without('보조무기', item('보조무기', '천룡추', 100, 0, ['유니크', ['공격력 +9%']], ['에픽', ['공격력 +6%']]))), 7);
  // 17성이면 6단계는 끝, 최종 세팅은 아직
  const ear = without('귀고리', item('귀고리', '에스텔라 이어링', 160, 17, U15, HALF));
  assert.deepEqual([at(ear), cellOf(ear, '귀고리').ok], [0, false]);
  assert.equal(at(without('기계 심장', item('기계 심장', '플라즈마 하트', 130, 10, ['레전드리', ['STR +18%']], HALF))), 9);
  assert.equal(at(without('눈장식', item('눈장식', '아쿠아틱 레터 눈장식', 100, 8))), 10);
  assert.equal(at(without('엠블렘', item('엠블렘', '골드 메이플리프 엠블렘', 100, 0, ['유니크', ['공격력 +9%']], ['에픽', ['공격력 +6%']]))), 11);
});

it('에디 1.5줄 (영상 5:07): 주스탯 2%와 공 10, 공 11과 공 10, 주스탯 6%', () => {
  assert.deepEqual([[2, 10], [0, 21], [6, 0], [4, 0], [0, 20], [2, 9], [0, 0]].map(([main, atk]) => oneHalf({ main: main!, atk: atk! })), [true, true, true, false, false, false, false]);
});

describe('다른 경우', () => {
  it('해방 전 무기와 다른 하트는 이름에서 걸림, 다른 주스탯은 안 셈', () => {
    assert.deepEqual([cellOf(without('무기', { ...video()[0]!, name: '도전자의 폴암' }), '무기').need, cellOf(without('기계 심장', { ...video().at(-2)!, name: '페어리 하트' }), '하트').need], ['제네시스 해방', '플라즈마 하트']);
    assert.equal(cellOf(without('벨트', item('벨트', '분노한 자쿰의 벨트', 150, 18, ['유니크', ['INT +9%', 'INT +6%']], HALF)), '벨트').pot![1], false);
  });
  it('사냥 장비는 빼고 봄, 이벤트 링은 좋은 둘', () => {
    const list = without('반지1', item('반지1', '어비스 헌터스 링', 130, 0, null, null, '반지'));
    assert.equal(cellOf(list, '반지').name, null);
    assert.equal(cellOf(without('펜던트', item('펜던트', '정령의 펜던트', 0, 0)), '펜던트 2').name, null);
  });
  it('제논과 데몬어벤져는 등급과 유효 두 줄로', () => {
    const list = without('벨트', item('벨트', '분노한 자쿰의 벨트', 150, 18, ['유니크', ['올스탯 +6%', '올스탯 +3%']], ['에픽', ['올스탯 +2%', '공격력 +10']]));
    assert.equal(cellOf(list, '벨트', '제논').ok, true);
    assert.equal(cellOf(list, '벨트', '제논').flame, null);
  });
  it('별 한계가 목표보다 낮은 장비는 갈아 낄 것부터, 지금 옵션은 안 쳐 줌', () => {
    const eye = cellOf(without('눈장식', item('눈장식', '아쿠아틱 레터 눈장식', 100, 8, U15, HALF)), '눈장식');
    assert.deepEqual([eye.need, eye.pot![1], eye.add![1], eye.ok], ['파풀라투스 마크', false, false, false]);
    assert.equal(cellOf(without('벨트', item('벨트', '골든 클로버 벨트', 140, 15, U15, HALF)), '벨트').need, '');
    assert.equal(cellOf(without('얼굴장식'), '얼굴장식').need, '트와일라이트 마크');
  });
  it('빈 장비와 한벌옷', () => {
    const none = gearGoal(gear([]), '');
    assert.deepEqual([none.done, none.step, none.cells.length], [0, 1, 22]);
    const one = gearGoal(gear([...without('상의').filter((x) => x.slot !== '하의'), item('상의', '아케인셰이드 나이트슈트', 200, 22, null, null, '한벌옷')]), '');
    assert.deepEqual([one.cells.length, one.done, one.armor], [21, 21, [6, 6]]);
  });
});
