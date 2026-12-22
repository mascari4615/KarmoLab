/**
 * 롤토체스 티어 표시 (public/js/tier.js) 와 게임 전환 버튼 (core.js paintSwitch) 화면 시험.
 * - 티어: 미배치, 단계, 마스터 이상, 글자와 점수 어긋남, 낯선 글자, 그래프 눈금
 * - 순위 줄, 그래프, 얼굴 글자에 티어가 영어나 숫자만으로 남지 않음
 * - 전환 버튼: 아이콘과 이름, 선택은 aria-pressed
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
(globalThis as any).location = { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
const els = new Map<string, any>();
(globalThis as any).document ??= { getElementById: (id: string) => els.get(id) ?? null, addEventListener() {} };

const tier = await load('tier.js');
const g = await load('games.js');
const core = await load('core.js');
const { rowView } = await load('sections/rank.js');
const { faceAvatar } = await load('face.js');
const { tierPoints } = await load('sections/charts.js');
const { initialOf } = await load('spotlight.js');

const text = (label: unknown, score?: unknown): string => tier.tierText(tier.tftTier(label, score));
const visibleText = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

afterEach(() => g.setGame('maple'));

describe('티어 읽기', () => {
  it('글자에서 한국어 이름, 단계 숫자, LP', () => {
    assert.equal(text('Gold II 12LP', 1412), '골드 2 12LP');
    assert.equal(text('Iron IV 0LP', 0), '아이언 4 0LP');
    assert.equal(text('Diamond I 99LP', 2799), '다이아 1 99LP');
  });
  it('점수만 있어도 티어 이름 전부와 경계', () => {
    const names = ['아이언', '브론즈', '실버', '골드', '플래티넘', '에메랄드', '다이아'];
    names.forEach((n, i) => {
      assert.equal(text(undefined, i * 400 + 399), `${n} 1 99LP`);
      if (i) assert.equal(text(undefined, i * 400), `${n} 4 0LP`);
    });
  });
  it('미배치: 서버 글자, 점수 -1, 0, 없음. 「배치 전」 은 점수가 있어도 미배치', () => {
    for (const x of [['배치 전', 0], ['배치 전', 1300], [undefined, -1], [undefined, 0], ['', null], [null, NaN]]) {
      const v = tier.tftTier(x[0], x[1]);
      assert.equal(v.unranked, true);
      assert.equal(tier.tierText(v), '미배치');
      assert.equal(v.lp, null);
    }
  });
  it('마스터 이상: 단계 없이 LP, 그랜드마스터와 챌린저는 글자로만 구분', () => {
    assert.equal(text('Master 120LP', 2920), '마스터 120LP');
    assert.equal(text('Grandmaster', 2935), '그랜드마스터 135LP');
    assert.equal(text('Challenger', 3000), '챌린저 200LP');
    assert.equal(text(undefined, 2800), '마스터 0LP');
    for (const l of ['Master', 'Grandmaster', 'Challenger']) assert.equal(tier.tftTier(l, 2900).color, g.TFT_APEX_COLOR);
  });
  it('저장된 글자 (LP 없음) 는 점수가 같은 단계일 때만 LP 를 채움', () => {
    assert.equal(text('Gold II', 1447), '골드 2 47LP');
    assert.equal(text('Gold II', 1300), '골드 2');
    assert.equal(text('Gold II', 2900), '골드 2');
    assert.equal(text('Gold II', -1), '골드 2');
    assert.equal(text('Master', 1400), '마스터');
  });
  it('글자의 티어와 색은 점수가 어긋나도 글자를 따름', () => {
    const v = tier.tftTier('Silver I 10LP', 2000);
    assert.equal(tier.tierText(v), '실버 1 10LP');
    assert.equal(v.color, g.TFT_TIER_COLORS[2]);
  });
  it('낯선 글자는 점수로, 점수도 없으면 미배치', () => {
    assert.equal(text('Mythic III 5LP', 1412), '골드 2 12LP');
    assert.equal(text('Lv.285', 1412), '골드 2 12LP');
    assert.equal(text('<b>x</b>', undefined), '미배치');
  });
  it('칸 html: 보석, 한국어 이름, LP 수. 영어 원문은 title 과 aria-label 에만', () => {
    const html = tier.tierBadge(tier.tftTier('Gold II 12LP', 1412));
    assert.equal(visibleText(html), '골드 2 12LP');
    assert.match(html, /class="tier-gem"/);
    assert.match(html, /title="Gold II 12LP" aria-label="Gold II 12LP"/);
    assert.ok(html.includes(g.TFT_TIER_COLORS[3]));
  });
  it('그래프 눈금: 단계 경계는 이름만, 사이 값은 LP 까지, 음수는 빈 글자', () => {
    assert.equal(tier.tierTick(1400), '골드 2');
    assert.equal(tier.tierTick(1450), '골드 2 50LP');
    assert.equal(tier.tierTick(2800), '마스터');
    assert.equal(tier.tierTick(3000), '마스터 200LP');
    assert.equal(tier.tierTick(0), '아이언 4');
    assert.equal(tier.tierTick(-100), '');
  });
});

describe('티어가 나오는 자리', () => {
  const series = [{ d: '2026-12-18', lv: 1390, tierLabel: 'Gold III' }, { d: '2026-12-19', lv: 1412, tierLabel: 'Gold II' }, { d: '2026-12-20', lv: 1610, tierLabel: 'Platinum IV' }];
  const m = { id: 'a', name: '가나다', cls: 'Platinum IV', series };

  it('순위 줄 (묶음 전, 묶음 뒤) 에 티어 이름이 보임', () => {
    g.setGame('tft');
    core.state.room = { members: [m] };
    const before = rowView(m, null, null, 0);
    assert.equal(visibleText(before.lvHtml), '플래티넘 4 10LP');
    const e = { lv: 1610, rate: 0, label: 'Platinum IV 10LP', todayGain: '198', todayGainLabel: '+198LP', totalExp: '1610' };
    const d = { firstDay: false, exp: { a: e }, medals: { today: [], counts: [] }, awards: [], titles: [], members: [m] };
    const after = rowView(m, d, { gain: ['LP', 1], total: ['LP', 1] }, 2);
    assert.equal(visibleText(after.lvHtml), '플래티넘 4 10LP');
    assert.doesNotMatch(visibleText(after.lvHtml).replace('LP', ''), /[A-Za-z]/);
  });
  it('그래프 점: 값 글자는 티어, 표식은 티어 이름이 오른 날만 (「Lv.」 없음)', () => {
    const pts = tierPoints(series);
    assert.deepEqual(pts.map((p: any) => p.text), ['골드 3 90LP', '골드 2 12LP', '플래티넘 4 10LP']);
    assert.deepEqual(pts.map((p: any) => p.upText ?? ''), ['', '', '플래티넘']);
  });
  it('그래프 점: 미배치에서 첫 배치는 승급 표식 아님', () => {
    const pts = tierPoints([{ d: '2026-12-19', lv: 0, tierLabel: '배치 전' }, { d: '2026-12-20', lv: 1300, tierLabel: 'Gold III' }]);
    assert.equal(pts[1].upText, undefined);
    assert.equal(pts[0].text, '미배치');
    assert.deepEqual(pts.map((p: any) => p.unranked), [true, false]);
  });
  it('얼굴 글자: 롤토체스는 이름 첫 글자 (티어 영어 첫 글자 아님), 메이플은 직업 첫 글자', () => {
    core.state.room = { members: [m] };
    g.setGame('tft');
    assert.match(faceAvatar(m, null), /data-fb="가"/);
    assert.equal(initialOf({ members: [m] }, 'a'), '가');
    g.setGame('maple');
    assert.match(faceAvatar({ ...m, cls: '비숍' }, null), /data-fb="비"/);
    assert.equal(initialOf({ members: [{ ...m, cls: '비숍' }] }, 'a'), '비');
  });
});

describe('게임 전환 버튼', () => {
  const paint = (room: object, game: string): { html: string; hidden: boolean } => {
    const el = { innerHTML: '', hidden: false, classList: { toggle: (_: string, on: boolean) => { el.hidden = on; } } } as any;
    const doc = (globalThis as any).document;
    const keep = doc.getElementById;
    doc.getElementById = (id: string) => (id === 'gameSwitch' ? el : null);
    try { core.paintSwitch(room, game); } finally { doc.getElementById = keep; }
    return { html: el.innerHTML, hidden: el.hidden };
  };
  const games = [{ id: 'maple', name: '메이플스토리', count: 2, available: true }, { id: 'tft', name: '롤토체스', count: 3, available: true }];

  it('두 게임: 아이콘과 이름 탭 둘, 지금 게임만 선택', () => {
    const { html, hidden } = paint({ games }, 'tft');
    assert.equal(hidden, false);
    assert.equal(visibleText(html).replaceAll(' ', ''), '우리메이플롤토체스');
    const [us, ...buttons] = html.match(/<button[\s\S]*?<\/button>/g) ?? [];
    assert.match(us!, /data-game=""[^>]*aria-pressed="false"/);
    assert.equal(buttons.length, 2);
    buttons.forEach((b, i) => {
      assert.match(b, /<svg /);
      const name = ['메이플', '롤토체스'][i];
      assert.ok(b.includes(`aria-label="${name}" title="${name}"`), b);
      assert.ok(b.includes(`aria-pressed="${i === 1}"`), b);
      assert.equal(b.includes('class="on"'), i === 1);
    });
    assert.notEqual(buttons[0].match(/<svg[\s\S]*<\/svg>/)![0], buttons[1].match(/<svg[\s\S]*<\/svg>/)![0]);
  });
  it('게임 하나뿐이어도 이름이 보이고, 아이콘을 모르는 게임은 이름 글자', () => {
    const one = paint({ games: [games[0]] }, 'maple');
    assert.equal(one.hidden, false);
    assert.match(visibleText(one.html), /메이플/);
    assert.match(visibleText(paint({ games: [...games, { id: 'zzz', name: '새 게임', count: 1 }] }, 'maple').html), /새 게임/);
  });
});
