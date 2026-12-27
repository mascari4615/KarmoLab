/**
 * 그림 대리 시험. 넥슨 그림 서버는 가짜.
 * - SSRF: 등록은 https + open.api.nexon.com 정확 일치만, 클라이언트는 해시만 줌 (등록 안 된 해시는 넥슨을 안 부름)
 * - 받기: 리다이렉트 안 따라감, image/* (svg 제외) 만, 512KB 상한
 * - 디스크 캐시: 두 번째는 넥슨 0회, 7일 지나면 다시, 개수 상한 넘으면 오래된 것부터 지움
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { NexonMapleClient } from '../collect/nexon.ts';
import { allowedImageUrl, lookVariant, IMG_CACHE_TTL_MS, IMG_VARIANT_FETCHES_PER_MINUTE, IMG_MAX_BYTES, proxyIcons, registerImage, resetImageRegistry, type ImgFetcher, type ImgFetchResult } from './img.ts';
import { listen } from '../test-listen.ts';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const ICON = 'https://open.api.nexon.com/static/maplestory/item/icon/KEIDJHOA';

let fetched: string[] = [];
/** URL 끝 조각으로 응답 모양을 고름 */
const fakeImages: ImgFetcher = async (url) => {
  fetched.push(url);
  const tail = url.split('/').pop()!;
  const res = (status: number, contentType: string, body: Buffer | null, contentLength: number | null = body?.length ?? null): ImgFetchResult => ({
    status,
    contentType,
    contentLength,
    body: body ? (async function* () { yield body; })() : null,
    cancel: () => {},
  });
  if (tail === 'redirect') return res(302, 'text/html', Buffer.from('moved'));
  if (tail === 'html') return res(200, 'text/html; charset=utf-8', Buffer.from('<script>alert(1)</script>'));
  if (tail === 'svg') return res(200, 'image/svg+xml', Buffer.from('<svg onload="alert(1)"/>'));
  if (tail === 'big') return res(200, 'image/png', Buffer.alloc(IMG_MAX_BYTES + 1));
  if (tail === 'biglen') return res(200, 'image/png', Buffer.alloc(10), IMG_MAX_BYTES + 1);
  if (tail === 'bigstream') return res(200, 'image/png', Buffer.alloc(IMG_MAX_BYTES + 1), null);
  if (tail === 'gone') return res(404, 'text/plain', Buffer.from('no'));
  return res(200, 'image/png', PNG);
};

let server: Server;
let base: string;
let dir: string;
let clock = Date.parse('2026-12-18T03:00:00+09:00');

async function start(maxFiles?: number) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-img-'));
  const store = new MapleRoomStore(new NexonMapleClient(undefined), path.join(dir, 'state.json'));
  server = http.createServer(createHandler(store, path.join(dir, 'public'), path.join(dir, 'demo.json'), { imageCacheDir: path.join(dir, 'img'), img: { fetcher: fakeImages, now: () => clock, maxFiles } }));
  base = await listen(server);
}

