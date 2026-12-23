import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { groupByDate, newsFeed } from './news.ts';
import { bumpHexa, bumpSymbols, demoInput, demoRoom, fixture, member, mk, seasonOpts } from './test-helpers.ts';

test('모의 방 최근 7일 소식: 고지 도착이 맨 위, 점수 내림차순', () => {
  const feed = newsFeed(demoRoom());
  assert.equal(feed[0].text, '꾸준토끼 260 도착 (방 2착)');
  for (let i = 1; i < feed.length; i++) assert.ok(feed[i - 1].score >= feed[i].score);
  assert.ok(feed.every((n) => n.d >= '2026-12-11' && n.d <= '2026-12-17'));
  // 고지와 같은 날 레벨업 소식은 겹치지 않게 뺌
  assert.ok(!feed.some((n) => n.kind === 'level_up' && n.d === '2026-12-17' && n.memberId === 'demo00000001'));
  assert.ok(feed.some((n) => n.text === '늦깎이 Lv.259 달성'));
  // 마지막 날 늦깎이가 쉬는 주말전사를 넘음, 주말마다 주말전사와 꾸준토끼가 자리를 바꿈
  assert.ok(feed.some((n) => n.d === '2026-12-17' && n.text === '늦깎이가 주말전사를 추월'));
  assert.ok(feed.some((n) => n.d === '2026-12-13' && n.text === '주말전사가 꾸준토끼를 추월'));
  assert.ok(feed.some((n) => n.kind === 'title:mvp'));
  assert.ok(feed.some((n) => n.text === '오늘시작 새 캐릭터 출발 (Lv.10)'));
  assert.equal(newsFeed(demoRoom(), { limit: 10 }).length, 10);
});

test('잠수 3일째, 칭호는 새로 받은 날만', () => {
  const feed = newsFeed(demoRoom(), { from: '2026-11-08', to: '2026-11-12' });
  const idle = feed.filter((n) => n.kind === 'title:idle');
  assert.deepEqual(idle.map((n) => [n.d, n.text]), [['2026-11-10', '[잠수왕] 잠수함 3일째 잠수']]);
  // 주말 몰아치기로 앞선 주말전사를 꾸준토끼가 월요일에 다시 넘음
  assert.deepEqual(feed.slice(0, 2).map((n) => [n.d, n.text]), [['2026-11-09', '꾸준토끼가 주말전사를 추월'], ['2026-11-08', '주말전사가 꾸준토끼를 추월']]);
  assert.equal(feed[2].kind, 'title:idle');
});

