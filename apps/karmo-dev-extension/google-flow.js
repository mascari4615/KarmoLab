/* Google Flow 구독 생성 작업. 표시된 화면과 브라우저 다운로드만 사용 */
const FLOW_MUSIC_ROOT = 'https://www.flowmusic.app';

function flowProject(value) {
  return typeof value === 'string' && /^https:\/\/flow\.google\.com\/project\/[A-Za-z0-9_-]{8,96}$/.test(value);
}

function flowDownloadMatches(item, assetUrl, page, allowWorkerBlob, music = false, since = 0) {
  if (!item || item.byExtensionId) return false;
  // Flow Music has no media URL to compare. Accept an mp3 that started after the
  // final menu click and came from the session page or the Flow Music origin.
  // The server still requires the exact session URL, a completed file, and the
  // byte count in Edge history.
  if (music) {
    const origin = /^(?:blob:)?https:\/\/(?:www\.)?flowmusic\.app(?:\/|$)/;
    return Date.parse(item.startTime || '') >= since && /\.mp3$/i.test(item.filename || '') &&
      (item.referrer === page || origin.test(item.referrer || '') || origin.test(item.url || ''));
  }
  if (item.url === assetUrl || item.finalUrl === assetUrl || item.referrer === page) return true;
  // Flow's worker download has only the origin as referrer. The server still
  // requires the exact project, completed file, and byte count in Edge history.
  return allowWorkerBlob && flowProject(page) && item.mime === 'video/mp4' &&
    /^https:\/\/flow\.google\.com\/?$/.test(item.referrer || '') &&
    /^blob:https:\/\/flow\.google\.com\//.test(item.url || '');
}

