// 0.1초마다 부르기. 숨은 탭의 타이머는 1분에 한 번까지 느려지므로 워커에서 셈
export function beat(f, ms = 100) {
  let w
  let t
  try {
    w = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: 'text/javascript' })))
    w.onmessage = f
    w.onerror = () => { w = null; t ??= setInterval(f, ms) }
  } catch { t = setInterval(f, ms) }
  return () => { w?.terminate(); clearInterval(t) }
}
