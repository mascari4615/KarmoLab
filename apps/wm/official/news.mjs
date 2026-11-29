const repo = 'https://github.com/mascari4615/Witch-Mendokusai';
const checked = '2026-11-29';
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const releases = [
  { version: 'v0.0.9', date: '2026-11-12', publishedAt: '2026-11-12T14:21:59Z', size: 131522195, sha256: '820eb473ba280fa09eb70c3b2fe3be5012c59fca92764eedc682a993c2ed5319', title: '생존 던전의 선택과 성장', summary: '장비 진화, 위협 단계, 리롤과 차단. 생존 던전의 선택지를 넓혔습니다.', groups: [
    ['전투와 성장', ['기본 장비 4종에 상자 진화 카드를 추가했습니다.', '레벨업 선택에 리롤, 스킵, 차단을 연결하고 영구 강화로 횟수를 늘릴 수 있게 했습니다.', '던전 입장과 결과에 위협 단계를 표시하고 전투와 냥 보상에 적용했습니다.', '10분 던전의 4분, 7분 정예에게서 상자를 확정 획득하도록 바꿨습니다.']],
    ['화면과 조작', ['시작 화면을 언덕 위 나무가 있는 무대와 글자 메뉴로 바꿨습니다.', '전투 HUD에 다음 사건 예고를 추가했습니다.', '레벨업, 카드 선택, 결과, 던전 입장 화면의 키보드 선택을 정리했습니다.', '체력이 낮아지면 화면 가장자리가 붉게 맥동합니다.']],
    ['수정', ['보스 처치 직후 사망했을 때 패배로 기록되던 문제를 수정했습니다.', '결과창이 떠 있는 동안 전투 HUD를 숨깁니다.', '최대 체력을 강화한 뒤 던전에 입장하면 체력이 덜 차던 문제를 수정했습니다.', '데이터를 불러오기 전에 종료하면 저장 파일이 비워지던 문제를 수정했습니다.']],
  ] },
  { version: 'v0.0.8', date: '2026-11-05', publishedAt: '2026-11-04T21:42:11Z', size: 659188614, sha256: 'f25357bcc4b3662a7250ca6138513d5e4149c01a116cd550f6fcb506a0302060', title: '저장 복원과 표시 수정', summary: '저장 데이터 복원과 알리사 스프라이트 표시를 수정했습니다.', groups: [['수정', ['작업 관련 저장 데이터를 복원하는 처리를 수정했습니다.', '알리사 스프라이트의 밉맵을 껐습니다.']]] },
  { version: 'v0.0.7', date: '2026-11-04', publishedAt: '2026-11-04T10:47:16Z', size: 600759145, sha256: 'be1465c7f82c138cab760ca85992797466c44ac8ecd4984c2e4183fc4b6b3917', title: '싱글 플레이 진입 정리', summary: '싱글 플레이의 서버 연결을 분리하고 솥 지도를 닫는 조작을 정리했습니다.', groups: [['수정', ['로비에서 싱글 플레이와 멀티 플레이를 구분하고, 싱글 플레이는 서버에 접속하지 않도록 바꿨습니다.', '솥 지도를 Esc 키, 닫기 버튼, 메뉴 전환으로 닫을 수 있게 했습니다.']]] },
  { version: 'v0.0.6', date: '2026-11-03', publishedAt: '2026-11-03T11:32:35Z', size: 601024366, sha256: '6193f7f23768dc38d8f1af8044c8bc3c85c32ede592f608cdf5cf6eb110ac04c', title: '검의 궤적과 타격 범위', summary: '검을 휘두르는 연출을 실제 판정 범위에 맞추고 공격 처리 비용을 줄였습니다.', groups: [['전투', ['검 휘두르기의 궤적과 획이 실제 판정 범위를 따르도록 바꿨습니다.', '검 공격과 진화 연출에 새로운 휘두르기 표현을 적용했습니다.']], ['성능', ['가장 가까운 조준 대상을 프레임당 한 번 찾도록 정리했습니다.', '검 공격 범위를 측정할 때 공격마다 생기던 배열 할당을 없앴습니다.']]] },
];

export const earlierReleases = [
  { version: 'v0.0.5', date: '2026-11-03', prerelease: false, hasDownload: true },
  { version: 'v0.0.4', date: '2026-05-09', prerelease: false, hasDownload: false },
  { version: 'v0.0.3', date: '2025-03-03', prerelease: true, hasDownload: true },
  { version: 'v0.0.2', date: '2024-06-19', prerelease: true, hasDownload: true },
  { version: 'v0.0.1', date: '2024-06-05', prerelease: true, hasDownload: true },
];

