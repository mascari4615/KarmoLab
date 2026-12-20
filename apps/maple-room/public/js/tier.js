// 롤토체스 티어 표시 한 곳 (순위 줄, 머리 카드, 상세 머리, 점수 그래프가 같이 씀)
// - 입력: 서버가 만든 영어 글자 (「Gold II 12LP」, 「Gold II」, 「Master 120LP」, 「배치 전」) 와 점수 (lv = rankScore, 400 단위 티어, 100 단위 단계)
// - 이름과 단계는 글자에서 읽음 (점수만으로는 미배치와 Iron IV 0LP 가 같은 0, 마스터 이상은 이름이 점수에 없음). 글자가 없거나 못 읽으면 점수로 계산
// - 글자에 LP 가 없는데 점수가 글자와 다른 티어나 단계를 가리키면 LP 는 비움: 틀린 LP 를 보이느니 안 보임
// - 모양: 티어 색 보석 (직접 그린 단순 도형, Riot 엠블럼 아님) + 한국어 이름 + 단계 숫자 + LP 숫자. 영어 원문 전체는 title 과 aria-label
import { esc } from './core.js';
import { TFT_TIER_COLORS, TFT_APEX_COLOR } from './games.js';

// 아이언부터 다이아 (점수 400 단위, games.js TFT_TIER_COLORS 순서) 와 마스터 이상
const LOW = [['Iron', '아이언'], ['Bronze', '브론즈'], ['Silver', '실버'], ['Gold', '골드'], ['Platinum', '플래티넘'], ['Emerald', '에메랄드'], ['Diamond', '다이아']];
const APEX = [['Master', '마스터'], ['Grandmaster', '그랜드마스터'], ['Challenger', '챌린저']];
const DIVISIONS = ['IV', 'III', 'II', 'I']; // 점수 100 단위 순서 (IV = 0). 화면 숫자는 4, 3, 2, 1
const APEX_BASE = LOW.length * 400; // 2800
const LABEL_RE = /^([A-Za-z]+)(?: (IV|III|II|I))?(?: (\d+)LP)?$/;
const UNRANKED_EN = '배치 전';

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
/** 점수 (0~2799) 가 가리키는 [티어 순서, 단계 순서] */
const stepOf = (s) => [Math.floor(s / 400), Math.floor((s % 400) / 100)];

/**
 * 글자와 점수 -> 티어 정보. 못 알아보면 null (부르는 쪽이 옛 글자로 대체)
 * { unranked, apex, key (영어 티어 이름), ko, div (1~4 또는 null), lp (수 또는 null), color, en (영어 원문 전체) }
 */
export function tftTier(label, score) {
  const text = typeof label === 'string' ? label.trim() : '';
  const s = finite(score) ? score : null;
  const unranked = { unranked: true, apex: false, key: '', ko: '미배치', div: null, lp: null, color: 'var(--fg-3)', en: UNRANKED_EN };
  if (text === UNRANKED_EN) return unranked;

  let key = '', div = null, lp = null;
  const m = LABEL_RE.exec(text);
  if (m) {
    const hit = [...LOW, ...APEX].find(([en]) => en.toLowerCase() === m[1].toLowerCase());
    if (hit) { key = hit[0]; div = m[2] ? DIVISIONS.indexOf(m[2]) : null; lp = m[3] != null ? Number(m[3]) : null; }
  }
  if (!key) {
    // 글자가 없거나 낯선 모양: 점수로. 서버 규칙 (tft.ts isUnranked) 과 같이 0 이하는 미배치
    if (s == null || s <= 0) return unranked;
    if (s >= APEX_BASE) { key = 'Master'; lp = s - APEX_BASE; }
    else { const [ti, di] = stepOf(s); key = LOW[ti][0]; div = di; lp = s % 100; }
  } else if (lp == null && s != null) {
    // 글자에 LP 가 없을 때 (저장된 단계 글자) 만 점수에서. 점수가 가리키는 티어와 단계가 글자와 같을 때만 믿음
    const apex = APEX.some(([en]) => en === key);
    const same = apex ? s >= APEX_BASE : s >= 0 && s < APEX_BASE && LOW[stepOf(s)[0]][0] === key && stepOf(s)[1] === div;
    if (same) lp = apex ? s - APEX_BASE : s % 100;
  }
  const apex = APEX.some(([en]) => en === key);
  const ko = [...LOW, ...APEX].find(([en]) => en === key)[1];
  const idx = LOW.findIndex(([en]) => en === key);
  const color = apex ? TFT_APEX_COLOR : TFT_TIER_COLORS[idx];
  // 영어 원문: 서버 글자가 그대로 읽히면 그것, 아니면 계산한 값으로 같은 모양을 만듦
  const en = m && text ? text : `${key}${div != null ? ' ' + DIVISIONS[div] : ''}${lp != null ? ` ${lp}LP` : ''}`;
  return { unranked: false, apex, key, ko, div: apex ? null : div, lp, color, en };
}

/** 한국어 이름과 단계: 「골드 2」, 「마스터」, 「미배치」 */
export const tierName = (t) => (t.div != null ? `${t.ko} ${4 - t.div}` : t.ko);
/** 글자만 필요한 자리 (굵은 수 등): 「골드 2 12LP」 */
export const tierText = (t) => (t.lp != null ? `${tierName(t)} ${t.lp}LP` : tierName(t));

/** 그래프 세로축 눈금: 단계 경계는 「골드 2」, 사이 값은 「골드 2 50LP」, 점수 범위 밖 (음수) 은 빈 글자. 0 은 미배치가 아니라 눈금 바닥 */
export function tierTick(v) {
  const s = Math.round(v);
  if (!Number.isFinite(s) || s < 0) return '';
  if (s === 0) return `${LOW[0][1]} 4`;
  const x = tftTier('', s);
  return x.lp ? tierText(x) : tierName(x);
}

// 보석: 위 면이 밝은 마름모. 색은 부모 --tc (표시 전용, 의미는 이름이 말함)
const GEM = '<svg class="tier-gem" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2 14.6 6 8 14.8 1.4 6z" fill="currentColor"/><path d="M1.4 6h13.2L8 1.2z" fill="#fff" fill-opacity=".38"/></svg>';

/** 티어 한 칸 html. 보석, 이름 + 단계, LP (옵션 lp: false 면 LP 생략). 전체 영어 원문은 title 과 aria-label */
export function tierBadge(t, { lp = true } = {}) {
  if (!t) return '';
  return `<span class="tier${t.unranked ? ' none' : ''}" style="--tc:${t.color}" role="img" title="${esc(t.en)}" aria-label="${esc(t.en)}">${GEM}<b>${esc(tierName(t))}</b>${lp && t.lp != null ? `<small class="num">${t.lp}LP</small>` : ''}</span>`;
}
