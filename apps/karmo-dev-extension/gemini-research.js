/* Gemini 웹 구독으로 조사 계획 제출, 진행 확인, 완료 보고서 읽기 */
const GEMINI_RESEARCH_HOME = 'https://gemini.google.com/app';

function researchConversation(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.origin === 'https://gemini.google.com' && /^\/app\/[\w-]+$/.test(url.pathname)
      ? url.origin + url.pathname : null;
  } catch {
    return null;
  }
}

function researchPage(action, text, expected) {
  if (location.origin !== 'https://gemini.google.com') return {error: 'Gemini 웹 로그인 필요'};
  if (expected && location.origin + location.pathname !== expected) return {error: 'Gemini 작업 대화가 바뀜'};
  const visible = (e) => !!e.getClientRects().length && !e.disabled && e.getAttribute('aria-disabled') !== 'true';
  const buttons = () => [...document.querySelectorAll('button,[role=menuitem],[role=menuitemcheckbox],[role=option]')].filter(visible);
  const label = (e) => [e.getAttribute('aria-label'), e.getAttribute('title'), e.innerText,
    ...[...e.querySelectorAll('span')].filter(node => !node.children.length).map(node => node.innerText),
  ].filter(Boolean).map(s => s.trim());
  const match = (pattern) => buttons().filter(e => label(e).some(l => pattern.test(l)));
  const click = (pattern) => {
    const hits = match(pattern);
    if (hits.length !== 1) return {};
    hits[0].click();
    return {ok: true};
  };
  const removeMode = /^(?:(?:딥 리서치|Deep Research) 선택 해제|Remove Deep Research)$/i;
  if (action === 'mode') {
    if (match(removeMode).length === 1) return {ok: true};
    const mode = match(/^(?:딥 리서치|Deep Research)$/i);
    if (mode.length === 1 && mode[0].getAttribute('aria-pressed') === 'true') return {ok: true};
    if (mode.length === 1 && mode[0].getAttribute('role')?.startsWith('menuitem')) {
      const option = mode[0];
      if (option.localName === 'gem-menu-item' && document.activeElement !== option) {
        option.focus();
        option.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', code:'Enter', bubbles:true, cancelable:true}));
      } else option.click();
      return {stage:'mode option'};
    }
    const more = match(/^(?:도구 더보기|More tools)$/i);
    if (more.length === 1) {
      const submenu = more[0];
      if (submenu.getAttribute('aria-expanded') !== 'true') {
        if (submenu.localName === 'gem-menu-item') {
          submenu.dispatchEvent(new MouseEvent('mouseenter', {view:window}));
        }
        if (submenu.getAttribute('aria-expanded') !== 'true') submenu.click();
      }
      return {stage:'tools submenu'};
    }
    const menu = match(/^(?:업로드 및 도구|도구|파일 추가|Upload files and more|Tools|Add files)$/i);
    if (menu.length === 1 && menu[0].getAttribute('aria-expanded') !== 'true') menu[0].click();
    return {stage:menu.length === 1 ? 'tools menu' : 'tools menu unavailable'};
  }
  if (action === 'prompt') {
    const editors = [...document.querySelectorAll('[contenteditable=true][role=textbox]')].filter(visible);
    if (editors.length !== 1) return {};
    const editor = editors[0];
    const mode = match(/^(?:(?:딥 리서치|Deep Research)(?: 선택 해제)?|Remove Deep Research)$/i);
    const placeholder = editor.getAttribute('data-placeholder') || editor.getAttribute('aria-label') || '';
    const selected = mode.some(e =>
      ['aria-pressed', 'aria-checked', 'aria-selected'].some(attr => e.getAttribute(attr) === 'true') ||
      label(e).some(l => removeMode.test(l)));
    if (!selected && !/딥 리서치|deep research/i.test(placeholder)) return {};
    if (editor.innerText.trim()) return {error:'Gemini 입력에 기존 내용이 있음'};
    editor.focus();
    document.execCommand('insertText', false, text);
    editor.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertText', data:text}));
    return editor.innerText.trim() === text.trim() ? {ok:true} : {error:'질문 입력 확인 실패'};
  }
  if (action === 'send') return click(/^(?:메시지 보내기|Send message|Submit)$/i);
  if (action === 'start') return click(/^(?:조사 시작|리서치 시작|연구 시작|Start research)$/i);
  if (action === 'report') {
    const root = document.querySelector('immersive-panel, [data-test-id=immersive-panel], [data-testid=research-report], deep-research-report');
    if (!root || !visible(root) || root.querySelector('[aria-busy=true], [role=progressbar]')) return {};
    const available = match(/^(?:공유 및 내보내기|공유 및 내보내기 메뉴|Share (?:&|and) export|Copy contents|내용 복사)$/i);
    if (!available.length && !root.matches('[data-testid=research-report], deep-research-report')) return {};
    const text = (root.querySelector('.markdown, [data-test-id=response-content]') || root).innerText.trim();
    if (text.length < 200) return {};
    const links = [...new Set([...root.querySelectorAll('a[href^="https://"]')].map(a => a.href))].slice(0,100);
    if (!links.length) return {};
    return {ok:true, report:text.slice(0,150000), sources:links};
  }
  if (action === 'open') {
    const heading = [...document.querySelectorAll('deep-research-report, deep-research-card, [data-test-id*="research"], [data-testid*="research"]')].find(e => {
      const actions = [...e.querySelectorAll('button')].filter(visible);
      return actions.some(b => label(b).some(l => /^(?:열기|보고서 열기|Open|Open report)$/i.test(l)));
    });
    const el = [...(heading?.querySelectorAll('button') || [])].find(e => visible(e) && label(e).some(l => /^(?:열기|보고서 열기|Open|Open report)$/i.test(l)));
    if (!el) return {};
    el.click();
    return {ok:true};
  }
  return {error:'지원하지 않는 조사 작업'};
}

