// 손과 AI 가 확정으로 적은 날짜의 근거 대조. 공식 글에 그 말이 있고, 그 말이 그 날짜와 시각과 해를 말하고, 그 글이 그 일정의 글이어야 함
import { lines } from './notice.mjs';
import { day, diff } from './time.mjs';
const flat = (s) => s.replace(/[\s\u00a0\u200b]+/g, ''),
  EN = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
/** 그 글이 그 날을 말하나. 날은 원문에 적힌 그대로 (시간대를 옮기지 않은 것) */
export function tells(quote, date) {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number),
    is = (re, flags) => new RegExp(re, flags).test(quote);
  return (
    is(String.raw`(?<!\d)0?${m}\s*[월月]\s*0?${d}\s*[일日]`) ||
    is(String.raw`(?<!\d)${y}\s*[./-]\s*0?${m}\s*[./-]\s*0?${d}(?!\d)`) ||
    // 해 없는 1/19 은 요일이나 물결이 뒤따를 때만. 확률이나 버전 숫자를 날짜로 읽지 않게
    is(String.raw`(?<![\d./])0?${m}/0?${d}(?=\s*(?:\(|~|부터|까지))`) ||
    is(String.raw`\b${EN[m - 1]}[a-z]*\.?\s+0?${d}(?!\d)|(?<!\d)0?${d}(?:st|nd|rd|th)?\s+${EN[m - 1]}`, 'i')
  );
}
/** 그 글이 그 시각을 말하나 */
export function clock(quote, time) {
  const [h, m] = time.slice(11, 16).split(':').map(Number),
    twelve = `(?:${h < 12 ? '오전|새벽|아침' : '오후|낮|저녁|밤'})\\s*${h % 12 || 12}`,
    min = m ? `\\s*(?:시\\s*${m}\\s*분|:\\s*${String(m).padStart(2, '0')})` : '(?:\\s*시(?!\\s*\\d)|\\s*:\\s*00|\\s*시\\s*0?0\\s*분)';
  const plain = `(?<!\\d)${h < 12 ? '(?<!(?:오후|낮|저녁|밤)\\s*)' : ''}`;
  return new RegExp(`${plain}0?${h}\\s*:\\s*${String(m).padStart(2, '0')}(?!\\d)|${plain}${h}${min}|${twelve}${min}`).test(quote);
}
/** 공식 글 읽기. official: { article 글 주소 모양, read 기계가 읽는 주소, must 그 답에 있어야 할 값, posted 올린 때의 칸 } */
async function article(src, official, text) {
  if (!new RegExp(official.article).test(src)) return { no: `src 가 공식 글의 주소 모양이 아님: ${official.article}` };
  const page = await text(official.read ? src.replace(new RegExp(official.article), official.read) : src);
  if (!official.read) return { body: lines(page.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ')).join(' ') };
  const j = JSON.parse(page);
  for (const [k, v] of Object.entries(official.must ?? {})) if (String(j[k]) !== v) return { no: `공지 게시판의 글이 아님 (${k} ${j[k]})` };
  return { body: lines(`${j.title}\n${j.content}`).join(' '), posted: official.posted && +j[official.posted] * 1000 };
}
/**
 * 한 줄의 근거. 문제를 글로 돌려줌, 없으면 null
 * was: 그 번호의 일정이 이미 있으면 그것 (이름을 대조할 때 씀)
 */
export async function proof(x, was, official, text, now) {
  const quotes = [x.quote ?? []].flat(),
    fixed = (x.names ?? []).filter((n) => typeof n === 'string' || !n.temp);
  if (x.hide || x.guess) return null;
  if (!x.start && !x.end && !fixed.length) return null;
  if (!official) return '이 게임은 기계가 읽을 공식 글이 없어 확정으로 못 적음. guess 로 적어 예측으로, 이름은 temp 로';
  if (!x.src || !quotes.length) return '확정에는 src (공식 글의 주소) 와 quote (날짜가 적힌 부분 그대로) 가 같이. 없으면 guess 로 적어 예측으로';
  if (quotes.some((q) => flat(q).length < 8)) return 'quote 가 너무 짧음. 무엇의 날짜인지 보이게 앞뒤를 같이 옮길 것';
  const { no, body, posted } = await article(x.src, official, text);
  if (no) return no;
  const whole = flat(body),
    lost = quotes.find((q) => !whole.includes(flat(q)));
  if (lost) return `원문에 없는 말: ${lost.slice(0, 60)}. 띄어쓰기 말고는 그대로 옮길 것. 그림 속 글이면 guess 로 적어 예측으로`;
  const said = quotes.join('\n'),
    years = [...said.matchAll(/(?<!\d)(20\d\d)(?!\d)/g)].map((m) => +m[1]);
  for (const [k, t] of [
    ['start', x.start],
    ['end', x.end],
  ]) {
    if (!t) continue;
    if (!tells(said, t)) return `quote 에 ${k} ${t.slice(0, 10)} 가 없음. 시각은 원문의 시간대 그대로 적을 것 (+08:00 처럼)`;
    if (t.length > 10 && !clock(said, t)) return `quote 에 ${k} 의 시각 ${t.slice(11, 16)} 이 없음. 시각을 모르면 날짜만`;
  }
  const first = x.start ?? x.end;
  if (first) {
    if (diff(first, day(now)) < -60 || diff(first, day(now)) > 200) return `${first} 는 지금에서 너무 멂`;
    // 해가 없는 글은 올린 때로 가림. 지난해 공지로 올해를 확정하지 않게
    if (posted ? Math.abs(diff(first, day(posted))) > 90 : !years.includes(+first.slice(0, 4)))
      return posted ? `${day(posted)} 에 올린 글로는 ${first} 를 확정 못 함` : `quote 에 ${first.slice(0, 4)}년이 없음. 해가 적힌 부분을 옮길 것`;
  }
  const bare = (n) => flat((typeof n === 'string' ? n : n.text).replace(/\([^)]*\)/g, '')),
    called = (x.names ?? was?.names ?? []).map(bare).filter(Boolean),
    here = (n) => whole.includes(n);
  if (fixed.length && !fixed.map(bare).every(here)) return `원문에 없는 이름: ${fixed.map(bare).filter((n) => !here(n)).join(', ')}. 임시 이름이면 temp`;
  if (!called.some(here)) return `그 글에 이 일정의 이름 (${called.join(', ') || '없음'}) 이 없음. 다른 일정의 글이거나 names 를 같이 적어야 함`;
  return null;
}
