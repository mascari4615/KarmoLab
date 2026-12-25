// 그림 받기
import { useState, useEffect, useRef } from './ui.mjs'
import { picFiles } from '../lib/pics.mjs'

/** 창 어디에나 끌어 놓거나 붙여 넣으면 받음. use(파일들) 이 없으면 안 받음 */
export function useDrop(use) {
  const [over, set] = useState(false)
  const f = useRef()
  f.current = use
  useEffect(() => {
    if (!use) return
    const has = e => [...(e.dataTransfer?.types ?? [])].includes('Files')
    const on = {
      dragover: e => { if (has(e)) { e.preventDefault(); set(true) } },
      dragleave: e => { if (!e.relatedTarget) set(false) },
      drop: e => { if (!has(e)) return; e.preventDefault(); set(false); const fs = picFiles(e.dataTransfer); if (fs.length) f.current(fs) },
      paste: e => { const fs = picFiles(e.clipboardData); if (fs.length) { e.preventDefault(); f.current(fs) } },
    }
    for (const k in on) addEventListener(k, on[k])
    return () => { for (const k in on) removeEventListener(k, on[k]) }
  }, [!!use])
  return over
}
