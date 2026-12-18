/**
 * 찌르기 (B1) 와 소식 한 줄 댓글 (B25) API 시험. social.test.ts 와 같은 가짜 저장소, 시계는 바꿀 수 있음.
 * - 찌르기: 오늘 안 오른 멤버만, 같은 기기 같은 멤버 하루 1번, 기기 하루 10번, 방 시간당 60번, 글 없음
 * - 댓글: 20자, 링크와 숫자 열 거부, 줄당 20개, 기기 시간당 10개, 방 시간당 120개, 편집 키로만 지우기, 7일 정리
 * - 모의 방은 읽기만
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { SocialStore, SOCIAL_LIMITS, cleanComment } from '../social.ts';
import { COMMENT_RULES } from '../derive/comments.ts';
import { socialRoute } from './social.ts';
import { seasonRoomOf } from './votes.ts';
import { wokeNews } from '../derive/poke.ts';
import { listen } from '../test-listen.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
const EDIT = 'e'.repeat(32);
/** 모의 기록 다음 날 (금) 10시. 아무도 오늘 기록이 없어 모두 찌를 수 있음 */
const FRI = Date.parse('2026-12-18T10:00:00+09:00');
const TODAY = '2026-12-18';
let clock = FRI;
let room: Room;
let server: Server;
let base = '';
let socialPath = '';
let social: SocialStore;
let ipSeq = 0;

beforeEach(async () => {
  clock = FRI;
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  // 모의 6명 + 복제 6명 = 12명, 마지막 하나 (오늘시작 복제) 는 숨김
  const extra = demo.members.map((m, i) => ({ ...m, id: `demo1000000${i + 1}`, name: `${m.name}2` }));
  room = { ...demo, code: CODE, editKeyHash: 'x', members: [...demo.members, ...extra].map((m, i) => ({ ...m, ...(i === 11 ? { hidden: true } : {}) })) };
  const store = { getRoom: (c: string) => (c === CODE ? room : null), canEdit: (c: string, k: unknown) => c === CODE && k === EDIT, markActive: () => {} } as unknown as MapleRoomStore;
  socialPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-wp-')), 'social.json');
  social = new SocialStore(socialPath, () => clock);
  const route = socialRoute(store, social, demoPath, { trustProxy: true, now: () => clock });
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const parts = url.pathname.split('/').filter(Boolean);
    if (await route(req, res, url, parts)) return;
    res.writeHead(404).end();
  });
  base = await listen(server);
});

afterEach(() => new Promise<void>((r) => server.close(() => r())));

