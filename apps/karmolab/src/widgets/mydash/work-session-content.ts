import { retainBlobUrl } from '../../lib/blob-url';
import '../../../js/vendor/marked.min.js';
import { renderMarkdown } from '../../lib/markdown/render';
import type { MarkedNamespace } from '../../lib/markdown/render';

export type SessionImage = { id: string; source: string; alt?: string };
type ImageEntry = ReturnType<typeof retainBlobUrl> & { bytes: number };
type MessageView = { source: string; body: HTMLElement; raw: HTMLPreElement; cards: Map<string, HTMLElement>; blocks: Map<string, Node[]>; imagesKey: string; attachments: HTMLElement; rendered: string; inline: Set<string>; local: Map<string, SessionImage>; sessionId: string };
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 32000000;
function externalUrl(raw: string, image = false): string | undefined {
  if (!/^https?:\/\//i.test(raw) || /[\\\u0000-\u0020\u007f]/.test(raw)) return;
  try {
    const url = new URL(raw);
    if (url.username || url.password || (image && url.protocol !== 'https:')) return;
    return url.href;
  } catch { return; }
}
function raster(bytes: Uint8Array): boolean {
  return (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) ||
    (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
    (String.fromCharCode(...bytes.slice(0, 6)) === 'GIF87a' || String.fromCharCode(...bytes.slice(0, 6)) === 'GIF89a') ||
    (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP');
}
function dimensions(bytes: Uint8Array, type: string): [number, number] | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (type === 'image/png' && bytes.length >= 24) return [view.getUint32(16), view.getUint32(20)];
  if (type === 'image/gif' && bytes.length >= 10) return [view.getUint16(6, true), view.getUint16(8, true)];
  if (type === 'image/jpeg') {
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 255) continue;
      const marker = bytes[offset++];
      if (marker === 255 || marker === 216 || marker === 0) continue;
      if (marker === 217 || marker === 218) break;
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > bytes.length) break;
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(marker) && length >= 7) return [view.getUint16(offset + 5), view.getUint16(offset + 3)];
      offset += length;
    }
  }
  if (type === 'image/webp' && bytes.length >= 30) {
    const chunk = String.fromCharCode(...bytes.slice(12, 16));
    const little24 = (at: number): number => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
    if (chunk === 'VP8X') return [little24(24) + 1, little24(27) + 1];
    if (chunk === 'VP8 ' && bytes[23] === 157 && bytes[24] === 1 && bytes[25] === 42) return [view.getUint16(26, true) & 16383, view.getUint16(28, true) & 16383];
    if (chunk === 'VP8L' && bytes[20] === 47) return [1 + ((bytes[21] | bytes[22] << 8) & 16383), 1 + ((bytes[22] >> 6 | bytes[23] << 2 | bytes[24] << 10) & 16383)];
  }
  return undefined;
}
export function createSessionContent(options: { api: string; token: () => Promise<string | null>; changed: () => void; output: HTMLElement }): {
  render(node: HTMLElement, source: string, images: SessionImage[], sessionId: string): void;
  reset(): void;
  dispose(): void;
} {
  const engine = (globalThis as typeof globalThis & { marked?: MarkedNamespace }).marked;
  let disposed = false;
  let generation = 0;
  let dialog: HTMLDialogElement | undefined;
  const views = new WeakMap<HTMLElement, MessageView>();
  const urls = new Map<string, ImageEntry>();
  const pending = new Map<string, Promise<ImageEntry>>();
  const controllers = new Set<AbortController>();
  const imageCancels = new Set<() => void>();
  const autoLoads = new WeakMap<Element, () => Promise<void>>();
  const autoQueue: Array<() => Promise<void>> = [];
  let autoRunning = 0;
  const drain = (): void => { while (!disposed && autoRunning < 2 && autoQueue.length) { const task = autoQueue.shift(); if (!task) break; autoRunning++; void task().finally(() => { autoRunning--; drain(); }); } };
  const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => { for (const entry of entries) { if (!entry.isIntersecting) continue; observer?.unobserve(entry.target); const task = autoLoads.get(entry.target); if (task) autoQueue.push(task); } drain(); }, { root: options.output, rootMargin: '120px' }) : undefined;
  const api = new URL(options.api);
  if (api.origin !== 'https://sessions.mascari4615.com' || api.pathname !== '/dash/mobile-cli/sessions') throw new Error('지원하지 않는 이미지 서버');

  const keepScroll = (change: () => void): void => {
    const output = options.output;
    const bottom = output.scrollHeight - output.scrollTop - output.clientHeight < 50;
    change();
    if (bottom) output.scrollTop = output.scrollHeight;
  };
  async function copy(value: string, button: HTMLButtonElement, fallback: HTMLElement): Promise<void> {
    try { await navigator.clipboard.writeText(value); button.textContent = '복사됨'; }
    catch { const details = fallback.closest('details'); if (details) details.open = true; const range = document.createRange(); range.selectNodeContents(fallback); window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(range); button.textContent = '선택한 글 복사'; }
  }
  function viewer(src: string, alt: string, trigger: HTMLElement): void {
    dialog?.close(); dialog?.remove();
    const modal = document.createElement('dialog'); dialog = modal;
    modal.dataset.imageViewer = ''; modal.setAttribute('aria-label', alt || '이미지 크게 보기'); modal.className = 'ws-image-viewer';
    const close = document.createElement('button'); close.type = 'button'; close.dataset.imageClose = ''; close.textContent = '닫기';
    const image = document.createElement('img'); image.alt = alt; image.referrerPolicy = 'no-referrer'; image.src = src;
    modal.append(close, image); options.output.closest('.ws')?.appendChild(modal);
    if (!modal.isConnected) options.output.parentElement?.appendChild(modal);
    close.addEventListener('click', () => modal.close());
    modal.addEventListener('click', event => { if (event.target === modal) modal.close(); });
    modal.addEventListener('close', () => { modal.remove(); if (dialog === modal) dialog = undefined; if (trigger.isConnected) trigger.focus(); }, { once: true });
    modal.showModal(); close.focus();
  }
  async function localImage(sessionId: string, id: string): Promise<ImageEntry> {
    if (!/^[a-f0-9]{64}$/.test(id) || !/^[a-zA-Z0-9-]{1,128}$/.test(sessionId)) throw new Error('잘못된 이미지 식별자');
    const key = sessionId + '/' + id;
    const cached = urls.get(key);
    if (cached) { urls.delete(key); urls.set(key, cached); return cached; }
    const existing = pending.get(key); if (existing) return existing;
    const epoch = generation;
    const task = (async (): Promise<ImageEntry> => {
      const controller = new AbortController(); controllers.add(controller);
      const timeout = window.setTimeout(() => controller.abort(), 20000);
      try {
        const token = await options.token();
        if (!token) throw new Error('GitHub에 다시 로그인하세요.');
        if (disposed || epoch !== generation) throw new Error('대화가 변경되었습니다.');
        const response = await fetch(api.href + '/' + encodeURIComponent(sessionId) + '/images/' + id, { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal, cache: 'no-store', redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!response.ok) throw new Error(response.status === 404 ? '이미지가 없거나 보관 기간이 끝났습니다.' : '이미지를 받지 못했습니다. 연결을 확인하고 다시 누르세요.');
        const type = response.headers.get('content-type')?.split(';')[0];
        if (!type || !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(type)) throw new Error('지원하지 않는 이미지 형식');
        if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('이미지가 너무 큽니다. 최대 8MB');
        const reader = response.body?.getReader();
        if (!reader) throw new Error('이미지를 읽지 못했습니다.');
        const chunks: Uint8Array[] = []; let length = 0;
        while (true) { const result = await reader.read(); if (result.done) break; length += result.value.byteLength; if (length > MAX_BYTES) { await reader.cancel(); throw new Error('이미지가 너무 큽니다. 최대 8MB'); } chunks.push(result.value); }
        const bytes = new Uint8Array(length); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        if (!raster(bytes)) throw new Error('이미지 파일을 확인하지 못했습니다.');
        const size = dimensions(bytes, type);
        if (!size || size[0] < 1 || size[1] < 1 || size[0] > 16384 || size[1] > 16384 || size[0] * size[1] > MAX_PIXELS) throw new Error('이미지 해상도를 확인하지 못했거나 제한을 넘었습니다. 최대 3200만 화소');
        const blob = new Blob([bytes], { type });
        const bitmap = await createImageBitmap(blob);
        const allowed = bitmap.width <= 16384 && bitmap.height <= 16384 && bitmap.width * bitmap.height <= MAX_PIXELS;
        bitmap.close();
        if (!allowed) throw new Error('이미지 해상도가 너무 큽니다. 최대 3200만 화소');
        if (disposed || epoch !== generation) throw new Error('대화가 변경되었습니다.');
        const entry = { ...retainBlobUrl(blob), bytes: length };
        urls.set(key, entry);
        while (urls.size > 8 || [...urls.values()].reduce((sum, item) => sum + item.bytes, 0) > 32 * 1024 * 1024) { const oldest = urls.entries().next().value as [string, ImageEntry]; oldest[1].release(); urls.delete(oldest[0]); }
        return entry;
      } finally { clearTimeout(timeout); controllers.delete(controller); }
    })();
    pending.set(key, task);
    try { return await task; } finally { if (pending.get(key) === task) pending.delete(key); }
  }
  function imageCard(key: string, alt: string, source: string, resolve: () => Promise<string>, external?: string, destination?: string): HTMLElement {
    const card = document.createElement('figure'); card.className = 'ws-attachment'; card.dataset.imageSource = source;
    const title = document.createElement('figcaption'); title.textContent = alt || source || '이미지';
    const controls = document.createElement('div'); controls.className = 'ws-message-tools';
    const load = document.createElement('button'); load.type = 'button'; load.dataset.imageLoad = key; load.textContent = '이미지 보기';
    const preview = document.createElement('button'); preview.type = 'button'; preview.dataset.imagePreview = key; preview.hidden = true; preview.setAttribute('aria-label', (alt || '이미지') + ' 크게 보기');
    const image = document.createElement('img'); image.alt = alt || '이미지'; image.loading = 'eager'; image.referrerPolicy = 'no-referrer'; preview.appendChild(image);
    const status = document.createElement('span'); status.dataset.imageStatus = ''; status.setAttribute('role', 'status');
    const open = document.createElement('a'); open.dataset.imageOpen = key; open.textContent = '원본 열기'; open.target = '_blank'; open.rel = 'noopener noreferrer'; open.referrerPolicy = 'no-referrer'; open.hidden = !external;
    if (external) open.href = external;
    controls.append(load, open);
    if (destination) { const link = document.createElement('a'); link.dataset.imageLink = ''; link.href = destination; link.textContent = '링크 열기'; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer'; controls.appendChild(link); }
    card.append(title, preview, controls, status);
    let loading = false;
    const performLoad = async (): Promise<void> => {
      if (loading || disposed || !card.isConnected) return;
      loading = true; load.disabled = true; status.textContent = '이미지 받는 중';
      const epoch = generation;
      try {
        const url = await resolve();
        if (disposed || epoch !== generation || !card.isConnected) return;
        await new Promise<void>(done => {
          const finish = (): void => { clearTimeout(timeout); imageCancels.delete(cancel); done(); };
          const cancel = (): void => { image.onload = null; image.onerror = null; image.removeAttribute('src'); finish(); };
          const timeout = window.setTimeout(() => { if (card.isConnected) { status.textContent = '이미지 연결 시간이 초과되었습니다. 다시 누르거나 원본을 여세요.'; load.hidden = false; } cancel(); }, 20000);
          imageCancels.add(cancel);
          image.onload = () => { if (!disposed && epoch === generation && card.isConnected) keepScroll(() => { preview.hidden = false; load.hidden = true; status.textContent = ''; }); finish(); };
          image.onerror = () => { if (!disposed && epoch === generation && card.isConnected) { preview.hidden = true; load.hidden = false; status.textContent = '이미지를 표시하지 못했습니다. 다시 누르거나 원본을 여세요.'; } finish(); };
          image.loading = 'eager'; image.src = url;
          if (external) { open.href = external; open.hidden = false; }
        });
      } catch (error) { if (!disposed && epoch === generation) status.textContent = error instanceof Error ? error.message : '이미지를 받지 못했습니다.'; }
      finally { loading = false; load.disabled = false; load.textContent = '다시 보기'; }
    };
    load.addEventListener('click', () => { observer?.unobserve(card); void performLoad(); });
    autoLoads.set(card, performLoad); observer?.observe(card);
    preview.addEventListener('click', () => { void resolve().then(url => { if (!disposed && card.isConnected) viewer(url, image.alt, preview); }).catch(() => { status.textContent = '연결을 확인하고 이미지를 다시 받으세요.'; load.hidden = false; }); });
    return card;
  }
  function buildBody(view: MessageView, source: string): void {
    const template = document.createElement('template');
    if (!engine) { const plain = document.createElement('div'); plain.textContent = source; plain.className = 'ws-plain'; template.content.appendChild(plain); }
    else {
      try { template.innerHTML = renderMarkdown(source, { marked: engine, trust: 'user', breaks: true, relative: true, deferImages: true }); }
      catch { const plain = document.createElement('div'); plain.textContent = source; template.content.appendChild(plain); }
    }
    let imageOccurrence = 0;
    const destinations = new WeakMap<HTMLImageElement, string>();
    template.content.querySelectorAll<HTMLAnchorElement>('a').forEach(link => {
      const href = externalUrl(link.getAttribute('href') || '');
      const linkedImages = [...link.querySelectorAll('img')];
      if (linkedImages.length) {
        if (href) linkedImages.forEach(image => destinations.set(image, href));
        link.replaceWith(...link.childNodes);
        return;
      }
      if (!href) { const span = document.createElement('span'); span.textContent = link.textContent; span.title = '로컬 경로는 링크로 열 수 없습니다.'; link.replaceWith(span); return; }
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.referrerPolicy = 'no-referrer';
      if (new URL(href).protocol === 'https:' && /\.(?:png|jpe?g|gif|webp)(?:$)/i.test(new URL(href).pathname) && !link.querySelector('img')) {
        const key = 'external:' + href + ':' + imageOccurrence++;
        let card = view.cards.get(key);
        if (!card) { card = imageCard(key, link.textContent || '이미지', href, async () => href, href); view.cards.set(key, card); }
        const slot = document.createElement('span'); slot.dataset.imageSlot = key; link.replaceWith(slot);
      }
    });
    template.content.querySelectorAll<HTMLImageElement>('img').forEach(image => {
      const destination = destinations.get(image);
      const occurrence = imageOccurrence++;
      const raw = image.getAttribute('data-src') || image.getAttribute('src') || '';
      let normalized = raw.trim();
      if (normalized.startsWith('<') && normalized.endsWith('>')) normalized = normalized.slice(1, -1);
      try { normalized = decodeURIComponent(normalized); } catch { /* 손상된 주소 원문 유지 */ }
      normalized = normalized.split(String.fromCharCode(92)).join('/');
      while (normalized.startsWith('./')) normalized = normalized.slice(2);
      const local = view.local.get(normalized);
      if (local) {
        const key = view.sessionId + '/' + local.id + ':' + occurrence + ':' + (destination || '');
        let card = view.cards.get(key);
        if (!card) { card = imageCard(key, local.alt || image.alt || '작업 이미지', local.source, async () => (await localImage(view.sessionId, local.id)).url, undefined, destination); view.cards.set(key, card); }
        view.inline.add(local.id);
        const slot = document.createElement('span'); slot.dataset.imageSlot = key; image.replaceWith(slot); return;
      }
      const href = externalUrl(raw, true);
      if (!href) { const span = document.createElement('span'); span.textContent = image.alt || '지원하지 않는 이미지 경로'; image.replaceWith(span); return; }
      const key = 'external:' + href + ':' + occurrence + ':' + (destination || '');
      let card = view.cards.get(key);
      if (!card) { card = imageCard(key, image.alt, href, async () => href, href, destination); view.cards.set(key, card); }
      const slot = document.createElement('span'); slot.dataset.imageSlot = key; image.replaceWith(slot);
    });
    template.content.querySelectorAll('pre').forEach(pre => {
      const codeNode = pre.querySelector('code') || pre;
      const code = codeNode.textContent || '';
      const button = document.createElement('button'); button.type = 'button'; button.dataset.copyCode = ''; button.textContent = '코드 복사';
      button.addEventListener('click', () => { void copy(code, button, codeNode as HTMLElement); });
      pre.prepend(button);
    });
    template.content.querySelectorAll('table').forEach(table => { const wrap = document.createElement('div'); wrap.className = 'ws-table-scroll'; table.replaceWith(wrap); wrap.appendChild(table); });
    const oldBlocks = view.blocks;
    const nextBlocks = new Map<string, Node[]>();
    const nodes: Node[] = [];
    for (const child of [...template.content.childNodes]) {
      const key = child instanceof HTMLElement ? child.outerHTML : child.textContent || '';
      const existing = oldBlocks.get(key)?.shift();
      const node = existing || child;
      const list = nextBlocks.get(key) || []; list.push(node); nextBlocks.set(key, list); nodes.push(node);
    }
    nodes.forEach((node, index) => { if (view.body.childNodes[index] !== node) view.body.insertBefore(node, view.body.childNodes[index] || null); });
    while (view.body.childNodes.length > nodes.length) view.body.lastChild?.remove();
    view.blocks = nextBlocks;
    view.body.querySelectorAll<HTMLElement>('[data-image-slot]').forEach(slot => { const card = view.cards.get(slot.dataset.imageSlot || ''); if (card) slot.replaceWith(card); });
  }
  function reset(): void { generation++; observer?.disconnect(); autoQueue.length = 0; imageCancels.forEach(cancel => cancel()); imageCancels.clear(); controllers.forEach(controller => controller.abort()); controllers.clear(); pending.clear(); urls.forEach(entry => entry.release()); urls.clear(); dialog?.close(); dialog?.remove(); dialog = undefined; }
  return {
    render(node, source, images, sessionId): void {
      let view = views.get(node);
      if (!view) {
        const body = document.createElement('div'); body.className = 'ws-rich'; body.dataset.messageContent = '';
        const tools = document.createElement('div'); tools.className = 'ws-message-tools';
        const details = document.createElement('details'); details.dataset.messageSource = '';
        const summary = document.createElement('summary'); summary.textContent = '원문';
        const raw = document.createElement('pre'); const copySource = document.createElement('button'); copySource.type = 'button'; copySource.dataset.copySource = ''; copySource.textContent = '원문 복사';
        copySource.addEventListener('click', () => { void copy(views.get(node)?.source || '', copySource, raw); });
        details.append(summary, raw);
        tools.append(details, copySource);
        const attachments = document.createElement('div'); attachments.dataset.messageAttachments = '';
        node.children[1]?.remove(); node.append(body, attachments, tools);
        view = { source: '', body, raw, cards: new Map(), blocks: new Map(), imagesKey: '', attachments, rendered: '', inline: new Set(), local: new Map(), sessionId }; views.set(node, view);
      }
      const imagesKey = JSON.stringify(images);
      const version = source + '\u0000' + imagesKey;
      if (view.rendered !== version) { view.rendered = version; view.source = source; view.inline.clear(); view.local = new Map(images.map(image => [image.source, image])); if (view.raw.textContent !== source) view.raw.textContent = source; buildBody(view, source); }
      const attachmentKey = imagesKey + JSON.stringify([...view.inline]);
      if (view.imagesKey !== attachmentKey) {
        view.imagesKey = attachmentKey;
        const valid = images.filter(image => /^[a-f0-9]{64}$/.test(image.id) && typeof image.source === 'string' && !view?.inline.has(image.id)).slice(0, 24);
        const cards = valid.map(image => {
          const key = sessionId + '/' + image.id;
          let card = view?.cards.get(key);
          if (!card) { card = imageCard(key, image.alt || '작업 이미지', image.source, async () => (await localImage(sessionId, image.id)).url); view?.cards.set(key, card); }
          return card;
        });
        cards.forEach((card, index) => { if (view?.attachments.children[index] !== card) view?.attachments.insertBefore(card, view.attachments.children[index] || null); });
        while (view.attachments.children.length > cards.length) view.attachments.lastChild?.remove();
      }
    },
    reset,
    dispose(): void { disposed = true; reset(); },
  };
}