beforeEach(async () => {
  fetched = [];
  clock = Date.parse('2026-12-18T03:00:00+09:00');
  resetImageRegistry();
  await start();
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const get = (p: string, init?: RequestInit) => fetch(base + p, init);

describe('그림 대리 등록 (SSRF 방지)', () => {
  it('https + open.api.nexon.com 정확 일치만 등록', () => {
    assert.equal(allowedImageUrl(ICON), ICON);
    const bad = [
      'http://open.api.nexon.com/static/x', // https 아님
      'https://open.api.nexon.com.evil.example/x', // 접미 속임
      'https://evil.example/open.api.nexon.com/x',
      'https://open.api.nexon.com@evil.example/x', // 계정 칸 속임 = 호스트 evil
      'https://user:pw@open.api.nexon.com/x', // 계정 정보
      'https://open.api.nexon.com:8443/x', // 다른 포트
      'https://127.0.0.1/x',
      'https://[::1]/x',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'https://api.nexon.com/x', // 다른 하위 도메인
      'https://open.api.nexon.com/' + 'a'.repeat(2100), // 너무 긺
      '',
      42,
      null,
    ];
    for (const raw of bad) assert.equal(allowedImageUrl(raw), null, String(raw).slice(0, 60));
    assert.equal(registerImage('https://evil.example/x.png', 'char'), null);
    assert.match(registerImage(ICON, 'item')!, /^\/img\/item\/[a-f0-9]{32}$/);
  });

  it('상세 값의 icon 만 같은 출처 경로로, 넥슨 URL 은 안 나감', () => {
    const out = proxyIcons({ items: [{ name: 'a', icon: ICON }, { name: 'b', icon: 'https://evil.example/x.png' }], note: ICON });
    assert.match(out.items[0].icon!, /^\/img\/item\//);
    assert.equal(out.items[1].icon, null);
    // icon 이 아닌 칸은 그대로 (등록도 안 함)
    assert.equal(out.note, ICON);
  });
});

describe('그림 대리 경로', () => {
  it('공략 표의 아이템 그림: 허용 목록의 번호만, 받은 뒤에는 캐시', async () => {
    const res = await get('/img/guide/1712001');
    assert.equal(res.status, 200);
    assert.deepEqual(fetched, [ICON]);
    assert.equal((await get('/img/guide/1712001')).status, 200);
    assert.equal(fetched.length, 1);
    for (const p of ['1712002', '01712001', '1712001x', '', '1712001/x', '1712001?a=A02']) assert.equal((await get(`/img/guide/${p}`)).status, 404, p);
    assert.equal(fetched.length, 1);
  });

  it('등록된 그림은 받아서 캐시, 두 번째는 넥슨 안 부름', async () => {
    const p = registerImage(ICON, 'item')!;
    const first = await get(p);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('content-type'), 'image/png');
    assert.equal(first.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await first.arrayBuffer()), PNG);
    assert.deepEqual(fetched, [ICON]);
    assert.equal((await get(p)).status, 200);
    assert.equal(fetched.length, 1);
    // 재시작 (등록부 비움) 뒤에도 디스크 캐시는 서빙
    resetImageRegistry();
    assert.equal((await get(p)).status, 200);
    assert.equal(fetched.length, 1);
    // 7일 지나면 다시 받음
    registerImage(ICON, 'item');
    clock += IMG_CACHE_TTL_MS + 1;
    assert.equal((await get(p)).status, 200);
    assert.equal(fetched.length, 2);
  });

  it('캐릭터 그림 동작과 표정은 허용 목록 코드만 붙여 따로 캐시', async () => {
    const LOOK = 'https://open.api.nexon.com/static/maplestory/character/look/ABCDEF';
    const p = registerImage(LOOK, 'char')!;
    assert.equal((await get(p + '?a=A02&e=E09')).status, 200);
    assert.deepEqual(fetched, [LOOK + '?action=A02&emotion=E09']);
    assert.equal((await get(p + '?a=A02&e=E09')).status, 200);
    assert.equal(fetched.length, 1); // 변형도 캐시
    assert.equal((await get(p)).status, 200);
    assert.deepEqual(fetched.at(-1), LOOK); // 기본 그림은 따로
    // 허용 목록 밖 코드, 그림 종류가 item 이면 넥슨 안 부름
    for (const q of ['?a=A2', '?e=E099', '?a=A01', '?e=E00', '?a=' + encodeURIComponent('A02&x=1'), '?e=../x']) assert.equal((await get(p + q)).status, 404, q);
    const icon = registerImage(ICON, 'item')!;
    assert.equal((await get(icon + '?a=A02')).status, 404);
    assert.equal(fetched.length, 2);
  });

  it('새 변형 받기는 IP 마다 분당 상한, 넘으면 기본 그림으로 대신하고 캐시된 변형은 계속 (보안 리뷰 3 L9)', async () => {
    const LOOK = 'https://open.api.nexon.com/static/maplestory/character/look/VARIANT';
    const p = registerImage(LOOK, 'char')!;
    const combos: string[] = [];
    for (const a of ['', 'A02', 'A04', 'A05', 'A07']) for (const e of ['', 'E03', 'E09', 'E12', 'E13', 'E20']) if (a || e) combos.push(`?${a ? 'a=' + a : ''}${a && e ? '&' : ''}${e ? 'e=' + e : ''}`);
    for (const q of combos) assert.equal((await get(p + q)).status, 200, q);
    const variants = fetched.filter((u) => u.includes('?'));
    assert.equal(variants.length, IMG_VARIANT_FETCHES_PER_MINUTE);
    assert.equal(fetched.filter((u) => u === LOOK).length, 1, '넘친 요청은 기본 그림 한 번');
    // 이미 받은 변형은 상한과 무관
    const before = fetched.length;
    assert.equal((await get(p + combos[0])).status, 200);
    assert.equal(fetched.length, before);
    // 1분 뒤 다시 받음
    clock += 61e3;
    assert.equal((await get(p + combos.at(-1))).status, 200);
    assert.equal(fetched.length, before + 1);
  });

  it('등록 안 된 해시, 이상한 경로, 쿼리로 준 URL 은 넥슨을 안 부름', async () => {
    const paths = [
      '/img/char/' + 'a'.repeat(32),
      '/img/char/' + 'a'.repeat(32) + '?url=' + encodeURIComponent(ICON),
      '/img/char/' + encodeURIComponent(ICON),
      '/img/char/..%2f..%2fstate.json',
      '/img/char/' + 'A'.repeat(32),
      '/img/other/' + 'a'.repeat(32),
      '/img/char',
      '/img/char/' + 'a'.repeat(32) + '/x',
    ];
    for (const p of paths) assert.equal((await get(p)).status, 404, p);
    assert.equal((await get('/img/char/' + 'a'.repeat(32), { method: 'POST' })).status, 405);
    assert.deepEqual(fetched, []);
  });

  it('리다이렉트, 그림 아닌 형식, svg, 크기 초과, 넥슨 실패는 502 이고 캐시 안 함', async () => {
    for (const tail of ['redirect', 'html', 'svg', 'big', 'biglen', 'bigstream', 'gone']) {
      const p = registerImage(`https://open.api.nexon.com/static/maplestory/test/${tail}`, 'char')!;
      const res = await get(p);
      assert.equal(res.status, 502, tail);
      assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8', tail);
    }
    // 리다이렉트를 따라가지 않음 = 받은 URL 은 등록한 것뿐
    assert.ok(fetched.every((u) => u.startsWith('https://open.api.nexon.com/static/maplestory/test/')));
    assert.equal(fetched.length, 7);
    assert.deepEqual(fs.existsSync(path.join(dir, 'img')) ? fs.readdirSync(path.join(dir, 'img')) : [], []);
  });

  it('방 API 는 캐릭터 그림을 대리 경로로만 내보냄 (넥슨 URL 없음)', async () => {
    const look = 'https://open.api.nexon.com/static/maplestory/character/look/ABCDEF';
    const fakeNexon = async (url: string) => {
      const u = new URL(url);
      const ok = (body: unknown) => ({ status: 200, json: async () => body });
      if (u.pathname.endsWith('/id')) return ok({ ocid: 'ocid-look-000000000000' });
      if (u.pathname.endsWith('/character/basic'))
        return ok({ character_name: '그림', character_class: '메카닉', world_name: '챌린저스', character_guild_name: '', character_level: 260, character_exp_rate: '1', character_date_create: '2026-12-17T00:00+09:00', character_image: look });
      return ok({ union_level: null, final_stat: [] });
    };
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-img-room-'));
    const store = new MapleRoomStore(new NexonMapleClient('k', fakeNexon, 0), path.join(d, 's.json'));
    const created = store.createRoom('그림');
    if (typeof created !== 'object') throw new Error('unexpected');
    const added = await store.addMember(created.room.code, '그림');
    assert.ok(added.ok);
    await store.idle(created.room.code);
    const s2 = http.createServer(createHandler(store, path.join(d, 'public'), path.join(d, 'demo.json'), { imageCacheDir: path.join(d, 'img'), img: { fetcher: fakeImages } }));
    const b = await listen(s2);
    const text = await (await fetch(`${b}/api/rooms/${created.room.code}`)).text();
    assert.ok(!text.includes('nexon.com'));
    const image = (JSON.parse(text) as { members: Array<{ image?: string }> }).members[0].image!;
    assert.match(image, /^\/img\/char\/[a-f0-9]{32}$/);
    assert.equal((await fetch(b + image)).status, 200);
    assert.deepEqual(fetched, [look]);
    await new Promise<void>((resolve) => s2.close(() => resolve()));
  });

  it('개수 상한을 넘으면 오래된 것부터 지움', async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await start(2);
    const paths = ['a', 'b', 'c'].map((t) => registerImage(`https://open.api.nexon.com/static/maplestory/item/icon/${t}`, 'item')!);
    for (const p of paths) {
      assert.equal((await get(p)).status, 200);
      clock += 1000;
    }
    const files = fs.readdirSync(path.join(dir, 'img'));
    assert.equal(files.length, 2);
  });
});

