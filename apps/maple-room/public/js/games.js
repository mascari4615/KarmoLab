// 게임별 글자 표와 도움 함수 (DOM 없음, import 없음. src/screen-games.test.ts 가 그대로 불러 시험)
// - 방 JSON 의 game ('maple' 기본, 'tft') 이 화면 글자, 숫자 단위, 닉네임 규칙, 보일 구역을 정함
// - 메이플 항목 = 기존 화면 글자 그대로 (값을 바꾸면 메이플 방 화면이 달라짐). 빠진 키는 메이플 값으로 대체
// - 쓰는 법: setGame(gameOf(room)) 를 방 받을 때 한 번, 그다음 t('키') 또는 t('키', 인자...)
// - 정적 글자 (index.html) 는 data-t, data-t-html, data-t-ph, data-t-aria, data-t-title 속성 = 키. applyStatic 이 채움

export const DEFAULT_GAME = 'maple';

const MAPLE = {
  name: '메이플스토리',
  short: '메이플',
  // 첫 화면과 머리 (index.html)
  brand: '메이플 친구방',
  kicker: '메이플스토리 친구 리그',
  h1Html: '오늘 누가 제일 많이<br>올렸는지 친구들과 겨뤄요',
  lead: '캐릭터 닉네임만 넣으면 매일 새벽 기록을 모아 순위, 메달, 그래프로 보여 줘요. 로그인 없이 링크 하나로 같이 봐요.',
  howNick: '닉네임 붙여 넣기',
  pvCol: '오늘 오른 경험치',
  demoTip: '실제 캐릭터가 아닌 고정 예시. 닉네임 추가와 갱신은 막혀 있습니다',
  // 오류와 경고 (core.js ERR, WARN 에 덮어씀). 여기 없는 키는 core.js 기본
  errors: {
    no_key: '서버에 넥슨 키가 없어 지금은 닉네임을 넣을 수 없어요.',
    not_found: '넥슨에서 그 닉네임을 못 찾았어요. 띄어쓰기 없이 캐릭터 이름 그대로 넣었는지 확인해 주세요.',
    bad_request: '닉네임은 공백 없이 한글, 영문, 숫자 12자까지예요.',
    upstream: '넥슨에서 응답이 없어요. 잠시 뒤 다시 눌러 주세요.',
    budget: '오늘 넥슨 조회를 서비스 전체가 다 썼어요. 자정이 지나면 다시 넣을 수 있어요. 이미 넣은 친구 기록은 그대로 쌓여요.',
    quota: '오늘 이 방의 넥슨 조회 몫을 다 썼어요. 남은 기록은 내일 이어서 받아요.',
    add_quota: '오늘 넣을 수 있는 닉네임 조회를 다 썼어요. 자정이 지나면 다시 넣을 수 있어요.',
    duplicate: '이미 방에 있는 캐릭터예요.',
    game_unavailable: '아직 열리지 않은 게임이에요.',
  },
  warnIdentity: '닉네임 확인 필요 (다른 캐릭터가 같은 닉네임을 씀)',
  refreshFailed: (n) => `넥슨 일시 오류로 못 받은 기록 ${n}건 (다음 갱신에 다시 받음)`,
  fetching: '넥슨에서 기록을 받는 중입니다. 곧 그래프가 채워집니다.',
  // 숫자 (format.js). 단위 표는 [이름, 크기] 큰 것부터, lv = 레벨 한 모양
  units: [['조', 1e12], ['억', 1e8], ['만', 1e4], ['', 1]],
  eokUnits: true,
  lv: (level, pct) => `Lv.${level}${pct == null ? '' : ' ' + pct}`,
  rowMissing: '넥슨에 이 이름의 캐릭터가 없어요. 철자를 확인해 주세요',
  rowFail: '넥슨 응답이 없었어요. 잠시 뒤 다시 넣어 주세요',
  rowBad: (n) => { const odd = [...new Set(n.match(/[^\p{L}\p{N}]/gu) || [])].join(' '); return odd ? `${odd} 는 닉네임에 못 써요` : '12자까지예요'; },
  addedInfo: (m) => `Lv.${m.series?.[m.series.length - 1]?.lv ?? ''} ${m.cls || ''}`.trim(),
  previewLv: (p) => `Lv.${p.lv}`,
  shareTitle: '메이플 친구방',
  shareText: (name) => `${name || '메이플 친구방'}: 우리 캐릭터 성장 순위를 매일 같이 봐요`,
  friendFirst: '오늘은 기록 첫날이라 레벨 순이에요. 내일 아침부터 하루 동안 오른 경험치로 1등이 정해져요.',
  friendDaily: '매일 새벽 기록을 모아 오늘 가장 많이 올린 친구가 맨 위에 와요.',
  introHtml: '<p><b>친구들끼리 메이플 성장을 겨루는 방이에요.</b> 매일 새벽 기록을 모아 그날 가장 많이 올린 사람이 1등이 돼요. 보기 전용이라 둘러보기만 하면 돼요.</p><button type="button" id="obIntroOk">알겠어요</button><a class="ob-own" href="./">우리도 방 만들기</a>',
  firstHtml: (date) => `<p><b>기록 첫날 (${date})</b> 오늘은 레벨과 경험치만 모았어요. 내일 아침이면 하루 동안 누가 얼마나 올렸는지, 오늘의 1등과 메달, 연속 성장 기록이 생겨요.</p>`,
  legal: '',
  // 순위 (rank.js, face.js)
  rest: '쉼',
  grow: '성장',
  rankCap: ['누적 순위', '오늘 오른 양 / 누적'],
  rankBadgeWait: '레벨 순 (계산 중)',
  rankBadge: (up, rest, moved) => `${up}명 오름${rest ? `, ${rest}명 쉼` : ''}${moved ? `, ${moved}명 자리 바뀜` : ''}`,
  rankEmpty: ['닉네임 추가', '오늘 레벨과 경험치를 받아요'],
  noAddDemo: '모의 방은 닉네임을 추가할 수 없어요.',
  noAddView: '닉네임 추가는 편집 링크에서만 돼요.',
  ghostLine: '닉네임을 넣고 하루가 지나면 그날 경험치를 가장 많이 올린 친구가 여기 크게 떠요',
  manageEmpty: '아직 멤버가 없어요. 위 칸에 캐릭터 닉네임을 넣어 추가하세요.',
  podiumRested: (d) => `${d} 은 모두 쉬었어요`,
  // 외부 전적 링크 (extlink.js)
  extTitle: '메이플 스카우터에서 열기 (새 탭)',
  // 그래프 (charts.js)
  chartMetrics: [['prog', '레벨'], ['daily', '일일 성장'], ['power', '전투력'], ['union', '유니온']],
  chartUnit: { prog: 'Lv', daily: 'Lv/일', power: '전투력', union: '유니온' },
  chartBase: { daily: '전날 대비 레벨 증가 (1 = 한 레벨, 빈 날이 있으면 그 사이 하루 평균).', prog: '레벨 + 경험치%/100.' },
  chartAria: '멤버별 성장 꺾은선 그래프',
  // 주간 점 이름 (weekrace.js, perfect.js, stripes.js)
  dotLabels: { up: '오름', rest: '쉼', none: '기록 없음', future: '아직' },
};