const tok = (n: number) => n.toString(16).padStart(32, '0');
const nextIp = () => `10.3.${Math.floor(++ipSeq / 250) % 250}.${ipSeq % 250}`;
const post = (what: string, body: unknown, o: { token?: string | null; ip?: string; key?: string; code?: string } = {}) =>
  fetch(`${base}/api/${o.code === 'demo' ? 'demo' : `rooms/${o.code ?? CODE}`}/social/${what}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': o.ip ?? nextIp(),
      ...(o.token === null ? {} : { 'X-Voter-Token': o.token ?? tok(1) }),
      ...(o.key ? { 'X-Edit-Key': o.key } : {}),
    },
    body: JSON.stringify(body),
  });
const res = async (r: Response) => [r.status, ((await r.json()) as any).error ?? 'ok'];
const view = async (token?: string) => (await (await fetch(`${base}/api/rooms/${CODE}/social`, { headers: token ? { 'X-Voter-Token': token } : {} })).json()) as any;
const ids = room0Ids();
function room0Ids(): string[] {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  return [...demo.members.map((m) => m.id), ...demo.members.map((_, i) => `demo1000000${i + 1}`)].slice(0, 11);
}
const line = (kind: string, n = 0, d = TODAY, m = 'demo00000001') => `${d}|${kind}|${m}|${n}`;

describe('찌르기 (B1)', () => {
  it('보기 링크로 찌르고, 받은 수가 기기 수로 보이고, 같은 기기 같은 멤버는 하루 한 번', async () => {
    assert.deepEqual(await res(await post('poke', { to: 'demo00000002' })), [200, 'ok']);
    assert.deepEqual(await res(await post('poke', { to: 'demo00000002' }, { token: tok(2) })), [200, 'ok']);
    assert.deepEqual(await res(await post('poke', { to: 'demo00000002' })), [409, 'already']);
    const v = await view(tok(1));
    const row = v.poke.rows.find((r: any) => r.memberId === 'demo00000002');
    assert.deepEqual([row.today, row.week, row.mine, row.up], [2, 2, true, false]);
    // 글 칸은 받지 않음 (보내도 저장 안 함)
    await post('poke', { to: 'demo00000003', name: '몰래글', text: 'http://x.com' }, { token: tok(3) });
    const file = fs.readFileSync(socialPath, 'utf8');
    assert.ok(!file.includes('몰래글') && !file.includes('x.com') && !file.includes(tok(1)));
    clock += 86400e3;
    assert.equal((await post('poke', { to: 'demo00000002' })).status, 200);
  });

  it('오늘 이미 오른 멤버, 숨긴 멤버, 토큰 없음은 거절', async () => {
    room.members[0].series = [...room.members[0].series, { ...room.members[0].series.at(-1)!, d: TODAY, rate: (room.members[0].series.at(-1)!.rate ?? 0) + 5 }];
    assert.deepEqual(await res(await post('poke', { to: 'demo00000001' })), [409, 'already_up']);
    assert.deepEqual(await res(await post('poke', { to: 'demo10000006' })), [400, 'no_member']);
    assert.deepEqual(await res(await post('poke', { to: 'demo00000002' }, { token: null })), [400, 'bad_request']);
  });

  it('기기 하루 10번 경계: 10번째까지 되고 11번째 device_limit', async () => {
    for (let i = 0; i < SOCIAL_LIMITS.pokesPerTokenPerDay; i += 1) assert.equal((await post('poke', { to: ids[i] }, { token: tok(7) })).status, 200, `#${i + 1}`);
    assert.deepEqual(await res(await post('poke', { to: ids[10] }, { token: tok(7) })), [429, 'device_limit']);
    clock += 86400e3;
    assert.equal((await post('poke', { to: ids[10] }, { token: tok(7) })).status, 200);
  });

  it('방 시간당 60번 경계', async () => {
    let n = 0;
    for (let dev = 0; dev < 6; dev += 1) for (let i = 0; i < 10; i += 1) n += Number((await post('poke', { to: ids[i] }, { token: tok(100 + dev) })).status === 200);
    assert.equal(n, SOCIAL_LIMITS.pokesPerRoomPerHour);
    assert.deepEqual(await res(await post('poke', { to: ids[0] }, { token: tok(200) })), [429, 'rate_limit']);
    clock += 3600e3;
    assert.equal((await post('poke', { to: ids[0] }, { token: tok(200) })).status, 200);
  });

  it('찔린 날 오르면 찔리고 일어남 (찌를 때 받은 지 3시간 안의 그날 기록이 안 오른 상태)', async () => {
    const m = room.members[2];
    const last = m.series.at(-1)!;
    // 찌르기 1시간 전에 받은 오늘 기록 (증가 0)
    m.series = [...m.series, { ...last, d: TODAY }];
    m.liveAt = clock - 3600e3;
    assert.equal((await post('poke', { to: 'demo00000003' })).status, 200);
    social.flush();
    const saved = JSON.parse(fs.readFileSync(socialPath, 'utf8')).rooms[CODE].pokes.at(-1);
    assert.deepEqual([saved.at, saved.seen], [clock, clock - 3600e3]);
    // 찌른 뒤 갱신이 증가를 받음
    m.series = [...m.series.slice(0, -1), { ...last, d: TODAY, rate: (last.rate ?? 0) + 3 }];
    m.liveAt = clock + 600e3;
    const v = await view();
    assert.equal(v.poke.woke.length, 1);
    assert.equal(v.poke.woke[0].memberId, 'demo00000003');
    assert.match(v.poke.woke[0].text, /찔리고 일어남 \(1명이 찔렀어요\)/);
  });

  it('찌를 때 그날 기록이 없었거나 오래됐으면 나중에 받은 증가는 찔리고 일어남이 아님 (점검 8차 중2)', async () => {
    // 3번: 오늘 기록 없음 (7명 넘는 방은 낮 실시간이 없음). 4번: 오늘 기록이 찌르기 4시간 전 값
    const m3 = room.members[2];
    const m4 = room.members[3];
    m4.series = [...m4.series, { ...m4.series.at(-1)!, d: TODAY }];
    m4.liveAt = clock - 4 * 3600e3;
    assert.equal((await post('poke', { to: 'demo00000003' })).status, 200);
    assert.equal((await post('poke', { to: 'demo00000004' })).status, 200);
    // 다음 날 새벽 수집이 그날 확정값을 받음 (증가 있음, 찌르기 전에 이미 사냥했을 수 있음)
    for (const m of [m3, m4]) {
      const before = m.series.filter((p) => p.d < TODAY);
      const b = before.at(-1)!;
      m.series = [...before, { ...b, d: TODAY, rate: (b.rate ?? 0) + 4 }];
    }
    clock += 86400e3;
    const v = await view();
    assert.deepEqual(v.poke.woke, []);
  });

  it('시각 없는 옛 찌르기 기록은 날짜만으로 판정 (예전 저장본 그대로)', () => {
    const m = room.members[2];
    m.series = [...m.series, { ...m.series.at(-1)!, d: TODAY, rate: (m.series.at(-1)!.rate ?? 0) + 3 }];
    const woke = wokeNews(seasonRoomOf(room).droom, [{ d: TODAY, v: 'old-device', to: 'demo00000003' }], TODAY, TODAY);
    assert.deepEqual(woke.map((w) => w.memberId), ['demo00000003']);
  });

  it('시즌 끝날이 지나면 찌르기와 끝날 뒤 예측이 닫힘 (화면 표지와 서버 409 가 같음, 점검 8차 중1)', async () => {
    room.settings = { seasonStart: '2026-11-01', seasonEnd: '2026-12-10' };
    // 0번은 오늘 실제로 오름 (끝날로 자른 GET 에는 안 보임), 1번은 안 오름
    room.members[0].series = [...room.members[0].series, { ...room.members[0].series.at(-1)!, d: TODAY, rate: (room.members[0].series.at(-1)!.rate ?? 0) + 5 }];
    const v = await view(tok(1));
    assert.equal(v.poke.closed, true);
    assert.equal(v.poke.seasonEnd, '2026-12-10');
    assert.equal(v.predict.closed, true);
    assert.deepEqual(await res(await post('poke', { to: 'demo00000001' })), [409, 'season_ended']);
    assert.deepEqual(await res(await post('poke', { to: 'demo00000002' })), [409, 'season_ended']);
    assert.deepEqual(await res(await post('predict', { name: '민트', to: 'demo00000002', pct: 20 })), [409, 'season_ended']);
    // 끝날이 내일이면 찌르기와 예측 (대상 날 = 끝날) 이 열림. 끝날이 오늘이면 예측만 닫힘
    room.settings = { seasonStart: '2026-11-01', seasonEnd: '2026-12-19' };
    let w = await view();
    assert.deepEqual([w.poke.closed, w.predict.closed], [false, false]);
    assert.deepEqual(await res(await post('predict', { name: '민트', to: 'demo00000002', pct: 20 })), [200, 'ok']);
    room.settings = { seasonStart: '2026-11-01', seasonEnd: TODAY };
    w = await view();
    assert.deepEqual([w.poke.closed, w.predict.closed], [false, true]);
    assert.deepEqual(await res(await post('poke', { to: 'demo00000002' })), [200, 'ok']);
    assert.deepEqual(await res(await post('predict', { name: '민트', to: 'demo00000003', pct: 20 })), [409, 'season_ended']);
  });
});

