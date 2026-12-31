/**
 * 시각 계산. 브라우저와 시험 (node --test) 이 같이 쓴다. DOM 을 건드리지 않음
 *
 * 장면 (scene) 의 뜻
 *   hit   영상 안에서 그 순간이 터지는 자리 (초)
 *   from  영상을 어디서부터 틀지 (초, 기본 0). 긴 영상의 앞부분을 건너뛸 때
 * 자정 (target) 에 hit 이 오도록, 출발 시각은 target - (hit - from)
 */

/** 축하 구간: 자정 뒤 이만큼은 다음 해로 넘기지 않고 지난 자정을 가리킨다 */
export const CELEBRATE_MS = 60 * 60 * 1000;

/** 지금 기준으로 맞출 새해 자정 (기기 시간대). 1월 1일 0시부터 한 시간은 방금 지난 자정 */
export function targetFor(nowMs, celebrateMs = CELEBRATE_MS) {
  const y = new Date(nowMs).getFullYear();
  const thisJan1 = new Date(y, 0, 1).getTime();
  if (nowMs >= thisJan1 && nowMs - thisJan1 < celebrateMs) return { year: y, at: thisJan1 };
  return { year: y + 1, at: new Date(y + 1, 0, 1).getTime() };
}

/** 장면 하나의 그 순간에서 다음 장면의 그 순간까지. 자정이 이 박자 위에 있음 */
export const BEAT_MS = 30000;
/** 순간이 지난 뒤 이만큼 여운을 보이고 다음 장면으로. 앞이 더 짧은 장면은 그만큼 늦게 들어오고 앞 장면이 그때까지 이어짐 */
export const BEAT_AFTER_MS = 15400;

/** 자정 이만큼 전부터 장면이 쉬지 않고 이어짐. 그 전에는 숫자만 */
export const SHOW_MS = 30 * 60 * 1000;
/** 자정 장면을 끝까지 두는 시간 */
export const FINALE_MS = 10 * 60 * 1000;
/** 앞 장면의 그 순간이 지나고 적어도 이만큼 뒤에 자정 장면이 시작 */
const BREATH_MS = 3000;

/** 보는 사람의 시간대에서 가장 가까운 새해 자정 (ms). 같은 시간대면 누구나 같은 장면을 봄 */
export function nearestNewYear(nowMs) {
  const year = new Date(nowMs).getFullYear();
  const [a, b] = [year, year + 1].map((y) => new Date(y, 0, 1).getTime());
  return nowMs - a < b - nowMs ? a : b;
}

/**
 * 이어서 트는 시간이면 그 차례의 번호, 아니면 null
 * 자정 장면은 영상 처음부터 나옴 (lead 는 처음부터 그 순간까지의 초). 그 앞 장면은 자정 장면이 시작할 때까지 이어짐
 * leadOf 는 그 차례 장면의 lead. 짧으면 영상이 시작할 때까지 앞 장면에 머묾
 */
export function showSlot(nowMs, lead = (BEAT_MS - BEAT_AFTER_MS) / 1000, leadOf = () => Infinity) {
  const last = nearestNewYear(nowMs) / BEAT_MS;
  const midnight = slotMoment(last);
  if (nowMs >= midnight + FINALE_MS) return null;
  const finale = midnight - lead * 1000;
  if (nowMs >= finale) return last;
  const due = slotAt(nowMs);
  const slot = nowMs < slotMoment(due) - leadOf(due) * 1000 ? due - 1 : due;
  if (slot < last - SHOW_MS / BEAT_MS) return null;
  return Math.min(slot, last - 1, Math.floor((finale - BREATH_MS) / BEAT_MS));
}

/** 숫자 자리에 보일 글. left 남은 시간, clock 지금 시각. 마지막 1분은 무엇을 골랐든 초를 셈. done 은 그 순간부터 보일 글 */
export function faceText(mode, nowMs, { done, at }) {
  const left = at - nowMs;
  if (left <= 0 && (mode !== 'clock' || left > -60000)) return done;
  if (left > 60000 || left <= 0) {
    const d = new Date(nowMs);
    if (mode === 'clock') return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  }
  return countText(left);
}