function flowMediaPage(action, kind, prompt, previous = [], image = null) {
  const flow = kind === 'video';
  if (flow ? location.origin !== 'https://flow.google.com' : !['https://www.flowmusic.app','https://flowmusic.app'].includes(location.origin)) {
    return {error:'Flow 계정 로그인 확인 필요'};
  }
  const visible = e => !!e.getClientRects().length && !e.disabled && e.getAttribute('aria-disabled') !== 'true';
  const buttons = () => [...document.querySelectorAll('button,[role=tab],[role=radio],[role=checkbox],[role=menuitem],[role=menuitemradio],[role=option]')].filter(visible);
  const labels = e => [
    e.getAttribute('aria-label'), e.getAttribute('title'), e.innerText,
    ...[...e.querySelectorAll('span')].filter(n=>!n.children.length).map(n=>n.innerText),
  ].filter(Boolean).map(s=>s.trim());
  const find = (pattern, list = buttons()) => list.filter(e=>labels(e).some(s=>pattern.test(s)));
  const click = (list) => {
    if (list.length !== 1) return {};
    list[0].click();
    return {ok:true};
  };
  if (!flow && find(/^(?:로그인|Sign in|Log in|Google로 계속하기|Continue with Google)$/i).length) {
    return {error:'Flow Music에 Google AI Pro 계정으로 먼저 로그인하세요'};
  }
  if (!flow && find(/^(?:Agree|동의)$/i).length) return {error:'Flow Music 첫 이용 동의를 브라우저에서 완료하세요'};
  if (action === 'settings') {
    const agent = find(/^(?:Flow 에이전트|Flow Agent)$/i);
    if (agent.length === 1 && (agent[0].checked || agent[0].getAttribute('aria-checked') === 'true')) {
      agent[0].click();
      return {};
    }
    return click(find(/^(?:설정 트리거|Generation settings|Settings trigger)$/i));
  }
  if (action === 'lowResolution') return click(find(/^360p(?:\s|$)/i));
  if (action === 'verifiedComposer') {
    const controls = find(/^(?:설정 트리거|Generation settings|Settings trigger)$/i);
    return controls.length === 1 && /(?:동영상|Video)/i.test(controls[0].innerText) &&
      /(?:^|\s)x1(?:$|\s)/i.test(controls[0].innerText) ? {ok:true} : {};
  }
  const radios = () => buttons().filter(e=>e.getAttribute('role') === 'radio');
  if (action === 'video') return click(find(/^(?:동영상|영상|Video|videocam\s+(?:동영상|Video))$/i, radios()));
  if (action === 'one') {
    const one = find(/^(?:x1|1x|1개|1 output|1)$/i,radios());
    if (one.length !== 1) return {};
    const selected = ['aria-checked','aria-selected','aria-pressed'].some(a=>one[0].getAttribute(a)==='true') ||
      ['on','active','checked'].includes(one[0].getAttribute('data-state'));
    if (!selected) one[0].click();
    return {ok:true, selected};
  }
  if (action === 'closeSettings') {
    if (!find(/^(?:동영상|Video)$/i,radios()).length) return {ok:true};
    return click(find(/^(?:설정 트리거|Generation settings|Settings trigger)$/i));
  }
  // Flow Music renders no <audio> element. A track made in this session is a card
  // (role=button, "Open details for <title>") in the chat. The player bar at the
  // bottom keeps showing an older track, so its "More options" button is ignored.
  const trackCards = () => [...document.querySelectorAll('[role=button][aria-label^="Open details for "]')];
  const cardTitle = e => (e.getAttribute('aria-label') || '').slice('Open details for '.length).trim();
  const cardMenu = card => [...card.querySelectorAll('button[aria-label^="More options for "]')].filter(visible)[0];
  const media = () => flow
    ? [...document.querySelectorAll('flow-video-tile')].map(element => ({
        element, href: element.querySelector('img')?.src || '',
      })).filter(row=>row.href)
    : trackCards().map(element => ({ element, href:cardTitle(element) })).filter(row=>row.href);
  if (action === 'attach' && flow) {
    if (!image?.data || !image?.mime) return { error: '첨부할 원본 그림 데이터가 없음' };
    const bin = atob(image.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], image.name || 'source.png', { type: image.mime });
    const dt = new DataTransfer();
    dt.items.add(file);
    const fileInput = [...document.querySelectorAll('input[type="file"]')].find(e => !e.disabled && (!e.accept || /image|\*/i.test(e.accept)));
    if (fileInput) {
      fileInput.files = dt.files;
      fileInput.dispatchEvent(new Event('input', { bubbles: true }));
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, method: 'file-input' };
    }
    const selectors = '[contenteditable=true][role=textbox], [contenteditable=true][data-slate-editor], [contenteditable=true][aria-label="무엇을 만들고 싶으신가요?"], textarea[placeholder]';
    const target = [...new Set(document.querySelectorAll(selectors))].filter(visible)[0];
    if (!target) return {};
    target.focus();
    target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    return { ok: true, method: 'paste-drop' };
  }
  if (action === 'snapshot') return {ok:true,existing:[...new Set(media().map(r=>r.href))]};
  if (action === 'fill') {
    const selectors = flow
      ? '[contenteditable=true][role=textbox], [contenteditable=true][data-slate-editor], [contenteditable=true][aria-label="무엇을 만들고 싶으신가요?"], textarea[placeholder]'
      : 'textarea[aria-label="Chat message"], textarea[placeholder], [contenteditable=true][role=textbox]';
    const inputs = [...new Set(document.querySelectorAll(selectors))].filter(visible);
    if (inputs.length !== 1) return {};
    const el = inputs[0];
    if ((el.value || el.innerText || '').trim()) return {error:'제공자 입력에 기존 내용이 있음'};
    el.focus();
    document.execCommand('insertText', false, prompt);
    el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:prompt}));
    return (el.value || el.innerText || '').trim() === prompt.trim() ? {ok:true} : {error:'생성 설명을 입력하지 못함'};
  }
  if (action === 'send') return click(find(flow ? /^(?:생성 시작|Start generation|Generate)$/i : /^(?:Send message|메시지 보내기)$/i));
  if (action === 'asset') {
    const candidates=media().filter(r=>!previous.includes(r.href));
    const unique=[...new Map(candidates.map(r=>[r.href,r])).values()];
    if (unique.length !== 1) return {};
    const mediaUrl=unique[0].href;
    if (flow) {
      const overflow = unique[0].element.querySelector('button[aria-label="옵션 더보기"], button[aria-label="More options"]');
      if (!overflow || overflow.disabled) return {};
      overflow.click();
      return {ok:true,mediaUrl,menu:true};
    }
    return {};
  }
  if (!flow && action === 'track') {
    // A new card is done once its Play and menu buttons are usable. The cover image
    // is lazy loaded and may never load in a background window, so it is not used.
    const fresh=[...new Map(media().filter(r=>!previous.includes(r.href)).map(r=>[r.href,r])).values()];
    if (fresh.length !== 1) return {};
    const card=fresh[0].element;
    const play=[...card.querySelectorAll('button[aria-label^="Play "]')].filter(visible)[0];
    if (!cardMenu(card) || !play) return {};
    return {ok:true,mediaUrl:fresh[0].href};
  }
  // Flow Music's Producer (the chat) refuses prompts that name an artist or a song and
  // answers with a question instead of composing, so no card ever appears.
  if (!flow && action === 'producerReply') {
    const text = document.body.innerText || '';
    const key = prompt.slice(0, 60);
    const at = text.lastIndexOf(key);
    if (!key || at < 0) return {};
    const tail = text.slice(at + key.length);
    const end = tail.indexOf('Producer is AI');
    const reply = (end < 0 ? tail : tail.slice(0, end)).replace(/\s+/g, ' ').trim();
    return reply.length > 20 && /\?|can't|cannot|unable/i.test(reply) ? {ok:true,text:reply.slice(0,400)} : {};
  }
  if (!flow && action === 'trackInfo') {
    return {ok:true,cards:trackCards().map(c=>({
      title:cardTitle(c).slice(0,40), fresh:!previous.includes(cardTitle(c)),
      menu:!!cardMenu(c), play:!![...c.querySelectorAll('button[aria-label^="Play "]')].filter(visible)[0],
    }))};
  }
  if (!flow && action === 'trackMenu') {
    const card=trackCards().filter(c=>cardTitle(c)===previous[0])[0];
    const menu=card && cardMenu(card);
    if (!menu) return {};
    // Flow Music's menus are Radix dropdowns: they open on pointerdown, not on a
    // synthetic click. Left to the caller to confirm with 'menuOpen'.
    menu.focus();
    menu.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:0,ctrlKey:false,pointerType:'mouse'}));
    return {ok:true};
  }
  if (!flow && action === 'menuOpen') return document.querySelector('[role=menu]') ? {ok:true} : {};
  if (!flow && action === 'menuInfo') {
    return {ok:true,menus:document.querySelectorAll('[role=menu]').length,
      items:[...document.querySelectorAll('[role^=menuitem]')].map(e=>(e.innerText || '').replace(/\s+/g,' ').trim().slice(0,60))};
  }
  const menuItems = () => buttons().filter(e=>/^menuitem/.test(e.getAttribute('role') || ''));
  if (!flow && action === 'musicDownload') {
    const items=menuItems().filter(e=>labels(e).some(s=>/^Download/i.test(s)));
    const mp3=items.filter(e=>labels(e).some(s=>/MP3/i.test(s)));
    return click(items.length === 1 ? items : mp3);
  }
  if (!flow && action === 'musicMp3') return click(menuItems().filter(e=>labels(e).some(s=>/^(?:MP3|Download MP3|MP3 audio)$/i.test(s))));
  if (action === 'download') return click(find(/^(?:다운로드|Download|Download track|MP3|동영상 다운로드)$/i));
  if (action === 'original') return click(find(/^(?:(?:360p|720p|1080p|4K)\s+)?(?:원본 크기|Original size|Original)$/i));
  return {error:'지원하지 않는 Flow 작업'};
}

