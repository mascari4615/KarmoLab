// 방 안 쓰기 놀이 (짝, 응원, 예측, 개인 목표, 내기, 희귀도) 자료 받기. 구역 pairs, cheer, mygoal, bets, rarity 가 같이 씀
// play.js 와 같은 방식: 방, 갱신 시각, 멤버가 바뀌면 다시 받고, 받은 뒤 render() 한 번. 쓰기 응답은 새 묶음이라 바로 바꿔 끼움
// 서버 src/routes/social.ts. 화면에 내는 글자 (이름, 벌칙 문구) 는 전부 esc() 거침
import { state, api, isDemo, demoUrl, demoRoomId, code, render } from './core.js';
import { voterToken } from './play.js';

const roomId = () => (isDemo() ? demoRoomId() : code());
const keyOf = () => roomId() + '|' + state.room.refreshedAt + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '')).join(',');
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
  already: '오늘은 이미 했어요. 내일 다시 할 수 있어요',
  closed: '이 날 예측은 마감됐어요 (그날 0시 전까지)',
  full: '오늘은 이 방에 더 못 넣어요',
  rate_limit: '너무 빨리 눌렀어요. 잠시 뒤에 다시 해 주세요',
  new_device_limit: '이 연결에서는 오늘 새 기기를 더 못 써요',
  no_member: '멤버를 다시 골라 주세요',
  bad_request: '이름은 12자 안의 글자와 숫자로 넣어 주세요',
  bad_level: '지금 레벨보다 높고 300 이하로 넣어 주세요',
  bad_date: '내일부터 180일 안의 날짜로 넣어 주세요',
  bad_penalty: '벌칙은 40자 안으로, 링크와 긴 숫자 없이 적어 주세요',
  forbidden: '편집 링크로만 할 수 있어요',
  no_bet: '이미 지운 내기예요',
};
export const errText = (e, fallback) => SOCIAL_ERR[e.message] || fallback;

/** YYYY-MM-DD -> M/D */
export const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
