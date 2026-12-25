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
  const off = new Set(JSON.parse(store.get('off') || '[]')),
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
    left = (x) => (x.end ? diff(lastDay(x.end), TODAY) : 99),
    rest = (x) =>
      !x.end ? x.endText : left(x) > 0 ? `${left(x)}일 남음` : `오늘${left(x) < 0 ? ' ' + clock(x.end) : noon(x.end)}까지`;

  /** 이름들. 복각은 뒤에 묶고 '복각' 이라고 적음. short: 복각이 셋 넘으면 몇 명인지만 */
  function names(list, short) {
    // 이름 가운데서 줄을 안 바꿈. 칸이 이름보다 좁으면 괄호 앞에서 나눔
    const part = (L) =>
        L.map((n, i) => {
          const [, a, b] = /^([^(]+)(\(.+)?$/.exec(n.text) ?? [0, n.text],
            tail = `${esc(b ?? '')}${n.limited ? '<span class="lim">한정</span>' : ''}${i < L.length - 1 ? ',' : ''}`,
            nb = (t) => `<span class="nb">${t}</span>`;
          return / /.test(a) ? esc(a) + tail : nb(esc(a) + (b ? nb(tail) : tail));
        }).join(' '),
      old = list.filter((n) => n.again);
    return (
      part(list.filter((n) => !n.again)) +
      (old.length ? `<span class="re"><i>복각</i> ${short && old.length > 2 ? old.length + '명' : part(old)}</span>` : '')
    );
  }
  const nameless = (x) => x.note ?? '이름 확인 안 됨';
  const title = (x, short) =>
    x.kind === 'pickup' && x.names.length
      ? names(x.names, short)
      : (x.names.length && x.names.every((n) => n.again) ? '<i>복각</i> ' : '') +
        esc([x.label, x.names.map((n) => n.short ?? n.text).join(', ') || nameless(x)].filter(Boolean).join(' '));
  /** 한 줄로 합칠 수 있는 픽업: 같은 날 시작해 같은 때 끝남 */
  function rows(list) {
    const out = [];
    for (const x of list) {
      const same =
        x.kind === 'pickup' &&
        x.names.length &&
        out.find(
          (y) => y.kind === 'pickup' && y.names.length && ['label', 'end', 'endText', 'sure'].every((k) => y[k] === x[k]),
        );
      if (same) same.names = [...same.names, ...x.names];
      else out.push({ ...x });
    }
    for (const x of out) x.names = [...x.names].sort((a, b) => !!a.again - !!b.again || !!b.limited - !!a.limited);
    return out.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  }
  const TAGGED = Object.keys(GAMES).length > 4, // 색만으로 가르는 것은 네 게임까지
    head = (g, t) =>
      TAGGED || t
        ? `<span class="h">${TAGGED ? `<span>${esc(GAMES[g].short)}</span>` : ''}${t ? `<span>${t}</span>` : ''}</span>`
        : '';
  const widest = (L) => Math.max(0, ...L.map((x) => x.weeks ?? 0)),
    overdue = (L) => L.length > 0 && L.every((x) => x.at < TODAY), // 칸에 든 것 모두 예측한 날이 지남
    first = (L) => L.map((x) => x.at).sort()[0];
  const guess = (L) => (overdue(L) ? `${md(first(L))} 예측, 아직 안 열림` : `예측${widest(L) ? ` ±${widest(L)}주` : ''}`);
  const bold = (x) => (x.kind === 'pickup' || x.kind === 'version' ? 'p' : 'o'),
    until = (x) =>
      !x.sure ? clock(x.start) : x.end ? `~${md(lastDay(x.end))}` : x.endText ? esc(x.endText) : clock(x.start);
  /** 한 날짜, 한 게임. 확정과 예측은 따로 */
  function block(g, d, list) {
    const f = !list[0].sure;
    let prev = '';
    return `<button class="b${f ? ' f' : ''}" data-tone="${esc(GAMES[g].tone)}" data-open="${d}/${esc(g)}${f ? '?' : ''}"><span class="sr">${esc(GAMES[g].name)} ${kd(d)} </span>${head(g, f && guess(list))}${rows(
      list,
    )
      .map((x) => {
        const u = until(x),
          show = u === prev ? '' : u;
        prev = u;
        return `<span class="l"><span class="${bold(x)}">${title(x)}</span>${show ? `<small>${show}</small>` : ''}</span>`;
      })
      .join('')}</button>`;
  }

  let CELLS, RUN;
  /** 게임 한 칸: 켜고 끄는 버튼과 지금 하는 것. 폰에서는 픽업과 7일 안에 끝나는 것만 펴 두고 나머지는 몇 개인지 적음 */
  function box(g) {
    const on = !off.has(g),
      v = GAMES[g],
      L = rows(RUN.get(g) ?? []).sort((a, b) => left(a) - left(b)),
      lines = [];
    for (const e of new Set(L.map(rest)))
      for (const pick of [true, false]) {
        const K = L.filter((x) => rest(x) === e && (x.kind === 'pickup') === pick);
        const all = (short) => K.map((x) => title(x, short)).join(', ');
        if (K.length)
          lines.push({
            e,
            n: K.length,
            far: !pick && left(K[0]) > 7,
            soon: left(K[0]) <= 7,
            text: pick ? `<span class="all">${all()}</span><span class="few">${all(true)}</span>` : all(),
            pick,
          });
      }
    const hid = lines.reduce((n, x) => n + (x.far ? x.n : 0), 0);
    let prev;
    const list = lines
      .map((x) => {
        const e = x.e === prev ? '' : `<small${x.soon ? ' class="soon"' : ''}>${esc(x.e)}</small>`;
        prev = x.e;
        return `<span class="l${x.far ? ' far' : ''}">${e}<span class="${x.pick ? 'p' : 'o'}">${x.text}</span></span>`;
      })
      .join('');
    return `<div class="g${on ? '' : ' off'}" data-tone="${esc(v.tone)}"><button class="game" data-g="${esc(g)}" aria-pressed="${on}" aria-label="${esc(v.name)} 보이기"><svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg><span class="n">${esc(v.name)}</span><span class="s">${esc(v.short)}</span></button>${
      on && L.length
        ? `<button class="b" data-open="now/${esc(g)}"><span class="sr">${esc(v.name)} 지금 하는 것 </span>${list}${hid ? `<span class="rest">${lines.every((x) => x.far) ? `지금 하는 것 ${hid}개` : `${hid}개 더`}</span>` : ''}</button>`
        : ''
    }</div>`;
  }
  function draw() {
    const live = ITEMS.filter((x) => !off.has(x.g));
    CELLS = new Map();
    RUN = new Map();
    for (const x of live) {
      if (x.d >= TODAY) {
        const q = x.g + (x.sure ? '' : '?'),
          m = CELLS.get(x.d) ?? CELLS.set(x.d, new Map()).get(x.d);
        (m.get(q) ?? m.set(q, []).get(q)).push(x);
      } else if (x.sure && x.kind !== 'version' && !over(x)) (RUN.get(x.g) ?? RUN.set(x.g, []).get(x.g)).push(x);
    }
    const all = Object.keys(GAMES),
      late = Object.groupBy(
        all.filter((g) => !off.has(g) && age(g) > 3),
        (g) => (GAMES[g].ok ? `${kd(day(GAMES[g].ok))} 뒤로 새 일정 확인 못 함` : '아직 일정을 못 받음'),
      );
    let h = all.every((g) => off.has(g)) ? '<p class="old">켜진 게임 없음</p>' : '';
    for (const [t, L] of Object.entries(late))
      h += `<p class="old">${L.length === all.length ? '' : L.map((g) => esc(GAMES[g].short)).join(', ') + ': '}${t}</p>`;
    h += `<section class="now" aria-label="게임마다 지금 하는 것">${all.map(box).join('')}</section>`;
    h += `<div class="wd" aria-hidden="true">${[...WD].map((x, i) => `<span class="${['sun', '', '', '', '', '', 'sat'][i]}">${x}</span>`).join('')}</div>`;
    const from = add(TODAY, -wday(TODAY)),
      last = [...CELLS.keys()].sort().at(-1) ?? TODAY;
    for (let w = from; w <= last; w = add(w, 7)) {
      const ds = Array.from({ length: 7 }, (_, i) => add(w, i));
      h += `<section class="week" data-m="${ds[6].slice(0, 7)}"><div class="strip">${ds
        .map((d) => {
          const c = CELLS.get(d),
            n = +d.slice(8),
            t = d === TODAY ? 'td' : '';
          if (!c)
            return `<span class="${t} ${hue(d)}${n === 1 ? ' mo' : ''}">${n === 1 ? +d.slice(5, 7) + '월' : t ? `<b>${n}</b>` : n}</span>`;
          const q = [...c.keys()].find((q) => !q.endsWith('?')) ?? [...c.keys()][0]; // 확정이 있으면 그 색
          return `<a href="#d${d}" data-tone="${esc(GAMES[q.replace('?', '')].tone)}" class="${t} ${hue(d)}${q.endsWith('?') ? ' f' : ''}"><b>${n}</b></a>`;
        })
        .join('')}</div>`;
      for (const d of ds) {
        const c = CELLS.get(d),
          n = +d.slice(8),
          month = n === 1 || d.slice(0, 7) !== ds[6].slice(0, 7), // 폰: 다음 달 머리 밑에 놓이는 앞 달 날짜에도 달을 적음
          cls = [
            'day',
            hue(d),
            c && 'has',
            d < TODAY && 'past',
            d === TODAY && 'today',
            n <= 7 && w !== from && 'ms',
            n === 1 && wday(d) > 0 && 'ml',
          ].filter(Boolean);
        h += `<div class="${cls.join(' ')}" id="d${d}"><div class="num" data-w="${WD[wday(d)]}">${month ? `<span class="mon${n === 1 ? '' : ' pre'}">${+d.slice(5, 7)}월</span>` : ''}${d === TODAY ? `<b>${n}</b>` : n}</div>${c ? `<div class="in">${[...c].map(([q, L]) => block(q.replace('?', ''), d, L)).join('')}</div>` : ''}</div>`;
      }
      h += '</section>';
    }
    h += `<p class="foot">그 뒤로는 아직 알려진 것 없음<br />비공식 팬 정리. 게임 이름과 캐릭터 이름의 권리는 각 회사에 있음. ${kd(day(DATA.at))} ${clock(DATA.at)}에 받음</p>`;
    $('#cal').innerHTML = h;
    const months = [TODAY.slice(0, 7)];
    while (months.at(-1) < last.slice(0, 7)) months.push(add(months.at(-1) + '-28', 7).slice(0, 7));
    $('.months').innerHTML = months
      .map((m) => `<a href="#d${m === TODAY.slice(0, 7) ? TODAY : m + '-01'}" data-m="${m}">${+m.slice(5)}월</a>`)
      .join('');
    spy();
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
    for (const x of rows(L)) {
      const t = clock(x.start),
        from = now ? `${kd(x.d)} 시작, ` : t ? `${t} 시작, ` : '',
        days = x.from?.end && Math.round((ms(x.from.end) - ms(x.from.start)) / DAY);
      const long = !x.sure
        ? days
          ? `${days}일 동안`
          : t
        : x.end
          ? `${from}${kd(lastDay(x.end))}${noon(x.end)}까지`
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
      h += `<section><h3>${esc([KIND[x.kind], x.label].filter(Boolean).join(' ') || '일정')}</h3><ul>${(x.names.length ? x.names : [{ text: nameless(x) }]).map((n) => `<li>${esc(n.text)}<span>${tag(n)}</span></li>${n.orig && n.orig !== n.text ? `<p>${esc(n.orig)}</p>` : ''}`).join('')}</ul>${long ? `<p>${long}</p>` : ''}</section>`;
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
      const t = document.getElementById(a.getAttribute('href').slice(1));
      (a.closest('.strip') ? t : t?.closest('.week'))?.scrollIntoView({ block: 'start' });
      return;
    }
    const g = e.target.closest('.game');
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
  function spy() {
    let m = TODAY.slice(0, 7);
    for (const w of document.querySelectorAll('.week')) {
      if (w.getBoundingClientRect().top <= 140) m = w.dataset.m;
      else break;
    }
    if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2)
      m = [...document.querySelectorAll('.months a')].at(-1).dataset.m; // 바닥
    for (const a of document.querySelectorAll('.months a'))
      a.dataset.m === m ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  }
  addEventListener('scroll', spy, { passive: true });
  // 켜 둔 채 날이 바뀌면 다시 불러옴
  const fresh = () => {
    if (!document.hidden && !NOW && kst(Date.now()).slice(0, 10) !== TODAY) location.reload();
  };
  document.addEventListener('visibilitychange', fresh);
  setInterval(fresh, 6e4);
  draw();
  if (history.state?.k) pane(history.state.k);
}