// Work windows are remembered in session storage so a window orphaned by a worker
// restart or a reload is closed later. Entries younger than maxAge are left alone.
const FLOW_WINDOWS_KEY = 'flowWorkWindows';
async function flowWindowList() {
  return ((await chrome.storage.session.get(FLOW_WINDOWS_KEY))[FLOW_WINDOWS_KEY]) || [];
}
async function rememberFlowWindow(id) {
  await chrome.storage.session.set({[FLOW_WINDOWS_KEY]: [...await flowWindowList(), {id, at: Date.now()}]});
}
async function closeFlowWindow(id) {
  await chrome.windows.remove(id).catch(() => {});
  await chrome.storage.session.set({[FLOW_WINDOWS_KEY]: (await flowWindowList()).filter(row => row.id !== id)});
}
async function sweepFlowWindows(maxAge) {
  for (const row of await flowWindowList()) {
    if (Date.now() - row.at >= maxAge) await closeFlowWindow(row.id);
  }
}
// A worker that starts now has no job in flight, so every remembered window is an orphan.
sweepFlowWindows(0).catch(() => {});

async function runFlowMedia(msg) {
  const kind = msg.type === 'flow.video' ? 'video' : 'music';
  const flow = kind === 'video';
  if (flow && !flowProject(msg.project)) throw new Error('Flow 프로젝트 주소를 확인하세요');
  const prompt = typeof msg.prompt === 'string' ? msg.prompt.trim() : '';
  if (!prompt || prompt.length > (flow ? 4000 : 12000)) throw new Error('생성할 내용을 확인하세요');
  await sweepFlowWindows(15 * 60 * 1000);
  const win = await chrome.windows.create({url:flow ? msg.project : FLOW_MUSIC_ROOT + '/session?t=true',focused:false});
  await rememberFlowWindow(win.id);
  // Out of sight but not minimized: a minimized window is frozen by Chromium and the page
  // stops answering (job 7320). Off screen it ran 2 of 2 (37s, 33s) and closed every time.
  // update rejects bounds that are under 50% on screen (single monitor), so a failure here is normal.
  // The browser then keeps its remembered placement, which is why the size below is measured, not assumed.
  await chrome.windows.update(win.id, {left: -3000, top: 0, width: 480, height: 360}).catch(() => {});
  const tab = win.tabs?.[0];
  if (!tab?.id) { await closeFlowWindow(win.id); throw new Error('Flow 작업 창 열기 실패'); }
  // A small window at a high display scale leaves a page viewport of about 240 CSS px tall, and the
  // track row's menu button hides behind the prompt box (MOIS2, 2026-12-05). Zoom out so the page
  // gets a desktop-sized viewport whatever the window or display scale is.
  // The page redirects once while loading, and an automatic zoom resets on that navigation, so the
  // zoom is manual and per-tab (the user's own Flow Music tabs keep their saved zoom) and is checked
  // before each action until it has been measured on a loaded page.
  // Manual mode did not change the page on MOIS2, so this is automatic and per-tab, and it is
  // re-applied whenever the browser has reset it. The wanted factor is measured once, at zoom 1.
  let viewportMeasured = false;
  let wantedZoom = 0;
  const fitViewport = async () => {
    if (!viewportMeasured) {
      const [r] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:() => [innerHeight, document.readyState]});
      const [height, state] = r?.result || [0, ''];
      if (!(height > 0) || state === 'loading') return;
      viewportMeasured = true;
      if (height < 700) wantedZoom = Math.max(0.25, height / 760);
    }
    if (!wantedZoom) return;
    if (Math.abs(await chrome.tabs.getZoom(tab.id) - wantedZoom) < 0.01) return;
    await chrome.tabs.setZoomSettings(tab.id, {mode: 'automatic', scope: 'per-tab'});
    await chrome.tabs.setZoom(tab.id, wantedZoom);
  };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const run = async (action, previous) => {
    await fitViewport().then(
      () => chrome.storage.session.set({flowFit: {ok: true, viewportMeasured, wantedZoom, at: Date.now()}}),
      error => chrome.storage.session.set({flowFit: {ok: false, error: String(error?.message || error), viewportMeasured, wantedZoom, at: Date.now()}}),
    ).catch(() => {});
    const current = (await chrome.tabs.get(tab.id)).url || '';
    if (flow && current !== msg.project) throw new Error('요청한 Flow 프로젝트를 열지 못함');
    if ((await chrome.windows.get(win.id)).focused) throw new Error('Flow 작업 창을 사용 중이어서 중단함');
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Flow 화면이 응답하지 않음 (' + action + ')')), 12000);
    });
    const [reply] = await Promise.race([
      chrome.scripting.executeScript({target:{tabId:tab.id},func:flowMediaPage,args:[action,kind,prompt,previous||[],msg.image||null]}),
      timeout,
    ]).finally(() => clearTimeout(timer));
    const value = reply?.result || {};
    if (value.error) throw new Error(value.error);
    return value;
  };
  const wait = async (action, timeout, previous) => {
    const until=Date.now()+timeout;
    do {
      const result=await run(action,previous);
      if(result.ok) return result;
      await sleep(500);
    } while(Date.now()<until);
    throw new Error('Flow 화면에서 ' + action + ' 단계 확인 실패');
  };
  let submitted=false;
  let saved=false;
  const downloads = new Set();
  let downloadUntil = 0;
  let downloadStarted = 0;
  const onCreated = item => {
    if (Date.now() < downloadUntil) downloads.add(item.id);
  };
  try {
    await waitLoaded(tab.id);
    if (flow) {
      await wait('settings',14000);
      await wait('video',11000);
      await wait('one',8000);
      if (!(await wait('one',5000)).selected) throw new Error('Flow 영상 1개 설정이 확인되지 않음');
      await wait('lowResolution',5000);
      await wait('closeSettings',4000);
      await wait('verifiedComposer',4000);
    }
    const {existing} = await wait('snapshot',5000);
    if (flow && msg.image) {
      await wait('attach',12000);
      await sleep(2500);
    }
    await wait('fill',18000);
    submitted=true;
    await wait('send',9000);
    let asset;
    if (flow) {
      asset=await wait('asset',330000,existing);
      if (asset.menu) await wait('download',9000);
    } else {
      // Wait for a new, finished track, make sure it is stable, then open its menu.
      // Stop before a hidden window gets frozen (about 5 minutes) and say what the page showed.
      // A refusal shows up within a minute. Report the Producer's own words instead of waiting 4 minutes.
      const waitTrack=async()=>{
        const started=Date.now();
        let round=0;
        do {
          const result=await run('track',existing);
          if(result.ok) return result;
          if(Date.now()-started>45000 && round++%10===0) {
            const note=await run('producerReply',[]).catch(()=>({}));
            if(note.ok) throw new Error('Flow Music Producer 가 곡을 만들지 않고 답함: ' + note.text);
          }
          await sleep(500);
        } while(Date.now()-started<240000);
        throw new Error('Flow 화면에서 track 단계 확인 실패');
      };
      const first=await waitTrack().catch(async error => {
        const info=await run('trackInfo',existing).catch(()=>null);
        throw new Error(error.message + ' 곡 카드: ' + JSON.stringify(info?.cards ?? null));
      });
      await sleep(3000);
      const again=await wait('track',15000,existing);
      if (again.mediaUrl !== first.mediaUrl) throw new Error('Flow Music 곡이 안정되지 않음');
      asset={mediaUrl:first.mediaUrl};
      // Open the menu and confirm it opened. Re-fire only while it is closed.
      let opened=false;
      for (let attempt=0; attempt<3 && !opened; attempt++) {
        await wait('trackMenu',9000,[first.mediaUrl]);
        opened=await wait('menuOpen',2500).then(()=>true,()=>false);
      }
      const menuText=async()=>JSON.stringify((await run('menuInfo').catch(()=>({}))).items || []);
      if (!opened) throw new Error('Flow Music 곡 메뉴가 열리지 않음');
      // Only downloads that start after this click are candidates.
      downloadStarted = Date.now();
      downloadUntil = downloadStarted + 40000;
      chrome.downloads.onCreated.addListener(onCreated);
      try { await wait('musicDownload',9000); }
      catch (error) { throw new Error(error.message + ' 메뉴 항목: ' + await menuText()); }
      // A format submenu may follow. When the download starts directly, none appears.
      if (!downloads.size) {
        try { await wait('musicMp3',4000); }
        catch {
          await sleep(2000);
          if (!downloads.size) throw new Error('Flow Music 다운로드가 시작되지 않음. 메뉴 항목: ' + await menuText());
        }
      }
    }
    if (flow) {
      downloadStarted = Date.now();
      downloadUntil = downloadStarted + 22000;
      chrome.downloads.onCreated.addListener(onCreated);
      await wait('original',9000);
    }
    const page=(await chrome.tabs.get(tab.id)).url || '';
    const suffix=flow ? /\.mp4$/i : /\.mp3$/i;
    const until=Date.now()+65000;
    while(Date.now()<until){
      const eligible=[];
      for(const id of downloads){
        const [item]=await chrome.downloads.search({id});
        const allowWorkerBlob = flow && downloads.size === 1 && Date.now() - downloadStarted >= 8000;
        if (flowDownloadMatches(item, asset.mediaUrl, page, allowWorkerBlob, !flow, downloadStarted - 1000) && suffix.test(item.filename || '')) eligible.push(item);
      }
      if(eligible.length>1) throw new Error('Flow 다운로드 결과를 하나로 대조할 수 없음');
      if(eligible[0]?.state==='interrupted') throw new Error('Flow 다운로드 중단');
      if(eligible[0]?.state==='complete') { saved=true; return {ok:true,url:page,filename:eligible[0].filename}; }
      await sleep(500);
    }
    throw new Error('Flow 다운로드를 제출한 작업과 대조하지 못함');
  } finally {
    chrome.downloads.onCreated.removeListener(onCreated);
    // Always close: whatever the page shows is already in the error text, and a track
    // that was made stays in the Flow Music session list.
    await closeFlowWindow(win.id);
  }
}