describe('소식 한 줄 댓글 (B25)', () => {
  it('글자 규칙: 20자 경계, 링크와 4자리 넘는 숫자 열, 제어 문자 거부', () => {
    assert.equal(cleanComment('가'.repeat(COMMENT_RULES.max)), '가'.repeat(20));
    assert.equal(cleanComment('가'.repeat(21)), null);
    assert.equal(cleanComment('  축하   해요 '), '축하 해요');
    for (const bad of ['http://a.b', 'www.x', 'maple.gg 와', 'a://b', '010-1234-5678', '1234', '1 2 3 4', '\u202e뒤집기', '', '   ', 5, null]) assert.equal(cleanComment(bad), null, String(bad));
    // 보안 리뷰 4 의 우회: 전각, 점 앞뒤 공백, 목록 밖 최상위 도메인, 전각 숫자, 다른 구분자
    for (const bad of ['evil．com', 'ｈｔｔｐｓ：／／x', 'evil. com', 'bit .ly/abc', 'x.to', '０１０１２３４５', '010/12/34/56']) assert.equal(cleanComment(bad), null, bad);
    assert.equal(cleanComment('123층 도착'), '123층 도착');
  });

  it('보기 링크로 달고 그대로 저장 (화면이 이스케이프), 내 것 표시, 기기 해시는 안 나감', async () => {
    const r = await post('comment', { name: '민트', line: line('level_up'), text: '<b>축하</b>&"' });
    assert.equal(r.status, 200);
    const body = (await r.json()) as any;
    assert.deepEqual(body.comments[line('level_up')].map((c: any) => [c.name, c.text]), [['민트', '<b>축하</b>&"']]);
    const v = await view(tok(1));
    assert.equal(v.comments[line('level_up')][0].mine, true);
    assert.equal((await view(tok(2))).comments[line('level_up')][0].mine, false);
    assert.ok(!JSON.stringify(v).includes(tok(1)));
  });

  it('줄 확인: 7일 밖, 앞날, 숨긴 멤버, 모양 깨짐은 bad_line. 글 깨짐은 bad_comment. 이름 없음 bad_request', async () => {
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('x', 0, '2026-12-11'), text: '와' })), [400, 'bad_line']);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('x', 0, '2026-12-19'), text: '와' })), [400, 'bad_line']);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('x', 0, TODAY, 'demo10000006'), text: '와' })), [400, 'bad_line']);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: '<script>', text: '와' })), [400, 'bad_line']);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('x'), text: 'maple.gg/x' })), [400, 'bad_comment']);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('x'), text: '가'.repeat(21) })), [400, 'bad_comment']);
    assert.deepEqual(await res(await post('comment', { name: '', line: line('x'), text: '와' })), [400, 'bad_request']);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('x'), text: '와' }, { token: null })), [400, 'bad_request']);
    // 7일 안 첫날, 방 전체 소식 (멤버 빈 칸) 은 됨
    assert.equal((await post('comment', { name: '민트', line: line('x', 0, '2026-12-12'), text: '와' })).status, 200);
    assert.equal((await post('comment', { name: '민트', line: `${TODAY}|overtake||0`, text: '와' })).status, 200);
  });

  it('줄당 20개 경계, 같은 기기 같은 줄 3개 경계', async () => {
    const per = SOCIAL_LIMITS.commentsPerTokenPerLine;
    for (let i = 0; i < COMMENT_RULES.perLine; i += 1) assert.equal((await post('comment', { name: '민트', line: line('busy'), text: `와${i}` }, { token: tok(300 + Math.floor(i / per)) })).status, 200, `#${i + 1}`);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('busy'), text: '와' }, { token: tok(400) })), [409, 'line_full']);
    for (let i = 0; i < per; i += 1) assert.equal((await post('comment', { name: '민트', line: line('mine'), text: '와' }, { token: tok(401) })).status, 200);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('mine'), text: '와' }, { token: tok(401) })), [409, 'line_mine']);
  });

  it('한 IP 는 방 시간당 30개까지 (기기를 바꿔도), 다른 IP 는 계속', async () => {
    let n = 0;
    // 같은 IP 에서 기기 3개 (하루 새 기기 상한) x 10
    for (let dev = 0; dev < 3; dev += 1) for (let i = 0; i < 11; i += 1) { clock += 11e3; n += Number((await post('comment', { name: '민트', line: line(`ip${dev}`, i), text: '와' }, { token: tok(600 + dev), ip: '10.9.9.9' })).status === 200); }
    assert.equal(n, SOCIAL_LIMITS.commentsPerIpPerRoomPerHour);
    assert.equal((await post('comment', { name: '민트', line: line('other'), text: '와' }, { token: tok(700) })).status, 200);
  });

  it('줄 열쇠를 지어내도 방 하루 200개에서 멈춤 (저장본으로 셈)', async () => {
    let n = 0;
    for (let i = 0; i < 230; i += 1) {
      if (i && i % 100 === 0) clock += 3600e3;
      n += Number((await post('comment', { name: '민트', line: `${TODAY}|f${i}||0`, text: '와' }, { token: tok(800 + Math.floor(i / 10)) })).status === 200);
    }
    assert.equal(n, SOCIAL_LIMITS.commentsPerRoomPerDay);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('x'), text: '와' }, { token: tok(999) })), [409, 'full']);
  });

  it('방 상한에서 거절된 쓰기는 IP 의 새 기기 몫을 안 씀 (몫은 다 확인한 뒤에만 기록)', async () => {
    for (let dev = 0; dev < 6; dev += 1) for (let i = 0; i < 10; i += 1) await post('poke', { to: ids[i] }, { token: tok(1000 + dev) });
    // 방 시간당 찌르기가 찬 뒤, 같은 IP 에서 새 기기 4개가 차례로 거절돼도
    for (let dev = 0; dev < 4; dev += 1) assert.deepEqual(await res(await post('poke', { to: ids[0] }, { token: tok(1100 + dev), ip: '10.8.8.8' })), [429, 'rate_limit']);
    clock += 3600e3;
    // 한 시간 뒤 그 IP 의 새 기기 3개는 아직 쓸 수 있음
    for (let dev = 0; dev < 3; dev += 1) { clock += 11e3; assert.equal((await post('poke', { to: ids[0] }, { token: tok(1100 + dev), ip: '10.8.8.8' })).status, 200); }
  });

  it('기기 시간당 10개 경계', async () => {
    for (let i = 0; i < SOCIAL_LIMITS.commentsPerTokenPerHour; i += 1) assert.equal((await post('comment', { name: '민트', line: line('k', i), text: '와' }, { token: tok(9) })).status, 200);
    assert.deepEqual(await res(await post('comment', { name: '민트', line: line('k', 10), text: '와' }, { token: tok(9) })), [429, 'rate_limit']);
    clock += 3600e3;
    assert.equal((await post('comment', { name: '민트', line: line('k', 10), text: '와' }, { token: tok(9) })).status, 200);
  });

  it('방 시간당 120개 경계', async () => {
    let n = 0;
    for (let dev = 0; dev < 13; dev += 1) for (let i = 0; i < 10; i += 1) n += Number((await post('comment', { name: '민트', line: line(`r${dev}`, i), text: '와' }, { token: tok(500 + dev) })).status === 200);
    assert.equal(n, SOCIAL_LIMITS.commentsPerRoomPerHour);
  });

  it('지우기는 편집 키만. 보기 링크 403, 없는 id 404, 방 쓰기 상한이 차도 지울 수 있음', async () => {
    const r = (await (await post('comment', { name: '민트', line: line('del'), text: '지울 글' })).json()) as any;
    const id = r.comments[line('del')][0].id as string;
    assert.match(id, /^[a-f0-9]{12}$/);
    assert.deepEqual(await res(await post('comment', { remove: id })), [403, 'forbidden']);
    assert.deepEqual(await res(await post('comment', { remove: id }, { key: 'f'.repeat(32) })), [403, 'forbidden']);
    assert.deepEqual(await res(await post('comment', { remove: 'zz' }, { key: EDIT })), [400, 'bad_request']);
    assert.deepEqual(await res(await post('comment', { remove: '0'.repeat(12) }, { key: EDIT })), [404, 'no_comment']);
    // 편집 키 쓰기 상한 (목표, 내기가 쓰는 방 시간당) 을 채워도
    for (let i = 0; i < SOCIAL_LIMITS.editWritesPerRoomPerHour; i += 1) social.guardRoom(CODE);
    assert.deepEqual(await res(await post('comment', { remove: id }, { key: EDIT })), [200, 'ok']);
    assert.equal((await view()).comments[line('del')], undefined);
    assert.ok(!fs.readFileSync(socialPath, 'utf8').includes('지울 글'));
  });

  it('7일 지난 댓글은 정리 주기 (pruneAll) 에 지워짐', async () => {
    await post('comment', { name: '민트', line: line('old'), text: '옛 글' });
    clock += 6 * 86400e3;
    social.pruneAll('2026-12-24');
    assert.ok(fs.readFileSync(socialPath, 'utf8').includes('옛 글'), '6일은 남음');
    clock += 86400e3 + 1;
    social.pruneAll('2026-12-25');
    assert.ok(!fs.readFileSync(socialPath, 'utf8').includes('옛 글'), '7일 지나면 지움');
  });

  it('모의 방은 읽기만 (찌르기와 댓글 403), 모의 원본의 찌르기와 댓글이 보임', async () => {
    assert.equal((await post('poke', { to: 'demo00000002' }, { code: 'demo' })).status, 403);
    assert.equal((await post('comment', { name: '민트', line: line('x'), text: '와' }, { code: 'demo' })).status, 403);
    const d = (await (await fetch(`${base}/api/demo/social`)).json()) as any;
    assert.ok(d.poke.rows.some((r: any) => r.today > 0), '오늘 찔린 멤버');
    assert.ok(d.poke.woke.length >= 1, '찔리고 일어남');
    assert.ok(Object.keys(d.comments).length >= 2, '댓글 달린 소식 줄');
    // 첫날 변형은 그 전 날짜 것이 빠짐
    const day1 = (await (await fetch(`${base}/api/demo/social?v=day1`)).json()) as any;
    assert.ok(Object.keys(day1.comments).every((k) => k.startsWith('2026-12-17')));
  });
});
