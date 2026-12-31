/**
 * 포트폴리오 (portfolio.mascari4615.com) 굽기. 자료 -> dist/
 * - 자료 정본은 비공개 저장소의 data/career/portfolio.json. 이 저장소에는 사본을 두지 않음
 * - 자료 자리: --data <파일>, 없으면 KARMODDRINE_MEMO_PATH, 없으면 옆 폴더 memo
 * - private 표시가 있는 줄은 빼고, 결과 파일에 남았는지 다시 확인
 * 사용: node scripts/build.mjs [--data <json>] [--out <폴더>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (name) => path.join(root, 'src', name);
export const ORIGIN = 'https://portfolio.mascari4615.com';

const ICONS = JSON.parse(fs.readFileSync(src('icons.json'), 'utf8')).icons;
const icon = (name) => {
  if (!ICONS[name]) throw new Error(`없는 아이콘: ${name}`);
  return ICONS[name].replace('<svg ', '<svg class="i" aria-hidden="true" ');
};
const HISTORY_ICON = { work: 'briefcase', content: 'monitor-play', school: 'graduation-cap', award: 'trophy' };
const LINK_ICON = { GitHub: 'github', '블로그': 'pen-line', LinkedIn: 'linkedin' };

/** 흑백 로고. 어두운 화면에서 밝게 뒤집음. 색이 있는 로고는 제 색 그대로 */
const MONO_LOGOS = new Set(['woodon']);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** script 태그 안에 넣는 JSON */
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
/** 2024-11-30 -> 2024.11.30. 2023.06 ~ 같은 값은 그대로 */
const dots = (s) => String(s || '').replace(/(\d{4})-(\d{2})-(\d{2})/g, '$1.$2.$3');

/** 자료에서 공개할 것만. 비공개 줄의 글은 따로 돌려줌 (결과 검사용) */
export function publicData(data) {
  const secrets = [];
  const history = data.history.map(({ points, ...entry }) => {
    if (!points) return entry;
    const open = points.filter((p) => {
      if (p.private) secrets.push(p.text, ...(p.sub || []));
      return !p.private;
    });
    return { ...entry, points: open.map(({ text, sub }) => ({ text, sub: sub || [] })) };
  });
  const ids = new Set();
  const works = data.works.map((w) => {
    if (ids.has(w.id)) throw new Error(`중복 id: ${w.id}`);
    ids.add(w.id);
    if (!['main', 'pick', 'more'].includes(w.tier)) throw new Error(`${w.id}: tier`);
    // 이름을 되풀이하는 요약은 뺌
    return { ...w, ...(MONO_LOGOS.has(w.id) && { mono: true }), period: dots(w.period), summary: w.summary === w.name ? '' : w.summary };
  });
  return { profile: data.profile, glossary: data.glossary || {}, history, works, secrets };
}

/** 대표 작업의 시작 시점을 가로선 위 점으로. 이름표는 겹치지 않는 첫 줄에 */
export function timelineMarks(featured, thisYear, firstYear = 2021) {
  const span = (thisYear - firstYear + 1) * 12;
  const marks = [];
  for (const w of featured) {
    const start = (w.period || '').split('~')[0].trim();
    const m = /^(\d{4})\.(\d{2})(?:\.(\d{2}))?$/.exec(start);
    if (!m) continue;
    const x = (m[1] - firstYear) * 12 + (m[2] - 1) + ((m[3] || 15) - 1) / 31;
    if (x >= 0 && x < span) marks.push({ w, start, x });
  }
  marks.sort((a, b) => a.x - b.x);
  // 최소 폭 860px 에서 한글 12px, 로마자 7px 로 어림
  const ends = [-Infinity, -Infinity, -Infinity, -Infinity];
  for (const m of marks) {
    const title = [...m.w.name].reduce((n, c) => n + (c > '\x7f' ? 12 : 7), 0);
    const width = ((Math.max(title, 66) + 18) / 860) * span;
    m.row = ends.findIndex((end) => end <= m.x - width / 2);
    if (m.row < 0) m.row = ends.indexOf(Math.min(...ends));
    ends[m.row] = m.x + width / 2;
    m.left = ((m.x / span) * 100).toFixed(2);
  }
  return marks;
}