const TFT = {
  name: '롤토체스',
  short: '롤토체스',
  brand: '롤토체스 친구방',
  kicker: '롤토체스 친구 리그',
  h1Html: '오늘 누가 점수를 제일 올렸는지<br>친구들과 겨뤄요',
  lead: 'Riot ID 만 넣으면 매일 새벽 랭크 기록을 모아 순위와 그래프로 보여 줘요. 로그인 없이 링크 하나로 같이 봐요.',
  howNick: 'Riot ID 붙여 넣기',
  pvCol: '오늘 오른 순위 점수',
  errors: {
    no_key: '서버에 Riot 키가 없어 지금은 Riot ID 를 넣을 수 없어요.',
    not_found: 'Riot 에서 그 Riot ID 를 못 찾았어요. 게임 이름과 #태그를 그대로 넣었는지 확인해 주세요.',
    bad_request: 'Riot ID 는 게임 이름 3~16자와 #태그 3~5자예요. 예: 이름#KR1',
    upstream: 'Riot 에서 응답이 없어요. 잠시 뒤 다시 눌러 주세요.',
    budget: '오늘 Riot 조회를 서비스 전체가 다 썼어요. 자정이 지나면 다시 넣을 수 있어요. 이미 넣은 친구 기록은 그대로 쌓여요.',
    quota: '오늘 이 방의 Riot 조회 몫을 다 썼어요. 남은 기록은 내일 이어서 받아요.',
    add_quota: '오늘 넣을 수 있는 Riot ID 조회를 다 썼어요. 자정이 지나면 다시 넣을 수 있어요.',
    duplicate: '이미 방에 있는 계정이에요.',
  },
  warnIdentity: 'Riot ID 확인 필요 (다른 계정이 같은 Riot ID 를 씀)',
  refreshFailed: (n) => `Riot 일시 오류로 못 받은 기록 ${n}건 (다음 갱신에 다시 받음)`,
  fetching: 'Riot 에서 기록을 받는 중입니다. 곧 그래프가 채워집니다.',
  // 순위 점수 = 티어, 단계, LP 를 한 숫자로 (1점 = 1LP). 큰 단위 없음
  units: [['LP', 1]],
  eokUnits: false,
  lv: (level) => `${level}`,
  rowMissing: 'Riot 에 이 Riot ID 의 계정이 없어요. 이름과 태그를 확인해 주세요',
  rowFail: 'Riot 응답이 없었어요. 잠시 뒤 다시 넣어 주세요',
  rowBad: (n) => (n.includes('#') ? '이름 3~16자, 태그 3~5자예요' : '이름#태그 로 넣어 주세요'),
  addedInfo: () => '',
  previewLv: () => '',
  shareTitle: '롤토체스 친구방',
  shareText: (name) => `${name || '롤토체스 친구방'}: 우리 랭크 순위 점수를 매일 같이 봐요`,
  friendFirst: '오늘은 기록 첫날이라 순위 점수 순이에요. 내일 아침부터 하루 동안 오른 점수로 1등이 정해져요.',
  friendDaily: '매일 새벽 기록을 모아 오늘 가장 많이 올린 친구가 맨 위에 와요.',
  introHtml: '<p><b>친구들끼리 롤토체스 랭크를 겨루는 방이에요.</b> 매일 새벽 기록을 모아 그날 순위 점수를 가장 많이 올린 사람이 1등이 돼요. 보기 전용이라 둘러보기만 하면 돼요.</p><button type="button" id="obIntroOk">알겠어요</button><a class="ob-own" href="./">우리도 방 만들기</a>',
  firstHtml: (date) => `<p><b>기록 첫날 (${date})</b> 오늘은 티어와 LP 만 모았어요. 내일 아침이면 하루 동안 누가 얼마나 올렸는지, 오늘의 1등과 메달이 생겨요.</p>`,
  // Riot 고지 문구 초안 (src/games/tft/disclaimer.ts RIOT_DISCLAIMER_KO 와 같음, 정확한 필수 문구는 소유자가 Riot 정책에서 확인)
  legal: '이 서비스는 Riot Games 가 보증하거나 후원하지 않습니다. Riot Games 또는 Riot Games 자산의 제작과 운영에 공식적으로 관여한 누구의 견해도 반영하지 않습니다. Riot Games 와 관련 자산은 Riot Games, Inc. 의 상표 또는 등록 상표입니다.',
  rest: '그대로',
  grow: '오름',
  rankCap: ['누적 순위', '오늘 순위 점수'],
  rankBadgeWait: '순위 점수 순 (계산 중)',
  rankBadge: (up, rest, moved, down) => `${up}명 오름${down ? `, ${down}명 내림` : ''}${rest ? `, ${rest}명 그대로` : ''}${moved ? `, ${moved}명 자리 바뀜` : ''}`,
  rankEmpty: ['Riot ID 추가', '오늘 티어와 LP 를 받아요'],
  noAddDemo: '모의 방은 Riot ID 를 추가할 수 없어요.',
  noAddView: 'Riot ID 추가는 편집 링크에서만 돼요.',
  ghostLine: 'Riot ID 를 넣고 하루가 지나면 그날 순위 점수를 가장 많이 올린 친구가 여기 크게 떠요',
  manageEmpty: '아직 멤버가 없어요. 위 칸에 Riot ID 를 넣어 추가하세요.',
  podiumRested: (d) => `${d} 은 모두 그대로였어요`,
  extTitle: '롤체지지에서 열기 (새 탭)',
  // 점수 그래프 하나 (전투력과 유니온은 메이플 전용)
  chartMetrics: [['prog', '순위 점수'], ['daily', '일일 변화']],
  chartUnit: { prog: 'LP', daily: 'LP/일', power: '', union: '' },
  chartBase: { daily: '전날 대비 순위 점수 변화 (빈 날이 있으면 그 사이 하루 평균).', prog: '티어, 단계, LP 를 한 숫자로 (1점 = 1LP).' },
  chartAria: '멤버별 순위 점수 꺾은선 그래프',
  dotLabels: { up: '오름', rest: '그대로', none: '기록 없음', future: '아직' },
};