test('추월, 역주행, 심볼, 헥사, 장비가 한 피드로', () => {
  const input = demoInput();
  member(input, '늦깎이').series.push({ d: '2026-12-18', lv: 260, rate: 15, power: 46000000, union: 5310 });
  member(input, '주말전사').series.push({ d: '2026-12-18', lv: 259, rate: 30.013, power: 48560000, union: 6550 });
  member(input, '잠수함').series.push({ d: '2026-12-18', lv: 266, rate: 70.1, power: 102326310, union: 9349 });
  const rabbit = member(input, '꾸준토끼');
  const sym = fixture('nongkkeun-symbol-equipment.json');
  const hexa = fixture('nongkkeun-hexamatrix.json');
  rabbit.series.at(-1)!.symbols = sym;
  rabbit.series.at(-1)!.hexa = hexa;
  rabbit.series.push({ d: '2026-12-18', lv: 260, rate: 12, power: 69000000, union: 8230, symbols: bumpSymbols(sym, { '세르니움': { level: 6, growth: 0 } }), hexa: bumpHexa(hexa, { '크림슨 팩텀': 2 }) });
  const equip = [
    { d: '2026-12-18', memberId: 'demo00000001', line: { text: '꾸준토끼 무기 22성', score: 100, kind: 'star_up' } },
    { d: '2026-12-01', memberId: 'demo00000001', line: { text: '범위 밖', score: 100, kind: 'star_up' } },
  ];
  const feed = newsFeed(buildRoom(input, seasonOpts), { equip });
  const texts = feed.map((n) => n.text);
  // 아침 신문 순서: 레벨 고지 > 장비 대박 > 추월
  assert.equal(texts[0], '늦깎이 260 도착 (방 3착)');
  assert.equal(texts[1], '꾸준토끼 260 도착 (방 2착)');
  assert.equal(texts[2], '꾸준토끼 무기 22성');
  assert.equal(feed[2].kind, 'equip:star_up');
  assert.ok(!texts.includes('범위 밖'));
  const pass = feed.findIndex((n) => n.kind === 'overtake');
  assert.equal(feed[pass].text, '늦깎이가 꾸준토끼를 추월');
  assert.ok(feed.findIndex((n) => n.text.startsWith('꾸준토끼 260 도착')) < pass); // 고지 > 추월
  assert.ok(texts.includes('잠수함 뒷걸음질 (경험치 감소, 사망 추정)'));
  assert.ok(texts.includes('꾸준토끼 세르니움 심볼 Lv.6'));
  assert.ok(texts.includes('꾸준토끼 헥사 크림슨 팩텀 Lv.2'));
  assert.ok(texts.some((t) => t.startsWith('꾸준토끼 오늘 숙제 (추정): 세르니움 완료')));
  const groups = groupByDate(feed);
  assert.equal(groups[0].d, '2026-12-18');
  assert.equal(groups[0].label, '12/18');
});

test('보간한 날의 레벨업은 (추정) 표시', () => {
  const room = buildRoom({ members: [mk('a', [['2026-12-01', 200, 50], ['2026-12-03', 202, 50]]), mk('b', [['2026-12-01', 100, 1], ['2026-12-03', 100, 5]])] });
  const feed = newsFeed(room, { from: '2026-12-01' });
  assert.ok(feed.some((n) => n.text === 'a Lv.201 달성 (추정)' && n.d === '2026-12-02'));
  assert.ok(feed.some((n) => n.text === 'a Lv.202 달성' && n.d === '2026-12-03'));
});

test('첫날 방은 칭호 소식 없음', () => {
  const feed = newsFeed(buildRoom({ members: [mk('a', [['2026-12-17', 200, 1]]), mk('b', [['2026-12-17', 210, 1]])] }));
  assert.deepEqual(feed, []);
});

test('전투력 하루 실종: 떨어진 다음 날 돌아온 것만, 숫자 셋', () => {
  const dips = (powers: Array<number | null>, live = -1) => {
    const m = mk('농끈배메', powers.map((p, i) => [`2026-12-${19 + i}`, 274, 10 + i, p ?? undefined]));
    if (live >= 0) m.series[live].live = true;
    return newsFeed(buildRoom({ members: [m] })).filter((n) => n.kind === 'power_dip').map((n) => [n.d, n.text]);
  };
  const real = [20719647, 30952615, 9121434, 30495491, 31681077];
  assert.deepEqual(dips(real), [['2026-12-22', '농끈배메 전투력 하루 실종: 3,095만, 912만, 3,050만']]);
  assert.deepEqual(dips(real.slice(0, 4), 3), [], '돌아온 날 값이 아직 확정 전');
  assert.deepEqual(dips(real.slice(0, 3)), [], '아직 안 돌아옴');
  assert.deepEqual(dips(real.slice(2)), [], '떨어지기 전날을 모름');
  assert.deepEqual(dips([30952615, null, 30495491]), [], '빈 날');
  assert.deepEqual(dips([32046599, 22925745, 25303470, 25303470, 33959117]), [], '평소 흔들림');
  assert.deepEqual(dips([30952615, 9121434, 20000000]), [], '덜 돌아옴');
  assert.deepEqual(dips([900000, 100000, 900000]), [], '낮은 전투력');
});
