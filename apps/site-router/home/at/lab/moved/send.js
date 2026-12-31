// 옛 주소 (lab, edit) 의 저장분을 새 주소에 한 번 건넴. 받는 쪽은 apps/karmolab/src/lib/moved.ts
// 받는 곳은 아래 둘뿐. 오락실에는 오락실 것만
const ARCADE = new Set(['toolbox_user_data', 'karmolab_packs', 'karmolab_worldcup_history', 'karmolab_higher_best', 'karmolab.sound', 'karmolab_locale']);
const TO = {
  toys: { origin: 'https://toys.mascari4615.com', mine: () => true, dbs: true },
  arcade: { origin: 'https://arcade.mascari4615.com', mine: (k) => ARCADE.has(k) || /^(karmolab\.arcade|karmolab_arcade|arcade[._-])/.test(k), dbs: false },
}[new URLSearchParams(location.search).get('to')];
const SKIP = new Set(['karmolab-handoff']);
const BATCH = 40;

const send = (part) => window.parent.postMessage({ moved: 1, ...part }, TO.origin);
const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

async function sendDb({ name, version }) {
  const db = await ask(indexedDB.open(name));
  try {
    const names = [...db.objectStoreNames];
    if (!names.length) return;
    const tx = db.transaction(names);
    const stores = names.map((n) => {
      const s = tx.objectStore(n);
      return { name: n, keyPath: s.keyPath, auto: s.autoIncrement, indexes: [...s.indexNames].map((i) => { const x = s.index(i); return { name: i, keyPath: x.keyPath, unique: x.unique, multi: x.multiEntry }; }) };
    });
    send({ part: 'db', name, version, stores });
    for (const n of names) {
      const keys = await ask(db.transaction(n).objectStore(n).getAllKeys());
      for (let i = 0; i < keys.length; i += BATCH) {
        const s = db.transaction(n).objectStore(n);
        const some = keys.slice(i, i + BATCH);
        const values = await Promise.all(some.map((k) => ask(s.get(k))));
        // 폴더 손잡이처럼 다른 주소로 못 건네는 값은 하나씩 가려 뺌
        try { send({ part: 'rows', db: name, store: n, keys: some, values }); }
        catch { some.forEach((k, j) => { try { send({ part: 'rows', db: name, store: n, keys: [k], values: [values[j]] }); } catch { /* 못 건네는 값 */ } }); }
      }
    }
  } finally { db.close(); }
}

(async () => {
  if (!TO || window.parent === window) return;
  const items = {};
  for (const k of Object.keys(localStorage)) if (TO.mine(k)) items[k] = localStorage.getItem(k);
  send({ part: 'local', items });
  if (TO.dbs && indexedDB.databases) for (const d of await indexedDB.databases()) if (!SKIP.has(d.name)) await sendDb(d).catch(() => {});
  send({ part: 'done' });
})().catch(() => { /* 저장소가 막힘. 받는 쪽이 다음 방문에 다시 물음 */ });
