/**
 * 게임별 화면 (public/js/games.js) 시험.
 * - 글자 표: 메이플 값이 index.html 기본 글자와 같음, 롤토체스 값이 다름
 * - Riot ID 나누기와 판정, 보이는 이름, 구역 거르기, 오늘 증가 부호, 게임 고르기, 숫자 단위 전환
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const g = (await import(pathToFileURL(path.join(pub, 'js', 'games.js')).href)) as any;
const f = (await import(pathToFileURL(path.join(pub, 'js', 'format.js')).href)) as any;
const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');

afterEach(() => g.setGame('maple'));

describe('글자 표', () => {
  it('방의 game 이 없거나 모르면 메이플', () => {
    assert.equal(g.gameOf(null), 'maple');
    assert.equal(g.gameOf({}), 'maple');
    assert.equal(g.gameOf({ game: 'zzz' }), 'maple');
    assert.equal(g.gameOf({ game: 'tft' }), 'tft');
  });
  it('index.html 의 data-t 글자 기본값 = 메이플 표 (정적 글자가 표와 어긋나지 않음)', () => {
    const keys = [...html.matchAll(/<(\w+)[^>]*\bdata-t(-html|-title)?="(\w+)"[^>]*>([^<]*(?:<br>[^<]*)?)</g)];
    assert.ok(keys.length >= 1);
    for (const [, , kind, key, inner] of keys) {
      if (kind === '-title') continue;
      assert.equal(inner, g.tIn('maple', key), key);
    }
    const tip = /data-t-title="demoTip"/.test(html) && /title="([^"]*)" data-t-title="demoTip"/.exec(html)?.[1];
    assert.equal(tip, g.tIn('maple', 'demoTip'));
  });
  it('롤토체스는 Riot 와 순위 점수 말을 쓰고 넥슨, 경험치는 안 씀', () => {
    for (const k of ['no_key', 'not_found', 'upstream', 'budget', 'quota', 'add_quota']) assert.match(g.errorsOf('tft')[k], /Riot/, k);
    for (const k of Object.keys(g.TABLE.tft)) {
      const v = g.TABLE.tft[k];
      const text = typeof v === 'function' ? '' : JSON.stringify(v);
      assert.doesNotMatch(text, /넥슨|경험치|캐릭터|레벨/, k);
    }
  });
  it('첫 화면은 게임 공통: 한 게임으로 사이트를 부르지 않고, 게임마다 예시 카드가 하나씩', () => {
    const start = /<section[^>]*id="start"[\s\S]*?<\/section>/.exec(html)![0].replace(/<!--[\s\S]*?-->/g, '');
    const copy = start.slice(0, start.indexOf('class="ob-previews"')).replace(/<fieldset class="ob-games">[\s\S]*?<\/fieldset>/, '');
    assert.doesNotMatch(copy, /메이플|롤토체스|data-t/);
    assert.equal([...start.matchAll(/class="ob-preview"/g)].length, Object.keys(g.TABLE).length);
    for (const id of Object.keys(g.TABLE)) assert.ok(start.includes(`</svg>${g.TABLE[id].short}</b>`), id);
  });
  it('게임 탭 아이콘 크기는 폭 조건 밖 (폰에서 300px 로 늘어나지 않게)', () => {
    const css = fs.readFileSync(new URL('../public/css/home.css', import.meta.url), 'utf8');
    assert.match(css, /^\.room-head \.game-switch button svg\{flex:none;width:18px;height:18px;/m);
  });
  it('빠진 키는 메이플 값으로', () => {
    assert.equal(g.tIn('tft', 'demoTip'), g.tIn('maple', 'demoTip'));
    assert.equal(g.tIn('tft', 'rest'), '그대로');
    assert.equal(g.tIn('maple', 'rest'), '쉼');
  });
  it('오류 문구에 겹낫표, 가운뎃점, 긴 줄표 없음 (화면 문구 규칙)', () => {
    for (const game of Object.keys(g.TABLE)) for (const [k, v] of Object.entries(g.errorsOf(game))) assert.doesNotMatch(v as string, /[—–·「」『』‘’“”]/, game + k);
  });
  it('setGame, t: 지금 게임을 따라 바뀌고 모르는 id 는 메이플', () => {
    g.setGame('tft');
    assert.equal(g.t('rest'), '그대로');
    g.setGame('nope');
    assert.equal(g.currentGame(), 'maple');
    assert.equal(g.t('rest'), '쉼');
    assert.equal(g.t('rankBadge', 2, 1, 0, 0), '2명 오름, 1명 쉼');
  });
});

describe('Riot ID', () => {
  it('쉼표와 줄바꿈으로만 나눔 (이름 안 띄어쓰기 유지)', () => {
    assert.deepEqual(g.parseRiotIds('Hide on bush#KR1, 이름이 긴 사람#1234\n세번째#abc'), ['Hide on bush#KR1', '이름이 긴 사람#1234', '세번째#abc']);
  });
  it('전체 id 대소문자 무시 중복은 하나, 태그가 다르면 다른 계정', () => {
    assert.deepEqual(g.parseRiotIds('Abc#KR1, abc#kr1\nAbc#KR2'), ['Abc#KR1', 'Abc#KR2']);
  });
  it('# 앞뒤 공백은 지움, 빈 조각은 건너뜀', () => {
    assert.deepEqual(g.parseRiotIds(' 이름이름 # KR1 ,, \n'), ['이름이름#KR1']);
  });
  it('형식 밖도 목록에 남김 (화면이 「형식 확인」 으로 보임)', () => {
    assert.deepEqual(g.parseRiotIds('태그없음'), ['태그없음']);
  });
  it('판정: 이름 3~16자 (띄어쓰기 허용), 태그 3~5자 글자와 숫자', () => {
    assert.equal(g.isRiotId('Hide on bush#KR1'), true);
    assert.equal(g.isRiotId('가나다#abc'), true);
    assert.equal(g.isRiotId('가나#KR1'), false);
    assert.equal(g.isRiotId('가'.repeat(17) + '#KR1'), false);
    assert.equal(g.isRiotId('가'.repeat(16) + '#KR1'), true);
    assert.equal(g.isRiotId('가나다#KR'), false);
    assert.equal(g.isRiotId('가나다#KR1234'), false);
    assert.equal(g.isRiotId('가나다#KR-1'), false);
    assert.equal(g.isRiotId('가나다'), false);
  });
  it('게임별 판정: 메이플은 닉네임 규칙, 롤토체스는 Riot ID', () => {
    assert.equal(g.validName('maple', '꾸준토끼'), true);
    assert.equal(g.validName('maple', '꾸준토끼#KR1'), false);
    assert.equal(g.validName('tft', '꾸준토끼'), false);
    assert.equal(g.validName('tft', '꾸준토끼#KR1'), true);
  });
});

describe('보이는 이름', () => {
  it('롤토체스는 이름만, 같은 이름이 둘이면 태그까지', () => {
    const m = g.displayNames('tft', ['가나다#KR1', '라마바#KR1', 'Same#KR1', 'same#KR2']);
    assert.equal(m.get('가나다#KR1'), '가나다');
    assert.equal(m.get('Same#KR1'), 'Same#KR1');
    assert.equal(m.get('same#KR2'), 'same#KR2');
  });
  it('메이플은 그대로', () => {
    assert.equal(g.displayNames('maple', ['a#b']).get('a#b'), 'a#b');
  });
  it('shortName, shortenText: 롤토체스 방에서만', () => {
    g.setGame('tft');
    g.setRoomNames('tft', [{ name: '가나다#KR1' }, { name: 'Same#KR1' }, { name: 'same#KR2' }]);
    assert.equal(g.shortName('가나다#KR1'), '가나다');
    assert.equal(g.shortName('가나다'), '가나다');
    assert.equal(g.shortName('모르는#TAG'), '모르는');
    assert.equal(g.shortenText('가나다#KR1 님이 1등'), '가나다 님이 1등');
    g.setGame('maple');
    assert.equal(g.shortName('가나다#KR1'), '가나다#KR1');
    assert.equal(g.shortenText('가나다#KR1 님이 1등'), '가나다#KR1 님이 1등');
  });
});

describe('구역 거르기', () => {
  const dir = path.join(pub, 'js', 'sections');
  const firstTag = (file: string) => /html:\s*[`']\s*(<section[^>]*>)/.exec(fs.readFileSync(path.join(dir, file), 'utf8'))?.[1];
  const files = fs.readdirSync(dir).filter((x) => x.endsWith('.js'));
  it('롤토체스에 보이는 구역은 정해 둔 열둘 (순위 머리 추월 변동 폼 주마감 이맘때 줄무늬 완벽 소식 시상식 그래프 관리)', () => {
    const shown = files.filter((x) => { const tag = firstTag(x); return tag && g.sectionAllowed('tft', tag); }).map((x) => x.replace('.js', '')).sort();
    assert.deepEqual(shown, ['charts', 'feed', 'formcard', 'headline', 'manage', 'perfect', 'podium', 'rank', 'rankmove', 'stripes', 'weekrace', 'weekvs']);
  });
  it('메이플은 모두 보임', () => {
    for (const x of files) { const tag = firstTag(x); if (tag) assert.equal(g.sectionAllowed('maple', tag), true, x); }
  });
  it('기간 줄 같은 <section> 아닌 조각은 늘 보임', () => {
    assert.equal(g.sectionAllowed('tft', '<div id="periodBar" class="period hide"></div>'), true);
  });
  it('sectionKeys: id 와 data-tab', () => {
    assert.deepEqual(g.sectionKeys('<section id="rankBox" data-group="home" data-tab="순위">'), { id: 'rankBox', tab: '순위' });
    assert.equal(g.sectionKeys('<div>'), null);
  });
});

describe('오늘 증가 부호', () => {
  it('+ 오름, - 내림, 그 밖 (0) 쉼', () => {
    assert.equal(g.gainKind('+12LP'), 'up');
    assert.equal(g.gainKind('-8LP'), 'down');
    assert.equal(g.gainKind('−8LP'), 'down');
    assert.equal(g.gainKind('0'), 'zero');
    assert.equal(g.gainKind(''), 'zero');
  });
});

describe('숫자 단위 전환 (format.js)', () => {
  it('메이플: 조, 억 단위와 Lv. 모양 그대로', () => {
    assert.equal(f.exp('309800000000'), '3,098억');
    assert.equal(f.lv(266, 79.234), 'Lv.266 79.23%');
    assert.equal(f.lv(266), 'Lv.266');
  });
  it('롤토체스: 점수는 LP 한 단위, 음수도 같은 단위, 레벨 글자 없음', () => {
    g.setGame('tft');
    assert.equal(f.exp('1200'), '1,200LP');
    assert.equal(f.exp('-8'), '-8LP');
    assert.deepEqual(f.expUnit(['12', '-30']), ['LP', 1]);
    assert.equal(f.inUnit('12', f.expUnit(['12'])), '12LP');
    assert.equal(f.inUnit('0', f.expUnit(['0'])), '0LP');
    assert.equal(f.lv(2347), '2347');
  });
  it('게임을 되돌리면 메이플 단위', () => {
    g.setGame('tft');
    g.setGame('maple');
    assert.equal(f.exp('309800000000'), '3,098억');
  });
});

describe('붙여 넣기 나누기 (games.js parseEntries, onboard.js parseNames)', () => {
  it('롤과 스팀: 고른 게임으로. 스팀 주소는 빗금에서 안 나뉨', () => {
    assert.deepEqual(g.parseEntries('가나다, Hide on bush#KR1', 'lol'), [{ name: '가나다#KR1', game: 'lol' }, { name: 'Hide on bush#KR1', game: 'lol' }]);
    const url = 'https://steamcommunity.com/id/gaben/';
    assert.deepEqual(g.parseEntries(`${url} 39734273`, 'steam'), [{ name: url, game: 'steam' }, { name: '39734273', game: 'steam' }]);
    assert.deepEqual([url, '39734273', '가나', 'https://evil.example/id/x', 'steamcommunity.com/profiles/abc'].map((x) => g.validName('steam', x)), [true, true, false, false, false]);
  });
  it('닉네임은 띄어쓰기로도, Riot ID 는 쉼표와 줄바꿈으로만 (이름 안 띄어쓰기 유지), 섞여도 한 번에', async () => {
    const { parseNames } = (await import(pathToFileURL(path.join(pub, 'js', 'onboard.js')).href)) as any;
    assert.deepEqual(parseNames('가나 다라'), ['가나', '다라']);
    assert.deepEqual(parseNames('가나 다라#KR1'), ['가나 다라#KR1']);
    assert.deepEqual(g.parseEntries('가나 다라, Hide on bush#KR1\n@마바, 가나, hide on bush#kr1'), [
      { name: '가나', game: 'maple' },
      { name: '다라', game: 'maple' },
      { name: 'Hide on bush#KR1', game: 'tft' },
      { name: '마바', game: 'maple' },
    ]);
  });
});

describe('롤체 티어 색', () => {
  it('점수 400 단위로 티어 색, 마스터 이상은 한 색, 미배치와 이상한 값은 null', () => {
    assert.equal(g.tftTierColor(0), g.TFT_TIER_COLORS[0]);
    assert.equal(g.tftTierColor(399), g.TFT_TIER_COLORS[0]);
    assert.equal(g.tftTierColor(1300), g.TFT_TIER_COLORS[3], 'Gold III 0LP');
    assert.equal(g.tftTierColor(2500), g.TFT_TIER_COLORS[6], 'Diamond');
    assert.equal(g.tftTierColor(2800), g.TFT_APEX_COLOR);
    assert.equal(g.tftTierColor(3500), g.TFT_APEX_COLOR);
    assert.equal(g.tftTierColor(-1), null);
    assert.equal(g.tftTierColor(null), null);
    assert.equal(g.tftTierColor(Number.NaN), null);
    assert.equal(new Set(g.TFT_TIER_COLORS).size, g.TFT_TIER_COLORS.length, '티어마다 다른 색');
  });
});
