// 내려받기와 불러오기. 명단, 도구 상태, 보관함, 모양, 그림까지 파일 하나로
import { allPics, putPics } from './pics.mjs'

const KIND = 'cuesheet.v1'
const KEEP = ['people', 'tools', 'kept', 'look', 'cues', 'recent']

export async function pack(state) {
  const used = JSON.stringify([state.tools, state.kept])
  const pics = (await allPics()).filter(([id]) => used.includes(id))
  return new Blob([JSON.stringify({ kind: KIND, at: new Date().toISOString(), ...Object.fromEntries(KEEP.map(k => [k, state[k]])), pics })], { type: 'application/json' })
}
/** 파일 글을 방 상태로. 이 파일이 아니면 null */
export function unpack(text) {
  let d
  try { d = JSON.parse(text) } catch { return null }
  if (d?.kind !== KIND) return null
  const ok = { people: Array.isArray, cues: Array.isArray, recent: Array.isArray, tools: v => v && typeof v === 'object', kept: v => v && typeof v === 'object', look: v => v && typeof v === 'object' }
  return { state: Object.fromEntries(KEEP.filter(k => ok[k](d[k])).map(k => [k, d[k]])), pics: Array.isArray(d.pics) ? d.pics : [] }
}
export async function restore(file) {
  const d = unpack(await file.text())
  if (d) await putPics(d.pics)
  return d?.state ?? null
}
export const pickFile = accept => new Promise(ok => { const i = Object.assign(document.createElement('input'), { type: 'file', accept }); i.onchange = () => ok(i.files[0] ?? null); i.oncancel = () => ok(null); i.click() })
