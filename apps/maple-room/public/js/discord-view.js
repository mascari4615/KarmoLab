// 디스코드 게임 기록의 글 (순수 함수, DOM 없음. 시험 src/screen-discord.test.ts). 받기와 누르기는 settings.js, 재료는 src/discord-plays.ts
import { esc } from './core.js';
import { hours } from './steam-view.js';
import { md } from './format.js';

const MODES = [['off', '끔', '기록하지 않음'], ['me', '나만 보기', '이 창에서만 보임'], ['friends', '친구에게 공개', '내가 「이게 나」 를 고르거나 본인 확인한 방에 최근 7일이 보임. 방 주소를 아는 사람은 로그인 없이도 봄']];
const STATE = {
  wait: '켜짐. 1분쯤 뒤부터 기록',
  down: '지금은 디스코드에서 게임 상태를 받지 못함. 다시 받으면 자동으로 이어짐',
  away: '카모뜨린 디스코드 서버에 들어와 있어야 기록됨',
};
const kst = (at) => new Date(at + 9 * 3600e3).toISOString().slice(0, 10);

/** 게임 이름과 시간. 막대는 가장 많이 한 게임 기준 */
export function gamesHtml(sum) {
  const most = sum.top[0].min, rest = sum.games - sum.top.length;
  return `<ul class="d-games">${sum.top.map((x) => `<li style="--v:${(x.min / most).toFixed(2)}"><span>${esc(x.g)}</span><b>${hours(x.min)}</b></li>`).join('')}</ul>${rest > 0 ? `<small>그 밖에 ${rest}개</small>` : ''}`;
}
const line = (sum) => `${hours(sum.min)}, ${sum.days}일${sum.hour === undefined ? '' : `, ${sum.hour}시에 가장 많이`}`;

function recordHtml(d) {
  if (d.mode === 'off') return '';
  const say = STATE[d.state] ? `<p class="d-state">${STATE[d.state]}</p>` : '';
  if (!d.all) return say || '<p class="d-state">아직 끝난 게임 없음. 디스코드에 「하는 중」 이 떠야 기록되고, 게임을 끄면 여기 나옴. 안 뜨면 디스코드 설정의 활동 개인정보에서 활동 상태 공유 켜기</p>';
  return `${say}<div class="d-sum">${d.week ? `<h3>최근 7일</h3><p>${line(d.week)}</p>${gamesHtml(d.week)}` : '<p>최근 7일 기록 없음</p>'}<p class="d-all">${md(kst(d.since))}부터 모두 ${hours(d.all.min)}</p></div>`;
}

/** 내 설정의 디스코드 칸. d 가 없으면 받는 중, d.error 면 실패 */
export function discordHtml(d, busy = false) {
  if (!d) return '<p class="d-state" role="status">불러오는 중</p>';
  if (d.error) return '<p class="d-state">불러오지 못함</p><button type="button" data-again>다시 받기</button>';
  return `<fieldset class="d-modes"${busy ? ' disabled' : ''}><legend>디스코드 게임 기록</legend>${MODES.map(([k, name, sub]) => `<label><input type="radio" name="discordMode" value="${k}"${d.mode === k ? ' checked' : ''}><span><b>${name}</b><small>${sub}</small></span></label>`).join('')}</fieldset>`
    + `<p class="d-what">켜면 게임 이름과 시작, 끝 시각만 기록. 노래, 상태 메시지, 대화는 기록하지 않음. 끄면 그동안의 기록도 지움</p>${recordHtml(d)}`;
}

/** 「우리」 화면의 카드. list = 공개한 사람들의 최근 7일, person = 얼굴과 이름 */
export function discordCard(list, person) {
  const rows = (list ?? []).flatMap((x) => { const who = person(x.id); return who ? [`<li>${who.face}<div><b>${esc(who.name)}</b><small>${line(x)}</small>${gamesHtml({ ...x, top: x.top.slice(0, 3) })}</div></li>`] : []; });
  return rows.length ? `<section class="t-card u-dc"><div class="h-hd"><h2>디스코드에서 한 게임</h2><span>최근 7일</span></div><ul>${rows.join('')}</ul></section>` : '';
}
