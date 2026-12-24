// 게임별 글자 표와 도움 함수 (DOM 없음, import 없음. src/screen-games.test.ts 가 그대로 불러 시험)
// - 방 JSON 의 game ('maple' 기본, 'tft') 이 화면 글자, 숫자 단위, 닉네임 규칙, 보일 구역을 정함
// - 메이플 항목 = 기존 화면 글자 그대로 (값을 바꾸면 메이플 방 화면이 달라짐). 빠진 키는 메이플 값으로 대체
// - 쓰는 법: setGame(gameOf(room)) 를 방 받을 때 한 번, 그다음 t('키') 또는 t('키', 인자...)
// - 정적 글자 (index.html) 는 data-t, data-t-html, data-t-ph, data-t-aria, data-t-title 속성 = 키. applyStatic 이 채움

export const DEFAULT_GAME = 'maple';

const MAPLE = {
  name: '메이플스토리',
  short: '메이플',
  // 방 머리 (index.html). 첫 화면 글자는 게임 공통이라 이 표에 없음
  brand: 'KarmoGG',
  demoTip: '고정 예시 (닉네임 추가, 갱신 불가)',
  // 오류와 경고 (core.js ERR, WARN 에 덮어씀). 여기 없는 키는 core.js 기본
  errors: {
    no_key: '넥슨 키 없음',
    not_found: '넥슨에 없는 닉네임 (철자 확인)',
    bad_request: '닉네임 형식 오류 (공백 없이 12자 이내)',
    upstream: '넥슨 응답 없음',
    budget: '오늘 넥슨 조회 한도 (서비스 전체, 자정 초기화)',
    quota: '오늘 이 방의 넥슨 조회 한도 (자정 초기화)',
    add_quota: '오늘 닉네임 추가 한도 (자정 초기화)',
    duplicate: '이미 있는 캐릭터',
    game_unavailable: '준비 중인 게임',
  },
  warnIdentity: '닉네임 확인 필요 (다른 캐릭터가 같은 닉네임을 씀)',
  refreshFailed: (n) => `넥슨 일시 오류로 못 받은 기록 ${n}건 (다음 갱신에 다시 받음)`,
  fetching: '넥슨 기록 받는 중',
  // 숫자 (format.js). 단위 표는 [이름, 크기] 큰 것부터, lv = 레벨 한 모양
  units: [['조', 1e12], ['억', 1e8], ['만', 1e4], ['', 1]],
  eokUnits: true,
  lv: (level, pct) => `Lv.${level}${pct == null ? '' : ' ' + pct}`,
  rowMissing: '넥슨에 없는 닉네임',
  rowFail: '넥슨 응답 없음',
  rowBad: (n) => { const odd = [...new Set(n.match(/[^\p{L}\p{N}]/gu) || [])].join(' '); return odd ? `사용 불가 문자 ${odd}` : '12자 초과'; },
  addedInfo: (m) => `Lv.${m.series?.[m.series.length - 1]?.lv ?? ''} ${m.cls || ''}`.trim(),
  previewLv: (p) => `Lv.${p.lv}`,
  shareTitle: 'KarmoGG',
  shareText: (name) => `${name ? `${name}, ` : ''}KarmoGG 메이플 성장 순위`,
  // 순위 (rank.js, face.js)
  rest: '쉼',
  grow: '성장',
  rankCap: ['누적 순위', '오늘 오른 양 / 누적'],
  rankBadgeWait: '레벨 순 (계산 중)',
  rankBadge: (up, rest, moved) => `${up}명 오름${rest ? `, ${rest}명 쉼` : ''}${moved ? `, ${moved}명 자리 바뀜` : ''}`,
  rankEmpty: '닉네임 추가',
  noAddDemo: '모의 방',
  noAddView: '보기 전용',
  manageEmpty: '멤버 없음',
  podiumRested: (d) => `${d} 모두 쉼`,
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
  brand: 'KarmoGG',
  errors: {
    no_key: 'Riot 키 없음',
    not_found: 'Riot 에 없는 Riot ID (이름과 태그 확인)',
    bad_request: 'Riot ID 형식 오류 (예: 이름#KR1)',
    upstream: 'Riot 응답 없음',
    budget: '오늘 Riot 조회 한도 (서비스 전체, 자정 초기화)',
    quota: '오늘 이 방의 Riot 조회 한도 (자정 초기화)',
    add_quota: '오늘 Riot ID 추가 한도 (자정 초기화)',
    duplicate: '이미 있는 계정',
    owner_only: 'Riot ID 추가는 준비 중',
  },
  warnIdentity: 'Riot ID 확인 필요 (이름이 바뀌었거나 다른 계정이 씀, 지금 이름으로 다시 넣으면 이어짐)',
  refreshFailed: (n) => `Riot 일시 오류로 못 받은 기록 ${n}건 (다음 갱신에 다시 받음)`,
  fetching: 'Riot 기록 받는 중',
  // 순위 점수 = 티어, 단계, LP 를 한 숫자로 (1점 = 1LP). 큰 단위 없음
  units: [['LP', 1]],
  eokUnits: false,
  lv: (level) => `${level}`,
  rowMissing: 'Riot 에 없는 Riot ID',
  rowFail: 'Riot 응답 없음',
  rowBad: (n) => (n.includes('#') ? '이름 3~16자, 태그 3~5자' : '이름#태그 형식 필요'),
  addedInfo: () => '',
  previewLv: () => '',
  shareTitle: 'KarmoGG',
  shareText: (name) => `${name ? `${name}, ` : ''}KarmoGG 롤토체스 랭크 순위`,
  rest: '그대로',
  grow: '오름',
  rankCap: ['누적 순위', '오늘 순위 점수'],
  rankBadgeWait: '순위 점수 순 (계산 중)',
  rankBadge: (up, rest, moved, down) => `${up}명 오름${down ? `, ${down}명 내림` : ''}${rest ? `, ${rest}명 그대로` : ''}${moved ? `, ${moved}명 자리 바뀜` : ''}`,
  rankEmpty: 'Riot ID 추가',
  noAddDemo: '모의 방',
  noAddView: '보기 전용',
  manageEmpty: '멤버 없음',
  podiumRested: (d) => `${d} 모두 그대로`,
  extTitle: '롤체지지에서 열기 (새 탭)',
  // 점수 그래프 하나 (전투력과 유니온은 메이플 전용)
  chartMetrics: [['prog', '순위 점수'], ['daily', '일일 변화']],
  chartUnit: { prog: 'LP', daily: 'LP/일', power: '', union: '' },
  chartBase: { daily: '전날 대비 순위 점수 변화 (빈 날이 있으면 그 사이 하루 평균).' },
  chartAria: '멤버별 순위 점수 꺾은선 그래프',
  dotLabels: { up: '오름', rest: '그대로', none: '기록 없음', future: '아직' },
};

