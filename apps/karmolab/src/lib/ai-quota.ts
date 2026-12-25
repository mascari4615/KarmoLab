import { googleCreditsPanel, KEY_SOURCES, serviceKeysPanel } from './dash-service-keys';
/**
 * AI 구독 할당량 카드 (내 AI 의 현황). lab 도구 `my-ai` 와 dash AI 사용 방의 구독 탭이 같이 씀.
 *
 * lab 전역 (`Toolbox`, `Mdd`) 과 Tauri 다리를 직접 부르지 않음. dash 는 `lib/` 만 싣는 장이라서
 * (audit:site-boundary). 데스크톱 앱은 부르는 쪽이 다리 (`isDesktop`, `invoke`) 를 넘기고,
 * 없으면 브라우저 길 (노트북 laptop-ops `/ai-quota/api`). 정본: memo/changes/ai-quota-phone.md
 */
import { t } from './i18n';

/** 데스크톱 앱의 Tauri 호출. 브라우저 (dash, 폰) 에서는 없음 */
export type DesktopBridge = { invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> };
let bridge: DesktopBridge | null = null;
const isDesktop = (): boolean => !!bridge;
function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!bridge) return Promise.reject(new Error('desktop-only'));
  return bridge.invoke<T>(cmd, args);
}

/** 스타일 한 벌을 한 번만 머리에 */
function ensureCss(id: string, css: string): void {
  const sid = 'css-' + id;
  if (document.getElementById(sid)) return;
  const el = document.createElement('style');
  el.id = sid;
  el.textContent = css;
  document.head.appendChild(el);
}

type QuotaWindow = {
  key: string;
  used_percent: number | null;
  resets_at: number | null;
};

type QuotaCount = {
  key: string;
  remaining: number;
  observed_at?: number;
};

type VendorQuota = {
  live: boolean;
  observed_at: number | null;
  plan: string | null;
  windows: QuotaWindow[];
  counts: QuotaCount[];
  last_rate_limited_at: number | null;
  notes: string[];
};

/** 카드 한 장 = 벤더 하나. 목록, 순서, 색은 전부 백엔드가 정한다. */
type VendorCard = {
  id: string;
  label: string;
  accent: string;
  quota: VendorQuota | null;
  error: string | null;
};

/** 라이브 카드만 의미가 있는 주기. 스냅샷은 다시 읽어도 그대로다. */
const AUTO_REFRESH_MS = 60_000;

/** 브라우저 소스. 노트북 laptop-ops 주소와 비밀번호 열쇠. */
const LAPTOP_BASE = 'https://laptop.mascari4615.com';
const KEY_AT = 'laptop.pc.key';
const savedKey = (): string => { try { return localStorage.getItem(KEY_AT) ?? ''; } catch { return ''; } };
const keepKey = (v: string): void => { try { localStorage.setItem(KEY_AT, v); } catch { /* 막힌 브라우저 */ } };
const dropKey = (): void => { try { localStorage.removeItem(KEY_AT); } catch { /* 막힌 브라우저 */ } };

/**
 * 같은 수치를 남음으로 볼지 사용으로 볼지는 사람마다 갈린다. 한쪽으로
 * 고정하면 나머지 한쪽은 매번 100에서 빼는 셈. 선택은 이 컴퓨터에 저장
 */
type MeterMode = 'left' | 'used';
const METER_MODE_KEY = 'karmolab_myai_meter_mode';

function readMeterMode(): MeterMode {
  try {
    return localStorage.getItem(METER_MODE_KEY) === 'used' ? 'used' : 'left';
  } catch {
    return 'left';
  }
}

let meterMode: MeterMode = readMeterMode();

function writeMeterMode(mode: MeterMode): void {
  meterMode = mode;
  try {
    localStorage.setItem(METER_MODE_KEY, mode);
  } catch {
    /* 저장 못 해도 이번 세션 동안은 바뀐 대로 본다. */
  }
}

const esc = (v: string): string =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const nowSecs = (): number => Math.floor(Date.now() / 1000);

/** 창 key → 사람이 읽는 라벨. 백엔드가 모르는 창을 보내면 key 를 그대로 쓴다. */
function windowLabel(key: string): string {
  switch (key) {
    case 'current':
      return '현재 사용량';
    case 'five_hour':
      return t('my-ai.win.five_hour', undefined, '5시간');
    case 'seven_day':
      return t('my-ai.win.seven_day', undefined, '7일');
    case 'seven_day_opus':
      return t('my-ai.win.seven_day_opus', undefined, '7일, Opus');
    case 'seven_day_sonnet':
      return t('my-ai.win.seven_day_sonnet', undefined, '7일, Sonnet');
    case 'antigravity_gemini_five_hour':
      return 'Gemini 모델군 5시간';
    case 'antigravity_gemini_seven_day':
      return 'Gemini 모델군 7일';
    case 'antigravity_claude_gpt_five_hour':
      return 'Claude/GPT 모델군 5시간';
    case 'antigravity_claude_gpt_seven_day':
      return 'Claude/GPT 모델군 7일';
    case 'one_day':
      return t('my-ai.win.one_day', undefined, '1일');
    case 'primary':
      return t('my-ai.win.primary', undefined, '주 한도');
    case 'secondary':
      return t('my-ai.win.secondary', undefined, '보조 한도');
    default: {
      const m = /^minutes_(\d+)$/.exec(key);
      if (m) return t('my-ai.win.minutes', { n: m[1] }, `${m[1]}분 창`);
      return key;
    }
  }
}

/** 로그인으로 풀리는 실패 코드. */
function isLoginCode(code: string): boolean {
  return code === 'token-expired' || code === 'no-credentials' || code === 'no-oauth-block' || code === 'bad-credentials';
}

/** 스냅샷으로 강등된 카드는 error 대신 `why:<code>` 노트에 막힌 이유가 온다. */
function blockedBy(card: VendorCard): string | null {
  if (card.error) return card.error;
  const why = card.quota?.notes.find((n) => n.startsWith('why:'));
  return why ? why.slice(4) : null;
}

/** 카드에 로그인 버튼이 붙는 조건. 죽은 카드든 강등된 카드든 이유가 로그인이면. */
function needsLogin(card: VendorCard): boolean {
  const code = blockedBy(card);
  return code !== null && isLoginCode(code);
}