// 롤체 티어 색 (아바타 링). 점수 = 티어 400 단위 (src/games/tft/rank-score.ts), 마스터 이상은 2800 부터 한 색
// - 순서 Iron, Bronze, Silver, Gold, Platinum, Emerald, Diamond
export const TFT_TIER_COLORS = ['#8a8f98', '#b9763f', '#aeb9c7', '#e8b843', '#3fc5b7', '#3fbf6f', '#6f8bff'];
export const TFT_APEX_COLOR = '#b062e8';

/** 점수 -> 티어 색. 미배치 (-1), 없는 값, 숫자가 아닌 값은 null (부르는 쪽이 멤버 색으로 대체) */
export function tftTierColor(score) {
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0) return null;
  if (score >= TFT_TIER_COLORS.length * 400) return TFT_APEX_COLOR;
  return TFT_TIER_COLORS[Math.floor(score / 400)];
}

export const TABLE = { maple: MAPLE, tft: TFT };

// 친구 넣기 칸 글자 (게임 공통: 한 칸에 닉네임과 Riot ID 를 섞어 넣음)
export const PANEL = {
  title: '친구 넣기',
  placeholder: '예: 꾸준토끼, 이름#KR1',
  aria: '친구 닉네임이나 Riot ID 여러 개',
  empty: '닉네임이나 Riot ID 를 하나 이상 넣어 주세요.',
};