async function runGeminiResearch(msg) {
  const read = msg.type === 'gemini.research.read';
  const expected = read ? researchConversation(msg.url) : null;
  if (read && !expected) throw new Error('Gemini 조사 대화 주소 확인 필요');
  if (!read && (typeof msg.prompt !== 'string' || !msg.prompt.trim() || msg.prompt.length > 12000)) throw new Error('조사 질문을 확인하세요');
  const win = await chrome.windows.create({url:expected || GEMINI_RESEARCH_HOME, focused:false});
  const tab = win.tabs?.[0];
  if (!tab?.id) throw new Error('Gemini 조사 창을 열지 못함');
  const step = async (name, text, conversation = expected) => {
    const [reply] = await chrome.scripting.executeScript({target:{tabId:tab.id}, func:researchPage, args:[name,text || '',conversation]});
    const result = reply?.result || {};
    if (result.error) throw new Error(result.error);
    return result;
  };
  const waitFor = async (run, ms) => {
    const end = Date.now() + ms;
    do {
      const result = await run();
      if (result?.ok) return result;
      await new Promise(resolve => setTimeout(resolve, 400));
    } while (Date.now() < end);
    return null;
  };
  let submitted = false;
  let started = false;
  try {
    await waitLoaded(tab.id);
    if (read) {
      let report = await step('report');
      if (!report.ok && (await step('open')).ok) report = await waitFor(() => step('report'), 5500);
      return report?.ok ? {...report, url:expected} : {ok:true, pending:true, url:expected};
    }
    let modeStage;
    if (!await waitFor(async () => {
      const result = await step('mode');
      modeStage = result.stage;
      return result;
    }, 12000)) throw new Error('Gemini Deep Research 도구를 찾지 못함 (' + modeStage + ')');
    if (!await waitFor(() => step('prompt', msg.prompt), 8000)) throw new Error('Deep Research 모드 선택을 확인하지 못함');
    if (!await waitFor(() => step('send'), 5000)) throw new Error('Deep Research 질문 제출 버튼 없음');
    submitted = true;
    const plan = await waitFor(async () => {
      const url = researchConversation((await chrome.tabs.get(tab.id)).url);
      if (!url) return null;
      const result = await step('start', null, url);
      return result.ok ? {ok:true, url} : null;
    }, 75000);
    const url = researchConversation((await chrome.tabs.get(tab.id)).url);
    if (!plan) return {ok:false, error:'조사 계획을 보냈으나 시작 버튼을 확인하지 못함', ...(url && {url})};
    started = true;
    return {...plan, pending:true};
  } finally {
    if (read || !submitted || started) await chrome.windows.remove(win.id).catch(() => {});
  }
}

