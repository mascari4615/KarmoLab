// 작업 상세 창. 주소 #w/<id> 로 바로 열림. 자료는 build.mjs 가 #site-data 에 넣은 JSON
const { title: SITE_TITLE, works, glossary, icons } = JSON.parse(document.querySelector('#site-data').textContent);
const project = document.querySelector('#project');
const reader = document.querySelector('#reader');
const scene = document.querySelector('.scene');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const explain = (s) => Object.entries(glossary).reduce((h, [k, v]) => h.split(k).join(`<abbr title="${esc(v)}">${k}</abbr>`), esc(s));
const has = (v) => (Array.isArray(v) ? v.length > 0 : !!v);

function block(title, text) {
  if (!has(text)) return '';
  const body = Array.isArray(text) ? `<ul>${text.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : `<p>${esc(text)}</p>`;
  return `<section class="block"><h3>${esc(title)}</h3>${body}</section>`;
}

function workHtml(w) {
  const facts = [['기간', w.period, 'calendar'], ['담당', w.roleText || (w.roles || []).join(', '), 'users'], ['도구', w.tech, 'code'], ['플랫폼', w.platform, 'box']]
    .filter(([, value]) => value)
    .map(([label, value, ic]) => `<div><dt>${icons[ic]}${label}</dt><dd>${esc(value)}</dd></div>`).join('');
  const links = (w.links || []).map(([label, url]) => `<a class="k-pill k-quiet" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}<span>${icons['arrow-up-right']}</span></a>`).join('');
  const shot = w.image
    ? `<figure class="screen"><img class="${w.imageKind === '로고' ? 'fit' : ''}${w.mono ? ' mono' : ''}" src="${esc(w.image)}" alt="${esc(`${w.name} ${w.imageKind || '작업 화면'}`)}">${w.caption ? `<figcaption>${esc(w.caption)}</figcaption>` : ''}</figure>`
    : '';
  const extras = (w.extras || []).map((x) => `<section class="block"><h3>${esc(x.title)}</h3><figure class="extra"><img src="${esc(x.image)}" alt="${esc(`${w.name} ${x.title}`)}" loading="lazy"><figcaption>${esc(x.caption)}</figcaption></figure></section>`).join('');
  const blocks = (w.video ? `<section class="block"><h3>영상</h3><p><a class="video" href="${esc(w.video)}" target="_blank" rel="noopener">${icons.play}플레이 영상 보기</a></p></section>` : '')
    + block(w.madeTitle || '만든 것', has(w.made) ? w.made : w.body)
    + block('어려웠던 점과 판단', w.hard)
    + block('AI와 나눈 일', w.ai)
    + extras
    + block('작업 범위', w.scope);
  const terms = Object.entries(glossary).filter(([k]) => `${w.name} ${w.summary}`.includes(k)).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(', ');
  return `<div class="whead"><p class="eyebrow">${esc(w.type || w.category)}</p><h2 id="work-title" tabindex="-1">${explain(w.name)}</h2>${w.summary ? `<p class="subtitle">${explain(w.summary)}</p>` : ''}${terms ? `<p class="terms">${terms}</p>` : ''}</div>`
    + `<div class="spread${shot ? '' : ' solo'}">${shot}<div class="facts"><dl>${facts}</dl><div class="links">${links}</div></div></div>`
    + (blocks ? `<div class="blocks">${blocks}</div>` : '');
}

/* 못 받은 그림과 유튜브의 120x90 자리표시 그림은 칸째 뺌 */
function guard(img) {
  const drop = () => {
    const figure = img.closest('figure');
    if (figure) {
      figure.closest('.spread')?.classList.add('solo');
      (figure.closest('.block') || figure).remove();
      return;
    }
    const blank = document.createElement('span');
    blank.className = 'missing';
    img.replaceWith(blank);
  };
  const check = () => { if (!img.naturalWidth || (img.naturalWidth <= 120 && /youtube|ytimg/.test(img.src))) drop(); };
  if (img.complete && img.src) check();
  else { img.addEventListener('load', check); img.addEventListener('error', drop); }
}
document.querySelectorAll('.card img, .thumb img').forEach(guard);

let pageHash = null;
function route() {
  const { hash } = location;
  const work = hash.startsWith('#w/') && works.find((w) => w.id === hash.slice(3));
  if (!work) {
    pageHash = hash;
    if (project.open) project.close();
    reader.replaceChildren();
    scene.replaceChildren();
    document.title = SITE_TITLE;
    return;
  }
  reader.innerHTML = workHtml(work);
  // 창의 바탕은 그 작업의 그림. 로고는 제 색이 한 가지라 깔지 않음
  scene.innerHTML = work.image && work.imageKind !== '로고' ? `<div><img src="${esc(work.image)}" alt=""></div>` : '';
  for (const img of [...reader.querySelectorAll('img'), ...scene.querySelectorAll('img')]) guard(img);
  if (!project.open) project.showModal();
  project.scrollTop = 0;
  reader.querySelector('#work-title').focus({ preventScroll: true });
  document.title = `${work.name} | ${SITE_TITLE}`;
}
/* 목록에서 열었으면 뒤로 가기, 주소로 바로 열었으면 주소만 정리 */
function dismiss() {
  if (!project.open) return;
  project.close();
  if (pageHash !== null) { history.back(); return; }
  history.replaceState(history.state, '', location.pathname + location.search);
  route();
}
document.querySelector('#close-project').addEventListener('click', dismiss);
project.addEventListener('cancel', (event) => { event.preventDefault(); dismiss(); });
project.addEventListener('click', (event) => { if (event.target === project) dismiss(); });
addEventListener('hashchange', route);
route();
