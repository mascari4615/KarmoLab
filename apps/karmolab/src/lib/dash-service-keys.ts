type KeySource = { url: string; title: string; intro: string };

/** 키를 받는 앱마다 하나. 응답 모양은 같음 (`items`). 값은 넣기만 하고 다시 읽지 않음 */
export const KEY_SOURCES: KeySource[] = [
  {
    url: 'https://mois1.mascari4615.com/dash/service-keys',
    title: '서비스 키',
    intro: 'KarmoAI가 실행 중에 읽는 MOIS의 키를 등록하거나 교체합니다.',
  },
  {
    // 서버는 apps/cuesheet/worker/keys.mjs
    url: 'https://cuesheet.mascari4615.com/api/keys',
    title: '큐시트 치지직 키',
    intro: '치지직 개발자 센터에서 받은 값 두 개를 넣으면 큐시트의 치지직 연결이 바로 켜집니다.',
  },
];

type ServiceKey = {
  name: string;
  label: string;
  configured: boolean;
  updatedAt: number | null;
};

function button(label: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'myai-mode';
  el.textContent = label;
  return el;
}

function link(label: string, url: string): HTMLAnchorElement {
  const el = document.createElement('a');
  el.textContent = label;
  el.href = url;
  el.target = '_blank';
  el.rel = 'noopener noreferrer';
  return el;
}

export function googleCreditsPanel(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'myai-card';
  const title = document.createElement('h3');
  title.className = 'myai-vendor';
  title.textContent = 'Google AI Pro 크레딧';
  section.append(title);
  const items: Array<[string, string, string]> = [
    ['Gemini 앱 사용량과 초기화', '구독 한도', 'https://gemini.google.com/usage'],
    ['Google One AI 크레딧 활동', '충전 크레딧 잔액과 사용 내역', 'https://one.google.com/ai/activity'],
    ['Google Flow 크레딧', '월 1,000 지급 기준, 잔액은 프로필 메뉴', 'https://flow.google.com/'],
    ['Flow Music 크레딧', '월 10,000 지급 기준', 'https://flowmusic.google/'],
    ['Google Cloud 개발자 크레딧', '월 US$10 지급 기준, Gemini API에 사용 가능', 'https://me.developers.google.com/benefits'],
    ['Google Cloud 결제 계정별 적용 내역', '크레딧과 사용액 확인', 'https://console.cloud.google.com/billing/credits'],
  ];
  const list = document.createElement('ul');
  for (const [name, desc, url] of items) {
    const item = document.createElement('li');
    item.append(link(name, url), document.createTextNode(' (' + desc + ')'));
    list.append(item);
  }
  const state = document.createElement('p');
  state.className = 'myai-lede';
  state.textContent = 'Flow, Flow Music과 Cloud의 실제 잔액은 연결된 공식 화면에서 확인합니다.';
  section.append(list, state, link('Google AI Pro 한국 혜택', 'https://one.google.com/intl/ko_kr/about/google-ai-plans/'));
  return section;
}

export function serviceKeysPanel(
  token: () => Promise<string | null>,
  onDispose: (fn: () => void) => void,
  source: KeySource,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'myai-card';
  const title = document.createElement('h3');
  title.className = 'myai-vendor';
  title.textContent = source.title;
  const intro = document.createElement('p');
  intro.className = 'myai-lede';
  intro.textContent = source.intro;
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  const rows = document.createElement('div');
  rows.className = 'myai-card-body';
  const refresh = button('등록 상태 확인');
  section.append(title, intro, rows, refresh, status);
  let disposed = false;
  let pending: AbortController | undefined;
  onDispose(() => {
    disposed = true;
    pending?.abort();
    rows.replaceChildren();
  });

  function draw(items: ServiceKey[]): void {
    rows.replaceChildren();
    for (const key of items) {
      const form = document.createElement('form');
      form.className = 'myai-card-body';
      form.autocomplete = 'off';
      const label = document.createElement('label');
      const field = document.createElement('input');
      field.type = 'password';
      field.autocomplete = 'new-password';
      field.spellcheck = false;
      field.maxLength = 4096;
      field.required = true;
      field.placeholder = key.configured ? '교체할 새 키' : '등록할 키';
      const date = key.updatedAt ? ' (' + new Date(key.updatedAt * 1000).toLocaleString() + ')' : '';
      label.append(document.createTextNode(key.label + (key.configured ? ' 등록됨' + date : ' 미등록')), document.createElement('br'), field);
      const actions = document.createElement('div');
      actions.className = 'myai-actions';
      const save = button(key.configured ? '교체' : '등록');
      save.type = 'submit';
      actions.append(save);
      if (key.configured) {
        const remove = button('삭제');
        remove.onclick = () => {
          if (window.confirm(key.label + '의 저장된 키를 삭제할까요?')) void sync({name: key.name, value: null});
        };
        actions.append(remove);
      }
      form.append(label, actions);
      form.onsubmit = (event) => {
        event.preventDefault();
        if (!field.value || pending) return;
        const value = field.value;
        field.value = '';
        void sync({name: key.name, value});
      };
      rows.append(form);
    }
  }

  async function sync(update?: {name: string; value: string | null}): Promise<void> {
    if (pending || disposed) return;
    const controller = new AbortController();
    pending = controller;
    refresh.disabled = true;
    rows.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(el => { el.disabled = true; });
    status.textContent = update ? '적용 중' : '등록 상태 확인 중';
    const timer = window.setTimeout(() => controller.abort(), 12000);
    try {
      const bearer = await token();
      if (!bearer) throw new Error('Dash에 다시 로그인해 주세요.');
      const response = await fetch(source.url, {
        method: update ? 'POST' : 'GET',
        headers: {Authorization: 'Bearer ' + bearer, ...(update && {'Content-Type': 'application/json'})},
        body: update ? JSON.stringify(update) : undefined,
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal,
      });
      const data = await response.json() as { items?: ServiceKey[]; error?: string };
      if (!response.ok || !Array.isArray(data.items)) throw new Error(data.error || '키 관리 연결을 확인하세요.');
      if (disposed) return;
      draw(data.items);
      status.textContent = update ? (update.value === null ? '삭제했습니다.' : '저장했습니다.') : '';
    } catch (error) {
      if (!disposed) status.textContent = controller.signal.aborted
        ? '응답을 받지 못했습니다. 다시 보내기 전에 등록 상태를 확인하세요.'
        : (error instanceof Error ? error.message : '키 관리 연결을 확인하세요.');
    } finally {
      clearTimeout(timer);
      pending = undefined;
      refresh.disabled = false;
      rows.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(el => { el.disabled = false; });
    }
  }

  refresh.onclick = () => { void sync(); };
  void sync();
  return section;
}

