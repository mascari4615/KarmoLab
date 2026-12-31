/* 로그인된 Gemini의 영상 도구만 사용. 생성 결과와 작업 창은 보존. */
async function geminiVideo(tabId, prompt, { resume = false, expectedUrl = '', onConversation = () => {}, image = null } = {}) {
  if (!resume && (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000)) throw new Error('영상 설명을 확인하세요');
  const run = async (action, value) => {
    const [reply] = await chrome.scripting.executeScript({ target: { tabId }, ...(action === 'download' || action === 'attach' || action === 'submit' || action === 'send' || action === 'resend' || action === 'navDiag' ? { world: 'MAIN' } : {}), func: (op, text, isResume, expected) => {
      if (location.hostname !== 'gemini.google.com') return { error: 'Gemini 로그인이나 페이지 확인 필요' };
      if (isResume && location.href !== expected) return { error: 'Gemini 작업 대화가 바뀜' };
      const button = (label) => [...document.querySelectorAll('button,[role="menuitemcheckbox"]')].find((e) =>
        (e.getAttribute('aria-label') || '').includes(label) || (e.innerText || '').trim().startsWith(label));
      if (op === 'menu') { const el = button('업로드 및 도구') || button('Upload files and more'); if (!el) return { pending: true }; el.click(); return { ok: true }; }
      if (op === 'mode') { const el = button('동영상 만들기') || button('Create video'); if (!el) return { pending: true }; if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest?.('[aria-disabled="true"],[disabled]') || el.querySelector?.('[aria-disabled="true"],[disabled]')) return { error: 'Gemini에서 현재 동영상 만들기를 사용할 수 없음' }; el.click(); return { ok: true }; }
      if (op === 'attach') {
        const editor = document.querySelector('[contenteditable="true"][role="textbox"]');
        if (!editor) return { pending: true };
        const img = typeof text === 'object' && text ? text : null;
        if (!img?.data || !img?.mime) return { error: '첨부할 원본 그림 데이터가 없음' };
        const bin = atob(img.data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], img.name || 'source.png', { type: img.mime });
        const dt = new DataTransfer();
        dt.items.add(file);
        const inputs = [...document.querySelectorAll('input[type="file"]')].filter(e => !e.disabled);
        const fileInput = inputs.find(e => /image/i.test(e.accept || '')) || inputs.find(e => !e.accept || /\*/.test(e.accept));
        if (fileInput) {
          fileInput.files = dt.files;
          fileInput.dispatchEvent(new Event('input', { bubbles: true }));
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true, method: 'file-input' };
        }
        editor.focus();
        const dropTarget = editor.closest('input-area-v2, .input-area, rich-textarea, form') || editor;
        editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        for (const ev of ['dragenter', 'dragover', 'drop']) {
          dropTarget.dispatchEvent(new DragEvent(ev, { dataTransfer: dt, bubbles: true, cancelable: true }));
        }
        return { ok: true, method: 'main-paste-drop' };
      }
      if (op === 'attachReady') {
        const hasPreview = document.querySelector('uploader-file-preview, [data-test-id*="file-preview"], [data-test-id*="image-preview"], img[src^="blob:"], img[src^="data:image/"], button[aria-label*="제거"], button[aria-label*="삭제"], button[aria-label*="Remove file"], button[aria-label*="Remove image"], button[aria-label*="Cancel upload"]');
        return hasPreview ? { ok: true } : { pending: true };
      }
      if (op === 'attachDiag') {
        const inputs = [...document.querySelectorAll('input[type="file"]')].map(e => e.accept || '*');
        const imgs = [...document.querySelectorAll('img')].map(e => (e.src || '').slice(0, 48)).slice(0, 8);
        const btns = [...document.querySelectorAll('button')].map(e => (e.getAttribute('aria-label') || e.innerText || '').trim()).filter(s => /파일|사진|이미지|제거|삭제|업로드|frame|image|photo|upload|remove/i.test(s)).slice(0, 10);
        return { ok: true, info: JSON.stringify({ inputs, imgs, btns }) };
      }
      if (op === 'submit') {
        const videoOption = button('동영상 만들기') || button('Create video');
        if (videoOption && (videoOption.disabled || videoOption.getAttribute('aria-disabled') === 'true')) return { error: 'Gemini에서 현재 동영상 만들기를 사용할 수 없음' };
        const editor = document.querySelector('[contenteditable="true"][role="textbox"]');
        const placeholder = editor?.getAttribute('data-placeholder') || editor?.getAttribute('aria-label') || '';
        const hasVideoChip = !!button('동영상 선택 해제') || !!button('Remove video') || !!button('동영상') || !!button('Video') || /동영상을 설명|describe (your|the) video/i.test(placeholder);
        if (!editor || !hasVideoChip) return { pending: true };
        // Works even in an unfocused background window where execCommand ignores selection
        editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        editor.dispatchEvent(new FocusEvent('focus', { bubbles: false }));
        editor.focus();
        try {
          const dt = new DataTransfer();
          dt.setData('text/plain', text);
          editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
        } catch {}
        if ((editor.innerText || '').trim().length < 5) {
          const p = editor.querySelector('p') || document.createElement('p');
          p.textContent = text;
          if (!p.parentNode) {
            editor.innerHTML = '';
            editor.appendChild(p);
          }
          editor.classList.remove('ql-blank');
          editor.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text }));
          editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          editor.dispatchEvent(new Event('change', { bubbles: true }));
          editor.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ' ' }));
        }
        return (editor.innerText || '').trim().length >= 5 ? { ok: true } : { pending: true };
      }
      if (op === 'send') {
        const el = button('메시지 보내기') || button('Send message') || button('보내기') || button('제출') || document.querySelector('button.send-button, button[aria-label*="보내기"], button[aria-label*="Send"]');
        if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return { pending: true };
        for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
          el.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window }));
        }
        el.click();
        return { ok: true };
      }
      if (op === 'resend') {
        const editor = document.querySelector('[contenteditable="true"][role="textbox"]');
        const el = button('메시지 보내기') || button('Send message') || button('보내기') || document.querySelector('button.send-button, button[aria-label*="보내기"], button[aria-label*="Send"]');
        if (location.pathname !== '/app') return { ok: true };
        if (editor) {
          editor.focus();
          editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        }
        if (el && !el.disabled && el.getAttribute('aria-disabled') !== 'true') el.click();
        return { ok: true };
      }
      if (op === 'navDiag') {
        const editor = document.querySelector('[contenteditable="true"][role="textbox"]');
        const el = button('메시지 보내기') || button('Send message') || button('보내기') || document.querySelector('button.send-button, button[aria-label*="보내기"], button[aria-label*="Send"]');
        const alerts = [...document.querySelectorAll('[role="alert"], .mat-mdc-snack-bar-label, snack-bar-container, .error-message')].map(e => (e.innerText || '').trim()).filter(Boolean).slice(0, 3);
        const editorText = (editor?.innerText || '').trim();
        return { ok: true, info: JSON.stringify({ url: location.pathname, editorLen: editorText.length, editorHead: editorText.slice(0, 40), sendAria: el?.getAttribute('aria-label') || '', sendDisabled: !!el?.disabled || el?.getAttribute('aria-disabled') === 'true', alerts }) };
      }
      if (op === 'ready' || op === 'download') {
        const matches = [...document.querySelectorAll('button')].filter(e => /동영상 다운로드|Download video/i.test((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '')));
        if (matches.length > 1) return { error: '영상 결과가 여러 개' };
        const el = matches[0];
        if (el && !el.disabled) {
          if (op === 'ready') {
            const media = [...document.querySelectorAll('audio,video')].map(e => e.currentSrc || e.getAttribute('src') || '').filter(Boolean);
            return { ok: true, mediaUrl: media.length === 1 ? media[0] : '' };
          }
        } else if (op === 'ready') {
          const isVisible = (node) => !!node && (node.offsetWidth > 0 || node.offsetHeight > 0 || node.getClientRects().length > 0);
          const stopBtn = button('응답 중지') || button('Stop response') || button('Stop generating');
          const hasVideoEl = [...document.querySelectorAll('video')].some(isVisible);
          const hasProgress = [...document.querySelectorAll('mat-progress-bar, [role="progressbar"], [aria-busy="true"]')].some(isVisible);
          const responses = [...document.querySelectorAll('model-response, message-content, .model-response-text, .response-content')].filter(isVisible);
          const lastResp = responses[responses.length - 1];
          const respText = (lastResp?.innerText || '').replace(/\s+/g, ' ').trim();
          const alerts = [...document.querySelectorAll('[role="alert"], .mat-mdc-snack-bar-label, snack-bar-container')].filter(isVisible).map(e => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
          const combined = (respText + ' ' + alerts.join(' ')).trim();
          const generatingText = /동영상을 생성하는 중|동영상 생성 중|동영상을 만들고|Generating (your )?video|Creating (your )?video/i.test(combined);
          const generating = isVisible(stopBtn) || hasProgress || generatingText;
          if (!generating && !hasVideoEl) {
            const refusalRe = /성적인|성인|선정적|노출|정책|가이드라인|안전|생성할 수 없|만들 수 없|표시할 수 없|처리할 수 없|지원하지 않|제한에 도달|한도에 도달|can't generate|cannot generate|unable to (create|generate)|violates|policy|safety|guidelines|inappropriate|sexually|not able to (create|generate)|daily limit|quota/i;
            if (combined && refusalRe.test(combined)) {
              return { pending: true, refusal: combined.slice(0, 180) };
            }
            const turnDone = !!(button('복사') || button('Copy') || button('좋아요') || button('Good response') || button('다시 생성') || button('Regenerate'));
            if (turnDone && respText.length >= 10) {
              return { pending: true, textOnly: respText.slice(0, 180) };
            }
          }
          return { pending: true };
        } else {
          return { pending: true };
        }
        return new Promise((resolve) => {
          const proto = HTMLAnchorElement.prototype, descriptor = Object.getOwnPropertyDescriptor(proto, 'click'), original = proto.click;
          const urlDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL'), originalCreate = URL.createObjectURL;
          if (typeof original !== 'function' || (descriptor && !descriptor.configurable) || typeof originalCreate !== 'function' || !urlDescriptor?.configurable || !('value' in urlDescriptor)) return resolve({ error: '다운로드 확인을 준비하지 못함' });
          const urls = new Set(), types = new Set(); let timer;
          const finish = () => { clearTimeout(timer); if (proto.click === wrapped) { if (descriptor) Object.defineProperty(proto, 'click', descriptor); else delete proto.click; } if (URL.createObjectURL === wrappedCreate) Object.defineProperty(URL, 'createObjectURL', urlDescriptor); resolve(urls.size <= 1 ? { ok: true, downloadUrls: [...urls], types: [...types] } : { error: '영상 다운로드 결과가 여러 개' }); };
          const observe = (href) => { try { if (href.startsWith('blob:') && new URL(href).origin === location.origin) urls.add(href); } catch {} };
          const wrapped = function (...args) {
            const href = this.href || '', download = this.hasAttribute('download') && /\.mp4$/i.test(this.getAttribute('download') || '');
            const result = original.apply(this, args);
            if (download) observe(href);
            return result;
          };
          const wrappedCreate = function (...args) { const result = originalCreate.apply(this, args), type = args[0]?.type || ''; types.add(/^audio\//i.test(type) ? 'audio' : /^video\//i.test(type) ? 'video' : type ? 'other' : 'empty'); if (/^video\/mp4$/i.test(type)) observe(result); return result; };
          try {
            Object.defineProperty(proto, 'click', descriptor && 'value' in descriptor ? { ...descriptor, value: wrapped } : { value: wrapped, configurable: true, writable: true, enumerable: descriptor?.enumerable || false });
            Object.defineProperty(URL, 'createObjectURL', { ...urlDescriptor, value: wrappedCreate });
            timer = setTimeout(finish, 10000);
            el.click();
          } catch { finish(); }
        });
      }
      return { error: '지원하지 않는 작업' };
    }, args: [action, value || '', resume, expectedUrl] });
    return reply?.result || { error: '페이지 응답 없음' };
  };
  let focusCheck = async () => {};
  const wait = async (action, value, ms) => {
    const end = Date.now() + ms;
    let refusalHits = 0, textOnlyHits = 0;
    while (Date.now() < end) {
      await focusCheck();
      const result = await run(action, value);
      if (result.error) throw new Error(result.error);
      if (result.ok) return result;
      if (action === 'ready') {
        if (result.refusal) {
          refusalHits++;
          if (refusalHits >= 2) throw new Error('Gemini 영상 생성 거절: ' + result.refusal);
        } else {
          refusalHits = 0;
        }
        if (result.textOnly) {
          textOnlyHits++;
          if (textOnlyHits >= 6) throw new Error('Gemini 영상 대신 텍스트 응답으로 종료됨: ' + result.textOnly);
        } else {
          textOnlyHits = 0;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error('Gemini 영상 ' + action + ' 대기 시간 초과');
  };
  if (!resume) {
    await wait('menu', '', 30000);
    await wait('mode', '', 10000);
    if (image) {
      await wait('attach', image, 15000);
      await wait('attachReady', '', 4000).catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await wait('submit', prompt, 45000);
    await wait('send', '', 10000);
  }
  const workTab = await chrome.tabs.get(tabId), windowId = workTab.windowId;
  let unsafe = false;
  const onFocusChanged = (id) => { if (id === windowId) unsafe = true; };
  chrome.windows.onFocusChanged.addListener(onFocusChanged);
  focusCheck = async () => { if (unsafe || (await chrome.windows.get(windowId)).focused) throw new Error('Gemini 작업 창을 사용 중이어서 다운로드 확인을 멈춤'); };
  try {
  await focusCheck();
  let conversation;
  const navigationStart = Date.now(), navigationEnd = navigationStart + 45000;
  let resendCount = 0;
  const resendAt = [6000, 14000, 24000];
  while (Date.now() < navigationEnd) {
    await focusCheck();
    conversation = new URL((await chrome.tabs.get(tabId)).url || 'https://invalid.invalid/');
    if (conversation.origin === 'https://gemini.google.com' && /^\/app\/[^/]+$/.test(conversation.pathname)) break;
    if (!resume && resendCount < resendAt.length && Date.now() - navigationStart >= resendAt[resendCount]) {
      resendCount++;
      await run('resend', prompt);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (conversation.origin !== 'https://gemini.google.com' || !/^\/app\/[^/]+$/.test(conversation.pathname)) {
    const diag = await run('navDiag', '').catch(() => null);
    throw new Error('Gemini 영상 대화를 식별하지 못함' + (diag?.info ? ' diag=' + diag.info : ''));
  }
  if (resume && conversation.href !== expectedUrl) throw new Error('Gemini 작업 대화가 바뀜');
  await onConversation(conversation.href);
  const ready = await wait('ready', '', 240000);
  if ((await chrome.tabs.get(tabId)).url !== conversation.href) throw new Error('Gemini 작업 대화가 바뀜');
  if (unsafe || (await chrome.windows.get(windowId)).focused) throw new Error('Gemini 작업 창 사용 중 결과 확인을 멈춤');
  const started = Date.now(), ids = new Set(), observed = new Set();
  const onCreated = (item) => { if (Number.isInteger(item.id)) ids.add(item.id); };
  chrome.downloads.onCreated.addListener(onCreated);
  try {
    const clicked = await wait('download', '', 10000);
    while (Date.now() - started < 60000) {
      for (const id of ids) {
        const items = await chrome.downloads.search({ id });
        const item = items[0];
        if (item) observed.add([item.mime || 'unknown', item.referrer ? 'referrer' : 'no-referrer', item.byExtensionId ? 'extension' : 'page', (item.url || '').startsWith('blob:') ? 'blob' : 'non-blob'].join('/'));
        const sameBlob = clicked.downloadUrls.includes(item?.url);
        const sameMedia = !!ready.mediaUrl && (item?.url === ready.mediaUrl || item?.finalUrl === ready.mediaUrl);
        // Worker-generated blobs are invisible to the page interceptor.
        // An overlapping download makes the fallback ambiguous, so reject it.
        const singleWorkerBlob = ids.size === 1 && Date.now() - started >= 12000 &&
          (item?.url || '').startsWith('blob:') && item?.mime === 'video/mp4' && !item?.byExtensionId;
        if (!sameBlob && !sameMedia && !singleWorkerBlob) continue;
        if (item?.state === 'interrupted') throw new Error('영상 파일 다운로드가 중단됨');
        if (item?.state === 'complete' && /\.mp4$/i.test(item.filename || '')) {
          if (unsafe || (await chrome.windows.get(windowId)).focused) throw new Error('Gemini 작업 창 사용 중 결과 확인을 멈춤');
          return { ok: true, filename: item.filename, bytes: item.fileSize };
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error('영상 파일 다운로드 확인 실패 (' + ([...observed].join(', ') || '다운로드 이벤트 없음') + ')');
  } finally {
    chrome.downloads.onCreated.removeListener(onCreated);
  }
  } finally {
    chrome.windows.onFocusChanged.removeListener(onFocusChanged);
  }
}
