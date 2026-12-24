// 거름망. 시청자가 쓴 글이 방송 화면에 나가기 전에 욕설, 링크, 번호를 가림. 채팅이 들어오는 한 곳에서만 부름
// 글자 사이에 기호나 숫자를 끼운 것도 잡음. "다시 발표", "시발점" 처럼 우연히 겹친 말은 둠
const BAD = [
  /(?<![다출역즉표게잠동몇임])[시씨쓰쉬][이]?[발빨벌뻘팔](?![점역표생행자매사차리])/, /썅|씹(?![다어은는을히으])|씨바(?=$|[^라])/, /[병븅빙]신(?=$|[^경년장랑용])/, /지랄/, /좆|좇|존나|졸라/,
  /개[새쉐][끼키]|[이저그]새끼|새끼(?=야|들아|네)/, /느금|니[애에]미|엠창|엿먹/, /섹스|쎅스|야동(?=$|[^네])|(?<!한)강간|창녀|(?<!오)후장|자위(?![대적])/, /짱깨|쪽바리|깜둥이|한남충|김치녀|된장녀/,
  /fuck|shit|bitch|nigg[ae]|asshole/i,
]
const JAMO = /^(ㅅㅂ|ㅆㅂ|ㅂㅅ|ㅄ|ㅈㄹ|ㅗ+|ㄴㄱㅁ|ㅁㅊㄴ)$/
// 끝말이 영문 두 글자 넘으면 주소로 봄. 파일 이름은 둠
const LINK = /(?:https?:\/\/|www\.)\S+|(?<![\w.@-])(?:[a-z0-9-]+\.)+(?!(?:png|jpe?g|gif|webp|mp[34]|wav|txt|pdf|zip|exe|psd|js|css|html?)(?![a-z0-9]))[a-z]{2,}(?![a-z0-9])(?:\/\S*)?/gi
const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const PHONE = /(?<!\d)0(?:1[016789]|2|[3-6]\d|70)[-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/g
const ACCOUNT = /(?<!\d)\d{2,6}(?:-\d{2,7}){1,3}(?!\d)/g
const LETTER = /[가-힣ㄱ-ㅎㅏ-ㅣa-z]/i
const cover = n => '○'.repeat(Math.min(n, 6))

/** 띄어 쓴 덩어리 하나. 기호와 숫자를 빼고 이어 붙인 글에서 찾아 원래 자리를 가림 */
function word(w, more) {
  const at = []
  let s = ''
  for (let i = 0; i < w.length; i++) if (LETTER.test(w[i])) { at.push(i); s += w[i] }
  if (JAMO.test(s)) return cover(w.length)
  // 더 적은 말은 숫자나 다른 글자가 들었을 수 있어 원래 글에서도 찾음
  for (const re of more) for (let m, n = 0; n++ < 8 && (m = re.exec(w)) && m[0];) w = w.slice(0, m.index) + '○'.repeat(m[0].length) + w.slice(m.index + m[0].length)
  if (more.length) { at.length = 0; s = ''; for (let i = 0; i < w.length; i++) if (LETTER.test(w[i]) || w[i] === '○') { at.push(i); s += w[i] } }
  for (const re of [...BAD, ...more]) for (let m, n = 0; n++ < 8 && (m = re.exec(s)) && m[0];) {
    const a = at[m.index]
    const b = at[m.index + m[0].length - 1]
    w = w.slice(0, a) + '○'.repeat(b - a + 1) + w.slice(b + 1)
    s = s.slice(0, m.index) + '○'.repeat(m[0].length) + s.slice(m.index + m[0].length)
  }
  return w
}
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 스트리머가 더 적은 말. 쉼표나 줄로 나눔 */
export const extra = t => String(t ?? '').split(/[,\n]/).map(x => x.trim()).filter(Boolean).slice(0, 200).map(x => new RegExp(esc(x.replace(/\s/g, '')), 'i'))

export function sift(text, more = []) {
  if (!text) return text
  let t = String(text)
  if (/[@.:]/.test(t)) t = t.replace(MAIL, '(메일)').replace(LINK, '(링크)')
  if (/\d{4}/.test(t)) t = t.replace(PHONE, '(번호)').replace(ACCOUNT, m => (m.replace(/\D/g, '').length >= 10 ? '(번호)' : m))
  // 한 글자씩 띄어 쓴 것은 붙여서 봄
  t = t.replace(/(?<!\S)(?:\S\s){1,7}\S(?!\S)/g, m => { const j = m.replace(/\s/g, ''); return word(j, more) === j ? m : cover(j.length) })
  return t.split(/(\s+)/).map(w => (w.trim() ? word(w, more) : w)).join('')
}

/** 확률로 걸면 플랫폼이 막는 물건. 있으면 그 낱말 */
const GOODS = /기프티콘|상품권|문상|깊티|치킨|커피|굿즈|현금|키링|수제|쿠키|아이템|스킨|계좌|\d\s*만?\s*원/
export const goods = list => list.map(x => GOODS.exec(x ?? '')?.[0]).find(Boolean)
