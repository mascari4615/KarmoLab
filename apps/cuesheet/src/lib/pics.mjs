// 그림 보관. 줄여서 이 브라우저의 IndexedDB 에 둠. 상태에는 번호만 넣음
let db
const cache = new Map()
const open = () => (db ??= new Promise((ok, no) => {
  const q = indexedDB.open('cue.pics', 1)
  q.onupgradeneeded = () => q.result.createObjectStore('pics')
  q.onsuccess = () => ok(q.result)
  q.onerror = () => { db = null; no(q.error) }
}))
const run = async (mode, f) => { const q = f((await open()).transaction('pics', mode).objectStore('pics')); return new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) }) }

/** 파일이나 붙여넣은 그림을 긴 변 max 로 줄여 넣고 번호를 돌려줌. 그림이 아니면 null */
export async function putPic(file, max = 720) {
  if (!file?.type?.startsWith('image/')) return null
  let bmp
  try { bmp = await createImageBitmap(file) } catch { return null }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)))
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  const blob = await c.convertToBlob({ type: 'image/webp', quality: .86 })
  const id = 'p' + [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join('')
  cache.set(id, URL.createObjectURL(blob))
  try { await run('readwrite', s => s.put(blob, id)) } catch { /* 저장 공간 부족. 이번 창에서는 보임 */ }
  return id
}
/** 이미 꺼내 둔 주소. 아직이면 null */
export const picNow = id => (/^(data:|https?:|blob:|\.?\/)/.test(id ?? '') ? id : cache.get(id) ?? null)
export async function picUrl(id) {
  if (!id) return null
  if (picNow(id)) return picNow(id)
  if (!cache.has(id)) { const b = await run('readonly', s => s.get(id)).catch(() => null); if (b) cache.set(id, URL.createObjectURL(b)) }
  if (!cache.has(id) && far) return new Promise(ok => { const l = waits.get(id); if (l) l.push(ok); else { waits.set(id, [ok]); far(id) } })
  return cache.get(id) ?? null
}
// 저장소가 갈라진 방송 화면은 그림을 진행 화면에 달라고 함
let far = null
const waits = new Map()
export function farPics(ask) {
  far = ask
  return {
    async got(id, url) { if (!waits.has(id)) return; if (url) await putPics([[id, url]]); for (const ok of waits.get(id) ?? []) ok(picNow(id)); waits.delete(id) },
    /** 아직 못 받은 것을 다시 달라고 함 */
    again() { for (const id of [...waits.keys()].reverse()) ask(id) },
  }
}
/** 그림 하나의 data 주소. 없으면 null */
export async function picData(id) { const b = await run('readonly', s => s.get(id)).catch(() => null) ?? (cache.has(id) ? await (await fetch(cache.get(id))).blob() : null); return b ? toUrl(b) : null }
/** 끌어 놓거나 붙여넣은 것에서 그림 파일만 */
export const picFiles = dt => [...(dt?.files ?? [])].filter(f => f.type.startsWith('image/'))
export function choosePics(multiple = true) {
  return new Promise(ok => { const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple }); i.onchange = () => ok([...i.files]); i.oncancel = () => ok([]); i.click() })
}
const toUrl = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob) })
/** 보관한 그림 모두 [[번호, data 주소]] */
export async function allPics() {
  try {
    const ids = await run('readonly', s => s.getAllKeys())
    return await Promise.all(ids.map(async id => [id, await toUrl(await run('readonly', s => s.get(id)))]))
  } catch { return [] }
}
export async function putPics(list) {
  for (const [id, url] of list) {
    if (!/^p[0-9a-f]+$/.test(id) || !/^data:image\//.test(url)) continue
    const blob = await (await fetch(url)).blob()
    cache.set(id, URL.createObjectURL(blob))
    try { await run('readwrite', s => s.put(blob, id)) } catch { /* 저장 공간 부족. 이번 창에서는 보임 */ }
  }
}
