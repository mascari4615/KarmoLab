// 순위 (시즌 누적 경험치). 서버 src/derive/progress.ts rankOrder 와 같은 순서
// 캐릭터 카드 줄: 순위 (1~3 메달), 얼굴 (저장된 캐릭터 그림, 없으면 직업 첫 글자 원), 이름, 직업, 최근 하루 증가, 레벨과 %
// 방 머리의 오늘의 한 줄 (#headline) 도 기본 문장으로 채움. headline 구역이 맡으면 (data-owner) 손대지 않음
import { $, esc, fix, prog, visible, lastPoint, colorOf, WARN } from '../core.js';

// 캐릭터 그림은 서버 그림 대리 경로 /img/char/<해시> (src/routes/img.ts) 나 data: 만 (CSP img-src 'self' data:)
const imgOf = (m) => { const u = m.image || ''; return /^(\/img\/char\/[a-f0-9]{32}$|data:image\/)/.test(u) ? u : ''; };
export const avatar = (m) => {
  const img = imgOf(m);
  return `<span class="av" style="--c:${colorOf(m)}" aria-hidden="true">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : esc((m.cls || m.name || '?').slice(0, 1))}</span>`;
};
// 최근 하루 증가 (레벨 1 = 100%). 점이 하나뿐이면 null
const lastGain = (m) => (m.series.length > 1 ? prog(m.series[m.series.length - 1]) - prog(m.series[m.series.length - 2]) : null);
const pct = (g) => (g * 100).toFixed(1) + '%';

function headline(rows) {
  const el = $('headline');
  if (!el || el.dataset.owner) return;
  if (!rows.length) { el.innerHTML = ''; return; }
  const withGain = rows.filter((m) => lastGain(m) != null);
  let who, html;
  // 추월이 있으면 그것이 먼저: 어제 순서와 오늘 순서가 뒤집힌 짝
  const prevOrder = [...withGain].sort((a, b) => prog(b.series.at(-2)) - prog(a.series.at(-2)));
  const nowOrder = [...withGain].sort((a, b) => prog(lastPoint(b)) - prog(lastPoint(a)));
  const passer = nowOrder.find((m, i) => prevOrder.indexOf(m) > i);
  if (passer) {
    const passed = prevOrder[nowOrder.indexOf(passer)];
    who = passer;
    html = `<b>${esc(passer.name)}</b> 님이 ${esc(passed.name)} 님을 추월<small>최근 하루 +${esc(pct(lastGain(passer)))}</small>`;
  } else if (withGain.length) {
    who = [...withGain].sort((a, b) => lastGain(b) - lastGain(a))[0];
    const g = lastGain(who);
    html = g > 0
      ? `최근 하루 1등 <b>${esc(who.name)}</b> <span class="num">+${esc(pct(g))}</span><small class="num">어제보다 레벨 +${esc(fix(g, 2))} (한 레벨 = 100%)</small>`
      : `최근 하루는 모두 쉬었어요<small>다음 갱신 때 다시 비교해요</small>`;
  } else {
    who = rows[0];
    html = `기록 첫날이에요. 지금 최고 레벨 <b>${esc(who.name)}</b> <span class="num">Lv.${esc(lastPoint(who).lv)}</span><small>내일부터 누가 얼마나 올랐는지 보여요</small>`;
  }
  el.style.setProperty('--hc', colorOf(who));
  el.innerHTML = `${avatar(who)}<div class="hl-text">${html}</div>`;
}

export default {
  html: '<section id="rankBox" data-tab="순위"><div class="sec-head"><h2>순위</h2><span class="badge" title="레벨이 높을수록, 같은 레벨이면 경험치%가 높을수록 앞">시즌 누적 경험치</span></div><ol class="rank" id="rank"></ol></section>',
  render() {
    // 누적 경험치는 (레벨, 경험치%) 에 대해 단조 증가. 그 순서가 곧 누적 경험치 순서
    const rows = visible().filter((m) => m.series.length).sort((a, b) => prog(lastPoint(b)) - prog(lastPoint(a)));
    headline(rows);
    const gains = rows.map(lastGain).filter((g) => g != null && g > 0);
    const best = gains.length ? Math.max(...gains) : null;
    $('rank').style.setProperty('--rows', String(Math.ceil(rows.length / 2)));
    $('rank').innerHTML = rows.length
      ? rows.map((m, i) => {
        const p = lastPoint(m), g = lastGain(m), rate = p.rate ?? 0;
        const gain = g == null ? '<span class="gain wait">내일부터</span>' : g > 0 ? `<span class="gain num">어제 +${esc(pct(g))}</span>` : '<span class="gain zero">어제와 같음</span>';
        return `<li class="rk${g != null && g === best ? ' hot' : ''}" style="--c:${colorOf(m)}">
          ${i < 3 ? `<span class="medal num" aria-label="${i + 1}위">${i + 1}</span>` : `<span class="no num">${i + 1}</span>`}
          ${avatar(m)}
          <div class="who"><div class="nm">${esc(m.name)}${g != null && g === best ? ' <span class="badge acc">하루 1등</span>' : ''}</div><div class="meta">${gain}<span>${esc(m.cls)} ${esc(m.world)}</span></div>${m.warning ? `<div class="warn-line">${esc(WARN[m.warning] || m.warning)}</div>` : ''}</div>
          <div class="lvbox num"><div class="lv"><small>Lv</small>${esc(p.lv)}</div><div class="pct">${esc(fix(rate, 2))}%</div></div>
          <span class="bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, rate))}%"></i></span>
        </li>`;
      }).join('')
      : '<li class="empty" style="margin:0 var(--sp-4)">아직 멤버가 없어요. 편집 링크에서 캐릭터 닉네임을 추가하면 순위가 생겨요.</li>';
  },
};
