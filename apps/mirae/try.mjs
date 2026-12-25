// node try.mjs <게임> [2027-01-05]: 그 게임만 실제로 받아, 화면에 낼 것과 그 날짜의 근거를 적음. 파일은 안 바꿈
// 읽는 법을 고치며 여러 번 돌릴 때는 CACHE=/tmp/mirae node try.mjs <게임>. 받은 것을 그 폴더에 두고 다시 씀
import fs from 'node:fs';
import { getter } from './core/get.mjs';
import { hand as handOf } from './core/hand.mjs';
import { game as gameOf } from './run.mjs';
import { receive, show } from './core/build.mjs';
import { RULES } from './core/forecast.mjs';
import { day, lastDay, diff } from './core/time.mjs';
const [id, date] = process.argv.slice(2),
  at = (f) => new URL(`./games/${id}/${f}`, import.meta.url),
  has = (f) => fs.existsSync(at(f)),
  now = date ? Date.parse(date + 'T20:00+09:00') : Date.now();
if (!id || !(has('game.mjs') || has('game.json')))
  throw new Error(`게임 폴더 이름을 적을 것: ${fs.readdirSync(new URL('./games/', import.meta.url)).join(' ')}`);
const game = await gameOf(id),
  hand = handOf(at('hand.json')),
  old = has('records.json') ? JSON.parse(fs.readFileSync(at('records.json'))) : null;
const rec = game.read ? receive(game, await game.read(getter(process.env.CACHE), now), old, now) : { items: [], ahead: [] },
  { items, todo, idle, beyond } = show(game, rec, hand, now),
  mine = new Set((hand.items ?? []).map((x) => x.id));
const mark = (n) =>
  [n.temp && '임시', n.limited && '한정', n.again && '복각', n.again === false && '신규'].filter(Boolean).join(' ');
const why = (x) =>
  [
    x.from && `${game.leadName} ${x.from.start} + ${diff(x.start, x.from.start)}일`,
    x.moved && `${x.moved}일 뒤로 옮김`,
    x.names.length && x.note,
    mine.has(x.id) && '손으로 적음',
    x.src,
  ]
    .filter(Boolean)
    .join(', ') || game.basis;
for (const x of items)
  console.log(
    `${x.sure ? '확정' : `예측${x.weeks ? ` ±${x.weeks}주` : ''}`}\t${day(x.start)} ~ ${x.end ? lastDay(x.end) : (x.endText ?? '')}\t${[x.label, x.names.map((n) => n.text + (mark(n) && ` (${mark(n)})`)).join(', ') || x.note].filter(Boolean).join(' ')}\t${why(x)}\t${x.id}`,
  );
console.log(`\n${game.name} ${items.length}건${beyond ? `. ${game.far ?? 180}일 뒤의 ${beyond}건은 안 냄` : ''}`);
if (game.leadName)
  for (const rule of Object.keys(RULES)) {
    const { gap, weeks, items } = show({ ...game, rule }, rec, hand, now);
    console.log(
      `${rule === (game.rule ?? 'recent') ? '지금 규칙' : '다른 규칙'} ${rule}: 간격 ${gap}일, 14 30 60 90 120 150일 앞의 범위 ${weeks.join(' ')}주, ${items.length}건`,
    );
  }
for (const t of todo) console.log(`손볼 것: ${t.text}${t.src ? ` ${t.src}` : ''}`);
for (const k of idle) console.log(`지워도 되는 손 입력: ${k}`);
