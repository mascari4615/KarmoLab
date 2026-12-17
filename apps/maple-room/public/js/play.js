// 방 놀이 (투표, 공동 목표 값, 결산) 자료 받기. 구역 vote, goal, recap 이 같이 씀
// derived.js 와 같은 방식: 방, 갱신 시각이 바뀌면 다시 받고, 받은 뒤 render() 한 번
import { state, api, isDemo, demoUrl, demoRoomId, code, render } from './core.js';

const roomId = () => (isDemo() ? demoRoomId() : code());
const keyOf = (what) => roomId() + '|' + what + '|' + state.room.refreshedAt + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '')).join(',');
const cache = new Map();

/** 기기 투표 토큰 (로그인 없음). localStorage 를 못 쓰면 이 화면 동안만 */
let memToken = '';
export function voterToken() {
  try {
    let t = localStorage.getItem('maple-room-voter');
    if (!/^[a-f0-9]{32}$/.test(t || '')) { t = randomHex(); localStorage.setItem('maple-room-voter', t); }
    return t;
  } catch { return (memToken ||= randomHex()); }
}
const randomHex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function voterName(set) {
  try { if (set != null) localStorage.setItem('maple-room-voter-name', set); return localStorage.getItem('maple-room-voter-name') || ''; } catch { return set || ''; }
}

function get(what, path, headers) {
  if (!state.room) return null;
  const key = keyOf(what);
  const hit = cache.get(what);
  if (hit && hit.key === key) return hit.data;
  const keep = hit && hit.room === roomId() ? hit.data : null;
  const entry = { key, room: roomId(), data: keep };
  cache.set(what, entry);
  api(path, 'GET', undefined, headers)
    .then((d) => { if (cache.get(what) === entry) { entry.data = d; render(); } })
    .catch(() => { if (cache.get(what) === entry) { entry.data = { error: true }; render(); } });
  return keep;
}

const base = () => (isDemo() ? 'api/demo' : `api/rooms/${code()}`);

/** 투표 묶음 (이번 주 창, 집계, 지난 주 판정, 예언자판, 목표 값) */
export const votesData = () => get('votes', isDemo() ? demoUrl('api/demo/votes') : `${base()}/votes`, { 'X-Voter-Token': voterToken() });

/** 서버가 준 새 투표 묶음으로 바꿔 끼움 (투표 직후) */
export function setVotes(d) { cache.set('votes', { key: keyOf('votes'), room: roomId(), data: d }); render(); }

/** 결산 (week, lastWeek, season) */
export const recapData = (kind) => get('recap-' + kind, isDemo() ? demoUrl(`api/demo/recap?kind=${kind}`) : `${base()}/recap?kind=${kind}`);

export const bigRatio = (a, b) => { try { const B = BigInt(b); return B > 0n ? Number((BigInt(a) * 10000n) / B) / 10000 : 0; } catch { return 0; } };
