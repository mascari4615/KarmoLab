// 브라우저에서 런처 화면을 돌리는 가짜 백엔드. src-tauri/src/lib.rs 의 명령 이름과 돌려주는 모양만 흉내 냄 (serve.mjs 가 앱보다 먼저 끼움).
// 주소 뒤에 붙이는 것
//   s=      normal 보통 / quiet 새 판 없음 / fresh 아무것도 안 깔림 / auto 자동 업데이트 켬 / offline 인터넷 없음 / blind 목록은 받고 최신 판은 못 읽음 / fail 받다가 실패 / stuck 앱이 안 꺼짐 / self 런처 새 판
//   private=1 비공개 항목 둘, login=1 로그인됨, nogl=1 WebGL 없음, tick=<밀리초> 받는 속도, wait=<밀리초> 로그인 확인과 끄기에 걸리는 시간, slow=<밀리초> 앱 상태 (app_status) 답이 늦는 시간 (돌다가 __fake.slow 로 바꿈), reboot=1 설치가 끝나도 PC 를 다시 켜기 전까지 옛 판, prefs=<json> 저장된 설정 위에 덮을 값
(() => {
  const q = new URLSearchParams(location.search);
  const scenario = q.get('s') || 'normal';
  const DAY = 86400000;
  const now = Date.now();
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const later = () => sleep(Number(q.get('wait') || 0));

  /* 그래픽 장치 없는 서버에서도 무대가 열리게. nogl 이면 반대로 막음 */
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, opts) {
    if (kind !== 'webgl2') return get.call(this, kind, opts);
    return q.has('nogl') ? null : get.call(this, kind, { ...opts, failIfMajorPerformanceCaveat: false });
  };

  const NOTES = '끄기 버튼이 바로 반응\n설정 창이 화면을 가리던 문제 수정\n작은 창에서 글자 크기 조정\n목록을 접으면 아이콘만 남음';
  const base = 'C:\\Users\\me\\AppData\\Local\\';
  const app = (version, latest, date, more) => ({ installed: true, version, latest, pub_date: date, download: 'https://github.com/', signature: 'x', notes: NOTES, page: 'https://github.com/', ...more });
  const STATUS = {
    karmolab: app('0.1.141', '0.1.142', '2026-12-21', { running: true, location: base + 'KarmoLab' }),
    dash: app('0.1.6', '0.1.6', '2026-12-10', { location: base + 'KarmoDash' }),
    'karmo-maid': app('0.1.141', '0.1.142', '2026-12-22', { location: base + 'karmo-maid', prev: '0.1.140', dev_available: true, dev_version: 'main 1a2b3c4' }),
    'sample-game': app('0.3.0', '0.3.1', '2026-12-20', { location: base + 'sample-game' }),
    'sample-local': { installed: false },
  };
  if (scenario === 'fresh') for (const k of Object.keys(STATUS)) STATUS[k] = { ...STATUS[k], installed: false, version: null, prev: null, running: false, location: null, dev_available: false };
  if (scenario === 'quiet') {
    for (const st of Object.values(STATUS)) if (st.installed) st.version = st.latest;
    STATUS.karmolab.running = false;
  }
  const PRIVATE = [
    { id: 'sample-game', name: 'Sample Game', summary: '비공개 게임', kind: 'unity', access: 'private', builds: 'laptop', install: { format: 'zip' }, art: { accent: '#3f7d58', mascot_private: 'sample.webp', cast: { name: '보기', lines: { idle: ['준비됐어'] } } } },
    { id: 'sample-local', name: 'Sample Local', summary: '이 PC 의 작업 폴더에서 켜는 앱', kind: 'tool', access: 'private', install: { format: 'local' }, local: { remote: 'https://example.com/', stop: ['x'] } },
  ];
  const PREFS = {
    autoUpdate: scenario === 'auto',
    closeToTray: true,
    apps: scenario === 'fresh' ? {} : {
      karmolab: { last: now - 3600000, total: 41 * 3600 + 720, favorite: true },
      dash: { last: now - DAY, total: 112 * 3600 },
      'karmo-maid': { last: now - 3 * DAY, total: 19 * 3600 },
    },
    log: scenario === 'fresh' ? [] : [
      { id: 'dash', name: 'KarmoDash', version: '0.1.6', at: now - DAY, ok: true, auto: true },
      { id: 'karmolab', name: 'KarmoLab', version: '0.1.141', at: now - 3 * DAY, ok: true, auto: true },
    ],
    ...JSON.parse(q.get('prefs') || '{}'),
  };

  const LISTEN = {};
  const emit = (name, payload) => LISTEN[name] && LISTEN[name]({ payload });
  const calls = [];
  let online = scenario !== 'offline';
  let login = q.has('login') || q.has('private') ? 'tester' : null;
  let password = '';
  /* 받는 중인 일. id -> { got, stop(이유) } */
  const jobs = {};
  const kept = {};
  const TOTAL = 86 * 1024 * 1024;

  const FAKE = {
    async fetch_manifest() {
      if (!online) throw 'raw.githubusercontent.com 에 연결 못 함. 인터넷 연결을 확인하고 잠시 뒤 다시';
      const m = await (await fetch('manifest.json')).json();
      if (login && q.has('private')) m.apps.push(...PRIVATE);
      // 그림 없는 웹 앱도 받아 내는지. 지금 목록에는 그런 앱이 없음
      m.apps.push({ id: 'plain', name: 'Plain', kind: 'web', summary: '', open: 'https://example.com/', art: { bg: 'sky-dusk', icon: 'tool', accent: '#a3362b', accent_ink: '#ffffff' } });
      m.private = { state: login ? 'ok' : 'none' };
      return m;
    },
    /* 실제 백엔드처럼 깔린 판은 물은 때에 읽고, 최신 판을 받느라 답만 늦음.
       늦는 시간은 물은 때의 slow. 그 뒤에 slow 를 줄이면 기다리던 답도 당겨짐 */
    async app_status({ app: a }) {
      const st = { installed: false, ...STATUS[a.id], running: !!STATUS[a.id]?.running, dev_running: !!STATUS[a.id]?.dev_running, ...(online && scenario !== 'blind' ? {} : { latest: null, download: null, notes: null, page: null, error: 'github.com 에 연결 못 함. 인터넷 연결을 확인하고 잠시 뒤 다시' }) };
      const [asked, slow] = [Date.now(), window.__fake.slow];
      while (Date.now() - asked < Math.min(slow, window.__fake.slow)) await sleep(20);
      return st;
    },
    running_status: ({ app: a }) => ({ release: !!STATUS[a.id]?.running, dev: !!STATUS[a.id]?.dev_running }),
    get_settings: () => ({ workspace: 'C:\\Users\\me\\repos', prefs: PREFS, autostart: false }),
    save_prefs: ({ prefs }) => void (window.__fake.saved = structuredClone(prefs)),
    launch_app({ app: a, channel }) {
      if (scenario === 'fail' && !window.__fake.found) throw '실행 파일을 못 찾음';
      setTimeout(() => (STATUS[a.id][channel === 'dev' ? 'dev_running' : 'running'] = true), 700);
    },
    stop_app: ({ app: a, channel }) => later().then(() => {
      if (scenario === 'stuck') throw '남은 실행 프로세스를 못 끔';
      STATUS[a.id][channel === 'dev' ? 'dev_running' : 'running'] = false;
    }),
    install_app: ({ app: a, version }) =>
      new Promise((done, fail) => {
        const job = (jobs[a.id] = { got: kept[a.id] || 0 });
        const end = (why) => {
          clearInterval(job.timer);
          delete jobs[a.id];
          return why ? fail(why) : done();
        };
        job.stop = (why) => {
          if (why === '일시정지함') kept[a.id] = job.got;
          else delete kept[a.id];
          end(why);
        };
        job.timer = setInterval(() => {
          job.got += TOTAL / 100;
          if (scenario === 'fail' && job.got > TOTAL * 0.4) return end('서버가 파일을 주지 않음 (503)');
          emit('install-progress', { id: a.id, got: Math.min(job.got, TOTAL), total: TOTAL, phase: job.got < TOTAL ? 'download' : 'install' });
          if (job.got < TOTAL * 1.1) return;
          if (!q.has('reboot')) STATUS[a.id] = { ...STATUS[a.id], installed: true, version, location: base + a.id };
          delete kept[a.id];
          end();
        }, window.__fake.ticks[a.id] || Number(q.get('tick') || 60));
      }),
    pause_install: ({ id }) => jobs[id]?.stop('일시정지함'),
    cancel_install: ({ id }) => jobs[id]?.stop('취소함'),
    discard_partial: ({ app: a }) => void delete kept[a.id],
    uninstall_app: ({ app: a }) => void Object.assign(STATUS[a.id], { installed: false, version: null, location: null, prev: null }),
    rollback_app: ({ app: a }) => void Object.assign(STATUS[a.id], { version: STATUS[a.id].prev, prev: null }),
    github_status: () => later().then(() => login),
    github_use_git_login: () => void (login = 'tester'),
    github_set_token({ token }) {
      if (!token) throw '토큰이 비어 있음';
      login = 'tester';
    },
    github_clear: () => void (login = null),
    self_update_check: () => (scenario === 'self' ? '0.1.99' : null),
    self_update_install: () => new Promise(() => [10, 55, 90].forEach((n, i) => setTimeout(() => emit('self-update-progress', [n, 100]), 200 * (i + 1)))),
    laptop_dl_status: () => !!password,
    laptop_dl_set: ({ password: p }) => void (password = p),
    laptop_dl_check: () => password === 'right',
    laptop_builds: () =>
      [['0.3.2', 41, 'release'], ['0.3.2', 40, 'development']].map(([version, runNumber, buildType]) => ({ name: 'b' + runNumber, version, runNumber, buildType, ref: 'main', commit: 'abc1234', builtAt: now - DAY, state: 'done', download: 'https://example.com/b.zip', artifact: { size: 512 * 1024 * 1024, sha256: 'x' } })),
    sync_pull: () => ({ data: { apps: {} }, sha: null }),
    async private_image({ path }) {
      if (path.endsWith('.rig.png')) throw '없음';
      const blob = await (await fetch('img/mascot-launcher.webp')).blob();
      return new Promise((done) => {
        const r = new FileReader();
        r.onload = () => done(r.result);
        r.readAsDataURL(blob);
      });
    },
  };
  window.__fake = { status: STATUS, calls, emit, /* 켜져 있는 앱에 깔거나 지운 일 */ over: [], slow: Number(q.get('slow') || 0), /* 앱마다 다른 받는 속도 */ ticks: {}, saved: null, drags: 0, hidden: 0, online: (on) => (online = on) };
  window.__TAURI__ = {
    core: {
      invoke: async (name, args) => {
        calls.push([name, args]);
        if (/^(un)?install_app$/.test(name) && STATUS[args.app.id]?.running) window.__fake.over.push(name);
        return FAKE[name] ? FAKE[name](args || {}) : null;
      },
    },
    event: { listen: async (name, fn) => void (LISTEN[name] = fn) },
    app: { getVersion: async () => '0.1.36' },
    window: {
      getCurrentWindow: () => ({
        minimize: async () => {},
        hide: async () => void window.__fake.hidden++,
        /* Windows 는 끄는 동안 마우스를 가져가 화면에는 떼는 순간과 click 이 안 옴 (tao drag_window) */
        startDragging: async () => {
          window.__fake.drags++;
          const eat = (e) => e.stopImmediatePropagation();
          const kinds = ['pointerup', 'mouseup', 'click'];
          for (const k of kinds) window.addEventListener(k, eat, true);
          window.addEventListener('pointerdown', () => kinds.forEach((k) => window.removeEventListener(k, eat, true)), { capture: true, once: true });
        },
        startResizeDragging: async () => {},
        isVisible: async () => true,
        isMinimized: async () => false,
      }),
    },
  };
})();
