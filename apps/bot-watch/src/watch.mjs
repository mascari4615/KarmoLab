/**
 * 봇 감시 규칙. 응답 판정, 알릴 때, 알림 글. 네트워크와 저장은 worker.mjs
 */
const MIN = 60_000;
export const WINDOW = 15 * MIN; // 되돌아보는 길이
/* 그 안에 이만큼 실패하면 알림. 이어서 멎어 있으면 처음 실패하고 6분 뒤, 켜졌다 꺼지기를 되풀이해도 잡힘
   배포도 봇을 잠깐 멈춤. 2026-10-14~12-24 배포 55번 가운데 가장 긴 정지가 5.7분 (실패 6번) 이라 그보다 하나 많게 */
export const FAILS = 7;
export const CALM = 5 * MIN; // 실패 없이 이만큼 지나면 회복
export const REMIND = 12 * 60 * MIN; // 계속 멎어 있을 때 다시 알리는 간격
export const STALE = 5 * MIN; // 확인 기록이 이만큼 없으면 감시가 멎은 것

/** 상태 확인 응답 판정. 봇은 디스코드와 끊기면 503 과 ok:false 를 냄 (karmolab-bot src/bot/webhook.ts) */
export function judge(status, text) {
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // 봇 대신 Cloudflare 오류 화면이 온 것. 아래에서 상태 코드로 판정
  }
  if (status === 200 && body?.ok === true) return { ok: true, why: null };
  // 502 는 노트북까지는 닿은 것. 봇이 켜진 채로도 나옴 (2026-12-25)
  const what = body?.ok === false ? '디스코드 연결 끊김' : status === 502 ? '봇이 답하지 않음' : status === 530 ? '노트북 또는 터널 꺼짐' : '예상 밖 응답';
  return { ok: false, why: `${what} (HTTP ${status})` };
}

const EMPTY = {
  checkedAt: null,
  ok: null,
  why: null,
  fails: [], // 되돌아보는 동안 실패한 시각들
  failedAt: null, // 마지막으로 실패한 시각
  downSince: null, // 지금 장애가 시작된 시각. null 이면 장애 아님
  toldAt: null, // 그 장애를 마지막으로 알린 시각. null 이면 아직 못 알림
  last: null, // 마지막으로 보낸 알림 { kind, at, error }
};

/** 확인 한 번을 반영. 지금 알려야 하면 notice 가 나오고, 보냈다고 settle 로 알려 줄 때까지 매번 다시 나옴 */
export function step(before, result, now) {
  const state = { ...EMPTY, ...before, checkedAt: now, ok: result.ok, why: result.why };
  state.fails = state.fails.filter((at) => now - at < WINDOW);
  if (!result.ok) {
    state.fails.push(now);
    state.failedAt = now;
    if (state.downSince === null && state.fails.length >= FAILS) state.downSince = state.fails[0];
  }
  return { state, notice: due(state, now) };
}

function due(state, now) {
  const { ok, why, downSince: since, failedAt, toldAt } = state;
  if (since === null) return null;
  if (now - failedAt >= CALM) return { kind: 'up', since, until: failedAt + MIN };
  if (ok) return null; // 막 돌아온 참. 다시 실패하거나 CALM 이 지나면 정해짐
  if (toldAt === null) return { kind: 'down', since, until: now, why };
  if (now - toldAt >= REMIND) return { kind: 'still', since, until: now, why };
  return null;
}

/** 알림을 보낸 결과를 반영. error 가 null 이면 디스코드가 받은 것 */
export function settle(before, notice, error, now) {
  const state = { ...before, last: { kind: notice.kind, at: now, error } };
  if (error) return state;
  if (notice.kind === 'up') return { ...state, fails: [], downSince: null, toldAt: null };
  return { ...state, toldAt: now };
}

/** 밖에서 보는 상태. problem 이 있으면 이 감시를 믿을 수 없음 */
export function report(state, now) {
  const iso = (at) => (at == null ? null : new Date(at).toISOString());
  const { checkedAt, ok, why, downSince, toldAt, last } = { ...EMPTY, ...state };
  const problem =
    checkedAt === null || now - checkedAt > STALE ? '확인이 멎음' : last?.error && last.at === checkedAt ? '알림을 못 보냄' : null;
  return {
    problem,
    checkedAt: iso(checkedAt),
    bot: ok === null ? null : ok ? 'ok' : 'fail',
    why,
    downSince: iso(downSince),
    toldAt: iso(toldAt),
    last: last && { ...last, at: iso(last.at) },
  };
}

function span(ms) {
  const min = Math.max(1, Math.round(ms / MIN));
  const parts = [
    [Math.floor(min / 1440), '일'],
    [Math.floor((min % 1440) / 60), '시간'],
    [min % 60, '분'],
  ].filter(([n]) => n);
  return parts
    .slice(0, 2)
    .map(([n, unit]) => n + unit)
    .join(' ');
}

const TITLE = { down: '벼루 응답 없음', still: '벼루 계속 응답 없음', up: '벼루 다시 정상' };

/** 봇이 보내는 알림과 같은 모양 (notification-format.ts compactEmbed). 시각은 디스코드가 보는 사람 시간대로 바꿔 줌 */
export function embed({ kind, since, until, why }) {
  const length = span(until - since);
  const line = kind === 'up' ? `${length} 동안 응답 없었음` : `<t:${Math.floor(since / 1000)}:f>부터 ${length}째, ${why}`;
  return { color: kind === 'up' ? 0x2ecc71 : 0xe74c3c, description: `**${TITLE[kind]}** (prod/Mois2)\n${line}` };
}