const LOL = {
  ...TFT,
  name: '롤',
  short: '롤',
  errors: { ...TFT.errors, no_key: '롤 키 없음 (아직 준비 중)' },
  shareText: (name) => `${name ? `${name}, ` : ''}KarmoGG 롤 전적`,
  extTitle: 'OP.GG에서 열기 (새 탭)',
};

const STEAM = {
  ...MAPLE,
  name: '스팀',
  short: '스팀',
  errors: {
    no_key: '스팀 키 없음 (아직 준비 중)',
    not_found: '스팀에 없는 계정 (프로필 주소 확인)',
    bad_request: '스팀 프로필 주소, 친구 코드, 사용자 지정 주소만 가능',
    upstream: '스팀 응답 없음',
    budget: '오늘 스팀 조회 한도 (서비스 전체, 자정 초기화)',
    quota: '오늘 스팀 조회 한도 (자정 초기화)',
    add_quota: '오늘 추가 한도 (자정 초기화)',
    duplicate: '이미 있는 계정',
  },
  warnIdentity: '스팀 계정 확인 필요',
  refreshFailed: (n) => `스팀 일시 오류로 못 받은 기록 ${n}건 (다음 갱신에 다시 받음)`,
  fetching: '스팀 기록 받는 중',
  units: [['분', 1]],
  eokUnits: false,
  lv: (min) => `${Math.round(min / 60)}시간`,
  rowMissing: '스팀에 없는 계정',
  rowFail: '스팀 응답 없음',
  rowBad: () => '프로필 주소나 친구 코드 필요',
  addedInfo: (m, room) => (room?.steam?.people?.[m.id]?.hidden ? '게임 목록 비공개 (스팀 개인정보 설정에서 게임 세부 정보 공개 필요)' : ''),
  previewLv: (p) => `${Math.round(p.lv / 60)}시간`,
  shareText: (name) => `${name ? `${name}, ` : ''}KarmoGG 스팀 플레이 시간`,
  extTitle: '스팀 프로필 열기 (새 탭)',
};

