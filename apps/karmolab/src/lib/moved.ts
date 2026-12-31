/**
 * 옛 주소에 남은 저장분 (설정, 즐겨찾기, 메모, 그림) 을 새 주소로 한 번 옮김 (memo change.karmotoys)
 * 브라우저 저장은 주소마다 따로라 그냥 두면 다 사라진 것처럼 보임
 * 옛 주소의 `/moved/` 를 숨은 틀로 열고, 거기서 이 주소에만 건넴 (apps/site-router/home/at/lab/moved/send.js)
 */
const FLAG = 'karmotoys.moved';
const LIMIT_MS = 60_000;

export type MovedSite = 'toys' | 'arcade';
type Store = { name: string; keyPath: string | string[] | null; auto: boolean; indexes: { name: string; keyPath: string | string[]; unique: boolean; multi: boolean }[] };
type Part =
  | { moved: 1; part: 'local'; items: Record<string, string> }
  | { moved: 1; part: 'db'; name: string; version: number; stores: Store[] }
  | { moved: 1; part: 'rows'; db: string; store: string; keys: IDBValidKey[]; values: unknown[] }
  | { moved: 1; part: 'done' };

const ask = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

function openAs(name: string, version: number, stores: Store[]): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(name, version);
    r.onupgradeneeded = () => {
      for (const s of stores) {
        if (r.result.objectStoreNames.contains(s.name)) continue;
        const made = r.result.createObjectStore(s.name, { keyPath: s.keyPath, autoIncrement: s.auto });
        for (const i of s.indexes) made.createIndex(i.name, i.keyPath, { unique: i.unique, multiEntry: i.multi });
      }
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('blocked'));
  });
}

/** 한 주소에서 받음. 앞에 받은 주소의 값이 이김 (`first` 면 새 주소에 막 생긴 기본값도 덮음). 옮긴 것이 있으면 참 */
function takeFrom(origin: string, to: MovedSite, first: boolean): Promise<boolean> {
  return new Promise((ok, no) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.src = `${origin}/moved/?to=${to}`;
    const open = new Map<string, Promise<IDBDatabase>>();
    let any = false;
    let work = Promise.resolve();
    const end = (): void => { clearTimeout(timer); removeEventListener('message', take); frame.remove(); };
    const timer = setTimeout(() => { end(); no(new Error('no answer')); }, LIMIT_MS);
    const handle = async (m: Part): Promise<void> => {
      if (m.part === 'local') {
        for (const [k, v] of Object.entries(m.items)) {
          if (typeof v !== 'string' || k === FLAG || (!first && localStorage.getItem(k) !== null)) continue;
          localStorage.setItem(k, v);
          any = true;
        }
      } else if (m.part === 'db') {
        open.set(m.name, openAs(m.name, m.version, m.stores));
      } else if (m.part === 'rows') {
        const db = await open.get(m.db);
        if (!db) return;
        const tx = db.transaction(m.store, 'readwrite');
        const s = tx.objectStore(m.store);
        for (let i = 0; i < m.keys.length; i += 1) {
          if (!first && await ask(s.getKey(m.keys[i])) !== undefined) continue;
          await ask(s.keyPath === null ? s.put(m.values[i], m.keys[i]) : s.put(m.values[i]));
          any = true;
        }
      } else {
        for (const d of open.values()) await d.then((x) => x.close(), () => undefined);
        end();
        ok(any);
      }
    };
    const take = (e: MessageEvent): void => {
      if (e.origin !== origin || e.source !== frame.contentWindow || (e.data as Part)?.moved !== 1) return;
      const m = e.data as Part;
      // 한 묶음이 실패해도 (용량) 나머지는 계속
      work = work.then(() => handle(m)).catch(() => { if (m.part === 'done') { end(); no(new Error('failed')); } });
    };
    addEventListener('message', take);
    document.body.appendChild(frame);
  });
}

/** 새 주소에서 처음 한 번. 옛 주소가 답하지 않으면 표시를 안 남기고 다음 방문에 다시. 옮긴 것이 있으면 참 */
export async function importMoved(to: MovedSite, from: string[]): Promise<boolean> {
  if (location.origin !== `https://${to}.mascari4615.com`) return false;
  try { if (localStorage.getItem(FLAG)) return false; } catch { return false; }
  let any = false;
  try {
    for (const [i, origin] of from.entries()) any = await takeFrom(origin, to, i === 0) || any;
    localStorage.setItem(FLAG, '1');
  } catch { return any; }
  /* 오락실은 쓸 때마다 저장분을 읽어 새로 안 열어도 됨. 그사이 시작한 판이 끊기지 않게 */
  if (any && to === 'toys') location.reload();
  return any;
}
