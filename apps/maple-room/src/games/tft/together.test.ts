/** 시즌 나누기 (recent.ts), 첫 화면 재료 (together.ts), 챔피언 표 (ddragon.ts) 시험. 네트워크 없음 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addRecent, currentSeason, emptyRecent, knowsGame, publicRecent, seasonSince, type RecentGame, type RecentLog } from './recent.ts';
import { tftHome } from './together.ts';
import { championKey, championTable, emblemUrl, DdragonVersions } from './ddragon.ts';
import { allowedImageUrl } from '../../routes/img.ts';

const log = (...games: RecentGame[]): RecentLog => ({ games: [...games].sort((a, b) => b.at - a.at), seen: [], todo: 0 });

describe('시즌 나누기', () => {
  it('지난 시즌 판은 공개 응답에서 빠짐', () => {
    const l = log({ id: 'a', at: 10, p: 8, s: 15 }, { id: 'b', at: 20, p: 1, s: 19 }, { id: 'c', at: 30, p: 3, s: 19 });
    const s = currentSeason([l]);
    assert.equal(s, 19);
    assert.deepEqual(publicRecent(l, s, seasonSince([l], s)).recent, [{ at: 30, p: 3 }, { at: 20, p: 1 }]);
  });

  it('이번 시즌에 안 한 친구는 지난 시즌 값 대신 빈 목록 (시즌은 방 전체에서 정함)', () => {
    const now = log({ id: 'a', at: 50, p: 1, s: 19 }), old = log({ id: 'b', at: 10, p: 8, s: 15 });
    const s = currentSeason([now, old, undefined]);
    assert.deepEqual(publicRecent(old, s, seasonSince([now, old], s)).recent, []);
  });

  it('시즌이 안 적힌 옛 판: 확인된 첫 판보다 뒤면 이번 시즌, 앞이면 뺌. 방에 시즌이 하나도 없으면 그대로', () => {
    const l = log({ id: 'a', at: 10, p: 8 }, { id: 'b', at: 20, p: 1, s: 19 }, { id: 'c', at: 30, p: 2 });
    assert.deepEqual(publicRecent(l, 19, 20).recent.map((g) => g.at), [30, 20]);
    const bare = log({ id: 'a', at: 10, p: 8 }, { id: 'c', at: 30, p: 2 });
    assert.equal(currentSeason([bare]), null);
    assert.equal(publicRecent(bare, null).recent.length, 2);
  });

  it('시즌 없이 저장된 판은 다시 받아 같은 자리에 채움 (두 줄이 되지 않음)', () => {
    const l = log({ id: 'a', at: 10, p: 8 });
    assert.equal(knowsGame(l, 'a'), false);
    addRecent(l, { id: 'a', at: 10, p: 8, s: 19, u: [['X', 2]] });
    assert.deepEqual(l.games, [{ id: 'a', at: 10, p: 8, s: 19, u: [['X', 2]] }]);
    assert.equal(knowsGame(l, 'a'), true);
    const e = emptyRecent();
    addRecent(e, { id: 'z', at: 1, p: null });
    assert.equal(knowsGame(e, 'z'), true);
  });
});

describe('첫 화면 재료', () => {
  const a = log({ id: 'g1', at: 10, p: 4, s: 19, u: [['Leona', 1], ['Alune', 3]] }, { id: 'g2', at: 20, p: 1, s: 19, u: [['Leona', 2]] }, { id: 'old', at: 5, p: 1, s: 15, u: [['Old', 3]] });
  const b = log({ id: 'g1', at: 10, p: 2, s: 19, u: [['Galio', 3], ['Mel', 4]] }, { id: 'old', at: 5, p: 2, s: 15 });

  it('같이한 판은 이번 시즌만, 등수 순, 챔피언은 별 많은 순. 판 id 는 안 나감', () => {
    const h = tftHome([{ id: 'A', log: a }, { id: 'B', log: b }, { id: 'C' }]);
    assert.deepEqual(h.together, [{ at: 10, r: [{ id: 'B', p: 2, u: [['Mel', 4], ['Galio', 3]] }, { id: 'A', p: 4, u: [['Alune', 3], ['Leona', 1]] }] }]);
    assert.doesNotMatch(JSON.stringify(h), /g1|g2|old/);
    assert.deepEqual(h.favorites, { A: ['Leona', 'Alune'], B: h.favorites.B, C: [] });
    assert.deepEqual(h.stars, { A: 1, B: 2, C: 0 });
    assert.deepEqual(h.recent, { A: [{ at: 20, p: 1, u: [['Leona', 2]] }, { at: 10, p: 4, u: [['Alune', 3], ['Leona', 1]] }], B: [{ at: 10, p: 2, u: [['Mel', 4], ['Galio', 3]] }], C: [] });
  });

  it('같이한 판은 최신 40판만 챔피언을 싣고 나머지는 cut, 멤버별 최근 판은 200판까지', () => {
    const many = log(...Array.from({ length: 45 }, (_, i): RecentGame => ({ id: `g${i}`, at: i + 1, p: 1, s: 19, u: [['Leona', 1]] })));
    const h = tftHome([{ id: 'A', log: many }, { id: 'B', log: many }]);
    assert.deepEqual([h.together.length, h.together.filter((g) => g.cut).length, h.together[39].r[0].u.length, h.together[40].r[0].u.length], [45, 5, 1, 0]);
    assert.equal(h.recent.A.length, 45);
  });

  it('새 시즌을 한 사람을 숨겨도 시즌은 그대로 (지난 시즌 판이 이번 시즌으로 안 나옴)', () => {
    const old = log({ id: 'x', at: 5, p: 1, s: 15, u: [['Old', 3]] });
    const h = tftHome([{ id: 'B', log: old }], [old, a]);
    assert.equal(h.season, 19);
    assert.deepEqual([h.favorites.B, h.stars.B], [[], 0]);
  });
});

describe('챔피언 표와 그림 주소', () => {
  const keys = ['Leona', 'KSante', 'Akali', 'Ahri', 'MonkeyKing', 'Jarvan', 'JarvanIV'];
  it('유닛 id 에서 롤 본편 챔피언 찾기', () => {
    const got = ['TFT19_Leona', 'DA_KSante19', 'DA_19_Ahri', 'DA_AkaliKDA19', 'DA_Akali_TrueDamage19', 'TFT19_Wukong', 'TFT9_JarvanIV', 'DA_BaronNashor19'].map((id) => championKey(id, keys));
    assert.deepEqual(got, ['Leona', 'KSante', 'Ahri', 'Akali', 'Akali', 'MonkeyKing', 'JarvanIV', null]);
  });
  it('표의 그림 주소는 모두 대리 허용 주소, 본편에 없는 유닛은 큰 그림만 없음', () => {
    const t = championTable({ data: { a: { id: 'DA_19_Ahri', name: '아리', cost: 4, image: { icon: 'DA_19_Ahri.png' } }, b: { id: 'DA_BaronNashor19', name: '내셔 남작', image: { full: 'DA_BaronNashor19.png' } }, c: { id: 1 } } }, { data: { Ahri: {} } }, '16.24.1');
    assert.equal(t.size, 2);
    const ahri = t.get('DA_19_Ahri')!;
    assert.equal(ahri.name, '아리');
    assert.equal(ahri.cost, 4);
    assert.equal('cost' in t.get('DA_BaronNashor19')!, false);
    for (const u of [ahri.icon, ahri.art, t.get('DA_BaronNashor19')!.icon, emblemUrl('GOLD', '16.24.1'), emblemUrl(null, '16.24.1')]) assert.equal(allowedImageUrl(u), u);
    assert.equal(t.get('DA_BaronNashor19')!.art, null);
    assert.equal(championTable('x', null, '16.24.1').size, 0);
    assert.equal(emblemUrl('../x', '16.24.1'), null);
  });
  it('지난 시즌 유닛은 이름이 같은 롤 챔피언의 이름과 그림으로', async () => {
    const body = (url: string) => (url.endsWith('versions.json') ? ['16.24.1'] : url.includes('tft-champion') ? { data: { a: { id: 'DA_19_Ahri', name: '아리', image: { icon: 'DA_19_Ahri.png' } } } } : { data: { Ahri: { key: '103', name: '아리' }, LeeSin: { key: '64', name: '리 신' } } });
    const d = new DdragonVersions({ fetch: async (url) => ({ ok: true, json: async () => body(url) }) });
    assert.equal(d.champion('tft15_leesin'), undefined, '받기 전');
    await d.refresh();
    assert.deepEqual([d.champion('tft15_leesin')?.name, d.champion('TFT4b_Ahri')?.name, d.champion('TFT13_Beardy')], ['리 신', '아리', undefined]);
    assert.equal(allowedImageUrl(d.champion('tft15_leesin')!.icon), d.champion('tft15_leesin')!.icon);
    assert.match(d.champion('DA_19_Ahri')!.icon, /tft-champion/, '지금 시즌은 롤토체스 그림');
  });
  it('허용 경로 밖의 Data Dragon 주소는 거절', () => {
    const B = 'https://ddragon.leagueoflegends.com/cdn/';
    for (const p of ['img/champion/splash/Leona_53.png', 'img/champion/splash/../x_1.jpg', 'img/champion/tiles/Leona_0.jpg', '16.24.1/img/tft-champion/a/b.png', '16.24.1/img/tft-regalia/gold.png', 'img/champion/splash/Leona_53.jpg?x=1']) assert.equal(allowedImageUrl(B + p), null, p);
  });
});