export function render(data, { thisYear = new Date().getFullYear() } = {}) {
  const { profile, glossary, history, works, secrets } = publicData(data);
  const byOrder = (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity);
  const featured = works.filter((w) => w.tier === 'main').sort(byOrder);
  const detailed = works.filter((w) => w.tier === 'pick').sort(byOrder);
  const rest = works.filter((w) => w.tier === 'more');

  const explain = (s) => Object.entries(glossary).reduce((h, [k, v]) => h.split(k).join(`<abbr title="${esc(v)}">${k}</abbr>`), esc(s));
  const meta = (w) => [w.category, w.year].filter(Boolean).join(' / ');
  const role = (w) => w.roleText || (w.roles || []).join(', ');
  const out = (url) => `href="${esc(url)}" target="_blank" rel="noopener"`;
  // 로고는 전체가 보이게, 배너와 화면은 칸을 채움
  const pic = (w) => (w.image ? `<img class="${w.imageKind === '로고' ? 'fit' : ''}${w.mono ? ' mono' : ''}" src="${esc(w.image)}" alt="" loading="lazy">` : `<span class="missing"><b>${esc(w.name)}</b></span>`);

  const card = (w) => `<a class="card" href="#w/${w.id}" aria-label="${esc([w.name, meta(w)].join(', '))}"><span class="shot">${pic(w)}</span><span class="on"><b>${explain(w.name)}</b><small>${esc(meta(w))}</small></span></a>`;
  const row = (w) => `<a class="detail-row" href="#w/${w.id}"><span class="thumb">${pic(w)}</span><span class="detail-copy"><b>${explain(w.name)}</b>${w.summary ? `<span>${explain(w.summary)}</span>` : ''}<small>${esc([meta(w), role(w)].filter(Boolean).join(' / '))}</small></span></a>`;
  const line = (w) => `<a class="line" href="#w/${w.id}"><span class="lt"><b>${explain(w.name)}</b><small>${esc([w.year, role(w)].filter(Boolean).join(' / '))}</small></span></a>`;
  const section = (id, ic, title, items, draw, cls) => (items.length ? `<h2 class="sec" id="${id}">${icon(ic)}${title}<span>${items.length}</span></h2><div class="${cls}">${items.map(draw).join('')}</div>` : '');

  const marks = timelineMarks(featured, thisYear);
  const years = Array.from({ length: thisYear - 2021 + 1 }, (_, i) => 2021 + i);
  const low = marks.some((m) => m.row === 3) ? 202 : marks.some((m) => m.row === 1) ? 156 : 112;
  const timeline = marks.length
    ? `<h2 class="sec" id="timeline">${icon('calendar')}대표 작업 연대표</h2><div class="tl-scroll" tabindex="0" role="region" aria-label="연대표 가로 스크롤"><div class="tl-body" style="height:${low}px"><div class="tl-line"></div>${years.map((y, i) => `<span class="tl-year" style="left:${((i / years.length) * 100).toFixed(2)}%">${y}</span>`).join('')}${marks.map((m) => `<a class="tl-dot row${m.row}" href="#w/${m.w.id}" style="left:${m.left}%"><i></i><span class="tl-label"><b>${esc(m.w.name)}</b><small>${esc(m.start)}</small></span></a>`).join('')}</div></div>`
    : '';

  const points = (list) => `<ul>${list.map((p) => `<li>${esc(p.text)}${p.sub.length ? `<ul>${p.sub.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`;
  const historyHtml = history.map((h) => {
    if (!HISTORY_ICON[h.kind]) throw new Error(`이력 ${h.name}: kind`);
    return `<div><h3><span class="hi">${icon(HISTORY_ICON[h.kind])}</span>${esc(h.name)}<small>${esc(h.time)}</small></h3>${h.points ? points(h.points) : `<p>${esc(h.body)}</p>`}</div>`;
  }).join('');
  const accounts = profile.accounts || [];
  const accountsHtml = accounts.length
    ? `<details class="accounts"><summary>${icon('chevron-down')}다른 계정</summary><ul>${accounts.map((a) => `<li>${a.url ? `<a ${out(a.url)}>${esc(a.name)}</a>` : esc(a.name)}${a.handle ? ` <small>${esc(a.handle)}</small>` : ''}</li>`).join('')}</ul></details>`
    : '';

  const name = esc(profile.name);
  const title = `${profile.name} 포트폴리오`;
  const mail = `mailto:${esc(profile.email)}`;
  const avatar = `<img class="avatar" src="${esc(profile.avatar)}" alt="">`;
  const chips = `<a class="k-pill" href="${mail}">${esc(profile.email)}<span>${icon('mail')}</span></a>${profile.links.map(([label, url]) => `<a class="k-pill k-quiet" ${out(url)}>${esc(label)}<span>${icon(LINK_ICON[label] || 'arrow-up-right')}</span></a>`).join('')}`;
  const person = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: `${ORIGIN}/`,
    inLanguage: 'ko-KR',
    mainEntity: {
      '@type': 'Person',
      name: profile.name,
      alternateName: [profile.nick, ...profile.handles.split('/').map((s) => s.trim())],
      description: profile.line,
      image: profile.avatar,
      url: `${ORIGIN}/`,
      sameAs: [...profile.links.map(([, url]) => url), ...accounts.map((a) => a.url)].filter(Boolean),
    },
  };

  const html = `<!doctype html>
<html lang="ko" class="k"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(profile.line)}">
<link rel="canonical" href="${ORIGIN}/">
<meta property="og:type" content="profile"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(profile.line)}"><meta property="og:url" content="${ORIGIN}/"><meta property="og:image" content="${esc(profile.avatar)}">
<link rel="icon" href="${esc(profile.avatar)}">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="/karmo.css">
<link rel="stylesheet" href="/site.css">
<script type="application/ld+json">${json(person)}</script>
<script src="/site.js" defer></script></head>
<body>
<header class="top"><div class="top-inner"><a class="who" href="#main">${avatar}<b>${name}</b></a><nav aria-label="페이지 내 이동"><a class="k-sub" href="#work">작업</a><a class="k-sub" href="#about">소개와 이력</a></nav></div></header>
<main id="main">
<div class="hello">${avatar}<div class="hello-text"><h1>${name}<span class="nickname">${esc(profile.nick)}</span></h1><p>${esc(profile.line)}</p><div class="chips">${chips}</div></div><dl class="hello-facts"><div><dt>${icon('briefcase')}분야</dt><dd>${esc(profile.field)}</dd></div><div><dt>${icon('code')}기술</dt><dd>${esc(profile.tech)}</dd></div></dl></div>
${section('work', 'sparkles', '대표 작업', featured, card, 'cards')}
${timeline}
${section('projects', 'layout-grid', '프로젝트 더 보기', detailed, row, 'detail-list')}
${section('more', 'monitor-play', '그 외 참여한 콘텐츠', rest, line, 'lines')}
<h2 class="sec" id="about">${icon('user')}소개와 이력</h2>
${profile.intro ? `<p class="intro">${esc(profile.intro)}</p>` : ''}<div class="history">${historyHtml}</div>${accountsHtml}
<footer><span>${name}</span><a href="${mail}">${esc(profile.email)}</a></footer></main>
<dialog id="project" aria-labelledby="work-title"><div class="scene" aria-hidden="true"></div><div class="dialog-bar"><button id="close-project" class="k-pill k-quiet" type="button" aria-label="프로젝트 닫기">닫기<span>${icon('x')}</span></button></div><article id="reader"></article></dialog>
<script type="application/json" id="site-data">${json({ title, works, glossary, icons: Object.fromEntries(['calendar', 'users', 'code', 'box', 'play', 'arrow-up-right'].map((n) => [n, icon(n)])) })}</script>
</body></html>
`;
  for (const s of secrets) if (html.includes(s) || html.includes(esc(s))) throw new Error('비공개 줄이 결과에 남음');
  return { html, counts: { featured: featured.length, detailed: detailed.length, rest: rest.length, hidden: secrets.length } };
}

function argOf(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? path.resolve(process.argv[i + 1]) : null;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const memo = process.env.KARMODDRINE_MEMO_PATH || path.resolve(root, '../../../memo');
  const file = argOf('--data') || path.join(memo, 'data/career/portfolio.json');
  const out = argOf('--out') || path.join(root, 'dist');
  if (!fs.existsSync(file)) {
    console.error(`[portfolio] 자료가 없다: ${file}`);
    process.exit(2);
  }
  const { html, counts } = render(JSON.parse(fs.readFileSync(file, 'utf8')));
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), html);
  for (const f of ['karmo.css', 'site.css', 'site.js']) fs.copyFileSync(src(f), path.join(out, f));
  fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\n`);
  console.log(`[portfolio] 대표 ${counts.featured}, 상세 ${counts.detailed}, 목록 ${counts.rest}, 뺀 비공개 줄 ${counts.hidden} -> ${out}`);
}
