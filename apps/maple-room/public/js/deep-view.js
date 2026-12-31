// 카드 상세 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-deep.test.ts). 셈은 서버 src/deep.ts, 받기와 누르기는 deep.js, 모양은 css/deep.css
// - 모든 게임이 같은 틀: 조건, 큰 숫자, 막대, 나눠 본 표, 원래 기록. 카드마다 처음 걸린 조건만 다름
// - 표의 줄을 누르면 그것도 조건으로 더해짐 (한 번 더 누르면 빠짐)
import { deepHash, deepWhen, esc, gameHash, visible } from './core.js';
import { townOf } from './towns.js';
import { growth } from './gear-view.js';
import { TABLE } from './games.js';
import { faceAvatar, poseOf } from './face.js';
import { shiftDate } from './dates.js';
import { eok } from './format.js';
import { sendButton } from './story-view.js';

const WEEK = '일월화수목금토', BAND = ['아침', '낮', '저녁', '새벽'];
const BAND_SAY = ['6시부터 12시', '12시부터 18시', '18시부터 24시', '0시부터 6시'];
const KIND = { lol: { aram: '칼바람', rank: '랭크', normal: '일반', etc: '그 밖' }, tft: { rank: '랭크', normal: '일반', double: '더블업', hyper: '초고속', other: '기타' } };
const QUEUE = { aram: '칼바람', solo: '솔로 랭크', flex: '자유 랭크', normal: '일반', etc: '그 밖' };
/** 처음 보이는 줄 수. 막대는 이보다 많으면 묶음 */
const LOG_SHOWN = 10, ROWS_SHOWN = 8, BARS_MAX = 124;
/** 이보다 적은 판으로 나온 비율은 흐리게 */
const FEW = 5;
/** 친구가 이보다 많으면 단추 대신 고르기 칸 */
const CHIPS_MAX = 6;