/** 백엔드가 주는 안정 코드 → 사용자가 뭘 해야 하는지. */
function errorText(code: string): string {
  if (code === 'token-expired')
    return t('my-ai.err.token_expired', undefined, '로그인이 만료됐다. 로그인을 누르면 터미널 창이 뜬다.');
  if (code === 'no-credentials' || code === 'no-oauth-block' || code === 'bad-credentials')
    return t('my-ai.err.no_credentials', undefined, '로그인 정보를 못 찾았다.');
  if (code === 'not-installed')
    return t('my-ai.err.not_installed', undefined, '이 컴퓨터에 설치돼 있지 않다.');
  if (code === 'no-sessions' || code === 'no-snapshot')
    return t('my-ai.err.no_snapshot', undefined, '최근 사용 기록이 없어 남은 양을 알 수 없다.');
  if (code === 'no-signal' || code === 'no-log')
    return t('my-ai.err.no_signal', undefined, '로그에 할당량 신호가 없다.');
  if (code === 'antigravity-manual-check')
    return 'Antigravity CLI의 /usage에서 할당량을 확인하세요.';
  if (code === 'antigravity-cli-unavailable')
    return '수집 PC에서 Antigravity CLI 할당량을 읽지 못했습니다. agy /usage를 확인하세요.';
  if (code.startsWith('http-'))
    return t('my-ai.err.http', { code }, `조회 실패 (${code})`);
  return code;
}

/** note 코드 → 왜 게이지가 없는지 한 줄. */
function noteText(code: string): string {
  if (code === 'live-failed')
    return t('my-ai.note.live_failed', undefined, '실시간 조회가 막혀서 로컬에 남은 마지막 기록을 보인다.');
  if (code === 'no-percent-api')
    return t('my-ai.note.no_percent_api', undefined, 'x.ai 에 잔량 조회 API 가 없어 퍼센트는 못 뽑는다. 아래는 로그에 남은 사실.');
  if (code.startsWith('why:'))
    return t('my-ai.note.why', { why: errorText(code.slice(4)) }, `막힌 이유: ${errorText(code.slice(4))}`);
  // 노트북이 직접 못 재고 다른 PC 가 밀어 둔 값. 어느 기계 것인지 표기
  if (code.startsWith('from:')) return t('my-ai.note.from', { host: code.slice(5) });
  return code;
}

/** 과거 시각 → 3시간 전. 신선도 칩의 전부다. */
export function ago(epoch: number): string {
  const diff = Math.max(0, nowSecs() - epoch);
  if (diff < 90) return t('my-ai.time.just_now', undefined, '방금');
  const mins = Math.round(diff / 60);
  if (mins < 60) return t('my-ai.time.min_ago', { n: mins }, `${mins}분 전`);
  const hours = Math.round(mins / 60);
  if (hours < 24) return t('my-ai.time.hour_ago', { n: hours }, `${hours}시간 전`);
  const days = Math.round(hours / 24);
  return t('my-ai.time.day_ago', { n: days }, `${days}일 전`);
}

/** 미래 시각 → 3시간 12분 뒤. 이미 지났으면 곧 리셋. */
function until(epoch: number): string {
  const diff = epoch - nowSecs();
  if (diff <= 0) return t('my-ai.time.resetting', undefined, '리셋 대기');
  const mins = Math.floor(diff / 60);
  if (mins < 60) return t('my-ai.time.in_min', { n: mins }, `${mins}분 뒤`);
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    const rest = mins % 60;
    return rest > 0
      ? t('my-ai.time.in_hour_min', { h: hours, m: rest }, `${hours}시간 ${rest}분 뒤`)
      : t('my-ai.time.in_hour', { n: hours }, `${hours}시간 뒤`);
  }
  const days = Math.floor(hours / 24);
  return t('my-ai.time.in_day', { n: days }, `${days}일 뒤`);
}

/** 미래 시각 → 오늘 14:00. 상대 표현만 두면 몇 시인지 사람이 암산해야 한다. */
function resetClock(epoch: number): string {
  const at = new Date(epoch * 1000);
  const hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  const dayKey = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86_400_000);
  if (dayKey(at) === dayKey(today)) return t('my-ai.time.at_today', { hm }, `오늘 ${hm}`);
  if (dayKey(at) === dayKey(tomorrow)) return t('my-ai.time.at_tomorrow', { hm }, `내일 ${hm}`);
  return t(
    'my-ai.time.at_date',
    { m: at.getMonth() + 1, d: at.getDate(), hm },
    `${at.getMonth() + 1}월 ${at.getDate()}일 ${hm}`
  );
}

/** 리셋 표기 = 남은 시간 + 실제 시각. 7일 뒤만으로는 언제 풀리는지 안 잡힌다. */
function resetHtml(epoch: number, stale = false, compact = false): string {
  const date = new Date(epoch * 1000);
  if (!Number.isFinite(date.getTime())) return '';
  const full = date.toLocaleString();
  const passed = epoch <= nowSecs();
  if (compact) {
    const caption = passed && !stale ? until(epoch) : resetClock(epoch);
    const label = stale && passed ? '기록상 초기화' : '초기화';
    return `<time class="myai-reset" datetime="${date.toISOString()}" title="${esc(label + ' ' + full)}" aria-label="${esc(label + ' ' + caption)}">${esc(stale && passed ? '기록 ' + caption : caption)}</time>`;
  }
  if (stale && passed) {
    return `<time class="myai-reset" datetime="${date.toISOString()}" title="${esc(full)}">기록상 초기화 ${esc(resetClock(epoch))}</time>`;
  }
  const text = t(
    'my-ai.time.reset_at',
    { rel: until(epoch), clock: resetClock(epoch) },
    `${until(epoch)}, ${resetClock(epoch)}`
  );
  return `<time class="myai-reset" datetime="${date.toISOString()}" title="${esc(full)}">${esc(text)}</time>`;
}

/** 게이지 색. 아직 여유 / 슬슬 / 곧 벽. 수치를 색으로 한 번 더 말한다. */
function gaugeTone(percent: number): string {
  if (percent >= 85) return 'danger';
  if (percent >= 60) return 'warn';
  return 'ok';
}

