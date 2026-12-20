// 방 안 쓰기 놀이 (짝, 응원, 예측, 개인 목표, 내기, 희귀도) 자료 받기. 구역 pairs, cheer, mygoal, bets, rarity 가 같이 씀
// play.js 와 같은 방식: 방, 갱신 시각, 멤버가 바뀌면 다시 받고, 받은 뒤 render() 한 번. 쓰기 응답은 새 묶음이라 바로 바꿔 끼움
// 서버 src/routes/social.ts. 화면에 내는 글자 (이름, 댓글) 는 전부 esc() 거침
import { state, api, isDemo, demoUrl, demoRoomId, code, render, dataKey } from './core.js';
import { voterToken } from './play.js';

const roomId = () => (isDemo() ? demoRoomId() : code());
const keyOf = () => roomId() + '|' + dataKey() + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '')).join(',');
let cur = { key: '', room: '', data: null };

/** 묶음. 처음 받는 중이면 null, 실패면 { error: true } */
export function socialData() {
  if (!state.room) return null;
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.room === roomId() ? cur.data : null;
  const entry = { key, room: roomId(), data: keep };
  cur = entry;
  api(isDemo() ? demoUrl('api/demo/social') : `api/rooms/${code()}/social`, 'GET', undefined, { 'X-Voter-Token': voterToken() })
    .then((d) => { if (cur === entry) { entry.data = d; render(); } })
    .catch(() => { if (cur === entry) { entry.data = { error: true }; render(); } });
  return keep;
}

/** 쓰기 (cheer, predict, goal, bet). 성공하면 새 묶음으로 바꾸고 다시 그림. 실패는 throw (e.message = 서버 error) */
export async function socialPost(what, body) {
  const d = await api(`api/rooms/${code()}/social/${what}`, 'POST', body, { 'X-Voter-Token': voterToken() });
  cur = { key: keyOf(), room: roomId(), data: d };
  render();
  return d;
}

export const SOCIAL_ERR = {
  already: '오늘 이미 완료 (하루 한 번)',
  closed: '예측 마감 (당일 0시 전까지)',
  full: '오늘 방 한도 초과',
  rate_limit: '요청 간격 제한',
  new_device_limit: '오늘 새 기기 한도 (연결당)',
  no_member: '없는 멤버',
  bad_request: '이름 형식 오류 (글자와 숫자 12자 이내)',
  bad_level: '레벨 범위 오류 (현재 레벨 초과, 300 이하)',
  bad_date: '날짜 범위 오류 (내일부터 180일 이내)',
  forbidden: '편집 링크 전용',
  no_bet: '이미 지운 내기',
  season_ended: '끝난 시즌 (새 시즌부터 가능)',
};
export const errText = (e, fallback) => SOCIAL_ERR[e.message] || fallback;

/** YYYY-MM-DD -> M/D. 정본은 format.js */
export { md } from './format.js';