// TFT 방에 보일 구역 (id 나 data-tab). 목록이 없는 게임은 모두 보임
const ALLOWED = {
  tft: new Set(['rankBox', 'headlineBox', '변동', '폼 카드', '주 마감', '지난 주 이맘때', '성장 줄무늬', '완벽한 주', 'feedBox', '어제 시상식', 'chartBox', 'manageBox']),
};

/** 방 JSON -> 게임 id. 모르는 값, 없는 값은 메이플 */
export const gameOf = (room) => (room && typeof room.game === 'string' && Object.hasOwn(TABLE, room.game) ? room.game : DEFAULT_GAME);

let current = DEFAULT_GAME;
let roomNames = new Map();

/** 지금 화면의 게임을 정함. 모르는 id 는 메이플 */
export function setGame(id) { current = Object.hasOwn(TABLE, id) ? id : DEFAULT_GAME; return current; }
export const currentGame = () => current;

/** 글자 표 읽기. 게임에 없으면 메이플 값. 값이 함수면 인자로 부름 */
export function tIn(game, key, ...args) {
  const g = TABLE[game] ?? MAPLE;
  const v = Object.hasOwn(g, key) ? g[key] : MAPLE[key];
  return typeof v === 'function' ? v(...args) : v;
}
export const t = (key, ...args) => tIn(current, key, ...args);

/** 오류 문구 표. 메이플 값 위에 게임 값을 덮음 */
export const errorsOf = (game) => ({ ...MAPLE.errors, ...(TABLE[game] ?? MAPLE).errors });

// ---- 구역 거르기 ----

/** 구역 html 의 첫 태그에서 id 와 data-tab. <section> 이 아니면 null (기간 줄 같은 셸 조각) */
export function sectionKeys(html) {
  const m = /^\s*<section\b([^>]*)>/.exec(String(html ?? ''));
  if (!m) return null;
  return { id: /\bid="([^"]*)"/.exec(m[1])?.[1] ?? '', tab: /\bdata-tab="([^"]*)"/.exec(m[1])?.[1] ?? '' };
}

/** 이 게임 방에서 구역을 보이고 그릴까 */
export function sectionAllowed(game, html) {
  const allow = ALLOWED[game];
  if (!allow) return true;
  const k = sectionKeys(html);
  return !k || allow.has(k.id) || allow.has(k.tab);
}