function gaugeHtml(w: QuotaWindow, stale: boolean, name = windowLabel(w.key)): string {
  const label = esc(name);
  const reset = w.resets_at ? resetHtml(w.resets_at, stale) : '';
  if (w.used_percent === null || !Number.isFinite(w.used_percent)) {
    return `
      <div class="myai-gauge">
        <div class="myai-gauge-head"><span>${label}</span>${reset}</div>
        <div class="myai-gauge-unknown">${esc(t('my-ai.t10', undefined, '수치 없음'))}</div>
      </div>`;
  }
  const used = Math.round(Math.max(0, Math.min(100, w.used_percent)) * 10) / 10;
  const left = Math.round((100 - used) * 10) / 10;
  const usedText = t('my-ai.t12', { n: used }, `${used}% 사용`);
  const leftText = t('my-ai.t11', { n: left }, `${left}% 남음`);
  // 색은 언제나 얼마나 썼나 기준. 막대가 남은 쪽을 채워도 위험도의 뜻은 그대로
  const tone = gaugeTone(used);
  const headline = meterMode === 'used' ? usedText : leftText;
  const footline = meterMode === 'used' ? leftText : usedText;
  const fill = meterMode === 'used' ? used : left;
  return `
    <div class="myai-gauge myai-gauge--${tone}">
      <div class="myai-gauge-head">
        <span>${label}</span>
        <strong class="myai-left">${esc(headline)}</strong>
      </div>
      <div class="myai-bar" role="img" aria-label="${esc(usedText)}">
        <span class="myai-bar-fill myai-bar-fill--${tone}" style="width:${fill}%"></span>
      </div>
      <div class="myai-gauge-foot">
        <span>${esc(footline)}</span>${reset}
      </div>
    </div>`;
}

function countHtml(c: QuotaCount): string {
  const label =
    c.key === 'images'
      ? t('my-ai.count.images', undefined, '이미지 생성 남은 장수')
      : c.key === 'google_one_ai_credits' ? 'Google One 충전 크레딧 잔액' : c.key;
  const observed = c.observed_at ? ' (' + ago(c.observed_at) + ' 관측)' : '';
  return `
    <div class="myai-count">
      <span class="myai-count-label">${esc(label + observed)}</span>
      <strong class="myai-count-value">${esc(String(c.remaining))}</strong>
    </div>`;
}

function quotaNotesHtml(data: VendorQuota, excludeLoginNote: boolean): string[] {
  const notes: string[] = [];
  for (const note of data.notes) {
    if (note === 'claude-cli-login-required') {
      if (!excludeLoginNote) notes.push('<p class="myai-note">Claude CLI 로그인 필요. 사용량은 웹에서 가져왔습니다. CLI를 다시 연결하려면 수집 PC의 터미널에서 <code>claude auth login</code>을 실행하세요.</p>');
    } else {
      notes.push(`<p class="myai-note">${esc(noteText(note))}</p>`);
    }
  }
  if (data.last_rate_limited_at) {
    notes.push(
      `<p class="myai-wall">${esc(
        t('my-ai.t13', { when: ago(data.last_rate_limited_at) }, `마지막으로 한도에 막힌 때: ${ago(data.last_rate_limited_at)}`)
      )}</p>`
    );
  }
  return notes;
}

function cardBodyHtml(data: VendorQuota, excludeLoginNote = false): string {
  return [
    ...quotaNotesHtml(data, excludeLoginNote),
    ...data.windows.map((window) => gaugeHtml(window, !data.live)),
    ...data.counts.map(countHtml),
  ].join('') || `<p class="myai-note">${esc(t('my-ai.t14', undefined, '표시할 값이 없다.'))}</p>`;
}

function freshnessHtml(data: VendorQuota): string {
  if (data.live) {
    return `<span class="myai-chip myai-chip--live">${esc(t('my-ai.t15', undefined, '라이브'))}</span>`;
  }
  const when = data.observed_at ? ago(data.observed_at) : t('my-ai.t16', undefined, '시점 불명');
  return `<span class="myai-chip myai-chip--stale" title="${esc(
    t('my-ai.t17', undefined, '마지막으로 그 도구를 썼을 때 남아 있던 값이다. 지금 값은 이보다 적을 수 있다.')
  )}">${esc(t('my-ai.t18', { when }, `${when} 관측`))}</span>`;
}

const DASH_PROVIDER_ICONS: ReadonlyMap<string, string> = new Map([
  ['claude', 'claude-color'],
  ['codex', 'codex-color'],
  ['grok', 'grok'],
  ['gemini', 'gemini-color'],
  ['antigravity', 'antigravity-color'],
]);

function dashBrandHtml(card: VendorCard): string {
  const icon = DASH_PROVIDER_ICONS.get(card.id);
  const mark = icon ? `<img class="myai-provider-icon${card.id === 'grok' ? ' myai-provider-icon--mono' : ''}" src="/apps/karmolab/img/widgets/mydash/quota/${icon}.svg" alt="" width="18" height="18">` : '';
  return `<span class="myai-brand">${mark}<span>${esc(card.label)}</span></span>`;
}

function dashLimitHtml(window: QuotaWindow | undefined, stale: boolean, showReset: boolean, compare: boolean): string {
  const empty = '<span class="myai-quota-empty" aria-hidden="true">&ndash;</span><span class="myai-visually-hidden">수치 없음</span>';
  if (!window) return empty;
  const reset = showReset && window.resets_at ? resetHtml(window.resets_at, stale, true) : '';
  let amount = empty;
  let scale = '';
  if (window.used_percent !== null && Number.isFinite(window.used_percent)) {
    const used = Math.round(Math.max(0, Math.min(100, window.used_percent)) * 10) / 10;
    const showingUse = meterMode === 'used';
    const value = showingUse ? used : Math.round((100 - used) * 10) / 10;
    amount = `<strong class="myai-limit-number myai-limit-number--${gaugeTone(used)}">${value}<small>%</small><span class="myai-visually-hidden"> ${showingUse ? '사용' : '남음'}</span></strong>`;
    if (compare) scale = `<span class="myai-quota-scale myai-quota-scale--${gaugeTone(used)}" aria-hidden="true"><span style="width:${value}%"></span></span>`;
  }
  return `<span class="myai-reading">${amount}${scale}${reset}</span>`;
}