describe('Data Dragon 프로필 아이콘 허용 (호스트 + 경로 쌍)', () => {
  const OK = 'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.png';

  it('정해진 경로 패턴만 등록, 나머지는 거절', () => {
    assert.equal(allowedImageUrl(OK), OK);
    assert.match(registerImage(OK, 'icon')!, /^\/img\/icon\/[a-f0-9]{32}$/);
    const bad = [
      'http://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.png', // https 아님
      'https://ddragon.leagueoflegends.com:8443/cdn/15.24.1/img/profileicon/4821.png', // 포트
      'https://user:pw@ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.png', // 계정 정보
      'https://ddragon.leagueoflegends.com@evil.example/cdn/15.24.1/img/profileicon/4821.png', // 계정 칸 속임
      'https://ddragon.leagueoflegends.com.evil.example/cdn/15.24.1/img/profileicon/4821.png', // 접미 속임
      'https://cdn.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.png', // 다른 호스트
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/item/1001.png', // 다른 경로 (아이템)
      'https://avatars.steamstatic.com/x.jpg', // 스팀: 경로 모양
      'https://cdn.cloudflare.steamstatic.com/steam/apps/570/movie.mp4',
      `https://img.lostark.co.kr/armory/7/${'A'.repeat(63)}.jpg`, // 로스트아크: 경로 모양과 쿼리
      `https://img.lostark.co.kr/armory/7/${'A'.repeat(64)}.jpg?v=1&u=http://x`,
      `https://img.lostark.co.kr/other/7/${'A'.repeat(64)}.jpg`,
      'https://shared.steamstatic.com/store_item_assets/steam/apps/570/../header.jpg',
      'https://shared.steamstatic.com/store_item_assets/steam/apps/570/page_bg_raw.jpg',
      `https://evil.example/${'a'.repeat(40)}.jpg`,
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/data/ko_KR/champion.json', // 그림 아님
      'https://ddragon.leagueoflegends.com/api/versions.json',
      'https://ddragon.leagueoflegends.com/cdn/latest/img/profileicon/4821.png', // 버전 형식
      'https://ddragon.leagueoflegends.com/cdn/15.24/img/profileicon/4821.png',
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.svg', // 확장자
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/abc.png', // 숫자 아님
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.png?x=1', // 쿼리
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.png/', // 끝 슬래시
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/../item/1001.png', // 경로 탈출 (정규화 뒤 거절)
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/%2e%2e/x.png',
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.png/../../x.png',
    ];
    for (const raw of bad) assert.equal(allowedImageUrl(raw), null, raw);
    // 롤 챔피언 얼굴, 스팀 프로필 사진과 게임 그림
    for (const raw of ['https://ddragon.leagueoflegends.com/cdn/15.24.1/img/champion/Ahri.png', `https://img.lostark.co.kr/armory/7/${'A'.repeat(64)}.jpg?v=20250821040628`, `https://cdn-lostark.game.onstove.com/armory/8/${'a'.repeat(64)}.jpg?v=20261224022110`, `https://avatars.steamstatic.com/${'a'.repeat(40)}_full.jpg`, 'https://cdn.cloudflare.steamstatic.com/steam/apps/570/header.jpg', `https://shared.steamstatic.com/community_assets/images/apps/570/${'a'.repeat(40)}.jpg`, `https://shared.steamstatic.com/store_item_assets/steam/apps/570/${'a'.repeat(40)}/header_koreana.jpg`]) assert.equal(allowedImageUrl(raw), raw);
    // 넥슨 쪽은 그대로 (이 호스트 규칙이 서로 새지 않음)
    assert.equal(allowedImageUrl('https://open.api.nexon.com/cdn/15.24.1/img/profileicon/4821.png'), 'https://open.api.nexon.com/cdn/15.24.1/img/profileicon/4821.png');
    assert.equal(allowedImageUrl(ICON), ICON);
  });

  it('아이콘 그림은 받아서 캐시, 동작과 표정 쿼리는 404 (넥슨 변형 경로가 아님), 리다이렉트는 502', async () => {
    const path1 = registerImage(OK, 'icon')!;
    const res = await get(path1);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.deepEqual(fetched, [OK]);
    assert.equal((await get(path1)).status, 200);
    assert.equal(fetched.length, 1);
    assert.equal((await get(`${path1}?a=A02`)).status, 404);
    assert.equal((await get(`${path1}?e=E09`)).status, 404);
    // 아이콘 주소는 변형 열쇠로 넓어지지 않음
    assert.equal(lookVariant(OK, 'A02', null), null);
  });
});