// ---- Riot ID (롤토체스) ----

// 서버 store.ts isValidRiotId 와 같은 규칙. 게임 이름 3~16자 (글자, 숫자, _ . -, 낱말 사이 공백 하나), 태그 영문 숫자 3~5자.
// 검사 전에 NFC 로 합침 (조합형 한글이 글자 수에서 달라지지 않게)
const RIOT_NAME = /^[\p{L}\p{M}\p{N}_.-]+(?: [\p{L}\p{M}\p{N}_.-]+)*$/u;
const RIOT_TAG = /^[A-Za-z0-9]{3,5}$/;
const RIOT_NAME_MIN = 3, RIOT_NAME_MAX = 16;
// 메이플 닉네임 (서버 store.ts isValidNickname 과 같은 규칙)
const NICK = /^[\p{L}\p{N}]{1,12}$/u;

/** 'name#tag' 하나 -> { name, tag } 또는 null. '#' 앞뒤 공백은 지움 */
export function splitRiotId(raw) {
  const s = String(raw ?? '').normalize('NFC');
  const i = s.lastIndexOf('#');
  if (i < 0) return null;
  const name = s.slice(0, i).trim(), tag = s.slice(i + 1).trim();
  const length = Array.from(name).length;
  return length >= RIOT_NAME_MIN && length <= RIOT_NAME_MAX && RIOT_NAME.test(name) && RIOT_TAG.test(tag) ? { name, tag } : null;
}
export const isRiotId = (raw) => splitRiotId(raw) !== null;

/** 붙여 넣은 글 -> Riot ID 목록. 쉼표와 줄바꿈으로만 나눔 (이름 안 띄어쓰기 유지), 전체 id 대소문자 무시 중복 제거 */
export function parseRiotIds(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text ?? '').split(/[\r\n,，;]+/u)) {
    const s = raw.trim();
    if (!s) continue;
    const p = splitRiotId(s);
    const id = p ? `${p.name}#${p.tag}` : s;
    if (seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    out.push(id);
  }
  return out;
}

/**
 * 붙여 넣은 글 -> [{ name, game }]. 쉼표와 줄바꿈으로 나눈 조각 중 '#' 이 있으면 Riot ID (띄어쓰기 유지, tft),
 * 없으면 닉네임 (띄어쓰기 등으로 더 나눔, maple). 게임마다 대소문자 무시 중복 제거
 */
export function parseEntries(text) {
  const seen = new Set();
  const out = [];
  const push = (name, game) => {
    const key = game + ':' + name.toLowerCase();
    if (!name || seen.has(key)) return;
    seen.add(key);
    out.push({ name, game });
  };
  for (const chunk of String(text ?? '').split(/[\r\n,，;]+/u)) {
    const s = chunk.trim();
    if (!s) continue;
    if (s.includes('#')) {
      const p = splitRiotId(s);
      push(p ? `${p.name}#${p.tag}` : s, 'tft');
    } else for (const raw of s.split(/[\s、/|]+/u)) push(raw.trim().replace(/^@/, ''), 'maple');
  }
  return out;
}

/** 이름이 게임 형식에 맞나 (화면의 「형식 확인」 판정) */
export const validName = (game, name) => (game === 'tft' ? isRiotId(name) : NICK.test(name));

// ---- 보이는 이름 ----

/** 방 멤버 이름 (전체 id) 목록 -> Map(전체 id, 보이는 이름). 롤토체스는 게임 이름만, 같은 이름이 둘이면 태그까지 */
export function displayNames(game, fullIds) {
  const out = new Map();
  if (game !== 'tft') { for (const n of fullIds) out.set(n, n); return out; }
  const base = (n) => { const i = String(n).lastIndexOf('#'); return i > 0 ? n.slice(0, i).trim() : n; };
  const count = new Map();
  for (const n of fullIds) count.set(base(n).toLowerCase(), (count.get(base(n).toLowerCase()) || 0) + 1);
  for (const n of fullIds) out.set(n, count.get(base(n).toLowerCase()) > 1 ? n : base(n));
  return out;
}

/** 그림 없는 얼굴 원의 한 글자. 메이플은 직업, 롤토체스는 이름 (cls 가 영어 티어라 「G」 하나로는 틀린 정보) */
export const initialLetter = (m) => ((current === 'tft' ? '' : m?.cls) || m?.name || '?').slice(0, 1);