/** UTC 와 몇 시간 차이인지. offsetMin 은 Date 의 getTimezoneOffset (서울이면 -540) */
export function utcText(offsetMin) {
  const min = Math.abs(offsetMin);
  const rest = min % 60 ? `:${String(min % 60).padStart(2, '0')}` : '';
  return `UTC${offsetMin > 0 ? '-' : '+'}${Math.floor(min / 60)}${rest}`;
}

/** 지금 보일 차례의 번호. 1970년부터 센 30초 박자라 모두에게 같음 */
export const slotAt = (nowMs) => Math.ceil((nowMs - BEAT_AFTER_MS) / BEAT_MS);
/** 그 차례의 순간이 오는 시각 (ms) */
export const slotMoment = (slot) => slot * BEAT_MS;

/**
 * 그 차례에 나올 장면의 자리. 보는 사람의 새해 자정을 기준으로 셈
 * 자정이 목록 첫 장면이고 그 장면은 자정에만 나옴. 나머지가 돌아가며, 자정에 가까울수록 목록 앞쪽. 못 트는 장면 (skip) 은 목록 반대편에서 대신
 */
export function sceneIndex(slot, count, skip = () => false) {
  const away = Math.abs(slot - nearestNewYear(slotMoment(slot)) / BEAT_MS);
  return standIn(away && count > 1 ? 1 + ((away - 1) % (count - 1)) : 0, count, skip);
}

/** 못 트는 장면이면 목록 반대편에서 대신할 것. 자정 장면 (0) 은 대신 나오지 않음 */
export function standIn(first, count, skip) {
  if (!skip(first)) return first;
  for (let i = 0; i < count; i += 1) {
    const other = (first + Math.floor(count / 2) + i) % count;
    if (other !== 0 && !skip(other)) return other;
  }
  return first;
}

export function leadSeconds(scene) {
  return scene.hit - (scene.from || 0);
}

/** 이 장면의 재생을 시작할 시각 (ms) */
export function departAt(targetMs, scene, nudge = 0) {
  return targetMs - (leadSeconds(scene) + nudge) * 1000;
}

/** 지금 영상이 있어야 할 자리 (초). from 보다 작으면 아직 출발 전 */
export function expectedPos(targetMs, nowMs, scene, nudge = 0) {
  return scene.hit + nudge - (targetMs - nowMs) / 1000;
}

/** 남은 시간을 일, 시, 분, 초, 10분의 1초로. 음수는 0 */
export function parts(ms) {
  const t = Math.max(0, ms);
  const s = Math.floor(t / 1000);
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor(s / 3600) % 24,
    minutes: Math.floor(s / 60) % 60,
    seconds: s % 60,
    tenths: Math.floor((t % 1000) / 100),
    totalSeconds: s,
  };
}

export const pad2 = (n) => String(n).padStart(2, '0');

/** 시각을 HH:MM:SS 로 (기기 시간대) */
export function clockText(ms) {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** 길이 (초) 를 M:SS 로 */
export function spanText(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

/** 왕복 한 번에서 기기 시계와 서버 시계의 차 (서버 - 기기, ms) */
export function clockOffset(sentMs, serverMs, receivedMs) {
  return serverMs - (sentMs + receivedMs) / 2;
}

/** 여러 표본 중 왕복이 가장 짧았던 것의 차를 고른다. 표본이 없으면 null */
export function bestOffset(samples) {
  let best = null;
  for (const s of samples) {
    const trip = s.received - s.sent;
    if (trip < 0) continue;
    if (!best || trip < best.trip) best = { trip, offset: clockOffset(s.sent, s.server, s.received) };
  }
  return best;
}

/** 장면 목록을 출발이 이른 순서로 (긴 것부터) */
export function byDeparture(scenes) {
  return [...scenes].sort((a, b) => leadSeconds(b) - leadSeconds(a));
}

/** 남은 시간. 시:분:초 한 가지 꼴이고 (하루가 넘어도 시간으로) 앞자리가 비면 짧아짐. 0 은 자정에만 오도록 올림 */
export function countText(ms) {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h}:${pad2(m)}:${pad2(s)}`;
  return m ? `${m}:${pad2(s)}` : String(s);
}