function dashComparisonRow(label: string, name: string, readings: QuotaWindow[], stale: boolean, status = '', model = false): string {
  const five = readings.find(({ key }) => key === 'five_hour');
  const seven = readings.find(({ key }) => key === 'seven_day');
  const shared = five?.resets_at && five.resets_at === seven?.resets_at ? five.resets_at : null;
  const time = shared ? `<span class="myai-shared-reset"><span aria-hidden="true">◷</span><span class="myai-visually-hidden">두 기간 초기화 </span>${resetHtml(shared, stale, true)}</span>` : '';
  const badge = status ? `<span class="myai-service-status">${status}</span>` : '';
  const extras = readings.filter((window) => window !== five && window !== seven).map((window) => {
    const period = window.key === 'current' ? '현재' : windowLabel(window.key);
    return `<tr class="myai-quota-extra"><td colspan="3"><span class="myai-extra-reading"><span class="myai-extra-period"><span class="myai-visually-hidden">${esc(name)} </span>${esc(period)}</span>${dashLimitHtml(window, stale, true, false)}</span></td></tr>`;
  }).join('');
  return `<tr class="myai-quota-comparison${model ? ' myai-quota-model' : ''}"><th scope="row">${label}${badge}${time}</th><td data-period="five_hour">${dashLimitHtml(five, stale, !shared, true)}</td><td data-period="seven_day">${dashLimitHtml(seven, stale, !shared, true)}</td></tr>${extras}`;
}

function dashCollectionHtml(card: VendorCard): string {
  const quota = card.quota;
  const observed = quota?.observed_at;
  const time = observed ? `<p class="myai-note">관측 ${esc(ago(observed))}</p>` : '';
  const error = card.error === 'claude-login-and-web-unavailable' ? 'Claude CLI 로그인과 웹 사용량 확인이 필요합니다.'
    : card.error === 'claude-web-unavailable' ? 'Claude 웹 사용량 조회에 실패했습니다.'
    : card.error ? errorText(card.error) : '';
  const recovery = card.id === 'claude' && card.error
    ? '<p class="myai-note"><a href="https://claude.ai/settings/usage" target="_blank" rel="noopener noreferrer">Claude 사용량</a> 로그인 확인 후 새로고침</p>' : '';
  const details = time + (error ? `<p class="myai-note">${esc(error)}</p>` : '')
    + recovery + (quota ? quotaNotesHtml(quota, Boolean(card.error)).join('') : '');
  const plan = quota?.plan ? `<span class="myai-collection-plan">${esc(quota.plan)}</span>` : '';
  return details || plan ? `<section><h4>${esc(card.label)}${plan}</h4>${details}</section>` : '';
}

function renderDashOverview(cards: VendorCard[]): string {
  if (!cards.length) return '';
  const vendorList = cards.map((card) => {
    const quota = card.quota;
    const stale = !quota?.live;
    const limits: QuotaWindow[] = [];
    const models = new Map<string, QuotaWindow[]>();
    for (const window of quota?.windows ?? []) {
      const variant = card.id === 'antigravity' ? /^antigravity_(gemini|claude_gpt)_(.+)$/.exec(window.key) : null;
      if (variant) {
        const label = variant[1] === 'gemini' ? 'Gemini' : 'Claude / GPT';
        const modelLimits = models.get(label) ?? [];
        modelLimits.push({ ...window, key: variant[2] });
        models.set(label, modelLimits);
      } else {
        limits.push(window);
      }
    }
    const counts = (quota?.counts ?? []).map(countHtml).join('');
    const hasReadings = Boolean(limits.length || models.size || counts);
    const older = quota && stale && (!quota.observed_at || nowSecs() - quota.observed_at > 900);
    const status = card.error === 'antigravity-manual-check' ? '수동 확인'
      : card.error || older ? (hasReadings ? '지난 기록' : '조회 실패') : hasReadings ? '' : '수치 없음';
    const brand = dashBrandHtml(card);
    const primary = models.size && !limits.length
      ? `<tr class="myai-quota-group"><th scope="rowgroup" colspan="3">${brand}${status ? `<span class="myai-service-status">${status}</span>` : ''}</th></tr>`
      : dashComparisonRow(brand, card.label, limits, stale, status);
    const modelRows = Array.from(models, ([name, windows]) => dashComparisonRow(
      `<span class="myai-visually-hidden">${esc(card.label)} </span>${esc(name)}`, `${card.label} ${name}`, windows, stale, '', true
    )).join('');
    const countRow = counts ? `<tr class="myai-quota-extra"><td colspan="3">${counts}</td></tr>` : '';
    return `<tbody>${primary}${modelRows}${countRow}</tbody>`;
  }).join('');
  return `<table class="myai-quota-list" aria-label="구독 한도 비교"><colgroup><col><col><col></colgroup><thead><tr><th scope="col">서비스 / 모델</th><th scope="col">5시간</th><th scope="col">7일</th></tr></thead>${vendorList}</table>`;
}

