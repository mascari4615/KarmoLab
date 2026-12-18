// 단톡방 공유 (아이디어 46, 48, N6). 미리보기 링크 복사, 오늘 요약 글자 복사, 사건 카드 PNG
// - 공유 링크 = /s/<코드> (서버가 방 이름과 오늘의 한 줄을 미리보기에 넣고 방으로 넘김). 편집 키는 절대 안 붙임
// - 오늘 요약 = 1등, 고지, 사건 2, 이어달리기 다섯 줄 (서버 /derived 값으로)
// - 사건 카드 = 소식 하나를 정사각 PNG (canvas). navigator.share 가 되면 공유, 아니면 내려받기. 서버 0
// 모양은 css/sections/share.css (sh- 접두) + app.css 공용 클래스. 색과 글꼴은 tokens.css 변수를 읽어 씀
import { $, esc, isDemo, code, demoQuery, roomHash } from '../core.js';
import { derived, notReady, colorById, shortDate } from '../derived.js';
import { tidy } from '../format.js';

const S = 1080, PAD = 80;
let pick = '';

/** 공유 주소. 방 코드만 (편집 키 없음). 하위 경로에 얹혀도 같은 자리
 *  모의 방 변형 (#demo-day1 등) 은 미리보기 주소 (/s/) 가 없어 그 방 주소 그대로 (/s/demo 는 60일 방이라 다른 방) */
export const shareUrl = () => {
  const base = location.href.split('#')[0];
  if (isDemo() && demoQuery()) return base + roomHash();
  return new URL('s/' + (isDemo() ? 'demo' : code()), base).href;
};

/** 단톡방에 붙일 글자. 첫 줄 방 이름과 날짜, 다섯 줄, 끝 줄 링크 */
export function summaryText(d, url) {
  const top = d.medals?.today?.[0];
  const arrivals = (d.milestones || []).flatMap((b) => b.arrivals.filter((a) => a.d === d.today).map((a) => ({ level: b.level, a }))).sort((x, y) => y.level - x.level);
  const items = (d.news?.[0]?.d === d.today ? d.news[0].items : []).filter((n) => n.kind !== 'milestone').slice(0, 2);
  // 1등 칸은 1등 이야기만: 첫날은 정해지지 않았다고, 모두 쉰 날은 쉬었다고 (오늘의 한 줄을 끼우지 않음)
  const first = top ? `1등 ${top.name} ${tidy(top.gainText)}` : d.firstDay ? '1등은 내일부터 (기록 첫날)' : '1등 없음 (모두 쉬었어요)';
  const lines = [
    `[${d.name}] ${shortDate(d.today)} 오늘 요약`,
    first,
    arrivals.length ? `고지 ${arrivals[0].a.name} ${arrivals[0].level} 도착 (방 ${arrivals[0].a.order}착)` : `고지 ${tidy(d.reachForecast.text)}`,
    `사건 ${items[0] ? tidy(items[0].text) : '오늘은 조용해요'}`,
    // 두 번째 사건이 없으면 줄째 뺌 (「사건 -」 금지)
    ...(items[1] ? [`사건 ${tidy(items[1].text)}`] : []),
    d.relay.text,
    url,
  ];
  return lines.filter(Boolean).join('\n');
}

/** 최근 소식 가운데 카드 후보 (점수 높은 순 6개) */
const candidates = (d) => (d.news || []).flatMap((g) => g.items).sort((a, b) => b.score - a.score || (a.d < b.d ? 1 : -1)).slice(0, 6);
const keyOfItem = (n) => n.d + '|' + n.kind + '|' + n.text;

const tok = () => { const cs = getComputedStyle(document.documentElement); const v = (n) => cs.getPropertyValue(n).trim(); return { bg: v('--bg'), glow: v('--bg-glow'), surface: v('--surface'), line: v('--line'), fg: v('--fg'), fg2: v('--fg-2'), fg3: v('--fg-3'), acc: v('--acc'), font: v('--font') || 'sans-serif' }; };

/** 글자 단위 줄바꿈 (한국어는 띄어쓰기 기준이 어색해 글자로). 최대 줄 수 넘으면 끝 … */
function wrap(ctx, text, maxW, maxLines) {
  const out = [];
  let line = '';
  for (const ch of [...text]) {
    if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch.trim() ? ch : ''; } else line += ch;
  }
  if (line) out.push(line);
  if (out.length > maxLines) { out.length = maxLines; out[maxLines - 1] = out[maxLines - 1].slice(0, -1) + '…'; }
  return out;
}

