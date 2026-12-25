// 기기 토큰. 익명 댓글과 반응이 같은 기기의 것인지 서버가 가림 (로그인 없음)
/** localStorage 를 못 쓰면 이 화면 동안만 */
let memToken = '';
export function voterToken() {
  try {
    let t = localStorage.getItem('maple-room-voter');
    if (!/^[a-f0-9]{32}$/.test(t || '')) { t = randomHex(); localStorage.setItem('maple-room-voter', t); }
    return t;
  } catch { return (memToken ||= randomHex()); }
}
const randomHex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