function renderCard(card: VendorCard): string {
  const manualInfo = card.id === 'antigravity' && card.error === 'antigravity-manual-check' && !card.quota;
  const chips: string[] = [];
  if (manualInfo) {
    chips.push('<span class="myai-chip">수동 확인</span>');
  } else if (card.quota) {
    if (card.quota.plan) {
      chips.push(`<span class="myai-chip myai-chip--plan">${esc(card.quota.plan)}</span>`);
    }
    chips.push(freshnessHtml(card.quota));
  }
  // 로그인 창은 이 컴퓨터의 터미널을 띄우는 것. 브라우저에서는 노트북 값이라 무의미
  const login =
    isDesktop() && card.id === 'claude' && needsLogin(card)
      ? `<button type="button" class="myai-login" data-claude-login>${esc(t('my-ai.login.button', undefined, '로그인'))}</button>`
      : '';
  const browserClaude = card.id === 'claude' && !isDesktop();
  const webFailed = card.error === 'claude-login-and-web-unavailable' || card.error === 'claude-web-unavailable';
  const cliLoginNeeded = card.error === 'claude-login-and-web-unavailable' || (card.error !== null && isLoginCode(card.error));
  let issue = '';
  let recovery = '';
  if (manualInfo) {
    issue =
      '<p class="myai-note">Antigravity CLI의 <code>/usage</code>에서 할당량을 확인하세요.</p>';
  } else if (browserClaude && (cliLoginNeeded || webFailed)) {
    const title = [cliLoginNeeded ? 'Claude CLI 로그인 필요.' : '', webFailed ? '웹 사용량을 가져오지 못했습니다.' : ''].filter(Boolean).join(' ');
    issue = `<p class="myai-error">${title}${card.quota ? ' 마지막 기록을 표시합니다.' : ''}</p>`;
    if (cliLoginNeeded) recovery += '<p class="myai-note">CLI를 연결하려면 수집 PC의 터미널에서 <code>claude auth login</code>을 실행하세요.</p>';
    if (webFailed) {
      const retry = 'Dash 구독 탭에서 강제 새로고침하세요.';
      recovery += `<p class="myai-note">수집 PC의 Edge에서 <a href="https://claude.ai/settings/usage" target="_blank" rel="noopener noreferrer">Claude 사용량</a>을 열어 로그인 상태를 확인한 뒤 ${retry}</p>`;
    }
  } else if (card.error) {
    issue = `<p class="myai-error">${esc(errorText(card.error))}</p>`;
  }
  const body = (issue + recovery + (card.quota ? cardBodyHtml(card.quota, Boolean(card.error)) : '') + login)
    || `<p class="myai-note">${esc(t('my-ai.t19', undefined, '읽는 중...'))}</p>`;

  const showErrorStyle = Boolean(card.error) && !manualInfo;
  return `
    <section class="myai-card${showErrorStyle ? ' myai-card--error' : ''}" style="--myai-accent:${esc(card.accent)}">
      <header class="myai-card-head">
        <h3 class="myai-vendor">${esc(card.label)}</h3>
        <div class="myai-chips">${chips.join('')}</div>
      </header>
      <div class="myai-card-body${card.quota && !card.quota.live ? ' myai-card-body--stale' : ''}">${body}</div>
    </section>`;
}

/**
 * `dashToken` 을 주면 노트북 `/dash/ai-quota` 를 GitHub 로그인으로 부름 (Dash). 비밀번호 줄 없음.
 * `/ai-quota/api` 는 비밀번호와 lab 출처 전용이라 Dash 에서 막힘 (2026-09-25 "Failed to fetch")
 */