function drawCard(canvas, d, n) {
  const t = tok();
  const ctx = canvas.getContext('2d');
  const F = (px, wt = 700) => `${wt} ${px}px ${t.font}`;
  ctx.fillStyle = t.bg; ctx.fillRect(0, 0, S, S);
  const g = ctx.createRadialGradient(S * 0.85, 0, 40, S * 0.85, 0, 900); g.addColorStop(0, t.glow); g.addColorStop(1, t.bg);
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  // 왼쪽 띠 = 그 사람 색 (방 사건이면 강조색)
  const c = colorById(n.memberId || '');
  ctx.fillStyle = n.memberId && !c.startsWith('var(') ? c : t.acc; ctx.fillRect(0, 0, 24, S);
  ctx.textAlign = 'left';
  ctx.font = F(30, 700); ctx.fillStyle = t.fg2; ctx.fillText('메이플 친구방 사건', PAD, 120);
  ctx.font = F(44, 800); ctx.fillStyle = t.fg; ctx.fillText(wrap(ctx, d.name, S - PAD * 2, 1)[0] || '', PAD, 184);
  ctx.font = F(34, 700); ctx.fillStyle = t.acc; ctx.fillText(shortDate(n.d) + (n.d === d.today ? ' 오늘' : ''), PAD, 240);
  // 본문
  ctx.font = F(76, 800); ctx.fillStyle = t.fg;
  const lines = wrap(ctx, n.text, S - PAD * 2, 5);
  const lh = 98;
  const y0 = 520 + Math.max(0, (3 - lines.length) * lh * 0.5);
  lines.forEach((l, i) => ctx.fillText(l, PAD, y0 + i * lh));
  ctx.strokeStyle = t.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(PAD, S - 150); ctx.lineTo(S - PAD, S - 150); ctx.stroke();
  ctx.font = F(30, 600); ctx.fillStyle = t.fg3; ctx.fillText(d.relay.text, PAD, S - 92);
}

async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); $(msg).textContent = '복사했어요'; } catch { $(msg).textContent = '복사가 막혀 있어요. 길게 눌러 직접 복사해 주세요'; }
}

export default {
  html: '<section id="shareBox" data-group="소식" data-tab="공유"><div class="sec-head"><h2>단톡방 공유</h2><span class="badge">보기 전용</span></div><div id="shareWait"></div><div id="shareBody">'
    + '<h3 class="sh-sub">미리보기 링크</h3><div class="row sh-link"><input id="shareUrl" readonly aria-label="공유 링크"><button type="button" class="primary small" id="shareCopy">링크 복사</button></div><p class="sec-note" id="shareMsg">단톡방에 붙이면 방 이름과 오늘의 한 줄이 미리보기로 떠요. 편집은 안 되는 보기 링크예요</p>'
    + '<h3 class="sh-sub">오늘 요약</h3><pre class="sh-summary" id="shareSummary"></pre><div class="row"><button type="button" class="small" id="summaryCopy">요약 복사</button><span class="msg" id="summaryMsg"></span></div>'
    + '<h3 class="sh-sub">사건 카드</h3><div class="rc-chips sh-pick" id="cardPick"></div><div class="sh-card" id="cardBox"></div><div class="row pl-save"><button type="button" class="primary small" id="cardShare">공유</button><button type="button" class="small" id="cardSave">이미지로 저장</button><span class="msg" id="cardMsg"></span></div>'
    + '</div></section>',
  render() {
    const d = derived();
    const wait = notReady(d);
    $('shareWait').innerHTML = wait || '';
    $('shareBody').classList.toggle('hide', Boolean(wait));
    if (wait) return;
    const url = shareUrl();
    $('shareUrl').value = url;
    $('shareCopy').onclick = () => copy(url, 'shareMsg');
    const text = summaryText(d, url);
    $('shareSummary').textContent = text;
    $('summaryCopy').onclick = () => copy(text, 'summaryMsg');
    const list = candidates(d);
    if (!list.length) { $('cardPick').innerHTML = ''; $('cardBox').innerHTML = '<div class="empty">최근 7일 소식이 생기면 카드로 만들 수 있어요</div>'; $('cardShare').disabled = $('cardSave').disabled = true; return; }
    if (!list.some((n) => keyOfItem(n) === pick)) pick = keyOfItem(list[0]);
    const item = list.find((n) => keyOfItem(n) === pick);
    $('cardPick').innerHTML = list.map((n) => `<button type="button" class="chip${keyOfItem(n) === pick ? '' : ' off'}" data-k="${esc(keyOfItem(n))}" aria-pressed="${keyOfItem(n) === pick}"><i style="background:${colorById(n.memberId || '')}"></i>${esc(n.text)}</button>`).join('');
    $('cardPick').querySelectorAll('button').forEach((b) => { b.onclick = () => { pick = b.dataset.k; this.render(); }; });
    const box = $('cardBox');
    const sig = d.today + '|' + pick + '|' + d.name;
    if (box.dataset.sig !== sig || !box.querySelector('canvas')) {
      box.dataset.sig = sig;
      box.innerHTML = `<canvas width="${S}" height="${S}" role="img" aria-label="${esc(`${d.name} ${shortDate(item.d)} ${item.text}`)}"></canvas>`;
      drawCard(box.querySelector('canvas'), d, item);
    }
    $('cardShare').disabled = $('cardSave').disabled = false;
    const name = `maple-room-${isDemo() ? 'demo' : 'room'}-${item.d}.png`;
    const blob = () => new Promise((res) => box.querySelector('canvas').toBlob(res, 'image/png'));
    const save = (b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      $('cardMsg').textContent = '저장했어요';
    };
    $('cardSave').onclick = async () => { const b = await blob(); if (b) save(b); else $('cardMsg').textContent = '이미지를 못 만들었어요'; };
    $('cardShare').onclick = async () => {
      const b = await blob();
      if (!b) { $('cardMsg').textContent = '이미지를 못 만들었어요'; return; }
      const file = new File([b], name, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], text: item.text }); $('cardMsg').textContent = '공유했어요'; } catch (e) { if (e?.name !== 'AbortError') save(b); }
      } else save(b);
    };
  },
};
