/**
 * 호스트별 경로 변환. Worker 와 시험이 같이 쓴다 (memo change.site-split).
 *
 * 원본은 호스트마다 Cloudflare Pages 배포 (아래 ORIGIN_BY_HOST). 호스트가 달라도 파일은 같고, 뿌리 (`/`) 만 호스트마다 다르게
 *   toys.*  뿌리 그대로 (KarmoToys 셸). lab.* 도 비우기 전까지 같음
 *   dash.*  뿌리를 전용 front (`/dash/`) 로. KarmoLab 셸을 안 싣는 제 장
 *   mascari4615.com (apex, www) 는 서비스 소개 한 장 (`home/`). 원본으로 안 감
 *   blog.*  뿌리를 글 목록 (`/posts/`) 으로
 *   byeoru.*, launcher.*, maid.*  소개 한 장씩 (`home/at/`). 원본으로 안 감
 *   about.*  소개와 포트폴리오 한 장 (`apps/portfolio`). blog, lab, dash 의 `/about/` 도 여기로
 * 그 외 경로는 그대로. 되돌리기는 DNS 삭제
 */
export const ROOT_BY_HOST = {
  toys: '/',
  lab: '/',
  dash: '/',
  blog: '/',
  edit: '/',
  help: '/',
  about: '/',
};

/* 호스트마다 **제 배포**로 (Cloudflare Pages 프로젝트 셋, 2026-09-23).
   Pages 사용자 도메인은 DNS 편집 권한이 없어 못 붙임. 이름은 Worker 가 받고 내용은 각 배포에서 가져옴.
   배포는 이미 갈라져 있으므로 분리는 그대로 */
export const ORIGIN_BY_HOST = {
  // KarmoToys. KarmoLab 배포를 그대로 이어받음 (memo change.karmotoys). lab 은 데스크톱 앱이 넘어온 뒤 빈 장으로
  toys: 'https://karmolab-lab.pages.dev',
  lab: 'https://karmolab-lab.pages.dev',
  blog: 'https://karmolab-blog.pages.dev',
  dash: 'https://karmolab-dash.pages.dev',
  edit: 'https://karmo-edit.pages.dev',
  // 고객센터 (apps/help)
  help: 'https://karmo-help.pages.dev',
  // 소개와 포트폴리오 (apps/portfolio)
  about: 'https://karmo-portfolio.pages.dev',
};

export function originFor(host, fallback) {
  const kind = kindOf(host);
  return ORIGIN_BY_HOST[kind] || fallback;
}

/** 이 저장소의 파일 (`home/at/<이름>/`) 로 답하는 소개 장. bot.* 은 봇 서버 API 라 벼루는 byeoru.* */
export const PAGE_HOSTS = ['byeoru', 'launcher', 'maid'];

/** 저장분을 새 주소로 건네는 장 (`home/at/lab/moved/`). 옛 주소 둘에서만 열림 */
export const isMovedPath = (host, pathname) => ['lab', 'edit'].includes(kindOf(host)) && /^\/moved\/(send\.js)?$/.test(pathname);

/**
 * 빈 KarmoLab (memo change.karmotoys). 제 장은 뿌리와 서비스 워커뿐이고 나머지 경로는 새 자리로.
 * 돌려주는 값: { file } 이면 `home/at/lab` 의 파일, { to } 면 301
 */
export function emptyLab(url) {
  const p = url.pathname;
  if (p === '/' || p === '/index.html') return { file: '/at/lab/' };
  if (p === '/lot.js' || p === '/sw.js') return { file: '/at/lab' + p };
  if (/^\/(karmo|canon)\.css$/.test(p)) return { file: p };
  // 스토어 두 곳에 개인정보처리방침 주소로 등록돼 있음
  if (/^\/extension(\/|$)/.test(p)) return { to: 'https://help.mascari4615.com/services/extension/' };
  if (/^(\/(en|ja))?\/t\/arcade(\/|\.md$|$)/.test(p)) return { to: 'https://arcade.mascari4615.com/' + url.search };
  return { to: 'https://toys.mascari4615.com' + p + url.search };
}

/** 런처 설치 파일. 최신 판 번호는 런처가 스스로 업데이트할 때 읽는 파일에서 */
export const LAUNCHER_LATEST = 'https://github.com/mascari4615/KarmoLab/releases/download/launcher-updater/latest.json';
export function launcherSetup(version) {
  if (!/^\d+\.\d+\.\d+$/.test(String(version))) return null;
  return `https://github.com/mascari4615/KarmoLab/releases/download/launcher-v${version}/Karmo-Launcher-Setup.exe`;
}

/** 호스트의 첫 조각 (`lab.mascari4615.com` -> `lab`). 모르는 호스트는 lab 취급 */
export function kindOf(host) {
  const h = String(host || '').toLowerCase();
  if (h === 'mascari4615.com' || h === 'www.mascari4615.com') return 'home';
  const first = h.split('.')[0];
  if (h === `${first}.mascari4615.com` && PAGE_HOSTS.includes(first)) return first;
  return Object.prototype.hasOwnProperty.call(ROOT_BY_HOST, first) ? first : 'lab';
}

/** 요청 경로를 원본 경로로. `/` 와 `/index.html` 만 바꾼다 */
export function originPath(host, pathname) {
  const kind = kindOf(host);
  if (kind === 'home') return null;
  if (pathname === '/' || pathname === '/index.html') return ROOT_BY_HOST[kind];
  return pathname;
}

/* KarmoEdit 으로 옮긴 도구의 옛 주소 (memo change.karmo-tbd-split, 2026-11-06). 쌓인 검색 평가를 넘기려고 301 */
export const EDIT_ORIGIN = 'https://edit.mascari4615.com';
export const EDIT_TOOLS = new Set(["asciiart","audiocut","audiofade","audiojoin","audiolevel","audiospeed","bgremove","cleanup","docscan","exifclean","favicon","heung","idphoto","image","imageedit","imgbatch","imgmerge","imgresize","meok","redact","sound","subtitle","video2audio","video2gif","video2img","videobg","videocompress","videorotate","videotool","videotrim"]);

/** lab 호스트의 옛 도구 주소면 새 주소, 아니면 null */
export function movedToolUrl(host, pathname) {
  if (kindOf(host) !== 'lab') return null;
  if (pathname === '/meok' || pathname === '/meok/' || pathname === '/meok/index.html') return EDIT_ORIGIN + '/#meok';
  const m = /^(?:\/(?:en|ja))?\/t\/([a-z0-9-]+)(?:\/(?:index\.html)?|\.md)?$/.exec(pathname);
  return m && EDIT_TOOLS.has(m[1]) ? EDIT_ORIGIN + '/#' + m[1] : null;
}
