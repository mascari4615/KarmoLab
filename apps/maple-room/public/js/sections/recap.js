// 결산 카드: 이번 주, 지난 주, 시즌을 세로 한 장 (1080 x 1920) 으로. 멤버별 칭호, 메달, 점수 등급, 최고의 하루
// 화면에 보이는 그림이 곧 저장되는 PNG (canvas, 외부 라이브러리 없음). 단톡방 공유용
// 값은 서버 /recap (src/derive/recap.ts). 색과 글꼴은 tokens.css 변수를 읽어 씀
import { $, esc, state, isDemo } from '../core.js';
import { colorById } from '../derived.js';
import { recapData } from '../play.js';

const KINDS = [['lastWeek', '지난 주'], ['week', '이번 주'], ['season', '시즌']];
const W = 1080, H = 1920, PAD = 64;
let kind = '';
let drawn = null;

const tok = () => { const cs = getComputedStyle(document.documentElement); const v = (n) => cs.getPropertyValue(n).trim(); return { bg: v('--bg'), glow: v('--bg-glow'), surface: v('--surface'), s2: v('--surface-2'), line: v('--line'), fg: v('--fg'), fg2: v('--fg-2'), fg3: v('--fg-3'), acc: v('--acc'), accInk: v('--acc-ink'), sky: v('--sky'), up: v('--up'), gold: v('--gold'), silver: v('--silver'), bronze: v('--bronze'), font: v('--font') || 'sans-serif' }; };

/** 폭에 맞게 자르기 (끝 …) */
function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = [...text];
  while (s.length > 1 && ctx.measureText(s.join('') + '…').width > maxW) s.pop();
  return s.join('') + '…';
}
function round(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
/** 글자 그리고 끝 x 돌려줌 */
function text(ctx, s, x, y, font, color, align = 'left') { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, y); return x + ctx.measureText(s).width; }
function pill(ctx, s, x, y, h, font, bg, fg) {
  ctx.font = font; const w = ctx.measureText(s).width + h * 0.9;
  ctx.fillStyle = bg; round(ctx, x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(s, x + h * 0.45, y + h / 2 + 1); ctx.textBaseline = 'alphabetic';
  return x + w;
}
const realColor = (c, t) => (c.startsWith('var(') ? t.fg3 : c);

function draw(canvas, r) {
  const t = tok();
  const ctx = canvas.getContext('2d');
  const F = (px, wt = 600) => `${wt} ${px}px ${t.font}`;
  // 바탕
  ctx.fillStyle = t.bg; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.85, 0, 40, W * 0.85, 0, 1100); g.addColorStop(0, t.glow); g.addColorStop(1, t.bg);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 머리
  ctx.fillStyle = t.acc; round(ctx, PAD, 92, 14, 14, 4); ctx.fill();
  text(ctx, '메이플 친구방 결산', PAD + 28, 106, F(30, 700), t.fg2);
  ctx.font = F(72, 800);
  text(ctx, fit(ctx, r.name || '친구방', W - PAD * 2), PAD, 200, F(72, 800), t.fg);
  const endX = text(ctx, `${r.label} 결산`, PAD, 266, F(40, 800), t.acc);
  text(ctx, `${r.rangeText} (${r.days}일)`, endX + 20, 266, F(32, 600), t.fg3);
  // 방 요약 칸 셋
  const boxes = [['방 경험치 합', r.room.gainText, null], ['방 레벨업', `${r.room.levels}레벨`, null]];
  if (r.room.boss) boxes.push(['주간 보스', r.room.boss.defeated ? `${r.room.boss.name} 격파` : `${r.room.boss.name} ${r.room.boss.remainingPct}%`, r.room.boss.lastHit ? `막타 ${r.room.boss.lastHit}` : '체력 남음']);
  else boxes.push(['최고의 하루', r.room.bestDay ? r.room.bestDay.gainText : '-', r.room.bestDay ? `${r.room.bestDay.name} ${r.room.bestDay.d.slice(5).replace('-', '/')}` : null]);
  const bw = (W - PAD * 2 - 24 * 2) / 3;
  boxes.forEach(([k, v, sub], i) => {
    const x = PAD + i * (bw + 24), y = 310;
    ctx.fillStyle = t.surface; round(ctx, x, y, bw, 150, 24); ctx.fill();
    text(ctx, k, x + 28, y + 46, F(26, 600), t.fg3);
    ctx.font = F(40, 800); text(ctx, fit(ctx, v, bw - 56), x + 28, y + 100, F(40, 800), t.fg);
    if (sub) { ctx.font = F(24, 600); text(ctx, fit(ctx, sub, bw - 56), x + 28, y + 132, F(24, 600), t.fg2); }
  });
  // 멤버 줄
  const top = 500, bottom = H - 120;
  const n = Math.max(1, r.members.length);
  const gap = 16;
  const rh = Math.min(200, (bottom - top - gap * (n - 1)) / n);
  const s = rh / 200; // 글자 크기 비율
  r.members.forEach((m, i) => {
    const y = top + i * (rh + gap), x = PAD, w = W - PAD * 2;
    ctx.fillStyle = i === 0 ? t.s2 : t.surface; round(ctx, x, y, w, rh, 24 * s + 4); ctx.fill();
    if (i === 0) { ctx.strokeStyle = t.acc; ctx.lineWidth = 3; ctx.stroke(); }
    // 순위 원
    const cx = x + 30 + 30 * s, cy = y + rh / 2, cr = 26 * s + 6;
    ctx.fillStyle = i === 0 ? t.gold : i === 1 ? t.silver : i === 2 ? t.bronze : t.line; ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
    text(ctx, String(i + 1), cx, cy + cr * 0.36, F(Math.round(cr * 1.05), 900), i < 3 ? t.accInk : t.fg, 'center');
    // 이름 줄: 색 점, 이름, 대표 칭호
    const nx = cx + cr + 28;
    const right = x + w - 32;
    const nameY = y + rh * 0.42;
    ctx.fillStyle = realColor(colorById(m.memberId), t); ctx.beginPath(); ctx.arc(nx + 9 * s, nameY - 14 * s, 9 * s + 2, 0, Math.PI * 2); ctx.fill();
    ctx.font = F(Math.round(44 * s), 800);
    const nameEnd = text(ctx, fit(ctx, m.name, 300 * s + 40), nx + 28 * s + 6, nameY, F(Math.round(44 * s), 800), t.fg);
    const ph = Math.round(40 * s);
    const titleEnd = pill(ctx, m.title, nameEnd + 16, nameY - ph * 0.78, ph, F(Math.round(26 * s), 800), m.titles.length ? t.acc : t.line, m.titles.length ? t.accInk : t.fg2);
    if (m.titles.length > 1) text(ctx, `+${m.titles.length - 1}`, titleEnd + 10, nameY - 2, F(Math.round(26 * s), 700), t.fg3);
    // 오른쪽: 기간 증가
    text(ctx, m.lvTo == null ? '-' : m.gainText, right, nameY, F(Math.round(46 * s), 800), t.up, 'right');
    // 아랫줄: 메달, 등급, 레벨, 최고의 하루
    const ly = y + rh * 0.76;
    let lx = nx;
    const mr = 13 * s + 2;
    [[t.gold, m.medals.gold], [t.silver, m.medals.silver], [t.bronze, m.medals.bronze]].forEach(([c, k]) => {
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(lx + mr, ly - mr * 0.7, mr, 0, Math.PI * 2); ctx.fill();
      lx = text(ctx, String(k), lx + mr * 2 + 8, ly, F(Math.round(30 * s), 700), t.fg2) + 18;
    });
    const parts = [];
    if (m.grade) parts.push(m.grade);
    if (m.lvTo != null) parts.push(m.lvFrom != null && m.lvFrom !== m.lvTo ? `Lv.${m.lvFrom}→${m.lvTo}` : `Lv.${m.lvTo}`);
    ctx.font = F(Math.round(30 * s), 600);
    lx = text(ctx, fit(ctx, parts.join('  '), right - lx - 170 * s), lx + 6, ly, F(Math.round(30 * s), 600), t.fg2);
    if (m.best) text(ctx, `최고 ${m.best.text.split(' ')[0]}`, right, ly, F(Math.round(28 * s), 600), t.fg3, 'right');
  });
  if (!r.members.length) text(ctx, '아직 멤버가 없어요', W / 2, top + 120, F(40, 700), t.fg3, 'center');
  // 꼬리
  text(ctx, '하루 한 번 받은 기록으로 계산. 칭호는 기간 1등 (동점 모두), 최고 = 최고의 하루', PAD, H - 56, F(26, 600), t.fg3);
}