const LOA = {
  ...MAPLE,
  name: '로스트아크',
  short: '로아',
  errors: {
    no_key: '로스트아크 키 없음 (아직 준비 중)',
    not_found: '없는 캐릭터거나 전투정보실에 기록이 없음 (철자 확인)',
    bad_request: '캐릭터 이름 형식 오류 (공백 없이 12자 이내)',
    upstream: '로스트아크 응답 없음 (점검 중일 수 있음)',
    budget: '오늘 로스트아크 조회 한도 (서비스 전체, 자정 초기화)',
    quota: '오늘 로스트아크 조회 한도 (자정 초기화)',
    add_quota: '오늘 추가 한도 (자정 초기화)',
    duplicate: '이미 있는 캐릭터',
  },
  warnIdentity: '캐릭터 확인 필요',
  refreshFailed: (n) => `못 받은 로스트아크 기록 ${n}건 (점검 중이거나 이름이 바뀐 캐릭터)`,
  fetching: '로스트아크 기록 받는 중',
  units: [['', 1]],
  eokUnits: false,
  lv: (level) => level.toFixed(2),
  rowMissing: '없거나 전투정보실에 기록이 없음',
  rowFail: '로스트아크 응답 없음',
  addedInfo: (m) => { const p = m.series?.[m.series.length - 1]; return `${p ? p.lv.toFixed(2) : ''} ${m.cls || ''}`.trim(); },
  previewLv: (p) => p.lv.toFixed(2),
  shareText: (name) => `${name ? `${name}, ` : ''}KarmoGG 로스트아크 아이템 레벨 순위`,
  extTitle: '전투정보실에서 열기 (새 탭)',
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

export const TABLE = { maple: MAPLE, tft: TFT, lol: LOL, steam: STEAM, loa: LOA };
/** 이름#태그 로 부르는 게임 */
const isRiot = (game) => game === 'tft' || game === 'lol';
/** 첫 화면 한 쪽뿐인 게임 (전체 기록 쪽이 없음) */
export const isOnePage = (game) => game === 'lol' || game === 'steam' || game === 'loa';

// 친구 넣기 칸 글자 (게임 공통: 한 칸에 닉네임과 Riot ID 를 섞어 넣음)
export const PANEL = {
  title: '친구 넣기',
  placeholder: '예: 꾸준토끼, 이름#KR1',
  tft: '예: 이름#태그, 이름 (쉼표로 나눔, 태그 없으면 KR1)',
  lol: '예: 이름#태그, 이름 (쉼표로 나눔, 태그 없으면 KR1)',
  steam: '예: steamcommunity.com/id/이름, 친구 코드 (쉼표로 나눔)',
  loa: '예: 캐릭터 이름 (쉼표로 나눔)',
  loaHint: '게임에서 이름을 바꾸면 새 이름으로 다시 추가 필요',
  riotHint: '한 번만 넣으면 롤토체스와 롤에 같이 나옴 (해 본 게임만)',
  steamHint: '스팀 개인정보 설정에서 게임 세부 정보가 공개여야 시간이 보임',
  aria: '친구 닉네임, Riot ID, 스팀 주소 여러 개',
  empty: '닉네임이나 Riot ID 필요',
  // Riot ID 추가가 닫혀 있을 때 (방 응답 games[].ownerAdds)
  nickOnly: '예: 꾸준토끼',
};

/** 이 게임의 멤버 추가가 닫혀 있는지 */
export const ownerAdds = (room, game) => Boolean(room?.games?.find?.((g) => g.id === game)?.ownerAdds);
/** 닫혀 있는 이유 글자. 로그아웃이면 로그인 안내, 열려 있으면 빈 글자 */
export function addBlocked(room, game) {
  const g = room?.games?.find?.((x) => x.id === game);
  if (!g?.ownerAdds) return '';
  return g.needsLogin ? 'Riot ID 추가는 디스코드 로그인 필요' : errorsOf(game).owner_only;
}

// TFT 방에 보일 구역 (id 나 data-tab). 목록이 없는 게임은 모두 보임
const ALLOWED = {
  tft: new Set(['rankBox', 'headlineBox', '변동', '폼 카드', '주 마감', '지난 주 이맘때', '성장 줄무늬', '완벽한 주', 'feedBox', '어제 시상식', 'chartBox', 'manageBox']),
  lol: new Set(['manageBox']),
  steam: new Set(['manageBox']),
  loa: new Set(['manageBox']),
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

// 서버 store.ts isValidRiotId 와 같은 규칙. 게임 이름 3~16자 (글자, 숫자, _ . -, 낱말 사이 공백 하나), 태그 글자와 숫자 3~5자 (한글, 일본어 태그가 실제로 있음).
// 검사 전에 NFC 로 합침 (조합형 한글이 글자 수에서 달라지지 않게)
const RIOT_NAME = /^[\p{L}\p{M}\p{N}_.-]+(?: [\p{L}\p{M}\p{N}_.-]+)*$/u;
const RIOT_TAG = /^[\p{L}\p{M}\p{N}]{3,5}$/u;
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
export function parseEntries(text, game = DEFAULT_GAME) {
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
    if (game === 'steam') { for (const raw of s.split(/\s+/u)) push(raw, 'steam'); continue; }
    // 롤토체스를 고른 채 태그 없이 적으면 한국 기본 태그로 찾아 봄 (Riot 은 이름만으로 찾는 조회가 없음)
    if (isRiot(game) || s.includes('#')) {
      const full = s.includes('#') ? s : `${s}#KR1`;
      const p = splitRiotId(full);
      push(p ? `${p.name}#${p.tag}` : full, game === 'lol' ? 'lol' : 'tft');
    } else for (const raw of s.split(/[\s、/|]+/u)) push(raw.trim().replace(/^@/, ''), game === 'loa' ? 'loa' : 'maple');
  }
  return out;
}

/** 이름이 게임 형식에 맞나 (화면의 「형식 확인」 판정) */
export const validName = (game, name) => (isRiot(game) ? isRiotId(name) : game === 'steam' ? validSteam(name) : NICK.test(name));

/** 스팀 프로필 주소, 계정 번호, 친구 코드, 사용자 지정 주소 이름. 서버 src/games/steam.ts parseSteam 과 같은 규칙 */
export function validSteam(raw) {
  const m = /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(id|profiles)\/([^/?#\s]+)\/?(?:[?#].*)?$/i.exec(raw);
  const word = m ? m[2] : raw;
  return m?.[1].toLowerCase() === 'profiles' ? /^7656119\d{10}$/.test(word) : /^[A-Za-z0-9_-]{2,32}$/.test(word);
}

// ---- 보이는 이름 ----

/** 방 멤버 이름 (전체 id) 목록 -> Map(전체 id, 보이는 이름). 롤토체스는 게임 이름만, 같은 이름이 둘이면 태그까지 */
export function displayNames(game, fullIds) {
  const out = new Map();
  if (!isRiot(game)) { for (const n of fullIds) out.set(n, n); return out; }
  const base = (n) => { const i = String(n).lastIndexOf('#'); return i > 0 ? n.slice(0, i).trim() : n; };
  const count = new Map();
  for (const n of fullIds) count.set(base(n).toLowerCase(), (count.get(base(n).toLowerCase()) || 0) + 1);
  for (const n of fullIds) out.set(n, count.get(base(n).toLowerCase()) > 1 ? n : base(n));
  return out;
}

/** 그림 없는 얼굴 원의 한 글자. 메이플은 직업, 롤토체스는 이름 (cls 가 영어 티어라 「G」 하나로는 틀린 정보) */
export const initialLetter = (m) => ((current !== 'maple' ? '' : m?.cls) || m?.name || '?').slice(0, 1);

/** 멤버의 전체 id. 롤토체스는 서버가 준 riotId ('이름#태그'), 그 밖에는 이름 그대로 */
export const fullIdOf = (m) => m.fullName || m.riotId || m.name;

// ---- 외부 전적 사이트 ----
// 게임별 허용 호스트 (고정). 주소는 이 호스트의 https 만 만들고, 닉네임은 항상 encodeURIComponent
// - 메이플 = 메이플 스카우터 (환산 주스탯). 주소 형식은 제3자 글 기준이고 사이트가 자동 접근을 막아 (403) 직접 확인은 못 함
// - 롤토체스 = 롤체지지 KR 프로필 /profile/kr/<이름>-<태그> (이름#태그 를 하이픈으로 이음, 열림 확인)
export const EXTERNAL_HOSTS = { maple: 'maplescouter.com', tft: 'lolchess.gg', lol: 'www.op.gg', steam: 'steamcommunity.com', loa: 'lostark.game.onstove.com' };

/** 멤버 -> 외부 전적 주소 또는 null (닉네임이나 태그를 모르면 null). DOM 없음 */
export function externalProfile(game, m) {
  if (!m || !Object.hasOwn(EXTERNAL_HOSTS, game)) return null;
  const host = EXTERNAL_HOSTS[game];
  if (game === 'steam') return /^\d{17}$/.test(m.steamId ?? '') ? `https://${host}/profiles/${m.steamId}` : null;
  if (isRiot(game)) {
    const p = splitRiotId(m.fullName || m.riotId);
    if (p && game === 'lol') return `https://${host}/summoners/kr/${encodeURIComponent(p.name)}-${encodeURIComponent(p.tag)}`;
    return p ? `https://${host}/profile/kr/${encodeURIComponent(p.name)}-${encodeURIComponent(p.tag)}` : null;
  }
  const name = String(m.name ?? '');
  if (game === 'loa') return NICK.test(name) ? `https://${host}/Profile/Character/${encodeURIComponent(name)}` : null;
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
  if (!isRiot(current)) return name;
  const s = String(name ?? '');
  return roomNames.get(s) ?? (s.lastIndexOf('#') > 0 ? s.slice(0, s.lastIndexOf('#')).trim() : s);
}

/** 서버 문장 안의 전체 id 를 보이는 이름으로 (롤토체스만) */
export function shortenText(text) {
  if (!isRiot(current) || !roomNames.size) return text;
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