const one = (v) => (Math.round(v * 10) / 10).toFixed(1), pct = (v) => `${Math.round(v * 100)}%`, int = (v) => Math.round(v).toLocaleString('ko-KR');
const hours = (min) => (min >= 600 ? `${int(min / 60)}시간` : min >= 59.5 ? `${Math.round(min / 6) / 10}시간` : `${Math.round(min)}분`);
const lvl = (v) => `${Math.round(v * 100) / 100}`;
const dayOf = (at) => new Date(at + 9 * 3600e3).toISOString().slice(0, 10);
const hhmm = (at) => new Date(at + 9 * 3600e3).toISOString().slice(11, 16);
const day = (d, today) => `${d.slice(0, 4) === today.slice(0, 4) ? '' : `${d.slice(0, 4)}년 `}${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const month = (t, today) => `${t.slice(0, 4) === today.slice(0, 4) ? '' : `${t.slice(0, 4)}년 `}${Number(t.slice(5))}월`;
const wday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();

/** 한 번 더 누르면 빠지는 조건 단추의 열쇠. 누른 뒤에도 같아야 키보드 초점이 남음 */
const flip = (k, v) => `deep:flip:${k}:${esc(v)}`;

const LOL = {
  tiles: [['승률', 'v', pct], ['KDA', 'kda', one], ['판마다 피해', 'dm', int], ['같은 편 피해 1등', 'first', pct], ['판 수', 'n', int]],
  more: [['처치', 'k', one], ['죽음', 'd', one], ['도움', 'a', one], ['1분에 피해', 'dpm', int], ['판 길이', 's', (v) => `${Math.round(v / 60)}분`], ['최고 연승', 'up', (v) => `${Math.round(v)}판`], ['최고 연패', 'down', (v) => `${Math.round(v)}판`], ['물음표 핑', 'ping', one]],
  bars: [['dm', '피해', (g) => g.dm, int], ['k', '처치', (g) => g.k, (v) => one(v).replace('.0', '')], ['d', '죽음', (g) => g.d, (v) => one(v).replace('.0', '')], ['kda', 'KDA', (g) => (g.k + g.a) / Math.max(1, g.d), one]],
  hint: '밝은 막대가 이긴 판, 오른쪽이 최근', rate: '승률', say: pct, near: '같은 편', chars: [['n', '판', int], ['v', '승률', pct], ['kda', 'KDA', one], ['dm', '피해', int]],
  splits: { good: '이긴 바로 다음 판', bad: '진 바로 다음 판', long: '25분 넘긴 판', short: '25분 안에 끝난 판' },
};
const TFT = {
  tiles: [['평균 등수', 'v', one], ['4등 안', 'top4', pct], ['1등', 'first', pct], ['꼴찌', 'last', pct], ['판 수', 'n', int]],
  more: [['이어서 4등 안', 'up', (v) => `${Math.round(v)}판`], ['이어서 5등 아래', 'down', (v) => `${Math.round(v)}판`], ['마지막 레벨', 'lv', one], ['남긴 골드', 'gold', one], ['탈락시킨 사람', 'out', one], ['준 피해', 'dmg', int], ['판마다 3성', 'star3', one]],
  bars: [['p', '등수', (g) => 9 - g.p, (v, g) => (g ? `${g.p}등` : `${one(9 - v)}등`)], ['dmg', '준 피해', (g) => g.y?.[3] ?? null, int], ['lv', '레벨', (g) => g.y?.[1] ?? null, (v) => one(v).replace('.0', '')], ['gold', '남긴 골드', (g) => g.y?.[0] ?? null, (v) => one(v).replace('.0', '')]],
  hint: '밝은 막대가 4등 안, 오른쪽이 최근', rate: '평균 등수', say: one, near: '같은 판', chars: [['n', '판', int], ['v', '평균 등수', one], ['top4', '4등 안', pct], ['first', '1등', pct]],
  splits: { good: '4등 안에 든 바로 다음 판', bad: '5등 아래이던 바로 다음 판' },
};
/** 더블업은 두 명이 한 편이라 넷 중 둘까지가 위 */
const DOUBLE = JSON.parse(JSON.stringify(TFT).replaceAll('4등 안', '2등 안').replaceAll('5등 아래', '3등 아래'));
const PAIRS = { ...TFT, tiles: TFT.tiles.map((x, i) => [DOUBLE.tiles[i][0], ...x.slice(1)]), more: TFT.more.map((x, i) => [DOUBLE.more[i][0], ...x.slice(1)]), chars: TFT.chars.map((x, i) => [x[0], DOUBLE.chars[i][1], x[2]]), hint: DOUBLE.hint, splits: DOUBLE.splits };
const specOf = (game, ask) => (game === 'lol' ? LOL : ask.q === 'double' ? PAIRS : TFT);
const DAYS = {
  maple: { what: '얻은 경험치', say: eok, did: '사냥한 날', most: '많이 얻은 날', tiles: [['모두 얻은 것', 'sum'], ['하루 평균', 'avg'], ['가장 많이 얻은 날', 'best'], ['하루 1등', 'firsts'], ['이어서 사냥', 'run']] },
  steam: { what: '한 시간', say: hours, did: '게임한 날', most: '오래 한 날', tiles: [['모두 한 시간', 'sum'], ['하루 평균', 'avg'], ['가장 오래 한 날', 'best'], ['하루 1등', 'firsts'], ['이어서 켬', 'run']] },
  loa: { what: '오른 레벨', say: (v) => (v ? `+${lvl(v)}` : '0'), did: '오른 날', most: '많이 오른 날', tiles: [['지금 레벨', 'lv'], ['오른 레벨', 'sum'], ['가장 많이 오른 날', 'best'], ['오른 날', 'on'], ['하루 1등', 'firsts']] },
};

const section = (title, note, html, side = '') => `<section class="dp-sec"><div class="dp-hd"><h2>${title}</h2>${note ? `<small>${note}</small>` : ''}${side}</div>${html}</section>`;
const tile = (label, big, sub) => `<div><dt>${label}</dt><dd><strong>${big}</strong>${sub ? `<small>${sub}</small>` : ''}</dd></div>`;
const bar = (share) => `<span class="dp-bar" aria-hidden="true"><i style="width:${Math.min(100, Math.max(0, share * 100)).toFixed(0)}%"></i></span>`;
const table = (cls, heads, rows) => `<table class="dp-t ${cls}"><thead><tr>${heads.map((h) => (h.startsWith('<th') ? h : `<th scope="col">${h}</th>`)).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
/** 더 보기. at = ui.deep.n 의 이름 */
const more = (at, shown, all) => (all > shown ? `<button type="button" class="h-less" data-key="deep:n:${at}">${all - shown}개 더 보기</button>` : '');

/** 조건 줄. 보이는 값은 주소의 것 (누르자마자 바뀌게) */
function filters(d, ask, name) {
  const days = d.game === 'maple' || d.game === 'steam' || d.game === 'loa', has = (id) => d.people.includes(id) || id === d.id;
  const chip = (k, v, say) => `<button type="button" data-key="deep:set:${k}:${esc(v)}" aria-pressed="${String(ask[k]) === String(v)}">${say}</button>`;
  const group = (label, html) => `<div role="group" aria-label="${label}"><small>${label}</small>${html}</div>`;
  const pick = (k, label, list) => `<select data-key="deep:pick:${k}" aria-label="${label}">${list.map(([v, say]) => `<option value="${esc(v)}"${String(ask[k]) === String(v) ? ' selected' : ''}>${esc(say)}</option>`).join('')}</select>`;
  const choose = (k, label, list) => group(label, list.length > CHIPS_MAX + 1 ? pick(k, label, list) : list.map(([v, say]) => chip(k, v, esc(say))).join(''));
  const people = Object.keys(d.members).filter(has), others = people.filter((id) => id !== ask.id);
  const months = [];
  if (d.from) for (let m = d.today.slice(0, 7); m >= d.from.slice(0, 7); m = shiftDate(`${m}-01`, -1).slice(0, 7)) months.push([m, month(m, d.today)]);
  const years = [...new Set(months.map(([m]) => m.slice(0, 4)))].map((y) => [y, `${y}년`]);
  const whole = !/^(?:[wm]|s\d*)$/.test(ask.t) && !/^\d{4}/.test(ask.t);
  const span = [['w', '7일'], ['m', '30일'], ...(d.season ? [['s', '시즌']] : []), ...(/^s\d/.test(ask.t) ? [[ask.t, `시즌 ${ask.t.slice(1)}`]] : [])].map(([v, say]) => chip('t', v, say)).join('') + `<button type="button" data-key="deep:set:t:" aria-pressed="${whole}">전체</button>`
    + (months.length > 1 ? pick('t', '달이나 해', [['', '달, 해 고르기'], ...years, ...months]).replace('<select', `<select${/^\d{4}/.test(ask.t) ? ' class="on"' : ''}`) : '');
  const kinds = !days && d.kinds.length > 1 ? group('종류', chip('q', '', d.out ? '섞어서' : '모두') + (ask.q === 'rift' ? chip('q', 'rift', '랭크와 일반') : '') + Object.entries(KIND[d.game]).filter(([k]) => d.kinds.includes(k)).map(([k, say]) => chip('q', k, say)).join('')) : '';
  const off = (k, say) => `<button type="button" class="x" data-key="deep:set:${k}:" aria-label="${say} 조건 빼기">${say}<span aria-hidden="true">×</span></button>`;
  const added = [ask.c ? off('c', esc(d.of[ask.c]?.name ?? '고른 것')) : '', !days && ask.h !== '' ? off('h', BAND[ask.h] ?? '시간대') : '', ask.y !== '' ? off('y', `${WEEK[ask.y] ?? ''}요일`) : ''].join('');
  return `<div class="dp-ask">${people.length > 1 ? group('사람', pick('id', '사람', people.map((id) => [id, d.members[id].name]))) : ''}${group('기간', span)}${kinds}${others.length ? choose('f', days ? '견줄 친구' : (d.game === 'lol' ? LOL : TFT).near, [['', days ? '모두' : '상관없음'], ...others.map((id) => [id, name(id)])]) : ''}${added ? `<div role="group" aria-label="더한 조건">${added}</div>` : ''}</div>`;
}

function stats(d, spec, against, ask) {
  const s = d.stat, v = d.vs?.stat ?? {}, sub = (k, say) => (v[k] === undefined ? '' : `${against} ${say(v[k])}`);
  const won = Math.round(s.v * s.n), under = d.game === 'lol' ? `${won}승 ${s.n - won}패` : `${ask.q === 'double' ? 2 : 4}등 안 ${Math.round(s.top4 * s.n)}판`;
  const small = spec.more.filter(([, k]) => s[k] !== undefined);
  return `<dl class="dp-top">${spec.tiles.map(([label, k, say]) => tile(label, say(s[k]), k === 'n' ? under : sub(k, say))).join('')}</dl><dl class="dp-more">${small.map(([label, k, say]) => tile(label, say(s[k]), sub(k, say))).join('')}</dl>`;
}

/** 막대. list = [{ v, hi, title, key? }] */
function chart(list, line, ends) {
  const top = Math.max(...list.map((x) => x.v ?? 0), 0) || 1;
  const cols = list.map((x) => { const inner = `<i style="height:${Math.max(0, (x.v ?? 0) / top * 100).toFixed(1)}%"></i>`, at = `class="${x.hi ? 'hi' : ''}${x.v == null ? ' no' : ''}" title="${esc(x.title)}"`; return x.key ? `<button type="button" tabindex="-1" data-key="${esc(x.key)}" ${at}>${inner}</button>` : `<span ${at}>${inner}</span>`; }).join('');
  const mark = line && line.v > 0 && line.v <= top ? `<div class="dp-avg${line.v / top > 0.86 ? ' low' : ''}" style="bottom:${(line.v / top * 100).toFixed(1)}%"><span>${line.say}</span></div>` : '';
  return `<div class="dp-bars" role="img" aria-label="${esc(ends.join('부터 '))}까지 막대 ${list.length}개">${cols}${mark}</div><div class="dp-ax" style="max-width:${list.length * 47}px"><span>${ends[0]}</span>${list.length > 1 ? `<span>${ends[1]}</span>` : ''}</div>`;
}

function plays(d, ask, ui, name, kit) {
  const lol = d.game === 'lol', spec = specOf(d.game, ask), my = ui.deep ?? {}, n = my.n ?? {};
  const against = !d.vs ? '' : d.vs.k === 'without' ? `${esc(name(d.ask.f))} 없을 때` : d.vs.n > 1 ? '친구 평균' : '친구';
  const icon = (c) => (d.of[c]?.icon ? `<img src="${esc(d.of[c].icon)}" alt="" loading="lazy">` : '<i class="dp-no"></i>'), champ = (c) => esc(d.of[c]?.name ?? '모르는 챔피언');
  const metrics = spec.bars.filter(([, , of]) => d.plays.some((g) => of(g) !== null)), [mk, , of, say] = metrics.find(([k]) => k === my.m) ?? metrics[0];
  const list = [...d.plays].reverse(), known = list.map(of).filter((v) => v !== null), avg = known.reduce((a, b) => a + b, 0) / (known.length || 1);
  const when = (at) => `${day(dayOf(at), d.today)} ${hhmm(at)}`;
  const tabs = `<div class="dp-tabs" role="group" aria-label="막대로 볼 것">${metrics.map(([k, label]) => `<button type="button" data-key="deep:m:${k}" aria-pressed="${k === mk}">${label}</button>`).join('')}</div>`;
  const bars = section('판마다', `${spec.hint}${d.stat.n > list.length ? `, 최근 ${list.length}판` : ''}`, chart(list.map((g) => { const v = of(g); return { v, hi: g.good, title: `${when(g.at)}${lol ? `, ${d.of[g.c]?.name ?? ''}` : ''}, ${v === null ? '못 잼' : say(v, g)}`, key: `deep:bar:${g.id}` }; }), { v: avg, say: `평균 ${say(avg)}` }, [day(dayOf(list[0].at), d.today), day(dayOf(list.at(-1).at), d.today)]), tabs);

  // 챔피언
  const o = spec.chars.some(([k]) => k === my.o) ? my.o : 'n', low = !lol && o === 'v', shown = ROWS_SHOWN + ROWS_SHOWN * (n.c ?? 0);
  const enough = (x) => o === 'n' || x.n >= FEW, chars = [...d.chars].sort((a, b) => enough(b) - enough(a) || (low ? a[o] - b[o] : b[o] - a[o]) || b.n - a.n);
  const charRows = chars.slice(0, shown).map((x) => `<tr class="go${ask.c === x.c ? ' on' : ''}${x.n < FEW ? ' few' : ''}"><th scope="row"><button type="button" data-key="${flip('c', x.c)}" aria-pressed="${ask.c === x.c}">${icon(x.c)}<span>${champ(x.c)}</span></button></th>${spec.chars.map(([k, , f]) => `<td>${k === 'v' && lol ? bar(x.v) : ''}${f(x[k])}</td>`).join('')}</tr>`);
  const charTable = d.chars.length ? section('챔피언', lol ? '누르면 그 챔피언 판만' : '마지막 판에 있던 것, 누르면 그 판만', table('c', ['챔피언', ...spec.chars.map(([k, label]) => `<th scope="col" aria-sort="${o === k ? (low ? 'ascending' : 'descending') : 'none'}"><button type="button" data-key="deep:o:${k}">${label}${o === k ? `<span aria-hidden="true">${low ? ' ↑' : ' ↓'}</span>` : ''}</button></th>`)], charRows) + more('c', shown, chars.length)) : '';

  // 친구
  const score = (x) => `${x.a} : ${x.b}`, third = lol ? '내 KDA' : '누가 위', pals = d.pals;
  const palRows = pals.slice(0, ROWS_SHOWN + ROWS_SHOWN * (n.f ?? 0)).map((x) => `<tr class="go${ask.f === x.id ? ' on' : ''}${x.n < FEW ? ' few' : ''}"><th scope="row"><button type="button" data-key="${flip('f', x.id)}" aria-pressed="${ask.f === x.id}">${kit.face(x.id)}<span>${esc(name(x.id))}</span></button></th><td>${x.n}</td><td>${spec.say(x.v)}</td>${lol ? `<td>${one(x.kda)}</td>` : ''}<td>${score(x)}</td></tr>`);
  if (d.alone) palRows.push(`<tr class="${d.alone.n < FEW ? 'few' : ''}"><th scope="row"><span class="dp-lone">친구 없이</span></th><td>${d.alone.n}</td><td>${spec.say(d.alone.v)}</td>${lol ? `<td>${one(d.alone.kda)}</td>` : ''}<td></td></tr>`);
  const palTable = pals.length ? section(lol ? '누구와 할 때' : '누구와 만났을 때', `누르면 ${lol ? '같은 편이던' : '만난'} 판만`, table('f', [spec.near, '판', spec.rate, ...(lol ? [third, '피해 앞선 판'] : [third])], palRows) + more('f', ROWS_SHOWN + ROWS_SHOWN * (n.f ?? 0), pals.length)) : '';

  // 언제 잘하나
  const cell = (label, x, extra = '', key = '', on = false) => { const inner = `<small>${label}</small><b>${spec.say(x.v)}</b><small>${x.n}판${extra}</small>`; return `<li class="${x.n < FEW ? 'few' : ''}">${key ? `<button type="button" data-key="${key}" aria-pressed="${on}">${inner}</button>` : `<div>${inner}</div>`}</li>`; };
  const bands = d.bands.map((x) => cell(`<span title="${BAND_SAY[x.h]}">${BAND[x.h]}</span>`, x, '', flip('h', x.h), String(ask.h) === String(x.h))).join('');
  const week = [1, 2, 3, 4, 5, 6, 0].flatMap((y) => { const x = d.days.find((z) => z.y === y); return x ? [cell(`${WEEK[y]}요일`, x, '', flip('y', y), String(ask.y) === String(y))] : []; }).join('');
  const splits = d.splits.filter((x) => spec.splits[x.k]).map((x) => cell(spec.splits[x.k], x)).join(''), sizes = d.splits.filter((x) => !spec.splits[x.k]).map((x) => cell(x.k === 'with0' ? '친구 없이' : `친구 ${x.k.slice(4)}명과`, x)).join('');
  const times = section(lol ? '언제 이기나' : '언제 잘하나', `${spec.rate}, 시간대와 요일은 누르면 그때 한 판만`, `<ul class="dp-q">${bands}</ul><ul class="dp-q w">${week}</ul><ul class="dp-q">${splits}</ul><ul class="dp-q">${sizes}</ul>`);

  // 판 목록. 처음에는 맨 위 판을 펼침
  const at = list.length - 1 - list.findIndex((g) => g.id === my.g), found = list.some((g) => g.id === my.g), rows = Math.max(LOG_SHOWN + LOG_SHOWN * (n.g ?? 0), found ? at + 1 : 0);
  const seat = (p) => `<li class="${p.id === d.id ? 'me' : ''}">${lol ? icon(p.c) : kit.face(p.id)}<div><b>${esc(name(p.id))}</b>${lol ? `<small>${champ(p.c)}, ${p.k} / ${p.d} / ${p.a}</small><small>피해 ${int(p.dm)}, 편에서 ${p.dr}등${p.ping === undefined ? '' : `, 물음표 핑 ${p.ping}번`}</small>` : `<small>${p.p}등${p.y ? `, 레벨 ${p.y[1]}, 준 피해 ${int(p.y[3])}` : ''}</small>${units(p.u)}`}</div></li>`;
  const units = (u) => (u.length ? `<span class="dp-us">${u.map(([c, s]) => `<span title="${champ(c)}${s > 1 ? ` ${s}성` : ''}"${s > 2 ? ' class="s3"' : ''}>${d.of[c]?.icon ? `<img src="${esc(d.of[c].icon)}" alt="${champ(c)}" loading="lazy">` : champ(c).slice(0, 2)}</span>`).join('')}</span>` : '');
  const log = d.plays.slice(0, rows).map((g, i) => {
    const open = my.g === undefined ? i === 0 : my.g === g.id, mates = lol ? g.seats.filter((s) => s.t === g.t) : g.seats, foes = lol ? g.seats.filter((s) => s.t !== g.t) : [];
    const cols = lol ? [`<b class="${g.good ? 'up' : ''}">${g.good ? '승' : '패'}</b>`, `${g.k} / ${g.d} / ${g.a}`, int(g.dm), `${Math.round(g.s / 60)}분`] : [units(g.u), `${g.y ? g.y[1] : ''}`, `${g.y ? int(g.y[3]) : ''}`];
    return `<tr class="go${open ? ' open' : ''}" data-play="${esc(g.id)}"><th scope="row"><button type="button" data-key="deep:g:${esc(g.id)}" aria-expanded="${open}">${lol ? `${icon(g.c)}<span>${champ(g.c)}</span>` : `<b class="dp-p${g.good ? ' up' : ''}">${g.p}등</b>`}</button></th>${cols.map((c) => `<td>${c}</td>`).join('')}<td class="dp-when">${lol ? QUEUE[g.q] : KIND.tft[g.q]}, ${when(g.at)}</td></tr>`
      + (open ? `<tr class="dp-det"><td colspan="${cols.length + 2}"><ul>${[{ ...g, id: d.id }, ...mates].map(seat).join('')}</ul>${foes.length ? `<p>상대 편</p><ul>${foes.map(seat).join('')}</ul>` : ''}</td></tr>` : '');
  });
  const logTable = section(`이 조건의 판 ${d.stat.n}개`, `누르면 그 판의 친구들 성적까지${d.stat.n > d.plays.length ? `, 최근 ${d.plays.length}판만 보임` : ''}`, table('g', lol ? ['챔피언', '결과', '처치 / 죽음 / 도움', '피해', '길이', '언제'] : ['등수', '<th scope="col" class="l">챔피언</th>', '레벨', '준 피해', '언제'], log) + more('g', rows, d.plays.length));
  return `${stats(d, spec, against, ask)}${bars}<div class="dp-two">${charTable}${palTable}</div>${times}${logTable}`;
}

/** 막대가 너무 많으면 이레나 달로 묶음 */
function packed(days) {
  const size = days.length <= BARS_MAX ? '' : days.length <= BARS_MAX * 7 ? 'week' : 'month';
  if (!size) return { size, list: days };
  const out = [];
  days.forEach((x, i) => {
    const key = size === 'month' ? x.d.slice(0, 7) : String(Math.floor((days.length - 1 - i) / 7)), last = out.at(-1);
    if (last?.key === key) { last.v += x.v; last.to = x.d; } else out.push({ key, d: x.d, to: x.d, v: x.v });
  });
  return { size, list: out };
}

function daily(d, ask, ui, name, kit) {
  const spec = DAYS[d.game], my = ui.deep ?? {}, n = my.n ?? {}, s = d.stat, v = d.vs?.stat ?? {}, say = spec.say;
  const against = !d.vs ? '' : d.vs.k === 'one' ? esc(name(d.ask.f)) : d.vs.n > 1 ? '친구 평균' : '친구';
  const sub = (k, f) => (v[k] === undefined ? '' : `${against} ${f(v[k])}`), days = (x) => `${Math.round(x)}일`;
  const values = {
    sum: () => [say(s.sum), `${s.n}일 동안`], avg: () => [say(s.avg), sub('avg', say)], best: () => [s.best > 0 ? say(s.best) : '-', s.bestDay ? day(s.bestDay, d.today) : ''],
    firsts: () => [`${s.firsts}번`, `${s.raced}일 중`], run: () => [days(s.run), `${spec.did} ${s.on}일`], on: () => [days(s.on), `${s.n}일 중`], lv: () => [lvl(s.lv), ''],
  };
  const app = d.game === 'steam' && ask.c ? d.of[ask.c]?.name : '', tiles = spec.tiles.filter(([, k]) => s && s[k] !== undefined);
  const top = !s ? '<p class="dp-none">이 조건에 맞는 날 없음</p>' : `<dl class="dp-top">${tiles.map(([label, k]) => tile(label, ...values[k]())).join('')}</dl>`;
  const { size, list } = packed(d.days), firstsShown = s?.firsts !== undefined && !size;
  const bars = !s ? '' : section(size === 'week' ? '이레마다' : size ? '달마다' : '날마다', [app ? esc(app) : '', firstsShown ? '밝은 막대가 친구 중 1등이던 날' : size === 'month' ? '누르면 그 달만' : '', '오른쪽이 최근'].filter(Boolean).join(', '), chart(list.map((x) => ({
    v: x.v, hi: size ? false : x.at === 1, title: `${size === 'month' ? month(x.key, d.today) : `${day(x.d, d.today)}${x.to && x.to !== x.d ? `부터 ${day(x.to, d.today)}` : ` ${WEEK[wday(x.d)]}요일`}`}, ${x.v ? say(x.v) : '없음'}`, ...(size === 'month' ? { key: `deep:set:t:${x.key}` } : {}),
  })), size || v.avg === undefined ? null : { v: v.avg, say: `${against} ${say(v.avg)}` }, [day(d.days[0].d, d.today), day(d.days.at(-1).d, d.today)]));

  const total = d.game === 'steam' && ask.c, lv = d.pals.some((x) => x.lv !== undefined), got = (x) => (x.got ? `${x.got[0]} / ${x.got[1]}` : '');
  const palRows = d.pals.slice(0, ROWS_SHOWN + ROWS_SHOWN * (n.f ?? 0)).map((x) => `<tr class="go${x.id === d.id ? ' on' : ''}"><th scope="row"><button type="button" data-key="deep:set:id:${esc(x.id)}"${x.id === d.id ? ' aria-current="true"' : ''}>${kit.face(x.id)}<span>${esc(name(x.id))}</span></button></th>${lv ? `<td>${x.lv === undefined ? '' : lvl(x.lv)}</td>` : ''}<td>${x.sum ? say(x.sum) : '-'}</td><td>${x.avg ? say(x.avg) : '-'}</td><td>${x.best ? say(x.best) : '-'}</td><td>${days(x.on)}</td>${total ? `<td>${x.all === undefined ? '' : hours(x.all)}</td><td>${got(x)}</td>` : ''}</tr>`);
  const palTable = d.pals.length ? section('친구와 견주기', '누르면 그 친구 기록으로', table('f', ['이름', ...(lv ? ['레벨'] : []), '모두', '하루 평균', '최고', spec.did, ...(total ? ['산 뒤로 모두', '업적'] : [])], palRows) + more('f', ROWS_SHOWN + ROWS_SHOWN * (n.f ?? 0), d.pals.length)) : '';

  const most = Math.max(...d.week.map((x) => x.v), 0) || 1, week = d.week.length ? section('요일', '하루 평균, 누르면 그 요일만', table('w', ['요일', '하루 평균'], [1, 2, 3, 4, 5, 6, 0].flatMap((y) => { const x = d.week.find((z) => z.y === y); return x ? [`<tr class="go${String(ask.y) === String(y) ? ' on' : ''}"><th scope="row"><button type="button" data-key="${flip('y', y)}" aria-pressed="${String(ask.y) === String(y)}">${WEEK[y]}요일</button></th><td>${bar(x.v / most)}${x.v ? say(x.v) : '-'}</td></tr>`] : []; }))) : '';
  const shown = ROWS_SHOWN + ROWS_SHOWN * (n.c ?? 0), past = d.apps.some((x) => x.all !== undefined);
  const apps = d.apps.length ? section('게임', '누르면 그 게임만', table('c', ['게임', '이 기간', '한 날', ...(past ? ['산 뒤로 모두', '업적'] : [])], d.apps.slice(0, shown).map((x) => `<tr class="go${ask.c === x.c ? ' on' : ''}"><th scope="row"><button type="button" data-key="${flip('c', x.c)}" aria-pressed="${ask.c === x.c}">${d.of[x.c]?.icon ? `<img class="wide" src="${esc(d.of[x.c].icon)}" alt="" loading="lazy">` : ''}<span>${esc(d.of[x.c]?.name ?? '이름 모르는 게임')}</span></button></th><td>${x.v ? hours(x.v) : '-'}</td><td>${x.n ? days(x.n) : '-'}</td>${past ? `<td>${x.all === undefined ? '' : hours(x.all)}</td><td>${got(x)}</td>` : ''}</tr>`)) + more('c', shown, d.apps.length)) : '';
  const best = d.days.filter((x) => x.v > 0).sort((a, b) => b.v - a.v || b.d.localeCompare(a.d)), row = LOG_SHOWN + LOG_SHOWN * (n.g ?? 0), placed = best.some((x) => x.at), lvs = best.some((x) => x.lv !== undefined);
  const days5 = best.length ? section(spec.most, `${best.length}일`, table('g', ['날', spec.what, ...(lvs ? ['그날 레벨'] : []), ...(placed ? ['그날 등수'] : [])], best.slice(0, row).map((x) => `<tr><th scope="row">${day(x.d, d.today)} ${WEEK[wday(x.d)]}요일</th><td>${say(x.v)}</td>${lvs ? `<td>${lvl(x.lv)}</td>` : ''}${placed ? `<td${x.at === 1 ? ' class="up"' : ''}>${x.at ? `${x.at}등` : ''}</td>` : ''}</tr>`)) + more('g', row, best.length)) : '';
  const path = d.game === 'maple' && s ? growth(visible().filter((m) => d.people.includes(m.id)), d.id, d.ask.f, d.days[0].d, d.days.at(-1).d, my.m) : '';
  return `${top}${bars}${path}<div class="dp-two">${d.game === 'steam' ? `${apps}${palTable}` : `${palTable}${week}`}</div>${d.game === 'steam' ? `<div class="dp-two">${days5}${week}</div>` : days5}`;
}

/** 상세 한 장. d = 받은 묶음 (null 받는 중, { error }), ask = 주소의 조건 */
export function deepPage(game, d, ask, ui) {
  // 서버가 뺀 조건은 화면에서도 뺌. 받는 중에는 누른 것이 바로 보이게 주소의 것
  if (d?.ask && !d.wait) ask = { ...ask, q: d.ask.q, f: d.ask.f, ...(/^s/.test(ask.t) ? { t: d.ask.t } : {}) };
  const back = `<a class="u-ar" href="${gameHash(game)}${deepWhen(d?.ask?.t) ? `?p=${deepWhen(d.ask.t)}` : ''}" data-key="deep:back" aria-label="${TABLE[game].short} 화면으로 돌아가기" title="돌아가기">‹</a>`;
  if (!d || d.error) return `<div class="h-in dp-in"><div class="dp-bare">${back}<h1>${d ? (d.gone ? '이 방에서 볼 수 없는 기록' : '기록 받기 실패') : '받는 중'}</h1></div>${d && !d.gone ? '<button type="button" class="h-btn" data-key="deep:retry">다시 받기</button>' : d ? '' : '<div class="h-sk"></div><div class="h-sk"></div><div class="h-sk"></div>'}</div>`;
  const name = (id) => d.members[id]?.name ?? '', kit = { face: (id) => faceAvatar({ ...d.members[id], id }) }, me = d.members[d.id];
  const art = game === 'maple' ? `<img class="bg field" src="${townOf(visible().find((m) => m.id === d.id)?.series?.at(-1)?.lv)}" alt="">${me.image ? `<img class="ch" src="${esc(me.image + poseOf(me))}" alt="">` : ''}` : d.art ? `<img class="bg${game === 'loa' ? ' body' : ''}" src="${esc(d.art)}" alt="">` : '';
  const title = `<div class="dp-art${art ? '' : ' none'}">${art}<div class="h-in">${back}<h1 tabindex="-1" data-key="deep:title"><small>${TABLE[game].short} 상세${ask.c && d.of[ask.c] ? `, ${esc(d.of[ask.c].name)}` : ''}</small>${esc(me.name)}</h1>${sendButton('deep:send', ui.sent === 'deep')}</div></div>`;
  const body = game === 'lol' || game === 'tft' ? (d.stat ? plays(d, ask, ui, name, kit) : `<p class="dp-none">${d.from ? '이 조건에 맞는 판 없음' : '아직 받은 판 없음'}</p>`) : d.from || d.pals.length || d.apps.length ? daily(d, ask, ui, name, kit) : '<p class="dp-none">기록 이틀째부터 나옴</p>';
  const note = [d.from ? `${day(d.from, d.today)}부터 남은 기록` : '', d.out && !ask.q ? `섞어서 볼 때는 등수 체계가 다른 더블업과 기타 ${d.out}판을 뺌` : '', d.vs?.k === 'friends' && (game === 'lol' || game === 'tft') ? '친구 평균은 같은 조건으로 5판 이상 한 친구끼리' : ''].filter(Boolean).join('. ');
  return `${title}<div class="h-in dp-in">${filters(d, ask, name)}<div class="dp-body${d.wait ? ' wait' : ''}" aria-busy="${Boolean(d.wait)}">${body}</div>${note ? `<p class="dp-note">${note}</p>` : ''}</div>`;
}

/** 카드 안의 이름이나 줄을 상세로 가는 링크로. 모의 방이면 글만 */
export const deepLink = (html, game, id, more) => { const to = deepHash(game, id, more); return to ? `<a class="dp-row" href="${esc(to)}" data-key="deep:open">${html}</a>` : html; };
/** 순위 아래에 고른 친구의 상세로 가는 단추 */
export const deepButton = (game, m, more) => { const to = deepHash(game, m.id, more); return to ? `<a class="h-btn dp-go" href="${esc(to)}" data-key="deep:open">${esc(m.name)} 통계 자세히</a>` : ''; };
