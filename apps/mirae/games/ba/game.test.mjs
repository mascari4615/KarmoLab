// 이름과 번호는 지어낸 것. 표의 모양만 실제와 같음
import test from 'node:test';
import assert from 'node:assert/strict';
import game from './game.mjs';
const t = (d) => d + ' 11:00:00',
  pick = (type, ids, a, b) => ({ CategoryType: type, InfoCharacterId: ids, SalePeriodFrom: t(a), SalePeriodTo: t(b) }),
  raid = (n, boss, a, b) => ({ SeasonId: n, OpenRaidBossGroup: [boss], SeasonStartData: t(a), SeasonEndData: t(b) });
const shared = {
  EliminateRaidSeasonManage: [],
  MultiFloorRaidSeasonManage: [],
  TimeAttackDungeonSeasonManage: [],
  TimeAttackDungeon: [],
};
const event = (n, a, b, type = 'Stage') => ({
  EventContentId: n,
  EventContentType: type,
  EventContentOpenTime: t(a),
  EventContentCloseTime: t(b),
});
const db = {
  jp: {
    ...shared,
    ShopRecruit: [
      pick('PickupGacha', [1], '2026-01-07', '2026-01-14'),
      pick('LimitedGacha', [2], '2026-09-02', '2026-09-16'),
      pick('PickupGacha', [1], '2026-09-02', '2026-09-16'),
    ],
    EventContentSeason: [event(850, '2026-09-02', '2026-09-16')],
    RaidSeasonManage: [
      raid(90, 'Alpha', '2026-09-09', '2026-09-16'),
      raid(91, 'Beta', '2026-11-04', '2026-11-11'),
      raid(92, 'Beta', '2026-12-02', '2026-12-09'),
    ],
  },
  global: {
    ...shared,
    ShopRecruit: [
      pick('PickupGacha', [1], '2026-05-05', '2026-05-12'),
      pick('PickupGacha', [1], '2026-05-05', '2026-05-19'),
      pick('PickupGacha', [1], '2026-07-01', '2099-12-31'),
    ],
    EventContentSeason: [
      event(850, '2026-12-15', '2026-12-29'),
      event(850, '2026-12-15', '2027-01-05', 'Shop'),
      event(900850, '2026-12-15', '2026-12-29'),
      event(854, '2026-05-26', '2099-12-31'),
      event(854, '2026-05-26', '2026-06-30', 'Shop'),
      event(808, '2026-05-26', '2099-12-31'),
      event(60015, '2026-05-26', '2026-06-02', 'MiniEvent'),
    ],
    RaidSeasonManage: [raid(88, 'Alpha', '2026-12-22', '2026-12-29')],
  },
};
const names = {
  students: { 1: { Name: '홍길' }, 2: { Name: '임꺽' } },
  localization: { EventName: { 850: '가을 소풍 ~둘째 날~', 854: '큰 싸움' } },
  raids: {
    Raid: [
      { DevName: 'Alpha', Name: '알파', Terrain: ['Indoor'] },
      { DevName: 'Beta', Name: '베타', Terrain: ['Outdoor'] },
    ],
  },
};
const site = (names, old = {}) => ({
  json: async (url) => {
    const [, b, dir, t] = /ba-data\/(\w+)\/(\w+)\/(\w+)ExcelTable/.exec(url) ?? [],
      L = !b ? names[/(\w+)\.min\.json/.exec(url)[1]] : dir === 'DB' ? db[b][t] : old[b]?.[t];
    if (!L) throw Object.assign(new Error(`접속 실패: 404 ${url}`), { net: true });
    return b ? { DataList: L } : L;
  },
});
const get = site(names);
test('겹친 판매 기간은 학생마다 하나로, 상설은 빼고, 자리만 잡힌 보스는 미정으로', async () => {
  const { items, ahead } = await game.read(get),
    kr = items.filter((x) => x.kind === 'pickup');
  assert.deepEqual(
    kr.map((x) => [x.start, x.end, x.names[0].again]),
    [['2026-05-05', '2026-05-19T11:00+09:00', false]],
  );
  assert.deepEqual(
    items.filter((x) => x.kind === 'event').map((x) => [x.id, x.end.slice(0, 10), x.names[0].text, x.names[0].short]),
    [
      ['event:850', '2026-12-29', '가을 소풍 ~둘째 날~', '가을 소풍'],
      ['event:854', '2026-06-30', '큰 싸움', undefined],
    ],
    '끝은 스테이지가 닫히는 때. 스테이지를 계속 열어 두면 나머지의 끝. 상설과 미니 이벤트는 뺀다',
  );
  const [first, second] = ahead.filter((x) => x.kind === 'pickup' && x.start === '2026-09-02');
  assert.deepEqual([first.names[0].limited, second.names[0].again], [true, true], '한정과 복각');
  const raids = ahead.filter((x) => x.label === '총력전');
  assert.deepEqual(
    raids.map((x) => x.names[0]?.text ?? x.note),
    ['알파 (실내)', '베타 (야외)', '보스 미정'],
  );
  assert.equal(items.find((x) => x.label === '총력전').same, raids[0].same, '회차 번호가 달라도 보스로 이어진다');
});
test('저장소가 표를 다른 폴더로 옮기면 더 뒤 날짜까지 있는 쪽을 읽는다. 멈춘 옛 파일은 안 읽는다', async () => {
  const start = async (rows) => {
    const { ahead } = await game.read(site(names, { jp: { EventContentSeason: rows } }));
    return ahead.filter((x) => x.kind === 'event').map((x) => x.start);
  };
  assert.deepEqual(await start([event(849, '2026-07-01', '2026-07-15')]), ['2026-09-02']);
  assert.deepEqual(await start([event(850, '2026-09-02', '2026-09-16'), event(851, '2026-10-07', '2026-10-21')]), [
    '2026-09-02',
    '2026-10-07',
  ]);
});
test('이름 표가 막히면 날짜는 그대로 내고 이름만 비워 알린다', async () => {
  const all = await game.read(get),
    { items, ahead, unread } = await game.read(site({}));
  assert.deepEqual(
    [...items, ...ahead].map((x) => [x.id, x.start, x.end]),
    [...all.items, ...all.ahead].map((x) => [x.id, x.start, x.end]),
  );
  assert.ok([...items, ...ahead].filter((x) => x.label !== '종합전술시험').every((x) => !x.names.length && (x.miss || x.note)));
  assert.deepEqual(
    unread.map((u) => [u.id, u.net]),
    [
      ['names:students', true],
      ['names:localization', true],
      ['names:raids', true],
    ],
  );
});
