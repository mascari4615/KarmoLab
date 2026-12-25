// 방송 화면 주소에 넣는 번호. 진행 화면만 아는 열쇠를 갈아 만들어, 주소를 본 사람은 볼 수만 있음 (worker 도 같이 씀)
export const ID = /^[0-9a-f]{24}$/
export const KEY = /^[0-9a-f]{32}$/
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
export const newKey = () => hex(crypto.getRandomValues(new Uint8Array(16)))
export const idOf = async key => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('cue:' + key))).slice(0, 24)