const latest = releases[0];
const releaseUrl = (r) => `${repo}/releases/tag/${r.version}`;
const assetName = (r) => `WitchMendokusai-${r.version}-windows.zip`;
const assetUrl = (r) => `${repo}/releases/download/${r.version}/${assetName(r)}`;
const internal = (path, text) => `<a href="/official/${path}">${escape(text)}</a>`;
const external = (url, text) => `<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(text)}<span class="wm-news-sr"> (새 창)</span></a>`;
const list = (items) => `<ul>${items.map((item) => `<li>${escape(item)}</li>`).join('')}</ul>`;
const heading = (label, title, description) => `<header class="wm-news-heading">${label ? `<p class="wm-news-kicker">${escape(label)}</p>` : ''}<h1>${escape(title)}</h1>${description ? `<p>${escape(description)}</p>` : ''}</header>`;
const shell = (body) => `<div class="wm-news">${body}</div>`;
const dateFormatter = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Seoul' });
const date = (value) => `<time datetime="${value}">${dateFormatter.format(new Date(value + 'T00:00:00+09:00'))}</time>`;

const installSteps = `<ol class="wm-news-install"><li><strong>ZIP 받기</strong><span>Windows PC에서 공개판 ZIP 파일을 받습니다.</span></li><li><strong>모두 압축 풀기</strong><span>ZIP 파일을 마우스 오른쪽 버튼으로 누르고 <b>모두 압축 풀기</b>를 선택합니다.</span></li><li><strong>WitchMendokusai.exe 실행</strong><span>압축을 푼 폴더에서 <b>WitchMendokusai.exe</b>를 엽니다. 데이터 폴더와 DLL 파일은 같은 폴더에 둡니다.</span></li></ol>`;

function downloadBody() {
  return shell(`${heading('', '다운로드', 'Windows PC에서 마녀의 이야기를 시작하세요.')}
    <section class="wm-news-download" aria-label="Windows 공개판 다운로드">
      <div class="wm-news-download-art"><img src="/official/assets/forest.webp" alt="푸른 숲속에 열린 마법의 문" width="1120" height="630" fetchpriority="high"><span lang="en" translate="no">Witch: Mendokusai!</span></div>
      <div class="wm-news-download-content"><p class="wm-news-kicker">Windows 공개판</p><h2>마녀: 귀찮아!</h2><p class="wm-news-version">${latest.version} <span>공개 ${date(latest.date)}</span></p><p>${escape(latest.summary)}</p><a class="wm-news-download-button" href="${assetUrl(latest)}">Windows ZIP 받기 <span>${(latest.size / 1000000).toFixed(1)} MB</span></a><p class="wm-news-download-help">Windows PC용 ZIP 파일입니다.</p><p class="wm-news-release-link">${internal(`updates/${latest.version}/`, '업데이트 내용')}</p></div>
    </section>
    <div class="wm-news-download-layout"><section class="wm-news-article"><h2>설치하기</h2>${installSteps}<p>${internal('news/download-guide/', '설치 도움말')}</p><h2>문의</h2><p>${external(`${repo}/issues`, '문제 제보 및 문의')}에서 버전과 문제 발생 순서를 남겨 주세요. GitHub 로그인이 필요합니다.</p><p>${internal('news/versions-and-support/', '문의 안내')}</p></section>
    <aside class="wm-news-file"><h2>파일 정보</h2><dl><dt>버전</dt><dd>${latest.version}</dd><dt>파일 이름</dt><dd>${assetName(latest)}</dd><dt>정확한 크기</dt><dd>${latest.size.toLocaleString('en-US')} bytes</dd><dt>정보 확인일</dt><dd>${checked}</dd></dl><p>${external(releaseUrl(latest), 'GitHub에서 원본 파일 보기')}</p><details><summary>SHA-256 확인</summary><p>파일이 정상적으로 받아졌는지 확인할 때 사용합니다.</p><code class="wm-news-checksum">${latest.sha256}</code><p>파일이 있는 폴더에서 PowerShell을 열어 아래 명령을 실행한 뒤 값을 비교합니다.</p><pre><code>Get-FileHash .\\${assetName(latest)} -Algorithm SHA256</code></pre></details><p>${external(`${repo}/releases`, '이전 릴리스 보기')}</p></aside></div>`);
}

const notices = [
  { slug: 'download-guide', title: '게임 설치 안내', summary: '다운로드와 실행 방법, 설치 중 문제가 생겼을 때의 도움말.', body: `<p>${internal('download/', 'Windows용 게임 받기')}</p><h2>설치 순서</h2>${installSteps}<h2>설치 도움말</h2><details><summary>압축 파일이 열리지 않아요</summary><p>다운로드가 끝났는지 확인한 뒤 파일을 다시 받아 주세요. 파일 크기와 SHA-256은 ${internal('download/', '다운로드 페이지')}에서 확인할 수 있습니다.</p></details><details><summary>어떤 파일을 실행하나요?</summary><p><strong>WitchMendokusai.exe</strong>를 실행합니다. UnityCrashHandler64.exe는 게임 실행 파일이 아닙니다. 데이터 폴더와 DLL 파일도 함께 있어야 합니다.</p></details><details><summary>보안 프로그램에서 경고가 떠요</summary><p>경고 내용을 확인하고 ${external(`${repo}/issues`, '문의 게시판')}에 알려 주세요. 받은 파일은 다운로드 페이지의 SHA-256과 비교할 수 있습니다.</p></details>` },
  { slug: 'versions-and-support', title: '버전 확인 및 오류 제보', summary: '플레이 중 발견한 문제를 알려 주세요.', body: `<h2>버전 확인</h2><p>현재 배포 버전은 <strong>${latest.version}</strong>입니다. ${internal('updates/', '버전별 변경 내용')}에서 업데이트 기록을 확인할 수 있습니다.</p><h2>오류 제보</h2><p>${external(`${repo}/issues`, 'GitHub 문의 게시판')}에 아래 내용을 남겨 주세요. GitHub 로그인이 필요합니다.</p><ul><li>플레이한 게임 버전과 Windows 버전</li><li>문제가 발생한 상황과 재현 순서</li><li>오류 문구 또는 화면</li></ul><p>저장 파일과 로그에 개인 정보가 포함되어 있다면 공개 글에 첨부하기 전에 지워 주세요.</p>` },
];

