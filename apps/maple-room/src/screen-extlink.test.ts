/**
 * 외부 전적 사이트 링크 (public/js/games.js externalProfile, public/js/extlink.js) 시험.
 * - 주소 조립: 메이플 = 메이플 스카우터 닉네임, 롤토체스 = 롤체지지 KR 이름-태그. 호스트는 게임별 고정
 * - 안전: 닉네임이 호스트와 경로를 못 바꿈, javascript: 같은 스킴 불가
 * - 화면: 새 탭 링크 (target=_blank, rel=noopener noreferrer), 태그 모르는 롤토체스 멤버는 링크 없음
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
(globalThis as any).location = { hash: '#abcdefghij' };
const g = (await import(pathToFileURL(path.join(pub, 'js', 'games.js')).href)) as any;
const x = (await import(pathToFileURL(path.join(pub, 'js', 'extlink.js')).href)) as any;

const HOSTS: Record<string, string> = { maple: 'maplescouter.com', tft: 'lolchess.gg', lol: 'www.op.gg', steam: 'steamcommunity.com', loa: 'lostark.game.onstove.com' };

describe('externalProfile 주소', () => {
  it('메이플: 스카우터 닉네임 주소, 한글은 퍼센트 인코딩', () => {
    const u = g.externalProfile('maple', { name: '가나다' });
    assert.equal(u, 'https://maplescouter.com/info?name=' + encodeURIComponent('가나다'));
    assert.equal(new URL(u).searchParams.get('name'), '가나다');
  });
  it('롤토체스: 롤체지지 KR 프로필 이름-태그, 공백과 한글 인코딩', () => {
    assert.equal(g.externalProfile('tft', { riotId: 'Abc#KR1' }), 'https://lolchess.gg/profile/kr/Abc-KR1');
    assert.equal(g.externalProfile('tft', { riotId: '가나다#KR1' }), 'https://lolchess.gg/profile/kr/' + encodeURIComponent('가나다') + '-KR1');
    assert.equal(g.externalProfile('tft', { riotId: 'Two Words#1234' }), 'https://lolchess.gg/profile/kr/Two%20Words-1234');
  });
  it('롤토체스 전체 id 는 fullName 도 읽음 (화면이 name 을 짧게 바꾼 뒤)', () => {
    assert.equal(g.externalProfile('tft', { name: '가나다', fullName: '가나다#KR1' }), 'https://lolchess.gg/profile/kr/' + encodeURIComponent('가나다') + '-KR1');
  });
  it('태그를 모르는 옛 롤토체스 멤버, 빈 값, 모르는 게임은 null', () => {
    assert.equal(g.externalProfile('tft', { name: '가나다' }), null);
    assert.equal(g.externalProfile('tft', { riotId: '가나다' }), null);
    assert.equal(g.externalProfile('tft', { riotId: '가나다#' }), null);
    assert.equal(g.externalProfile('tft', null), null);
    assert.equal(g.externalProfile('maple', {}), null);
    assert.equal(g.externalProfile('maple', { name: '' }), null);
    assert.equal(g.externalProfile('zzz', { name: '가나다' }), null);
  });
});

describe('externalProfile 안전', () => {
  const nasty = ['a/b', 'a?x=1', 'a#b', 'evil.com/@', '..', '../x', 'a b', 'a%2Fb', 'javascript:alert(1)', '//evil.com', 'a\\evil', 'a\nb', '<img src=x>', '"><script>', 'ａ', '가나다/라'];
  it('어떤 이름이 와도 결과는 null 이거나 고정 호스트 https 주소', () => {
    for (const game of ['maple', 'tft']) {
      for (const n of nasty) {
        for (const m of [{ name: n }, { riotId: n + '#KR1' }, { riotId: 'abc#' + n }, { name: n, fullName: n + '#KR1' }]) {
          const u = g.externalProfile(game, m);
          if (u === null) continue;
          const p = new URL(u);
          assert.equal(p.protocol, 'https:', n);
          assert.equal(p.host, HOSTS[game], n);
          assert.equal(p.username + p.password, '', n);
          assert.equal(p.hash, '', n);
        }
      }
    }
  });
  it('경로 구분자가 든 이름은 롤토체스에서 경로를 못 늘림', () => {
    for (const n of ['a/b', 'a?x', 'a#b', '..']) {
      const u = g.externalProfile('tft', { riotId: n + '#KR1' });
      if (u) assert.equal(new URL(u).pathname.split('/').length, 4, n);
    }
  });
  it('메이플 닉네임 규칙에 안 맞으면 링크 없음', () => {
    assert.equal(g.externalProfile('maple', { name: 'a/b' }), null);
    assert.equal(g.externalProfile('maple', { name: '열세글자열세글자열세글자열' }), null);
  });
  it('롤은 OP.GG, 스팀은 계정 번호로만', () => {
    assert.equal(g.externalProfile('lol', { riotId: '가 나다#KR1' }), `https://www.op.gg/summoners/kr/${encodeURIComponent('가 나다')}-KR1`);
    assert.equal(g.externalProfile('steam', { name: 'x', steamId: '76561198000000001' }), 'https://steamcommunity.com/profiles/76561198000000001');
    assert.equal(g.externalProfile('steam', { name: 'x' }), null);
  });
  it('허용 호스트 표는 게임마다 하나', () => {
    assert.deepEqual({ ...g.EXTERNAL_HOSTS }, HOSTS);
  });
});

describe('외부 링크 화면 조각', () => {
  it('링크는 새 탭, noopener noreferrer, 라벨과 title 이 있고 글자 없이 아이콘', () => {
    const html = x.extLinkHtml('maple', { name: '가나다' });
    assert.match(html, /^<a [^>]*class="ext"/);
    assert.match(html, /href="https:\/\/maplescouter\.com\/info\?name=%EA%B0%80%EB%82%98%EB%8B%A4"/);
    assert.match(html, /target="_blank"/);
    assert.match(html, /rel="noopener noreferrer"/);
    assert.match(html, /aria-label="가나다 [^"]+"/);
    assert.match(html, /title="[^"]+"/);
    assert.match(html, /<svg[^>]*aria-hidden="true"/);
    assert.equal(html.replace(/<[^>]*>/g, ''), '');
  });
  it('롤토체스 멤버는 롤체지지, 태그 없으면 빈 글자', () => {
    const html = x.extLinkHtml('tft', { name: '가나다', riotId: '가나다#KR1' });
    assert.match(html, /href="https:\/\/lolchess\.gg\/profile\/kr\//);
    assert.match(html, /target="_blank"/);
    assert.equal(x.extLinkHtml('tft', { name: '가나다' }), '');
  });
  it('이름의 따옴표와 꺾쇠가 속성을 못 깸', () => {
    const html = x.extLinkHtml('tft', { name: '"><b>', riotId: 'abc#KR1' });
    assert.doesNotMatch(html, /<b>/);
  });
  it('rank.js 와 detail.js 가 같은 조각을 씀', () => {
    for (const f of ['sections/rank.js', 'sections/detail.js']) {
      assert.match(fs.readFileSync(path.join(pub, 'js', f), 'utf8'), /extLinkHtml/, f);
    }
  });
});
