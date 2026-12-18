// 칭호 희귀도 (2). 모든 방의 오늘 칭호 보유 비율만 (방 이름, 멤버 이름 없음). 표본 30명 미만이면 집계 중
// 이 방이 오늘 가진 칭호는 굵게. 비율은 서버 /social rarity (src/derive/social.ts rarityOf), 이 방 칭호는 /derived titles
import { $, esc } from '../core.js';
import { derived } from '../derived.js';
import { socialData } from '../social.js';

const tier = (p) => (p === 0 ? ['', '아직 없음'] : p < 5 ? ['acc', '전설'] : p < 15 ? ['warn', '희귀'] : p < 35 ? ['', '드묾'] : ['', '흔함']);

export default {
  html: '<section id="rarityBox" data-group="주간" data-tab="희귀도"><div class="sec-head"><h2>칭호 희귀도</h2><span class="badge hide" id="scRaritySample"></span></div><div id="scRarity"></div></section>',
  render() {
    const el = $('scRarity');
    const s = socialData();
    if (!s || s.error) { el.innerHTML = `<div class="empty">${s ? '놀이판을 못 받았어요' : '불러오는 중이에요'}</div>`; return; }
    const r = s.rarity;
    $('scRaritySample').textContent = `표본 ${r.sample}명`;
    $('scRaritySample').classList.remove('hide');
    if (r.pending) { el.innerHTML = `<div class="empty">집계 중이에요. 모든 방을 합쳐 30명이 넘으면 칭호마다 몇 % 가 가졌는지 보여요 (방 이름과 닉네임은 안 셈)</div>`; return; }
    const d = derived();
    const mine = new Set(d && !d.error && d.titles ? d.titles.awards.map((a) => a.key) : []);
    el.innerHTML = `<ul class="sc-rarity">${r.titles.map((t) => { const [cls, word] = tier(t.pct); return `<li class="${mine.has(t.key) ? 'mine' : ''}"><span>${esc(t.label)}</span><span class="badge${cls ? ' ' + cls : ''}">${word}</span><span class="num pl-val">${t.pct}%</span></li>`; }).join('')}</ul>`
      + '<p class="sec-note">모든 방에서 오늘 그 칭호를 가진 멤버 비율 (최근 3일). 굵은 줄은 이 방이 오늘 가진 칭호</p>';
  },
};