export const homeNews = [
  ...notices.map((n) => ({ href: `/official/news/${n.slug}/`, title: n.title, date: checked, category: '안내', summary: n.summary })),
  ...releases.map((r) => ({ href: `/official/updates/${r.version}/`, title: `${r.version} ${r.title}`, date: r.date, category: '업데이트', summary: r.summary })),
].sort((a, b) => b.date.localeCompare(a.date));

function rows(items) {
  return `<div class="wm-news-list">${items.map((item) => `<a class="wm-news-row" href="${item.href}"><span class="wm-news-meta"><span>${escape(item.category)}</span>${date(item.date)}</span><span class="wm-news-row-content"><strong>${escape(item.title)}</strong><span>${escape(item.summary)}</span></span></a>`).join('')}</div>`;
}

function releaseLead() {
  return `<a class="wm-news-lead" href="/official/updates/${latest.version}/"><img src="/official/assets/forest.webp" alt="" width="1120" height="630" fetchpriority="high"><div><p class="wm-news-kicker">최신 업데이트 <span>${latest.version}</span></p><h2>${escape(latest.title)}</h2><p>${escape(latest.summary)}</p>${date(latest.date)}</div></a>`;
}

export function buildNews() {
  const pages = [
    { path: 'news/', title: '공지사항', description: '마녀: 귀찮아!의 업데이트와 게임 이용 안내.', section: 'news', body: shell(`${heading('', '공지사항', '')}${releaseLead()}${rows(homeNews.filter((item) => item.href !== `/official/updates/${latest.version}/`))}<p class="wm-news-source">안내는 갱신일, 업데이트는 배포일 기준입니다. 한국 시간으로 표시합니다.</p>`) },
    { path: 'updates/', title: '업데이트', description: 'WM 공개 릴리스의 버전별 변경 기록.', section: 'updates', body: shell(`${heading('', '업데이트', '')}${releaseLead()}${rows(homeNews.filter((n) => n.category === '업데이트' && n.href !== `/official/updates/${latest.version}/`))}<section class="wm-news-archive" aria-labelledby="archive-heading"><h2 id="archive-heading">이전 공개 기록</h2><ul>${earlierReleases.map((r) => `<li>${external(releaseUrl(r), r.version)}${date(r.date)}<span>${r.prerelease ? '시험 공개판' : '공개판'}${r.hasDownload ? '' : ' / 첨부 파일 없음'}</span></li>`).join('')}</ul><p class="wm-news-source">${external(`${repo}/releases`, '전체 릴리스 기록 보기')}</p></section>`) },
    ...notices.map((n) => ({ path: `news/${n.slug}/`, updatedAt: checked, articleType: 'guide', title: n.title, description: n.summary, section: 'news', body: shell(`<article class="wm-news-article">${internal('news/', '공지사항 목록')}${heading('안내', n.title, n.summary)}<p class="wm-news-meta">안내 갱신 ${date(checked)}</p>${n.body}<footer class="wm-news-callout"><p>${internal('download/', '게임 다운로드')} / ${internal('news/', '공지사항 목록')}</p></footer></article>`) })),
    ...releases.map((r) => ({ path: `updates/${r.version}/`, publishedAt: r.publishedAt, articleType: 'release', title: `${r.version} ${r.title}`, description: r.summary, section: 'updates', body: shell(`<article class="wm-news-article">${internal('updates/', '업데이트 목록')}${heading(r.version, r.title, r.summary)}<p class="wm-news-meta">공개 ${date(r.date)}${r === latest ? ' <span class="wm-news-badge">현재 공개판</span>' : ' <span>이전 공개판</span>'}</p>${r.groups.map(([title, items]) => `<h2>${escape(title)}</h2>${list(items)}`).join('')}<aside class="wm-news-callout"><p>${external(releaseUrl(r), `${r.version} 릴리스 원문`)} / ${internal('download/', '최신 공개판 받기')}</p></aside></article>`) })),
    { path: 'download/', title: '다운로드', description: `WM Windows 공개판 ${latest.version} 다운로드와 설치 안내.`, section: 'download', body: downloadBody() },
  ];
  return pages;
}
