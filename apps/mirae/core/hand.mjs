// 손과 AI 가 적는 자료 hand.json 읽기. 코드가 아니라 자료라 틀려도 그 줄에서 멈추고, 모르는 칸은 받지 않음. 쓰는 법은 AGENTS.md
import fs from 'node:fs';
import { KINDS } from './contract.mjs';
import { isTime, ms, DAY } from './time.mjs';
const FIELDS = {
  id: '일정의 번호',
  kind: '종류. 원본에 없는 새 일정이면 꼭',
  label: '종류 안의 갈래',
  names: '이름들',
  start: '시작',
  end: '끝',
  endText: '끝이 날짜가 아닐 때의 글',
  was: '원본에 적힌 틀린 날짜',
  hide: '숨기기',
  note: '화면에 덧붙일 말',
  src: '근거가 된 글의 주소',
  quote: '그 글에서 날짜가 적힌 부분을 그대로. 두 곳이면 ["", ""]',
  guess: '공식이 아닌 근거. 있으면 예측으로 나감',
  why: '왜 적었는지. 화면에 안 나감',
  by: "'ai' 면 화면의 상세에 AI 가 옮겼다고 적힘",
  art: '배너 그림',
  logo: '배너에 얹을 로고',
};
const NAME = ['text', 'short', 'limited', 'again', 'temp', 'orig', 'img'];
const only = (o, keys, at) => {
  const odd = Object.keys(o).filter((k) => !keys.includes(k));
  if (odd.length) throw new Error(`${at} 에 모르는 칸 ${odd.join(' ')}. 쓸 수 있는 것: ${keys.join(' ')}`);
};
const word = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 300;
/** 모양 검사. 틀리면 무엇을 고칠지 적어 던짐 */
export function parse(text) {
  const d = JSON.parse(text);
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('hand.json 은 { "names": {}, "items": [] } 모양');
  only(d, ['names', 'items'], 'hand.json');
  const { names = {}, items = [] } = d,
    seen = new Set();
  for (const [k, v] of Object.entries(names)) if (!word(v)) throw new Error(`names 의 ${k} 는 한국 이름 글자여야 함`);
  if (!Array.isArray(items)) throw new Error('items 는 목록');
  for (const x of items) {
    if (!word(x?.id)) throw new Error(`id 가 없는 줄: ${JSON.stringify(x).slice(0, 80)}`);
    const at = `items 의 ${x.id}`;
    only(x, Object.keys(FIELDS), at);
    if (seen.has(x.id)) throw new Error(`${at} 가 두 번`);
    seen.add(x.id);
    if (x.kind && !KINDS.includes(x.kind)) throw new Error(`${at} 의 kind 는 ${KINDS.join(' ')} 가운데 하나`);
    for (const k of ['start', 'end', 'was']) if (x[k] && !isTime(x[k])) throw new Error(`${at} 의 ${k} ${x[k]}. '2027-01-05' 나 '2027-01-05T11:00+09:00'`);
    if (x.start && x.end && !(ms(x.end) >= ms(x.start) && ms(x.end) - ms(x.start) <= 120 * DAY)) throw new Error(`${at} 의 끝이 시작보다 앞이거나 120일을 넘음`);
    for (const q of [x.quote ?? []].flat()) if (!word(q)) throw new Error(`${at} 의 quote 는 글자나 글자들`);
    if (x.hide !== undefined && x.hide !== true) throw new Error(`${at} 의 hide 는 true 만`);
    for (const k of ['label', 'endText', 'note', 'guess', 'why']) if (x[k] !== undefined && !word(x[k])) throw new Error(`${at} 의 ${k} 는 300자까지의 글자`);
    for (const k of ['src', 'art', 'logo']) if (x[k] !== undefined && !/^https:\/\/\S+$/.test(x[k])) throw new Error(`${at} 의 ${k} 는 https 주소`);
    if (x.by !== undefined && x.by !== 'ai') throw new Error(`${at} 의 by 는 'ai' 만`);
    if (x.names !== undefined && !Array.isArray(x.names)) throw new Error(`${at} 의 names 는 목록`);
    for (const n of x.names ?? []) {
      if (typeof n === 'string' ? !word(n) : !word(n?.text)) throw new Error(`${at} 의 이름이 빔`);
      if (typeof n !== 'object') continue;
      only(n, NAME, `${at} 의 이름 ${n.text}`);
      if (n.img !== undefined && !/^https:\/\/\S+$/.test(n.img)) throw new Error(`${at} 의 이름 ${n.text} 의 img 는 https 주소`);
    }
  }
  return { names, items };
}
/** 화면으로 갈 것. 근거 문장과 까닭은 여기까지 */
export function hand(file) {
  if (!fs.existsSync(file)) return {};
  const { names, items } = parse(fs.readFileSync(file, 'utf8'));
  // AI 가 예측으로 적은 것의 src 는 공식 글이 아닐 수 있어 화면에 링크로 안 냄
  return { names, items: items.map(({ quote, why, src, ...x }) => ({ ...x, ...(src && !(x.by === 'ai' && x.guess) && { src }) })) };
}