export function buildQuota(
  container: HTMLElement,
  onDispose: (fn: () => void) => void,
  desktopBridge?: DesktopBridge,
  dashToken?: () => Promise<string | null>
): void {
  bridge = desktopBridge || null;
  ensureCss(
    'my-ai',
    `
    .myai-wrap { display: flex; flex-direction: column; gap: 14px; }
    .myai-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .myai-lede { margin: 0; color: var(--text-secondary); font-size: var(--font-size-sm); flex: 1 1 240px; }
    .myai-actions { display: flex; align-items: center; gap: 8px; }
    /* 남음 ⟷ 사용 = 같은 수치의 다른 표현. 새로고침 옆에 붙여 보기 묶음으로 읽히게. */
    .myai-modes { display: inline-flex; border: 1px solid var(--border); border-radius: var(--radius-pill); overflow: hidden; }
    .myai-mode { appearance: none; background: transparent; border: 0; color: var(--text-secondary); font-size: var(--font-size-2xs); padding: 4px 11px; min-height: 24px; cursor: pointer; }
    .myai-mode + .myai-mode { border-left: 1px solid var(--border); }
    .myai-login { appearance: none; margin-top: 6px; border: 1px solid var(--myai-accent); border-radius: var(--radius-pill); background: transparent; color: var(--myai-accent); font-size: var(--font-size-xs); padding: 5px 14px; cursor: pointer; }
    .myai-login:disabled { opacity: .5; cursor: default; }
    .myai-mode--on { background: var(--accent); color: var(--accent-fg); font-weight: 600; }
    .myai-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; align-items: start; }
    .myai-card { border: 1px solid var(--border); border-left: 4px solid var(--myai-accent); border-radius: var(--radius-md); background: var(--bg-secondary); padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
    .myai-card--error { border-left-color: var(--text-tertiary); }
    .myai-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .myai-vendor { margin: 0; font-size: var(--font-size-md); font-weight: 700; letter-spacing: 0.01em; }
    .myai-chips { display: flex; gap: 6px; flex-wrap: wrap; }
    .myai-chip { font-size: var(--font-size-2xs); padding: 2px 7px; border-radius: var(--radius-pill); border: 1px solid var(--border); color: var(--text-secondary); white-space: nowrap; }
    .myai-chip--live { border-color: var(--success); color: var(--success); }
    .myai-chip--stale { border-style: dashed; cursor: help; }
    .myai-chip--plan { text-transform: uppercase; letter-spacing: 0.04em; }
    .myai-card-body { display: flex; flex-direction: column; gap: 12px; }
    /* 스냅샷은 라이브보다 흐리게. 먼저 눈에 띄는 쪽이 라이브 */
    .myai-card-body--stale { opacity: 0.82; }
    .myai-gauge { display: flex; flex-direction: column; gap: 5px; }
    .myai-gauge-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: var(--font-size-sm); }
    .myai-left { font-variant-numeric: tabular-nums; }
    .myai-bar { position: relative; height: 8px; border-radius: var(--radius-pill); background: var(--bg-tertiary); overflow: hidden; }
    .myai-bar-fill { position: absolute; inset: 0 auto 0 0; border-radius: var(--radius-pill); transition: width 0.3s ease; }
    .myai-bar-fill--ok { background: var(--success); }
    .myai-bar-fill--warn { background: var(--warning); }
    .myai-bar-fill--danger { background: var(--error); }
    .myai-gauge-foot { display: flex; justify-content: space-between; gap: 8px; font-size: var(--font-size-2xs); color: var(--text-tertiary); font-variant-numeric: tabular-nums; }
    .myai-gauge-unknown { font-size: var(--font-size-2xs); color: var(--text-tertiary); }
    .myai-reset { font-size: var(--font-size-2xs); color: var(--text-tertiary); white-space: nowrap; }
    .myai-count { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: var(--font-size-sm); }
    .myai-count-value { font-size: var(--font-size-lg); font-variant-numeric: tabular-nums; }
    .myai-note, .myai-wall, .myai-error { margin: 0; font-size: var(--font-size-2xs); color: var(--text-tertiary); line-height: 1.5; }
    .myai-error { color: var(--error); }
    .myai-updated { font-size: var(--font-size-2xs); color: var(--text-tertiary); }
    .myai-keyrow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .myai-keyrow[hidden] { display: none; }
    .myai-key { flex: 1 1 160px; min-height: 44px; padding: 0 12px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg-secondary); color: var(--text-primary); font: inherit; }
    .myai-wrap--dash { container: quota / inline-size; gap: 8px; }
    .myai-wrap--dash .myai-top { min-height: 44px; }
    .myai-wrap--dash .myai-actions { margin-inline-start: auto; }
    .myai-wrap--dash .myai-updated { flex: 1 1 100px; color: var(--text-secondary); font-size: var(--font-size-xs); }
    .myai-wrap--dash .myai-updated:empty::before { content: "◷ 초기화 시각"; }
    .myai-wrap--dash .myai-mode { min-height: 44px; padding-inline: 12px; font-size: var(--font-size-xs); }
    .myai-wrap--dash .myai-refresh { min-width: 44px; min-height: 44px; font-size: var(--font-size-lg); }
    .myai-wrap--dash .myai-mode--on { color: var(--text-primary); background: var(--accent-subtle); box-shadow: inset 0 -2px var(--accent); }
    .myai-wrap--dash :is(.myai-mode, .myai-refresh, summary):focus-visible { outline: 2px solid var(--accent-ink, var(--accent)); outline-offset: -2px; }
    .myai-wrap--dash .myai-cards { display: block; }
    .myai-quota-list { width: 100%; table-layout: fixed; border-collapse: collapse; border-top: 2px solid var(--accent); background: var(--bg-secondary); font-family: "Malgun Gothic", "Apple SD Gothic Neo", system-ui, sans-serif; }
    .myai-quota-list col:first-child { width: 36%; }
    .myai-quota-list th, .myai-quota-list td { padding: 7px 12px; text-align: start; vertical-align: top; }
    .myai-quota-list thead { background: var(--bg-tertiary); color: var(--text-secondary); font-size: var(--font-size-xs); }
    .myai-quota-list tbody { border-top: 1px solid var(--border); }
    .myai-quota-list :is(th, td):not(:first-child) { border-inline-start: 1px solid var(--border); }
    .myai-quota-list tbody th { color: var(--text-primary); font-size: var(--font-size-sm); line-height: 1.3; overflow-wrap: anywhere; }
    .myai-quota-list .myai-quota-model th { padding-inline-start: 37px; font-size: var(--font-size-xs); }
    .myai-quota-model + .myai-quota-model, .myai-quota-extra { border-top: 1px solid var(--border); }
    .myai-quota-list .myai-quota-group th { padding-block-end: 3px; }
    .myai-extra-reading, .myai-quota-extra .myai-reading { display: flex; align-items: baseline; gap: 4px 8px; flex-wrap: wrap; }
    .myai-extra-reading { padding-inline-start: 25px; }
    .myai-extra-period { font-size: var(--font-size-xs); color: var(--text-secondary); }
    .myai-quota-extra .myai-limit-number { font-size: var(--font-size-sm); }
    .myai-brand { display: inline-flex; align-items: center; gap: 7px; max-width: 100%; }
    .myai-provider-icon { flex: none; object-fit: contain; }
    html[data-theme="dark"] .myai-provider-icon--mono { filter: invert(1); }
    .myai-reading { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
    .myai-quota-extra .myai-reading { flex-direction: row; }
    .myai-quota-empty { display: inline-block; color: var(--text-secondary); line-height: 26px; }
    .myai-quota-scale { display: block; width: min(100%, 10rem); height: 3px; background: var(--bg-tertiary); }
    .myai-quota-scale > span { display: block; height: 100%; background: var(--accent-ink, var(--accent)); }
    .myai-quota-scale--danger > span { background: var(--error); }
    .myai-limit-number { color: var(--text-primary); font-size: var(--font-size-display-sm); line-height: 1.1; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .myai-limit-number small { font-size: var(--font-size-xs); margin-inline-start: 1px; }
    .myai-limit-number--danger { color: color-mix(in srgb, var(--error) 70%, var(--text-primary)); }
    .myai-service-status { display: block; margin-block-start: 3px; color: var(--text-secondary); font-size: var(--font-size-xs); font-weight: 400; }
    .myai-visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .myai-quota-list .myai-reset, .myai-shared-reset { color: var(--text-secondary); font-size: var(--font-size-xs); line-height: 1.25; font-weight: 400; white-space: normal; }
    .myai-shared-reset { display: flex; align-items: baseline; gap: 4px; margin-block-start: 3px; }
    .myai-collection { position: relative; }
    .myai-collection summary { min-width: 44px; min-height: 44px; display: grid; place-items: center; list-style: none; cursor: pointer; color: var(--text-secondary); font-size: var(--font-size-lg); }
    .myai-collection summary:hover, .myai-collection[open] summary { color: var(--text-primary); background: var(--bg-hover); }
    .myai-collection summary::-webkit-details-marker { display: none; }
    .myai-collection > div {
      position: absolute; z-index: 3; inset-inline-end: 0; width: min(540px, 95cqw); max-height: min(60vh, 400px);
      box-sizing: border-box; overflow: auto; padding: 12px; display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr)); gap: 12px;
      border: 1px solid var(--border); background: var(--dash-page, var(--bg-secondary)); box-shadow: var(--dash-shadow);
    }
    .myai-collection h4 { margin: 0 0 4px; color: var(--text-primary); }
    .myai-collection-plan { margin-inline-start: 6px; color: var(--text-secondary); text-transform: uppercase; font-weight: normal; }
    .myai-collection :is(.myai-note, .myai-wall) { color: var(--text-secondary); }
    @container quota (max-width: 560px) {
      .myai-quota-list col:first-child { width: 39%; }
      .myai-quota-list th, .myai-quota-list td { padding-inline: 7px; }
      .myai-quota-list .myai-quota-model th { padding-inline-start: 18px; }
      .myai-extra-reading { padding-inline-start: 11px; }
      .myai-brand { gap: 5px; }
    }
    @media (prefers-reduced-motion: reduce) { .myai-bar-fill { transition: none; } }
    `
  );

  const wrap = document.createElement('div');
  wrap.className = dashToken ? 'myai-wrap myai-wrap--dash' : 'myai-wrap';

  const top = document.createElement('div');
  top.className = 'myai-top';
  const lede = document.createElement('p');
  lede.className = 'myai-lede';
  lede.textContent = t('my-ai.t01', undefined, '구독별 남은 양. 실시간으로 물어보고, 막히면 마지막으로 그 도구를 썼을 때의 값을 보인다.');

  const actions = document.createElement('div');
  actions.className = 'myai-actions';

  // 보기 전환은 같은 수치의 다른 표현. 새로고침 없이 다시 그리기만
  const modeGroup = document.createElement('div');
  modeGroup.className = 'myai-modes';
  modeGroup.setAttribute('role', 'group');
  modeGroup.setAttribute('aria-label', t('my-ai.mode.group', undefined, '게이지 보기'));
  const modeButtons: Array<{ mode: MeterMode; el: HTMLButtonElement }> = (
    [
      { mode: 'left' as MeterMode, label: t('my-ai.mode.left', undefined, '남음') },
      { mode: 'used' as MeterMode, label: t('my-ai.mode.used', undefined, '사용') }
    ]
  ).map(({ mode, label }) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'myai-mode';
    el.textContent = label;
    modeGroup.appendChild(el);
    return { mode, el };
  });

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'btn btn-secondary btn-sm myai-refresh';
  refreshBtn.textContent = dashToken ? '↻' : t('my-ai.t02', undefined, '새로고침');
  refreshBtn.setAttribute('aria-label', '구독 사용량 새로고침');
  refreshBtn.title = '구독 사용량 새로고침';
  actions.append(modeGroup, refreshBtn);
  const collection = dashToken ? document.createElement('details') : null;
  const collectionContent = collection ? document.createElement('div') : null;
  if (collection && collectionContent) {
    collection.className = 'myai-collection';
    collection.hidden = true;
    const summary = document.createElement('summary');
    summary.textContent = '⋯';
    summary.setAttribute('aria-label', '수집 정보');
    summary.title = '수집 정보';
    collection.append(summary, collectionContent);
    actions.appendChild(collection);
  }

  const cards = document.createElement('div');
  cards.className = 'myai-cards';

  const updated = document.createElement('div');
  updated.className = 'myai-updated';
  updated.setAttribute('role', 'status');
  if (dashToken) {
    updated.textContent = '구독 사용량 조회 중';
    top.append(updated, actions);
    wrap.append(top, cards);
  } else {
    top.append(lede, actions);
    wrap.append(top, cards, updated);
  }

  if (dashToken) wrap.append(googleCreditsPanel(), ...KEY_SOURCES.map((s) => serviceKeysPanel(dashToken, onDispose, s)));
  container.appendChild(wrap);

  let cards_data: VendorCard[] = [];
  let fatal = '';

  /* ── 브라우저 소스. 노트북에 비밀번호로 묻는다 ──
     열쇠는 이 브라우저에만 보관 (my-ai 와 같은 저장 자리). 없으면 카드
     대신 입력 줄, 401 이면 열쇠 폐기 후 다시 질문 */
  const keyRow = document.createElement('div');
  keyRow.className = 'myai-keyrow';
  keyRow.hidden = true;
  const keyInput = document.createElement('input');
  keyInput.type = 'password';
  keyInput.className = 'myai-key';
  keyInput.autocomplete = 'current-password';
  keyInput.placeholder = t('my-ai.key.placeholder');
  const keyBtn = document.createElement('button');
  keyBtn.type = 'button';
  keyBtn.className = 'btn btn-primary btn-sm';
  keyBtn.textContent = t('my-ai.key.show');
  const forgetBtn = document.createElement('button');
  forgetBtn.type = 'button';
  forgetBtn.className = 'btn btn-secondary btn-sm';
  forgetBtn.textContent = t('my-ai.key.forget');
  const keyWhy = document.createElement('span');
  keyWhy.className = 'myai-note';
  keyRow.append(keyInput, keyBtn, forgetBtn, keyWhy);
  if (!dashToken) wrap.insertBefore(keyRow, cards);

  function askKey(why: string): void {
    keyRow.hidden = false;
    keyWhy.textContent = why;
    // `.btn` 의 display 가 hidden 속성을 이기므로 style 로 숨김 (실측 2026-09-16)
    forgetBtn.style.display = savedKey() === '' ? 'none' : '';
  }

  async function loadFromLaptop(): Promise<VendorCard[]> {
    const key = savedKey() || keyInput.value.trim();
    if (!key) {
      askKey(t('my-ai.key.need'));
      return [];
    }
    const res = await fetch(`${LAPTOP_BASE}/ai-quota/api?k=${encodeURIComponent(key)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 401) {
      dropKey();
      askKey(t('my-ai.key.wrong'));
      return [];
    }
    if (!res.ok) throw new Error(`http-${res.status}`);
    const body = (await res.json()) as { ok?: boolean; cards?: VendorCard[] };
    if (body.ok !== true || !Array.isArray(body.cards)) throw new Error('bad-response');
    keepKey(key);
    keyRow.hidden = true;
    return body.cards;
  }

  type RefreshResult = { updated: string[]; missed: string[] };
  async function loadFromDash(token: () => Promise<string | null>): Promise<VendorCard[]> {
    const tok = await token();
    if (!tok) throw new Error('login');
    const res = await fetch(`${LAPTOP_BASE}/dash/ai-quota`, {
      cache: 'no-store',
      headers: { authorization: 'Bearer ' + tok },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`http-${res.status}`);
    const body = (await res.json()) as { ok?: boolean; cards?: VendorCard[] };
    if (body.ok !== true || !Array.isArray(body.cards)) throw new Error('bad-response');
    return body.cards;
  }

  const refreshAbort = new AbortController();
  async function requestFreshCards(token: () => Promise<string | null>): Promise<RefreshResult | null> {
    const tok = await token();
    if (!tok) throw new Error('login');
    const request = async (suffix: string, method = 'GET') => {
      const res = await fetch(`${LAPTOP_BASE}/dash/ai-quota/refresh${suffix}`, {
        method, headers: { authorization: 'Bearer ' + tok }, cache: 'no-store',
        signal: AbortSignal.any([refreshAbort.signal, AbortSignal.timeout(10_000)]),
      });
      if (!res.ok) throw new Error(`http-${res.status}`);
      return res.json();
    };
    const { id } = await request('', 'POST');
    if (typeof id !== 'string') throw new Error('bad-response');
    const deadline = Date.now() + 200_000;
    while (!refreshAbort.signal.aborted && Date.now() < deadline) {
      const status = await request('/' + encodeURIComponent(id));
      if (status.state === 'finished') return status.result ?? null;
      if (status.state !== 'pending') throw new Error('bad-response');
      await new Promise((resolve) => window.setTimeout(resolve, 3000));
    }
    return null;
  }

  const load = (): Promise<VendorCard[]> =>
    isDesktop() ? invoke<VendorCard[]>('ai_quota_all') : dashToken ? loadFromDash(dashToken) : loadFromLaptop();

  keyBtn.addEventListener('click', () => {
    if (keyInput.value.trim() !== '') refresh();
  });
  keyInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') keyBtn.click();
  });
  forgetBtn.addEventListener('click', () => {
    dropKey();
    keyInput.value = '';
    cards_data = [];
    paint();
    askKey(t('my-ai.key.need'));
  });

  function syncModeButtons(): void {
    for (const { mode, el } of modeButtons) {
      const on = mode === meterMode;
      el.classList.toggle('myai-mode--on', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function paint(): void {
    syncModeButtons();
    if (fatal) {
      cards.innerHTML = `<p class="myai-error">${esc(errorText(fatal))}</p>`;
      if (collection) collection.hidden = true;
      return;
    }
    if (dashToken) {
      cards.innerHTML = renderDashOverview(cards_data);
      if (collection && collectionContent) {
        const notes = cards_data.map(dashCollectionHtml).join('');
        if (notes !== collectionContent.innerHTML) collectionContent.innerHTML = notes;
        collection.hidden = !notes;
      }
    } else {
      cards.innerHTML = cards_data.map(renderCard).join('');
    }
    cards.querySelector<HTMLButtonElement>('[data-claude-login]')?.addEventListener('click', startLogin);
  }

  /**
   * 로그인은 브라우저 OAuth, 사람이 끝냄. 창을 띄운 뒤 몇 초 간격 재조회,
   * 카드가 살아나면 정지. 3분 넘으면 60초 자동 갱신에 위임.
   */
  const LOGIN_POLL_MS = 5_000;
  const LOGIN_POLL_MAX = 36;
  let loginPoll = 0;
  let loginPollLeft = 0;

  function stopLoginPoll(): void {
    if (!loginPoll) return;
    window.clearInterval(loginPoll);
    loginPoll = 0;
  }

  function claudeStillLocked(): boolean {
    const claude = cards_data.find((c) => c.id === 'claude');
    return !!claude && needsLogin(claude);
  }

  function startLogin(ev: Event): void {
    const btn = ev.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    void invoke<void>('ai_quota_claude_login')
      .then(() => {
        updated.textContent = t('my-ai.login.opened', undefined, '터미널 창에서 로그인을 마치면 여기가 다시 읽는다.');
        stopLoginPoll();
        loginPollLeft = LOGIN_POLL_MAX;
        loginPoll = window.setInterval(() => {
          loginPollLeft -= 1;
          if (!claudeStillLocked() || loginPollLeft <= 0) {
            stopLoginPoll();
            return;
          }
          refresh();
        }, LOGIN_POLL_MS);
      })
      .catch((e: unknown) => {
        btn.disabled = false;
        const why = e instanceof Error ? e.message : String(e);
        updated.textContent = t('my-ai.login.failed', { why }, `로그인 창을 못 띄웠다 (${why})`);
      });
  }

  for (const { mode, el } of modeButtons) {
    el.addEventListener('click', () => {
      if (meterMode === mode) return;
      writeMeterMode(mode);
      paint();
    });
  }

  let inFlight = false;

  async function refresh(force = false): Promise<void> {
    if (inFlight) return;
    inFlight = true;
    refreshBtn.disabled = true;
    if (force) updated.textContent = '구독 사용량 다시 확인 중';
    try {
      if (force && dashToken) {
        const result = await requestFreshCards(dashToken);
        if (refreshAbort.signal.aborted) return;
        cards_data = await loadFromDash(dashToken);
        const names = cards_data
          .filter((card) => result?.missed.includes(card.id) && !card.quota?.live)
          .map((card) => card.label);
        updated.textContent = !result ? '데스크톱 응답 없음. 마지막 기록을 표시합니다.'
          : names.length ? `새 기록을 받지 못함: ${names.join(', ')}` : '구독 사용량 갱신됨';
      } else {
        cards_data = await load();
        updated.textContent = cards_data.length && !dashToken ? t('my-ai.t04', undefined, '방금 읽음') : '';
      }
      fatal = '';
    } catch (e: unknown) {
      if (force) updated.textContent = '강제 새로고침 실패. 마지막 기록을 표시합니다.';
      else fatal = e instanceof Error ? e.message : String(e);
    } finally {
      inFlight = false;
      refreshBtn.disabled = false;
      paint();
    }
  }

  refreshBtn.addEventListener('click', () => { void refresh(Boolean(dashToken)); });
  paint();
  refresh();

  // 자동 갱신은 **보이는 동안만** 돈다. 숨은 탭에서 60초마다 깨우면 배터리만
  // 태운다(audit:hidden-tab). 돌아오면 곧바로 한 번 읽고 다시 건다: 숨어 있던
  // 사이에 5시간 창이 리셋됐을 수 있어 낡은 숫자를 그대로 두지 않음
  let timer = 0;
  function startTimer(): void {
    if (timer) return;
    timer = window.setInterval(refresh, AUTO_REFRESH_MS);
  }
  function stopTimer(): void {
    if (!timer) return;
    window.clearInterval(timer);
    timer = 0;
  }
  function onVisibility(): void {
    if (document.hidden) {
      stopTimer();
      return;
    }
    refresh();
    startTimer();
  }
  document.addEventListener('visibilitychange', onVisibility);
  if (!document.hidden) startTimer();

  // 핫리로드로 위젯을 갈아 끼울 때 타이머, 리스너 쌓임 방지
  // (blog CLAUDE.md § KarmoLab 화면 작업).
  onDispose(() => {
    refreshAbort.abort();
    stopTimer();
    stopLoginPoll();
    document.removeEventListener('visibilitychange', onVisibility);
  });
}

