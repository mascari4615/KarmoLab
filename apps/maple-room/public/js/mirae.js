// 미래시 달력 (/mirae). 자료는 서버가 셸의 #data 에 넣어 줌 (src/routes/mirae.ts)
// - 자료 모양의 정본은 apps/mirae/core/contract.mjs. 여기에는 게임 이름을 적지 않음
// - 못 받았으면 (null) 셸에 있는 안내를 그대로 둠
const DATA = JSON.parse(document.getElementById('data').textContent);
if (DATA) start();

function start() {
  const DAY = 864e5,
    WD = '일월화수목금토',
    KIND = { pickup: '픽업', event: '이벤트', version: '업데이트' },
    ORDER = ['pickup', 'version', 'event', 'battle', 'etc'];
  const $ = (s) => document.querySelector(s),
    esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
    link = (u) => (/^https:\/\//.test(u) ? esc(u) : '#');
  const ms = (s) => Date.parse(s.length === 10 ? s + 'T00:00+09:00' : s),
    kst = (t) => new Date(t + 9 * 36e5).toISOString(),
    day = (s) => kst(ms(s)).slice(0, 10);
  const add = (d, n) => kst(ms(d) + n * DAY).slice(0, 10),
    diff = (a, b) => Math.round((ms(day(a)) - ms(day(b))) / DAY),
    wday = (d) => new Date(d + 'T00:00Z').getUTCDay();
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`,
    kd = (d) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`,
    clock = (s) => (s.length > 10 ? kst(ms(s)).slice(11, 16) : '');
  const lastDay = (s) => (s.length === 10 ? s : kst(ms(s) - 5 * 36e5 - 1).slice(0, 10)); // 새벽 5시까지 끝나면 전날까지
  const NOW = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.exec(new URLSearchParams(location.search).get('today'))?.[0],
    T = NOW ? ms(NOW) + 20 * 36e5 : Date.now(),
    TODAY = kst(T).slice(0, 10);
  const store = {
    get: (k) => {
      try {
        return localStorage.getItem('maple-room-mirae-' + k);
      } catch {
        return null;
      }
    },
    set: (k, v) => {
      try {
        localStorage.setItem('maple-room-mirae-' + k, v);
      } catch {}
    },
  };
  const kept = () => {
    try {
      return JSON.parse(store.get('off') || '[]');
    } catch {
      return []; // 깨진 저장값
    }
  };
  const off = new Set(kept()),
    REST = new Set(DATA.rest), // 공휴일
    hue = (d) => (wday(d) === 0 || REST.has(d) ? 'sun' : wday(d) === 6 ? 'sat' : ''),
    GAMES = DATA.games,
    age = (g) => (GAMES[g].ok ? (T - ms(GAMES[g].ok)) / DAY : 99);
  // d: 놓을 날. at: 처음 예측한 날. 예측한 날이 지났으면 범위가 끝날 때까지 오늘 자리에 둠
  // 14일 넘게 확인 못 한 게임은 예측을 내림. 확정은 끝날 때까지 둠
  const ITEMS = Object.entries(GAMES).flatMap(([g, v]) =>
    v.items
      .map((x) => {
        const d = day(x.start);
        return { ...x, g, d: x.weeks && d < TODAY ? TODAY : d, at: x.weeks && add(d, -(x.moved ?? 0)) };
      })
      .filter((x) => x.sure || (age(g) < 14 && (!x.at || diff(x.d, x.at) <= 7 * x.weeks))),
  );
  const nextVersion = (g) => ITEMS.find((x) => x.g === g && x.kind === 'version' && x.d >= TODAY);
  /** 끝이 글로만 있는 것은 두 달, 또는 그다음 버전 날이 지나면 끝난 것으로 봄 */
  const over = (x) =>
    x.end
      ? x.end.length > 10
        ? ms(x.end) <= T
        : x.end < TODAY
      : x.endText
        ? diff(TODAY, x.d) > 60 ||
          GAMES[x.g].items.some((v) => v.kind === 'version' && day(v.start) > x.d && day(v.start) < TODAY)
        : x.d < TODAY;
  // 새벽에 끝나면 전날까지, 낮에 끝나면 그날 몇 시까지인지
  const hour = (s) => (s.length > 10 ? +clock(s).slice(0, 2) : 0),
    noon = (s) => (hour(s) >= 5 && hour(s) < 22 ? ' ' + clock(s) : ''),
    left = (x) => (x.end ? diff(lastDay(x.end), TODAY) : 99);

  // Lucide calendar (ISC). 게임 아이콘도 없을 때만
  const BLANK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2v4M16 2v4M3 10h18"/><rect width="18" height="18" x="3" y="4" rx="2"/></svg>';
  const img = (src, cls = '') => `<img${cls && ` class="${cls}"`} src="${esc(src)}" alt="" loading="lazy" decoding="async">`;
  /** 게임 표시: 앱 아이콘, 못 받았으면 색 점 */
  const mark = (g) => (GAMES[g].icon ? img(GAMES[g].icon, 'gi') : '<i class="gi"></i>'),
    /** 일정의 작은 그림: 얼굴이나 보스, 배너, 없으면 그 게임의 아이콘 */
    pic = (x) => `<span class="ic">${x.names[0]?.img || x.art || GAMES[x.g].icon ? img(x.names[0]?.img ?? x.art ?? GAMES[x.g].icon) : BLANK}</span>`;
  const nameless = (x) => x.note ?? '이름 확인 안 됨',
    said = (x) => x.names.map((n) => n.short ?? n.text).join(', ') || nameless(x),
    /** 버전과 함께 끝나는 것은 다음 버전 날로 셈 */
    ending = (x) => {
      const next = /^버전/.test(x.endText ?? '') && nextVersion(x.g);
      return next ? `D-${diff(next.d, TODAY)}${next.sure ? '' : '쯤'}` : (x.endText ?? '');
    },
    /** 남은 날. 끝이 글로만 있으면 그 글 */
    dday = (x) =>
      !x.end ? ending(x) : left(x) > 0 ? `D-${left(x)}` : `오늘${left(x) < 0 ? ' ' + clock(x.end) : noon(x.end)}까지`,
    until = (x) => (!x.sure ? '' : x.end ? `~${md(lastDay(x.end))}` : (x.endText ?? '')),
    widest = (L) => Math.max(0, ...L.map((x) => x.weeks ?? 0)),
    overdue = (L) => L.length > 0 && L.every((x) => x.at < TODAY), // 묶음에 든 것 모두 예측한 날이 지남
    first = (L) => L.map((x) => x.at).sort()[0],
    guess = (L) => (overdue(L) ? `${md(first(L))} 예측, 아직 안 열림` : `예측${widest(L) ? ` ±${widest(L)}주` : ''}`);

  /** 픽업을 한 줄로. 신규와 한정이 앞 */
  const people = (list) =>
    list
      .filter((x) => x.kind === 'pickup')
      .flatMap((x) => (x.names.length ? x.names : [{ text: nameless(x) }]).map((n) => ({ ...n, x })))
      .sort((a, b) => !!a.again - !!b.again || !!b.limited - !!a.limited);
  /** 얼굴 하나. 괄호 안 (옷) 은 이름 아래 작은 줄로 */
  const face = (n, when = '') => {
    const [, a, b] = /^([^(]+)(?:\((.+)\))?$/.exec(n.text) ?? [0, n.text],
      tag = [n.limited && '한정', n.again && '복각'].filter(Boolean).join(' ');
    return `<span class="fc${n.again ? ' re' : ''}${n.img ? '' : ' bare'}">${n.img ? `<span class="fi">${img(n.img)}${tag && `<i>${tag}</i>`}</span>` : ''}<span class="fn">${esc(a.trim())}${b ? `<small>${esc(b)}</small>` : ''}${!n.img && tag ? `<small>${tag}</small>` : ''}${when ? `<small class="wh">${esc(when)}</small>` : ''}</span></span>`;
  };
  /** 배너. 그림이 없으면 얼굴 하나둘을 크게 */
  const poster = (list, who, name) => {
    const x = list.find((x) => x.art);
    if (x) return `<span class="art">${x.logo ? img(x.art) + img(x.logo, 'lg') : img(x.art, 'bg') + img(x.art, 'fit')}</span>`; // 로고가 따로 없는 배너는 글자가 안 잘리게 통째로
    const big = who.filter((n) => n.img).slice(0, 2);
    return big.length ? `<span class="art solo">${big.map((n) => img(n.img)).join('')}${name ? `<b>${big.map((n) => esc(n.text)).join(', ')}</b>` : ''}</span>` : '';
  };
  /** 전투, 버전처럼 한 줄이면 되는 것 */
  const line = (x, when) =>
    `<span class="ln">${pic(x)}<span class="lt">${x.label ? `<small>${esc(x.label)}</small>` : ''}<b>${esc(said(x))}</b></span>${when ? `<span class="wh">${esc(when)}</span>` : ''}</span>`;
  const heading = (L, when = () => '') =>
    L.map((x) => `<b class="ti">${esc(said(x))}${x.names.some((n) => n.again) ? '<i>복각</i>' : ''}${when(x) ? `<i class="wh">${esc(when(x))}</i>` : ''}</b>`).join('');

  let CELLS, RUN, MONTH, DAYS;
  let only = store.get('only') === '1';
  /** 그림도 사람도 없어 한 줄이면 되는 것 */
  const minor = (x) => x.kind !== 'pickup' && !x.art;

  /** 지금 하는 것: 게임마다 한 장. 배너, 얼굴, 끝나는 날, 그다음에 올 픽업 */
  function nowCard(g) {
    const v = GAMES[g],
      L = [...(RUN.get(g) ?? [])].sort((a, b) => left(a) - left(b));
    if (!L.length) return '';
    const who = people(L),
      pick = L.filter((x) => x.kind === 'pickup'),
      events = L.filter((x) => x.art && x.kind === 'event'),
      // 배너와 제목이 같은 일정의 것이게: 픽업의 배너가 있으면 제목은 픽업의 이름
      top = pick.find((x) => x.art) ?? events[0],
      lead = top && top.kind !== 'pickup' ? top : null,
      // 끝나는 날이 다 같으면 배너 위에 하나, 다르면 저마다
      head = lead || pick.length ? [...(lead ? [lead] : []), ...pick] : [],
      ends = new Set(head.map(dday)),
      same = ends.size === 1 ? [...ends][0] : '',
      each = (x) => (same ? '' : dday(x)),
      // 새로 연 것과 그림 있는 것이 앞. 석 줄 뒤는 이름만
      rest = L.filter((x) => x !== lead && x.kind !== 'pickup').sort((a, b) => !!b.art - !!a.art || (a.d < b.d ? 1 : -1)),
      solo = !top && !lead && who.length > 0 && who.length <= 2 && who.every((n) => n.img),
      shut = same && head.some((x) => left(x) <= 3);
    // 다음 픽업, 없으면 다음 일정
    const soon = [...CELLS].flatMap(([d, m]) => [...m].filter(([q]) => q.replace('?', '') === g).map(([q, K]) => ({ d, K, f: q.endsWith('?') }))),
      next = soon.sort((a, b) => (a.d < b.d ? -1 : 1)).find((n) => people(n.K).length) ?? soon[0],
      then = next && people(next.K);
    return `<button class="card" data-tone="${esc(v.tone)}" data-open="now/${esc(g)}">${poster(top ? [top] : [], who, solo) || '<span class="art bare"></span>'}<span class="gm">${mark(g)}${esc(v.name)}</span>${same ? `<span class="dd${shut ? ' soon' : ''}">${esc(same)}</span>` : ''}<span class="cb">${lead ? heading([lead], each) : ''}${who.length && (!solo || !same) ? `<span class="fs">${who.map((n) => face(n, each(n.x))).join('')}</span>` : ''}${rest
      .slice(0, 3)
      .map((x) => line(x, dday(x) === same ? '' : dday(x)))
      .join('')}${rest.length > 3 ? `<span class="more">${rest.slice(3).map((x) => esc(said(x))).join(', ')}</span>` : ''}${
      next
        ? `<span class="nx"><small>다음</small>${then
            .filter((n) => n.img)
            .slice(0, 3)
            .map((n) => `<span class="ic">${img(n.img)}</span>`)
            .join('')}<b>${esc(then.length ? then.map((n) => n.text).join(', ') : said(next.K[0]))}</b><span class="wh">${md(next.d)}${next.f ? '쯤' : ''}</span></span>`
        : ''
    }</span></button>`;
  }
  /** 한 날짜, 한 게임. 이벤트와 그 픽업을 한 묶음으로. 확정과 예측은 따로 */
  function bundle(g, d, L) {
    const f = !L[0].sure,
      v = GAMES[g],
      who = people(L),
      main = L.filter((x) => !minor(x)),
      events = main.filter((x) => x.kind !== 'pickup'),
      small = L.filter(minor),
      art = poster([...events, ...main], who),
      tag = `<span class="gm">${mark(g)}${esc(v.short)}</span><span class="sr"> ${kd(d)} </span>`,
      ends = new Set(main.map(until)),
      end = ends.size === 1 ? [...ends][0] : '',
      open = clock(L[0].start),
      cls = `bd${f ? ' f' : ''}${art ? ' has' : ''}`,
      at = `data-tone="${esc(v.tone)}" data-open="${d < TODAY ? 'now' : d}/${esc(g)}${f ? '?' : ''}"`,
      right = `${f ? `<span class="gu">${guess(L)}</span>` : ''}${open ? `<span class="wh">${open}</span>` : ''}`;
    // 그림 없는 것뿐이면 낮은 줄로
    if (!main.length)
      return `<button class="${cls} low" ${at}><span class="bh">${tag}</span><span class="ls">${small.map((x) => line(x, until(x))).join('')}</span>${right ? `<span class="rt">${right}</span>` : ''}</button>`;
    return `<button class="${cls}" ${at}>${art}<span class="bb"><span class="bh">${tag}${right}${ends.size > 1 ? `<span class="wh each">${[...new Set(main.map((x) => `${esc(x.label ?? KIND[x.kind])} ${esc(until(x))}`))].join(', ')}</span>` : end ? `<span class="wh">${esc(end)}</span>` : ''}</span>${heading(events)}${who.length ? `<span class="fs">${who.map((n) => face(n)).join('')}</span>` : ''}${small.map((x) => line(x, until(x))).join('')}</span></button>`;
  }
  const monthOf = (d) => d.slice(0, 7),
    shift = (m, n) => monthOf(add(m + '-15', n * 30));
  /** 옆 달력. 칸에는 그날의 얼굴이나 배너 하나, 아래 점은 게임 */
  function mini() {
    const box = $('#mini');
    if (!box) return;
    // 이번 달은 이번 주부터
    const top = MONTH === monthOf(TODAY) ? TODAY : MONTH + '-01',
      from = add(top, -wday(top)),
      lastMonth = monthOf(DAYS.at(-1) ?? TODAY);
    let h = `<div class="mh">${step(-1, MONTH <= monthOf(TODAY))}<b>${title(MONTH)}</b>${step(1, MONTH >= lastMonth)}</div><div class="mg">`;
    h += [...WD].map((w, i) => `<span class="mw ${['sun', '', '', '', '', '', 'sat'][i]}">${w}</span>`).join('');
    for (let d = from; monthOf(d) <= MONTH; d = add(d, 1)) {
      const c = CELLS.get(d),
        n = +d.slice(8);
      if (monthOf(d) !== MONTH) h += '<span></span>';
      else if (!c) h += `<span class="md ${hue(d)}${d === TODAY ? ' td' : ''}${d < TODAY ? ' past' : ''}">${n}</span>`;
      else {
        const L = [...c.values()].flat(),
          src = people(L).find((n) => n.img)?.img ?? L.find((x) => x.art)?.art ?? L.find((x) => x.names[0]?.img)?.names[0].img ?? GAMES[L[0].g].icon;
        h += `<a class="md on ${hue(d)}${d === TODAY ? ' td' : ''}${L.every((x) => !x.sure) ? ' f' : ''}" href="#d${d}" data-tone="${esc(GAMES[L[0].g].tone)}" aria-label="${kd(d)}">${src ? img(src) : ''}<b>${n}</b><span class="dots">${[...new Set([...c.keys()].map((q) => q.replace('?', '')))].map((g) => `<i data-tone="${esc(GAMES[g].tone)}"></i>`).join('')}</span></a>`;
      }
    }
    box.innerHTML = h + '</div>';
  }
  /** 달 이름. 올해가 아니면 해도 */
  const title = (m) => `${m.slice(0, 4) === TODAY.slice(0, 4) ? '' : `${m.slice(0, 4)}년 `}${+m.slice(5)}월`;
  /** 달력의 한 묶음: 배너나 얼굴, 이름, 끝나는 날 */
  function tile(g, d, L) {
    const f = !L[0].sure,
      who = people(L),
      events = L.filter((x) => x.kind === 'event' && x.art),
      small = L.filter((x) => x.kind !== 'pickup' && !events.includes(x)),
      art = events[0] ?? L.find((x) => x.art),
      ends = new Set(L.map(until));
    return `<button class="tl${f ? ' f' : ''}" data-tone="${esc(GAMES[g].tone)}" data-open="${d < TODAY ? 'now' : d}/${esc(g)}${f ? '?' : ''}"><span class="sr">${esc(GAMES[g].name)} ${kd(d)} </span>${art ? poster([art], []) : ''}<span class="tb">${who.some((n) => n.img) ? `<span class="tf">${who.filter((n) => n.img).map((n) => img(n.img)).join('')}</span>` : ''}${events.length || who.length ? `<b>${art ? '' : mark(g)}${esc(events.length ? events.map(said).join(', ') : who.map((n) => n.text).join(', '))}</b>` : ''}${small.map((x) => `<span class="ts">${pic(x)}<b>${esc(said(x))}</b></span>`).join('')}${f ? `<small>${guess(L)}</small>` : [...ends].some(Boolean) ? `<small>${esc([...ends].filter(Boolean).join(', '))}</small>` : ''}</span></button>`;
  }
  /** 큰 달력. PC 는 칸 안에 배너와 얼굴, 폰은 얼굴 하나만 두고 누른 날을 아래에 폄 */
  function month() {
    const all = [...RUN.values()].flat().concat([...CELLS.values()].flatMap((m) => [...m.values()].flat()));
    const by = (BY = new Map(CELLS)); // 이미 시작해 아직 하는 것도 시작한 날에
    for (const [g, L] of RUN)
      for (const x of L)
        if (x.d < TODAY) {
          const m = by.get(x.d) ?? by.set(x.d, new Map()).get(x.d);
          m.set(g, [...(m.get(g) ?? []), x]);
        }
    const ends = (ENDS = new Map());
    for (const x of all)
      if (x.sure && x.end) {
        const m = ends.get(lastDay(x.end)) ?? ends.set(lastDay(x.end), new Map()).get(lastDay(x.end));
        m.set(x.g, new Set([...(m.get(x.g) ?? []), x]));
      }
    const start = MONTH + '-01',
      lastMonth = monthOf(DAYS.at(-1) ?? TODAY);
    // 이 달 전에 시작해 이 달에도 하는 것은 칸이 없어 위에
    const from = MONTH === monthOf(TODAY) ? TODAY : start,
      going = [...by]
        .filter(([d]) => monthOf(d) < MONTH)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .flatMap(([d, m]) => [...m].map(([q, L]) => [q, d, L.filter((x) => x.sure && (x.end ? lastDay(x.end) >= from : x.endText && MONTH === monthOf(TODAY)))]))
        .filter(([, , L]) => L.length);
    let h = `<div class="mh">${step(-1, MONTH <= monthOf(TODAY))}<h2>${title(MONTH)}</h2>${step(1, MONTH >= lastMonth)}</div>${going.length ? `<h3 class="gt">하는 중</h3><div class="go">${going.map(([q, d, L]) => tile(q, d, L)).join('')}</div>` : ''}<div class="cg"><div class="cw" aria-hidden="true">${[...WD].map((w, i) => `<span class="${['sun', '', '', '', '', '', 'sat'][i]}">${w}</span>`).join('')}</div>`;
    const seen = [...by.keys()].filter((d) => monthOf(d) === MONTH).sort();
    if (monthOf(PICKED) !== MONTH || !(by.has(PICKED) || ends.has(PICKED))) PICKED = seen.find((d) => d >= TODAY) ?? seen.at(-1) ?? '';
    // 다 지난 주는 뺌. 아직 하는 것이 시작한 주는 둠
    const since = seen[0] && seen[0] < TODAY ? seen[0] : MONTH === monthOf(TODAY) ? TODAY : start;
    for (let w = add(since, -wday(since)); monthOf(w) <= MONTH; w = add(w, 7)) {
      h += '<div class="cr">';
      for (let i = 0; i < 7; i++) {
        const d = add(w, i),
          c = by.get(d),
          out = monthOf(d) !== MONTH,
          fin = !out && ends.get(d);
        h += `<div class="cd ${hue(d)}${out ? ' out' : ''}${d === TODAY ? ' td' : ''}${d < TODAY ? ' past' : ''}${c && !out ? ' on' : ''}"><span class="cn">${+d.slice(8)}</span>${
          c && !out
            ? `${thumb(d, c)}${[...c].map(([q, L]) => tile(q.replace('?', ''), d, L)).join('')}`
            : ''
        }${fin ? `<span class="fin">${ending_(fin)}</span>` : ''}${fin && !c ? `<button class="fd" data-day="${d}" aria-label="${kd(d)} 끝나는 것">끝</button>` : ''}</div>`;
      }
      h += '</div>';
    }
    return h + '</div><div id="picked" class="days"></div>';
  }
  /** 그날 끝나는 것: 픽업은 얼굴로 묶고 나머지는 이름 */
  const ending_ = (m) =>
    [...m]
      .map(([, S]) => {
        const who = [...S].filter((x) => x.kind === 'pickup'),
          rest = [...S].filter((x) => x.kind !== 'pickup');
        return `${rest.map((x) => `<span>${pic(x)}<b>${esc(said(x))}</b> 끝</span>`).join('')}${who.length ? `<span>${who.map(pic).join('')}<b>${who.length > 1 ? '' : esc(said(who[0]))}</b> 끝</span>` : ''}`;
      })
      .join('');
  const step = (n, end) =>
    `<button data-m="${shift(MONTH, n)}" aria-label="${n < 0 ? '앞' : '다음'} 달"${end ? ' disabled' : ''}><svg viewBox="0 0 24 24"><path d="${n < 0 ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'}"/></svg></button>`;
  /** 폰 달력의 칸: 얼굴 하나와 게임 아이콘 */
  const thumb = (d, c) => {
    const L = [...c.values()].flat(),
      src = people(L).find((n) => n.img)?.img ?? L.find((x) => x.art)?.art ?? L.find((x) => x.names[0]?.img)?.names[0].img ?? GAMES[L[0].g].icon;
    return `<button class="th${L.every((x) => !x.sure) ? ' f' : ''}" data-day="${d}" data-tone="${esc(GAMES[L[0].g].tone)}" aria-label="${kd(d)}" aria-pressed="${d === PICKED}">${src ? img(src) : ''}<span class="dots">${[...new Set([...c.keys()].map((q) => q.replace('?', '')))].map(mark).join('')}</span></button>`;
  };
  /** 폰 달력에서 누른 날 */
  function picked() {
    const box = $('#picked');
    if (!box) return;
    for (const b of document.querySelectorAll('.th, .fd')) b.setAttribute('aria-pressed', b.dataset.day === PICKED);
    const fin = ENDS.get(PICKED);
    box.innerHTML = `${BY.has(PICKED) ? section(PICKED, BY) : ''}${fin ? `<div class="fin">${BY.has(PICKED) ? '' : `<b class="fh">${kd(PICKED)}</b>`}${ending_(fin)}</div>` : ''}`;
  }
  const section = (d, from = CELLS) => {
    const n = diff(d, TODAY),
      maybe = [...from.get(d).keys()].every((q) => q.endsWith('?')); // 이날의 것이 모두 예측
    return `<section class="day${n ? '' : ' today'}${maybe ? ' maybe' : ''}" id="d${d}"><h3 class="${hue(d)}"><b>${+d.slice(8)}</b><span>${WD[wday(d)]}</span><small>${n > 0 ? `D-${n}${maybe ? '쯤' : ''}` : n ? '하는 중' : '오늘'}</small></h3><div class="in">${[...from.get(d)].map(([q, L]) => bundle(q.replace('?', ''), d, L)).join('')}</div></section>`;
  };
  /** 보는 법은 주소 끝에. 뒤로 가기로 앞에 보던 것으로 */
  const FIRST = store.get('view') === 'cal' ? 'cal' : 'list', // 주소에 없을 때. 열 때 한 번만 읽어야 뒤로 가기로 처음 보던 것이 나옴
    wanted = () => ({ '#cal': 'cal', '#list': 'list' })[location.hash] ?? FIRST;
  let VIEW,
    BY,
    ENDS,
    PICKED = '';
  function draw() {
    VIEW = wanted();
    document.body.dataset.view = VIEW;
    for (const b of document.querySelectorAll('[data-view]:not(body)')) b.setAttribute('aria-pressed', b.dataset.view === VIEW);
    const live = ITEMS.filter((x) => !off.has(x.g) && (!only || x.kind === 'pickup'));
    CELLS = new Map();
    RUN = new Map();
    for (const x of live) {
      if (x.d >= TODAY) {
        const q = x.g + (x.sure ? '' : '?'),
          m = CELLS.get(x.d) ?? CELLS.set(x.d, new Map()).get(x.d);
        (m.get(q) ?? m.set(q, []).get(q)).push(x);
      }
      // 오늘 연 것은 날짜 목록에도, 지금 하는 것에도
      if (x.sure && x.kind !== 'version' && (x.d < TODAY || (x.d === TODAY && ms(x.start) <= T)) && !over(x)) (RUN.get(x.g) ?? RUN.set(x.g, []).get(x.g)).push(x);
    }
    DAYS = [...CELLS.keys()].sort();
    if (VIEW === 'list' || !MONTH || MONTH > monthOf(DAYS.at(-1) ?? TODAY)) MONTH = monthOf(TODAY);
    const all = Object.keys(GAMES),
      late = Object.groupBy(
        all.filter((g) => !off.has(g) && age(g) > 3),
        (g) => (GAMES[g].ok ? `${kd(day(GAMES[g].ok))} 뒤로 새 일정 확인 못 함` : '아직 일정을 못 받음'),
      );
    $('#games').innerHTML = all
      .map((g) => `<button type="button" class="chip gb" data-tone="${esc(GAMES[g].tone)}" data-g="${esc(g)}" aria-pressed="${!off.has(g)}" aria-label="${esc(GAMES[g].name)} 보이기" title="${esc(GAMES[g].name)}">${mark(g)}<span>${esc(GAMES[g].short)}</span></button>`)
      .join('');
    $('#only').setAttribute('aria-pressed', only);
    let h = all.every((g) => off.has(g)) ? '<p class="old">켜진 게임 없음</p>' : '';
    for (const [t, L] of Object.entries(late))
      h += `<p class="old">${L.length === all.length ? '' : L.map((g) => esc(GAMES[g].short)).join(', ') + ': '}${t}</p>`;
    const foot = `<p class="foot">비공식 팬 정리. 게임 이름, 캐릭터 이름, 그림의 권리는 각 회사에 있음. ${kd(day(DATA.at))} ${clock(DATA.at)}에 받음</p>`;
    if (VIEW === 'cal') {
      $('#cal').innerHTML = `${h}<section class="month" id="month">${month()}</section>${foot}`;
      picked();
      return;
    }
    const cards = all.map(nowCard).join('');
    if (cards) h += `<section class="now" aria-label="지금 하는 것">${cards}</section>`;
    h += '<div class="body"><nav id="mini" class="mini" aria-label="달력"></nav><div class="days">';
    let m = '';
    for (const d of DAYS) {
      if (monthOf(d) !== m) h += `<h2 class="mo" id="m${(m = monthOf(d))}">${+m.slice(5)}월</h2>`;
      h += section(d);
    }
    if (!DAYS.length) h += '<p class="old">앞으로 알려진 일정 없음</p>';
    h += `${foot}</div></div>`;
    $('#cal').innerHTML = h;
    mini();
    spy();
  }

  /** 상세에서 한 칸으로 합칠 수 있는 픽업: 같은 날 시작해 같은 때 끝남 */
  function rows(list) {
    const out = [];
    for (const x of list) {
      const same =
        x.kind === 'pickup' &&
        x.names.length &&
        out.find((y) => y.kind === 'pickup' && y.names.length && ['label', 'end', 'endText', 'sure'].every((k) => y[k] === x[k]));
      if (same) same.names = [...same.names, ...x.names];
      else out.push({ ...x });
    }
    for (const x of out) x.names = [...x.names].sort((a, b) => !!a.again - !!b.again || !!b.limited - !!a.limited);
    return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  }
  const PANE = $('#pane'),
    shown = () => PANE.classList.contains('on');
  let opened,
    closing = false;
  /** 상세. 주소 대신 방문 기록에 남겨 뒤로 가기로 닫음 */
  function pane(key) {
    const [d, q = ''] = (key ?? '').split('/'),
      g = q.replace('?', ''),
      now = d === 'now',
      L = key && (now ? RUN.get(g) : CELLS.get(d)?.get(q));
    if (!L) {
      PANE.classList.remove('on');
      document.querySelector(`[data-open="${opened}"]`)?.focus({ preventScroll: true });
      return;
    }
    opened = key;
    const G = GAMES[g],
      f = L.filter((x) => !x.sure),
      wide = f.filter((x) => x.weeks),
      next = nextVersion(g);
    const range = () => {
      const lo = wide.map((x) => add(x.at, -7 * x.weeks)).sort()[0],
        hi = wide
          .map((x) => add(x.at, 7 * x.weeks))
          .sort()
          .at(-1),
        from = lo < TODAY ? TODAY : lo;
      return `${kd(from)}에서 ${from.slice(0, 7) === hi.slice(0, 7) ? +hi.slice(8) + '일' : kd(hi)} 사이에 열림`;
    };
    const when = [
      esc(G.name),
      !now && d > TODAY && `${diff(d, TODAY)}일 뒤`,
      wide.length ? range() : f.length && '예측',
    ].filter(Boolean);
    let h = `<header><button class="ico x" id="close" aria-label="닫기"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></button><h2>${now ? '지금 하는 것' : wide.length ? `${kd(overdue(wide) ? first(wide) : d)}쯤` : `${kd(d)} ${WD[wday(d)]}요일`}</h2><p class="when">${when.join(', ')}</p></header>`;
    h += poster(L.filter((x) => x.art), []);
    for (const x of rows(L)) {
      const t = clock(x.start),
        from = now ? `${kd(x.d)} 시작, ` : t ? `${t} 시작, ` : '',
        days = x.from?.end && Math.round((ms(x.from.end) - ms(x.from.start)) / DAY);
      const long = !x.sure
        ? days
          ? `${days}일 동안`
          : t
        : x.end
          ? `${from}${kd(lastDay(x.end))}${noon(x.end)}까지${x.end.length > 10 && hour(x.end) < 5 ? ` (새벽 ${clock(x.end)})` : ''}`
          : x.endText
            ? `${from}${esc(x.endText)}${next ? ` (다음 버전 ${kd(next.d)}${next.sure ? '' : ' 예측'})` : ''}`
            : t;
      const tag = (n) =>
        [
          n.limited && '<b class="lim">한정</b>',
          n.again && '복각',
          n.again === false && x.kind === 'pickup' && '신규',
          n.temp && '임시 이름',
        ]
          .filter(Boolean)
          .join(', ');
      h += `<section><h3>${esc([KIND[x.kind], x.label].filter(Boolean).join(' ') || '일정')}</h3><ul>${(x.names.length ? x.names : [{ text: nameless(x) }]).map((n) => `<li>${n.img ? img(n.img) : ''}<b>${esc(n.text)}</b><span>${tag(n)}</span></li>${n.orig && n.orig !== n.text ? `<p>${esc(n.orig)}</p>` : ''}`).join('')}</ul>${long ? `<p>${long}</p>` : ''}</section>`;
    }
    // 먼저 연 날이나 예측한 날이 서로 다르면 한 줄씩
    const leads = Object.values(
      Object.groupBy(
        f.filter((x) => x.from),
        (x) => x.from.start + x.at,
      ),
    );
    const why = leads.map((K) => {
      const [x] = K,
        s = x.from.start,
        who = leads.length > 1 ? `${[...new Set(K.map((x) => x.label ?? KIND[x.kind] ?? '일정'))].join(', ')}: ` : '';
      return `${who}${G.leadName} ${s.slice(0, 4)}년 ${kd(s)} 시작, 한국과의 간격 ${diff(x.at, s)}일${x.at < TODAY ? `. ${kd(x.at)}이 지나도 안 열림` : x.d !== x.at ? `. 한국에 더 뒤의 것이 먼저 등록돼 ${kd(x.at)}에서 뒤로 옮김` : ''}`;
    });
    const src = L.find((x) => x.src)?.src,
      note = (f.length ? f : L).find((x) => x.names.length && x.note)?.note;
    if (!why.length) why.push(note ?? (src ? '공식 공지' : G.basis));
    if (L.some((x) => x.by === 'ai')) why.push('AI 가 원문에서 옮겨 적음');
    h += `<section><h3>${f.length ? '예측 근거' : '확정'}</h3>${why.map((t) => `<p>${esc(t)}</p>`).join('')}${src ? `<a class="src" href="${link(src)}" target="_blank" rel="noopener">${leads.length ? `${esc(G.leadName)} 공지 보기` : '원문 보기'}</a>` : ''}</section><section><a class="src" href="${link(G.home)}" target="_blank" rel="noopener">한국 공지 목록</a></section>`;
    PANE.innerHTML = h;
    PANE.classList.add('on');
    $('#close').onclick = shut;
    $('#close').focus({ preventScroll: true });
  }
  /** 뒤로 가기 한 번으로 닫음. 빨리 두 번 눌러도 한 번 */
  function shut() {
    if (closing) return;
    if (!history.state?.k) return pane();
    closing = true;
    history.back();
  }
  addEventListener('popstate', (e) => {
    closing = false;
    if (wanted() !== VIEW) draw();
    pane(e.state?.k);
  });
  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]');
    if (o) {
      try {
        history[shown() ? 'replaceState' : 'pushState']({ k: o.dataset.open }, ''); // 상세에서 상세로 가도 뒤로 가기는 한 번
      } catch {}
      pane(o.dataset.open);
      return;
    }
    const a = e.target.closest('a[href^="#d"]');
    if (a) {
      e.preventDefault();
      document.getElementById(a.getAttribute('href').slice(1))?.scrollIntoView({ block: 'start' });
      return;
    }
    const m = e.target.closest('.mh [data-m]');
    if (m) {
      MONTH = m.dataset.m;
      if (VIEW === 'cal') {
        $('#month').innerHTML = month();
        picked();
        $(`.mh [data-m]:not(:disabled)[aria-label="${m.getAttribute('aria-label')}"]`)?.focus({ preventScroll: true });
      } else mini();
      return;
    }
    const view = e.target.closest('button[data-view]');
    if (view) {
      if (view.dataset.view === VIEW) return;
      store.set('view', view.dataset.view);
      history.pushState(null, '', '#' + view.dataset.view);
      draw();
      scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    const cell = e.target.closest('[data-day]');
    if (cell) {
      PICKED = cell.dataset.day;
      picked();
      return;
    }
    if (e.target.closest('#only')) {
      only = !only;
      store.set('only', only ? '1' : '');
      draw();
    }
    const g = e.target.closest('.gb');
    if (g) {
      const k = g.dataset.g;
      off.has(k) ? off.delete(k) : off.add(k);
      store.set('off', JSON.stringify([...off]));
      draw();
      opened = null;
      $(`[data-g="${k}"]`).focus({ preventScroll: true });
    }
    if (shown() && !e.target.closest('#pane')) shut();
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && shown()) shut();
  });
  /** 읽고 있는 날의 달을 옆 달력에 */
  function spy() {
    if (VIEW !== 'list') return;
    let m = monthOf(TODAY);
    for (const e of document.querySelectorAll('.day')) {
      if (e.getBoundingClientRect().top > innerHeight * 0.4) break;
      m = monthOf(e.id.slice(1));
    }
    if (m !== MONTH) {
      MONTH = m;
      mini();
    }
  }
  addEventListener('scroll', spy, { passive: true });
  // 못 받은 그림은 한 번 더 받아 보고 (원본이 처음 부를 때만 느린 일이 있음) 그래도 안 되면 자리를 비움. 이름은 따로 있음 (error 는 위로 안 올라와 잡는 쪽에서)
  document.addEventListener(
    'error',
    (e) => {
      if (e.target.tagName !== 'IMG') return;
      const src = e.target.getAttribute('src');
      if (!src.endsWith('?again')) {
        setTimeout(() => (e.target.src = src + '?again'), 1500);
        return;
      }
      const box = e.target.parentElement;
      e.target.remove();
      if (box?.querySelector('img')) return;
      if (box?.matches('.art')) box.closest('.card') ? box.classList.add('bare') : (box.closest('.has')?.classList.remove('has'), box.remove());
      if (box?.matches('.fi')) box.remove();
    },
    true,
  );
  // 켜 둔 채 날이 바뀌면 다시 불러옴
  const fresh = () => {
    if (!document.hidden && !NOW && kst(Date.now()).slice(0, 10) !== TODAY) location.reload();
  };
  document.addEventListener('visibilitychange', fresh);
  setInterval(fresh, 6e4);
  draw();
  if (history.state?.k) pane(history.state.k);
}
