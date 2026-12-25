// node check.mjs [--since origin/main] [--ai]: hand.json 과 game.json 이 맞나
//   --since  그 뒤로 더하거나 고친 줄의 근거를 원문과 대조 (core/proof.mjs)
//   --ai     AI 가 지킬 것까지: by, 사람이 적은 줄을 안 지움, 화면에 나갈 자유 글을 안 적음, 한 번에 너무 많이 안 고침
// 끝값: 0 통과, 1 고칠 것이 있음, 2 원문에 접속을 못 해 판단 못 함
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { show } from './core/build.mjs';
import { TONES } from './core/contract.mjs';
import { getter } from './core/get.mjs';
import { hand, parse } from './core/hand.mjs';
import { proof } from './core/proof.mjs';
import { games, GAMES } from './run.mjs';
const MOST = 20;
/** game.json 하나 */
export function plainGame(id, text, others) {
  const g = JSON.parse(text),
    keys = ['name', 'short', 'tone', 'place', 'home', 'basis', 'app', 'pics', 'official', 'notices', 'hold'],
    odd = Object.keys(g).filter((k) => !keys.includes(k)),
    left = TONES.filter((t) => !others.some((o) => o.tone === t)),
    say = [];
  if (!/^[a-z0-9]{1,8}$/.test(id)) say.push('폴더 이름은 영문 소문자와 숫자 여덟 글자까지');
  if (odd.length) say.push(`모르는 칸 ${odd.join(' ')}. 쓸 수 있는 것: ${keys.join(' ')}`);
  for (const k of ['name', 'short', 'home', 'basis']) if (typeof g[k] !== 'string' || !g[k].trim()) say.push(`${k} 가 없음`);
  if ([...(g.short ?? '')].length > 4) say.push('short 는 네 글자까지');
  if (!/^https:\/\//.test(g.home ?? '')) say.push('home 은 https 주소');
  if (!left.includes(g.tone)) say.push(`tone 은 다른 게임이 안 쓴 것: ${left.join(' ')}`);
  if (g.app !== undefined && !Number.isInteger(g.app)) say.push('app 은 앱 장터 번호 숫자');
  if (g.pics?.some((p) => !/^https:\/\/[a-z0-9.-]+\/.+\/$/.test(p))) say.push('pics 는 https:// 로 시작하고 / 로 끝나는, 폴더가 하나는 있는 주소');
  if (g.official && !/^\^https:.*\$$/.test(g.official.article ?? '')) say.push('official.article 은 ^https: 로 시작하고 $ 로 끝나는 글 주소 모양');
  return say;
}
/** AI 가 고친 것의 규칙. old, h: 앞뒤의 { names, items }, firm: 원본에 확정으로 있는 번호들, idle: 지금 안 쓰이는 줄 */
export function manners(old, h, firm, idle) {
  const say = [],
    before = new Map(old.items.map((x) => [x.id, x])),
    now = new Set(h.items.map((x) => x.id)),
    touched = h.items.filter((x) => JSON.stringify(before.get(x.id)) !== JSON.stringify(x));
  for (const x of old.items) if (!now.has(x.id) && x.by !== 'ai' && !idle.has(x.id)) say.push(`${x.id}: 사람이 적은 줄은 안 지움`);
  for (const [k, v] of Object.entries(old.names)) if (h.names[k] !== v && !idle.has(k)) say.push(`names 의 ${k}: 이미 있는 이름은 안 바꿈`);
  for (const x of touched) {
    if (x.by !== 'ai') say.push(`${x.id}: "by": "ai" 를 적을 것`);
    if (x.note !== undefined || (x.endText !== undefined && x.endText !== '버전 끝까지')) say.push(`${x.id}: note 와 endText 는 AI 가 안 적음 (endText 는 '버전 끝까지' 만)`);
    if (x.hide && (!x.why || firm.has(x.id))) say.push(`${x.id}: 숨기는 것은 예측만, why 와 함께`);
    if ([x.label, ...(x.names ?? []).map((n) => n.text ?? n)].some((t) => t?.length > 60)) say.push(`${x.id}: 이름과 label 은 60자까지`);
    if (/https?:|www\./.test(JSON.stringify([x.names, x.label, x.guess]))) say.push(`${x.id}: 이름과 근거 글에 주소를 안 적음`);
  }
  for (const [k, v] of Object.entries(h.names)) if (old.names[k] === undefined && (v.length > 60 || /https?:|www\./.test(v))) say.push(`names 의 ${k}: 이름만, 60자까지`);
  const many = touched.length + Object.keys(h.names).filter((k) => old.names[k] === undefined).length;
  if (many > MOST) say.push(`한 번에 ${many}건. ${MOST}건까지`);
  return say;
}
const json = (t) => (t ? JSON.parse(t) : null);
/** before: (파일) => 앞의 글자나 null. 안 주면 모양만 봄. 돌려주는 것: { bad, blind: [{ game, text }], seen } */
export async function checkAll({ before, ai = false, dir = GAMES, text, now = Date.now(), log = () => {} }) {
  const bad = [],
    blind = [];
  let seen = 0;
  const all = await games(dir);
  for (const [id, g] of all) {
    const at = (f) => new URL(`${id}/${f}`, dir),
      has = (f) => fs.existsSync(at(f)),
      say = (t) => bad.push({ game: id, text: t });
    if (has('game.json') && has('game.mjs')) say('game.json 과 game.mjs 가 둘 다 있음');
    if (has('game.json'))
      plainGame(id, fs.readFileSync(at('game.json'), 'utf8'), all.filter(([o]) => o !== id).map(([, o]) => o)).forEach((t) => say(`game.json: ${t}`));
    if (!has('hand.json')) continue;
    try {
      const h = parse(fs.readFileSync(at('hand.json'), 'utf8')),
        rec = has('records.json') ? json(fs.readFileSync(at('records.json'), 'utf8')) : { items: [], ahead: [] },
        old = before && { names: {}, items: [], ...json(before(`${id}/hand.json`)) },
        // 화면을 만드는 길 그대로 한 번. 여기서 던지면 실제 받기에서 그 게임의 손 입력이 모두 빠짐
        idle = new Set(show(g, rec, hand(at('hand.json')), now).idle),
        stray = [...h.items.flatMap((x) => [x.art, x.logo, ...(x.names ?? []).map((n) => n.img)])].flat().filter((u) => u && !(g.pics ?? []).some((p) => u.startsWith(p)));
      if (stray.length) say(`pics 에 없는 곳의 그림: ${stray.join(' ')}`);
      if (!before) continue;
      const known = new Map([...rec.ahead, ...rec.items].map((x) => [x.id, x])),
        was = new Map(old.items.map((x) => [x.id, JSON.stringify(x)]));
      if (ai) manners(old, h, new Set(rec.items.map((x) => x.id)), idle).forEach(say);
      for (const x of h.items) {
        if (was.get(x.id) === JSON.stringify(x)) continue;
        seen++;
        if (idle.has(x.id)) say(`${x.id}: 화면에 안 쓰임. 번호가 틀렸거나 (새 일정이면 kind), 원본이 이미 맞음`);
        else
          try {
            const t = await proof(x, known.get(x.id), g.official, text, now);
            if (t) say(`${x.id}: ${t}`);
          } catch (e) {
            blind.push({ game: id, text: `${x.id}: 원문을 못 엶 (${e.message})` });
          }
      }
    } catch (e) {
      say(`hand.json: ${e.message}`);
    }
  }
  log(`게임 ${all.length}개${before ? `, 근거를 대조한 줄 ${seen}건` : ''}`);
  return { bad, blind, seen };
}
if (path.basename(process.argv[1] ?? '') === 'check.mjs') {
  const i = process.argv.indexOf('--since'),
    since = i > 0 && process.argv[i + 1];
  const before = (f) => {
    try {
      return execFileSync('git', ['show', `${since}:./games/${f}`], { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      return null; // 그때는 없던 파일
    }
  };
  const { bad, blind } = await checkAll({ before: since && before, ai: process.argv.includes('--ai'), text: getter().text, log: console.log });
  for (const t of bad) console.log(`고칠 것: ${t.game} ${t.text}`);
  for (const t of blind) console.log(`못 봄: ${t.game} ${t.text}`);
  console.log(bad.length ? `고칠 것 ${bad.length}건` : blind.length ? `못 본 것 ${blind.length}건` : '통과');
  process.exitCode = bad.length ? 1 : blind.length ? 2 : 0;
}