/** 멤버의 전체 id. 롤토체스는 서버가 준 riotId ('이름#태그'), 그 밖에는 이름 그대로 */
export const fullIdOf = (m) => m.fullName || m.riotId || m.name;

// ---- 외부 전적 사이트 ----
// 게임별 허용 호스트 (고정). 주소는 이 호스트의 https 만 만들고, 닉네임은 항상 encodeURIComponent
// - 메이플 = 메이플 스카우터 (환산 주스탯). 주소 형식은 제3자 글 기준이고 사이트가 자동 접근을 막아 (403) 직접 확인은 못 함
// - 롤토체스 = 롤체지지 KR 프로필 /profile/kr/<이름>-<태그> (이름#태그 를 하이픈으로 이음, 열림 확인)
export const EXTERNAL_HOSTS = { maple: 'maplescouter.com', tft: 'lolchess.gg' };

/** 멤버 -> 외부 전적 주소 또는 null (닉네임이나 태그를 모르면 null). DOM 없음 */
export function externalProfile(game, m) {
  if (!m || !Object.hasOwn(EXTERNAL_HOSTS, game)) return null;
  const host = EXTERNAL_HOSTS[game];
  if (game === 'tft') {
    const p = splitRiotId(m.fullName || m.riotId);
    return p ? `https://${host}/profile/kr/${encodeURIComponent(p.name)}-${encodeURIComponent(p.tag)}` : null;
  }
  const name = String(m.name ?? '');
  return NICK.test(name) ? `https://${host}/info?name=${encodeURIComponent(name)}` : null;
}

/** 방을 받을 때 한 번: 멤버 전체 id 로 보이는 이름 표를 만듦 */
export function setRoomNames(game, members) { roomNames = displayNames(game, (members ?? []).map(fullIdOf)); }

/** 방을 받을 때 한 번: 이름 표를 만들고 (메이플 밖이면) 멤버 이름을 보이는 이름으로, 전체 id 는 fullName 에 */
export function applyRoomNames(game, members) {
  setRoomNames(game, members);
  if (game === DEFAULT_GAME) return;
  for (const m of members ?? []) { m.fullName = fullIdOf(m); m.name = roomNames.get(m.fullName) ?? m.name; }
}

/** 화면에 적을 이름. 메이플은 그대로, 롤토체스는 이름#태그 에서 이름 (표에 없어도 태그를 뗌) */
export function shortName(name) {
  if (current !== 'tft') return name;
  const s = String(name ?? '');
  return roomNames.get(s) ?? (s.lastIndexOf('#') > 0 ? s.slice(0, s.lastIndexOf('#')).trim() : s);
}

/** 서버 문장 안의 전체 id 를 보이는 이름으로 (롤토체스만) */
export function shortenText(text) {
  if (current !== 'tft' || !roomNames.size) return text;
  let s = String(text ?? '');
  for (const [full, shown] of roomNames) if (full !== shown && s.includes(full)) s = s.split(full).join(shown);
  return s;
}

// ---- 오늘 증가 (부호 있는 글자) ----

/** 서버 오늘 증가 글자 (+12LP, -8LP, 0) -> 'up' | 'down' | 'zero' */
export function gainKind(label) {
  const s = String(label ?? '').trim();
  return s.startsWith('+') ? 'up' : s.startsWith('-') || s.startsWith('−') ? 'down' : 'zero';
}

// ---- 정적 글자 채우기 (브라우저만) ----

const ATTRS = [['data-t-ph', 'placeholder'], ['data-t-aria', 'aria-label'], ['data-t-title', 'title']];

/** root 안의 data-t* 속성 요소를 게임 글자로 채움. 메이플 값은 index.html 기본 글자와 같음 (screen-games.test.ts 가 지킴) */
export function applyStatic(root, game) {
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = tIn(game, el.getAttribute('data-t'));
  for (const el of root.querySelectorAll('[data-t-html]')) el.innerHTML = tIn(game, el.getAttribute('data-t-html'));
  for (const [attr, prop] of ATTRS) for (const el of root.querySelectorAll(`[${attr}]`)) el.setAttribute(prop, tIn(game, el.getAttribute(attr)));
}
