import { homeNews } from './news.mjs';

const root = '/official/';
const asset = root + 'assets/';

const scenes = [
  { id: 'yawn', name: '욘', file: 'yawn-night', line: '귀찮아. 알아서 해.', alt: '등불을 켠 숲속 집에서 담요를 덮고 책을 읽는 욘' },
  { id: 'ring', name: '링', file: 'ring-return', line: '그거 진짜 귀찮아서예요?', alt: '지도와 돌을 양손에 들고 집으로 돌아온 인형 링' },
  { id: 'alisa', name: '알리사', file: 'alisa-tea', line: '오늘은 이쪽이 더 좋을 것 같아서요.', alt: '햇살이 드는 서재에서 찻잔을 건네는 인형 알리사' },
];

const playGuide = [
  { art: 'entrance', title: '던전 입장', path: 'guide/survival', alt: '알리사와 던전 입장 메뉴', copy: '슬라임 숲에서 첫 전투를 시작한다.' },
  { art: 'survival', title: '정예 출현', path: 'guide/timeline', alt: '슬라임 무리를 피하며 싸우는 플레이 화면', copy: '정예와 무리가 오는 시각을 확인한다.' },
  { art: 'chest', title: '장비 진화', path: 'evolutions', alt: '정예의 상자를 열어 보상 카드를 확인하는 장면', copy: '장비의 조건을 채우고 상자에서 진화를 얻는다.' },
];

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
  const tabs = scenes.map((scene, index) => `<button type="button" data-scene="${index}" aria-label="${scene.name} 장면 보기" aria-pressed="${index === 0}">
    <img src="${asset}${scene.id}-face.webp" alt="" width="64" height="64"><span>${scene.name}</span>
  </button>`).join('');
  return `<section class="opening" aria-labelledby="game-title">
    <div class="scene" id="scene">
      <img id="scene-art" width="1440" height="810" fetchpriority="high" src="${asset}${first.file}-1440.webp" srcset="${asset}${first.file}-800.webp 800w, ${asset}${first.file}-1440.webp 1440w" sizes="100vw" alt="${first.alt}">
      <div class="scene-shade" aria-hidden="true"></div>
    </div>
    <div class="stage-inner">
      <div class="game-intro">
        <h1 id="game-title"><span class="sr-only">마녀: 귀찮아!</span><img src="${asset}title-ko.webp" width="760" height="321" alt=""></h1>
        <p class="premise">숲속 마녀 욘과 인형들의 이야기</p>
        <div class="entry-actions"><a class="primary" href="${root}download/">${icon('download')}Windows 다운로드</a><a class="play-link" href="/play/">${icon('play',15)}웹 세계 입장</a></div>
      </div>
      <div class="scene-foot">
        <div class="scene-line" aria-live="polite" aria-atomic="true"><a id="speaker" href="${root}wiki/world/yawn/">욘 ${icon('next',12)}</a><p id="art-caption">${first.line}</p></div>
        <div class="scene-controls" hidden role="group" aria-label="인물 장면 선택">${tabs}<button type="button" id="scene-play" aria-label="장면 이어보기" title="장면 이어보기" aria-pressed="false"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path class="play-symbol" d="M5 3l12 7-12 7Z"/><path class="pause-symbol" d="M4 3h4v14H4zm8 0h4v14h-4z"/></svg></button></div>
        <noscript><a href="${root}wiki/world/">인물 소개 보기</a></noscript>
      </div>
    </div>
    <script id="scene-list" type="application/json">${JSON.stringify(scenes)}</script>
  </section>`;
}

export function home() {
  const latest = homeNews.find(entry => entry.category === '업데이트');
  const news = homeNews.filter(entry => entry !== latest).slice(0,4).map(entry => `<a class="news-row" href="${entry.href}"><span class="news-kind">${entry.category}</span><strong>${entry.title}</strong><time datetime="${entry.date}">${entry.date.replaceAll('-', '.')}</time>${icon('next',14)}</a>`).join('');
  const guides = playGuide.map(step => `<a class="play-step" href="${root}wiki/${step.path}/"><img src="${asset}play-${step.art}.webp" alt="${step.alt}" width="960" height="540" loading="lazy"><h3>${step.title} ${icon('next',15)}</h3><p>${step.copy}</p></a>`).join('');
  return {
    path: '', section: 'home', title: '마녀: 귀찮아!', description: '숲속 마녀 욘과 인형들의 이야기. 게임 다운로드, 공지사항, 업데이트와 게임 위키.',
    body: stage() + `
    <section class="home-section" aria-labelledby="latest">
      <div class="section-head"><h2 id="latest">게임 소식</h2><a class="text-link" href="${root}news/">공지사항 ${icon('next',14)}</a></div>
      <div class="news-layout">
        <a class="latest-feature" href="${latest.href}"><img src="${asset}forest.webp" width="1120" height="630" loading="lazy" alt=""><div><small>${latest.category} <time datetime="${latest.date}">${latest.date.replaceAll('-', '.')}</time></small><strong>${latest.title}</strong></div></a>
        <div class="news-list">${news}<a class="more-updates" href="${root}updates/">업데이트 기록 ${icon('next',14)}</a></div>
      </div>
    </section>
    <section class="home-section guide-section" aria-labelledby="play">
      <div class="section-head"><h2 id="play">슬라임 숲 공략</h2><a class="text-link" href="${root}wiki/">게임 위키 ${icon('next',14)}</a></div>
      <div class="play-gallery">${guides}</div><p class="capture-note">개발 중 촬영한 게임 화면</p>
    </section>`,
  };
}