export default {
  html: '<section id="recapBox" data-group="주간" data-tab="결산"><div class="sec-head"><h2>결산 카드</h2><span class="badge">세로 PNG</span></div><div class="seg" id="recapKind" role="group" aria-label="결산 기간"></div><div id="recap" class="pl-recap"></div></section>',
  render() {
    const el = $('recap');
    if (!kind) kind = 'lastWeek';
    const seg = $('recapKind');
    seg.innerHTML = KINDS.map(([k, l]) => `<button type="button" data-k="${k}"${k === kind ? ' class="on"' : ''}>${l}</button>`).join('');
    seg.querySelectorAll('button').forEach((b) => { b.onclick = () => { kind = b.dataset.k; this.render(); }; });
    const r = recapData(kind);
    if (!r) { el.innerHTML = '<div class="empty">결산을 계산하는 중이에요</div>'; drawn = null; return; }
    if (r.error) { el.innerHTML = '<div class="empty">결산을 못 받았어요. 새로 고침하면 다시 받아요</div>'; drawn = null; return; }
    if (r.empty) {
      el.innerHTML = `<div class="empty">${kind === 'lastWeek' ? '지난 주 기록이 없어요. 첫 결산은 다음 목요일에 나와요' : '이 기간 기록이 아직 없어요. 내일부터 채워져요'}</div>`;
      drawn = null;
      return;
    }
    if (drawn === r && el.querySelector('canvas')) return;
    drawn = r;
    const top = r.members[0];
    el.innerHTML = `<canvas width="${W}" height="${H}" role="img" aria-label="${esc(`${r.name} ${r.label} 결산 ${r.rangeText}. 1위 ${top ? `${top.name} ${top.title} ${top.gainText}` : '없음'}`)}"></canvas>`
      + `<div class="row pl-save"><button class="primary small" id="recapSave">이미지로 저장</button><span class="msg" id="recapMsg"></span></div>`
      + `<p class="sec-note">1080 x 1920 그림. 단톡방에 그대로 올리면 돼요. 칭호: MVP (경험치 합), 레벨업왕, 꾸준왕, 한방왕 (하루 최고), 메달 수집가, 잠수왕</p>`;
    draw(el.querySelector('canvas'), r);
    $('recapSave').onclick = () => {
      const c = el.querySelector('canvas');
      c.toBlob((blob) => {
        if (!blob) { $('recapMsg').textContent = '이미지를 못 만들었어요'; return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `maple-room-${isDemo() ? 'demo' : state.room.code || 'room'}-${r.kind}-${r.to}.png`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        $('recapMsg').textContent = '저장했어요';
      }, 'image/png');
    };
  },
};
