import { homeNews, currentDownload } from './news.mjs';
import { site, labels, scenes, html, navName } from './presentation.mjs';

const root = site.base;
const asset = root + 'assets/';

export function icon(name, size = 18) {
  const shapes = {
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
    play: '<path d="m7 4 12 8-12 8Z"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    open: '<path d="M6 18 18 6M7 6h11v11"/>',
  };
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`;
}

function stage() {
  const first = scenes[0];
  const tabs = scenes.map((scene, index) => `<button type="button" data-scene="${index}" aria-label="${html(scene.name)} ${html(labels.show)}" aria-pressed="${index === 0}">
    <img src="${asset}${html(scene.id)}-face.webp" alt="" width="64" height="64"><span>${html(scene.name)}</span>
  </button>`).join('');
  const dialogue = first ? `<div class="scene-foot">
        <div class="scene-line" aria-live="polite" aria-atomic="true"><a id="speaker" href="${html(first.href)}">${html(first.name)} ${icon('next',12)}</a><p id="art-caption">${html(first.line)}</p></div>
        <div class="scene-controls" hidden role="group" data-source="${root}scenes.json" data-play="${html(labels.play)}" data-pause="${html(labels.pause)}" aria-label="${html(labels.choose)}">${tabs}<button type="button" id="scene-play" aria-label="${html(labels.play)}" title="${html(labels.play)}" aria-pressed="false"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path class="play-symbol" d="M5 3l12 7-12 7Z"/><path class="pause-symbol" d="M4 3h4v14H4zm8 0h4v14h-4z"/></svg></button></div>
        <noscript><a href="${root}wiki/world/">${html(labels.profile)}</a></noscript>
      </div>` : '';
  return `<section class="opening" aria-labelledby="game-title">
    <div class="scene" id="scene">
      ${first ? `<img id="scene-art" width="1440" height="810" fetchpriority="high" src="${asset}${html(first.file)}-1440.webp" srcset="${asset}${html(first.file)}-800.webp 800w, ${asset}${html(first.file)}-1440.webp 1440w" sizes="100vw" alt="${html(first.alt)}">` : `<img id="scene-art" src="${asset}${html(site.art.news)}" alt="">`}

      <div class="scene-shade" aria-hidden="true"></div>
    </div>
    <div class="stage-inner">
      <div class="game-intro">
        <h1 id="game-title"><span class="sr-only">${html(site.name)}</span><img src="${asset}${html(site.art.logo)}" width="760" height="321" alt=""></h1>
        <p class="premise">${html(site.home.premise)}</p>
        <p class="build-channel">${html(labels.development)}${currentDownload?.isDevelopment ? ' / ' + html(currentDownload.version) : ''}</p>
        <div class="entry-actions"><a class="primary" href="${root}download/">${icon('download')}${html(currentDownload?.isDevelopment ? labels.devDownload : labels.legacyDownload)}</a><a class="play-link" href="${html(site.links.game)}">${icon('play',15)}${html(labels.game)}</a></div>
      </div>
      ${dialogue}
    </div>
  </section>`;
}

export function home(wikiPages) {
  const latest = homeNews.find(entry => entry.kind === 'update');
  const rows = homeNews.filter(entry => entry !== latest).slice(0, 4).map(entry =>
    `<a class="news-row" href="${html(entry.href)}"><span class="news-kind">${html(entry.category)}</span><strong>${html(entry.title)}</strong><time datetime="${html(entry.date)}">${html(entry.date.replaceAll('-', '.'))}</time>${icon('next', 14)}</a>`).join('');
  const guides = site.home.guides.map(step => {
    const page = wikiPages.find(entry => entry.path === step.path);
    if (!page) throw new Error('Missing homepage guide ' + step.path);
    return `<a class="play-step" href="${root}${html(page.path)}"><img src="${asset}play-${html(step.art)}.webp" alt="${html(step.alt)}" width="960" height="540" loading="lazy"><h3>${html(page.title.split(' | ')[0])} ${icon('next',15)}</h3><p>${html(page.description)}</p></a>`;
  }).join('');
  const feature = latest ? `<a class="latest-feature" href="${html(latest.href)}"><img src="${asset}${html(site.art.news)}" width="1120" height="630" loading="lazy" alt=""><div><small>${html(latest.category)} <time datetime="${html(latest.date)}">${html(latest.date.replaceAll('-', '.'))}</time></small><strong>${html(latest.title)}</strong></div></a>` : '';
  return {
    path: '', section: 'home', title: site.name, description: site.home.description,
    body: stage() + `
    <section class="home-section" aria-labelledby="latest">
      <div class="section-head"><h2 id="latest">${html(labels.news)}</h2><a class="text-link" href="${root}news/">${html(navName('news'))} ${icon('next',14)}</a></div>
      <div class="news-layout">${feature}<div class="news-list">${rows}<a class="more-updates" href="${root}updates/">${html(labels.updates)} ${icon('next',14)}</a></div></div>
    </section>
    <section class="home-section guide-section" aria-labelledby="play">
      <div class="section-head"><h2 id="play">${html(labels.guide)}</h2><a class="text-link" href="${root}wiki/">${html(navName('wiki'))} ${icon('next',14)}</a></div>
      <div class="play-gallery">${guides}</div><p class="capture-note">${html(labels.captures)}</p>
    </section>`,
  };
}
