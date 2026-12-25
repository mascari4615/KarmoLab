// 롤토체스, 롤, 스팀 첫 화면의 재미 카드 두 장 (순수 함수, DOM 없음. 시험 src/screen-fun-games.test.ts). 메이플과 틀은 fun-cards.js
// - 새 지표를 만들지 않음: 방 응답에 이미 있는 판과 시간에서 가장 눈에 띄는 사람 하나, 둘 하나씩
// - 줄 = [앞, 값, 뒤]. 이름, 게임, 챔피언은 글자로만 (cardRow 가 이스케이프)
import { duels } from './home-view.js';
import { allies } from './lol-view.js';
import { cardRow } from './fun-cards.js';
import { quitSide } from './style-view.js';
import { hours, rate, won } from './steam-view.js';
import { clock } from './format.js';
import { kstToday } from './tftrecent.js';

const dayOf = (now) => Math.floor(Date.parse(kstToday(now)) / 864e5) || 0;
/** list 에서 값이 가장 큰 것 하나. least 에 못 미치면 없음 */
const best = (list, val, least) => { const top = [...list].sort((a, b) => val(b) - val(a))[0]; return top && val(top) >= least ? top : null; };
/** 맨 앞 (최신) 부터 이어진 수 */
const run = (list, ok) => { const i = list.findIndex((x) => !ok(x)); return i < 0 ? list.length : i; };
const count = (list, ok) => list.filter(ok).length;
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const pct = (n) => `${Math.round(n * 100)}%`;
/** 앉은 자리: 판이 끝난 시각의 사이가 이보다 길면 새 자리 */
const SIT_GAP = 90 * 60e3;
/** 새 카드의 최소 표본. 모자라면 카드가 없음 */
const LEAST = { sitting: 8, quits: 8, gathered: 10, crossed: 2, length: 10, after: 8, records: 20 };
/** 판 목록 -> 자리마다 오래된 순 판 목록 */
function sittings(games) {
  const out = [];
  for (const g of [...games].sort((a, b) => a.at - b.at)) {
    const last = out.at(-1);
    if (last && g.at - last.at(-1).at <= SIT_GAP) last.push(g); else out.push([g]);
  }
  return out;
}
/** 등수가 8인 등수인 판. 더블업과 기타는 체계가 다름 */
const plain = (g) => g.k !== 'double' && g.k !== 'other';
/** 가장 길게 이어진 수 */
const longest = (list, ok) => { let n = 0, top = 0; for (const x of list) top = Math.max(top, n = ok(x) ? n + 1 : 0); return top; };
/** 같은 사람의 두 계정인가. people = 방의 사람 묶음 */
function sameOwner(people = []) {
  const of = new Map(people.flatMap((p) => p.members.map((id) => [id, p.id])));
  return (a, b) => a.id === b.id || (of.has(a.id) && of.get(a.id) === of.get(b.id));
}
/** 방 기록과 놀리는 카드에서는 구경만 하는 친구 (m.watch) 를 뺌. 혼자 이야기인 카드는 그대로 (메이플 재미 카드와 같음) */
function maker() {
  const out = [];
  return { out, add: (key, label, hit, who, line) => { if (hit) out.push({ key, label, who: who(hit), line: line(hit), pose: '' }); } };
}

/** list = 멤버 (recent 최신순 등수), games = 같이한 판, people = 사람 묶음. 덜 받은 사람과 같이 한 판만 보는 중 (m.together) 은 이어진 판을 알 수 없어 한 사람 카드에서 뺌.
 *  logs = id -> 더블업까지 든 판 목록 (방 응답의 tft.recent). 없으면 m.recent 로 세서 더블업이 낀 자리는 짧게 나옴 */
export function tftFun(list, games, people, turn = {}, now = Date.now(), logs = {}) {
  const same = sameOwner(people), solos = list.filter((m) => !m.recentTodo && !m.together);
  const rows = solos.map((m) => ({ m, p: (m.recent ?? []).slice(0, 20).map((g) => g.p) })).filter((r) => r.p.length);
  const solo = maker(), duo = maker();
  const roll = (r) => run(r.p, (p) => p <= 4), firsts = (r) => count(r.p.slice(0, 5), (p) => p === 1), seconds = (r) => count(r.p, (p) => p === 2);
  const back = (r) => count(r.p, (p, i) => p === 1 && r.p[i + 1] === 8);
  solo.add('roll', '순방 행진', best(rows, roll, 3), (r) => [r.m], (r) => ['지금', `${roll(r)}판째`, '4등 안']);
  solo.add('hot', '손이 풀림', best(rows, firsts, 2), (r) => [r.m], (r) => [`최근 ${Math.min(5, r.p.length)}판에서 1등`, `${firsts(r)}번`, '']);
  solo.add('back', '극적인 반전', best(rows, back, 1), (r) => [r.m], () => ['8등 바로 다음 판에', '1등', '']);
  solo.add('second', '한 끗 차이', best(rows, seconds, 3), (r) => [r.m], (r) => [`최근 ${r.p.length}판에서 2등`, `${seconds(r)}번`, '']);
  const sat = solos.map((m) => { const log = logs[m.id] ?? m.recent ?? []; return { m, log, p: log.filter(plain).map((g) => g.p), sits: sittings(log) }; });
  const eighths = (r) => (r.p.length >= LEAST.records ? longest(r.p, (p) => p === 8) : 0);
  solo.add('eighths', '방 기네스', best(sat.filter((r) => !r.m.watch), eighths, 3), (r) => [r.m], (r) => [`${r.p.length}판 중`, `${eighths(r)}판 연속`, '8등']);
  const long = (r) => r.sits.reduce((top, s) => (s.length > top.length ? s : top), []);
  solo.add('sitting', '한자리에서 몇 판', best(sat, (r) => long(r).length, LEAST.sitting), (r) => [r.m], (r) => {
    const s = long(r), p = s.filter(plain).map((g) => g.p), from = clock(s[0].at), to = clock(s.at(-1).at), [day, time] = to.split(' ');
    // 시각은 판이 끝난 때뿐이라 시작이라고 안 적음
    return [`${from}부터 ${from.startsWith(`${day} `) ? time : to}까지 끝낸`, `${s.length}판`, p.length ? `평균 ${mean(p).toFixed(1)}등${p.length < s.length ? ` (${p.length}판)` : ''}` : ''];
  });
  const after = (r) => r.sits.flatMap((s) => s.slice(1).filter((g, i) => plain(g) && plain(s[i]) && s[i].p >= 7).map((g) => g.p));
  const slump = (r) => (after(r).length >= LEAST.after ? mean(after(r)) - mean(r.p) : 0);
  solo.add('after', '망한 다음 판', best(sat, slump, 0.5), (r) => [r.m], (r) => [`7, 8등 바로 다음 ${after(r).length}판`, `평균 ${mean(after(r)).toFixed(1)}등`, `(평소 ${mean(r.p).toFixed(1)}등)`]);
  // 셋 = 사람 셋. 한 사람의 두 계정은 하나로
  const gathered = games.filter(plain).map((g) => list.flatMap((m) => { const r = g.r.find((x) => x.id === m.id); return r ? [{ m, p: r.p }] : []; }))
    .filter((r) => r.filter((x, i) => !r.slice(0, i).some((y) => same(x.m, y.m))).length >= 3);
  const lows = list.map((m) => { const mine = gathered.filter((r) => r.some((x) => x.m === m)); return { m, n: mine.length, low: count(mine, (r) => r.every((x) => x.m === m || x.p < r.find((y) => y.m === m).p)) }; });
  solo.add('gathered', '모였다 하면 꼴찌', best(lows.filter((d) => !d.m.watch && d.n >= LEAST.gathered), (d) => d.low / d.n, 0.4), (d) => [d.m], (d) => [`친구 셋 이상 모인 ${d.n}판에서`, `${d.low}번`, '꼴찌']);
  const pairs = duels(games, list).filter((d) => !same(d.a, d.b)), met = pairs.filter((d) => d.n >= 5);
  const top2 = (d) => count(games, (g) => { const a = g.r.find((r) => r.id === d.a.id)?.p, b = g.r.find((r) => r.id === d.b.id)?.p; return a + b === 3; });
  // 더블업 짝은 등수가 같아 duels 에 안 들어감. 단짝은 같이 있던 판을 그대로 셈
  const mates = list.flatMap((a, i) => list.slice(i + 1).filter((b) => !same(a, b)).map((b) => ({ a, b, n: count(games, (g) => g.r.some((r) => r.id === a.id) && g.r.some((r) => r.id === b.id)) })));
  const two = (d) => [d.a, d.b];
  duo.add('rival', '팽팽한 라이벌', best(met.filter((d) => d.w - d.l <= 1), (d) => d.n, 5), two, (d) => [`위아래가 갈린 ${d.n}판,`, `${d.w}\u00a0대\u00a0${d.l}`, '']);
  duo.add('side', '1등과 2등을 나란히', best(pairs, top2, 1), two, (d) => ['둘이서', `${top2(d)}번`, '']);
  // 둘이 같이 있던 판 (끝난 시각이 같음) 은 빼고, 한 판이 두 번 안 세이게 적은 쪽
  const lone = (a, b) => { const at = new Set(b.log.map((g) => g.at)); return a.log.filter((g) => plain(g) && !at.has(g.at)); };
  const near = (a, b) => count(a, (x) => b.some((y) => Math.abs(x.at - y.at) <= 10 * 60e3));
  const crossed = sat.flatMap((a, i) => sat.slice(i + 1).filter((b) => !same(a.m, b.m)).map((b) => { const x = lone(a, b), y = lone(b, a); return { a: a.m, b: b.m, n: Math.min(near(x, y), near(y, x)) }; }));
  duo.add('crossed', '엇갈린 판', best(crossed, (d) => d.n, LEAST.crossed), two, (d) => ['10분 사이로 따로 끝난 판', `${d.n}번`, '']);
  duo.add('pal', '단짝', best(mates, (d) => d.n, 3), two, (d) => ['같이 한 판', `${d.n}판`, '']);
  return cardRow(solo.out, duo.out, dayOf(now), turn, 'tft');
}

/** people = 멤버, x = 방 응답의 lol, fits = 화면에서 고른 판 종류, groups = 사람 묶음 */
export function lolFun(people, x, fits, groups, turn = {}, now = Date.now()) {
  const rows = people.map((m) => ({ m, g: (x.recent[m.id] ?? []).filter(fits) })).filter((r) => r.g.length);
  // 덜 받은 사람은 중간이 비어 이어진 수와 「최근 N판」 을 말할 수 없음
  const full = rows.filter((r) => !x.todo?.[r.m.id]), same = sameOwner(groups);
  const solo = maker(), duo = maker();
  const wins = (r) => run(r.g, (g) => g.w), clean = (r) => count(r.g, (g) => g.d === 0);
  // 방 기네스: 사람마다 가장 센 판. 기타 (아레나 등) 는 수가 달라 뺌. 같이 한 판은 한 판으로 셈
  const feats = rows.filter((r) => !r.m.watch).flatMap((r) => r.g.filter((g) => g.q !== 'etc').map((g) => ({ m: r.m, g }))), total = new Set(feats.map((f) => f.g.at)).size;
  const feat = (key, ok, val, least, line) => solo.add(key, '방 기네스', total >= LEAST.records ? best(feats.filter((f) => ok(f.g)), (f) => val(f.g), least) : null, (f) => [f.m], (f) => line(f.g));
  const fav = (r) => { const n = new Map(); for (const g of r.g) n.set(g.c, (n.get(g.c) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]; };
  const love = (r) => { const [c, n] = fav(r); return n >= 5 && x.champs[c] ? n / r.g.length : 0; };
  solo.add('wins', '연승 중', best(full, wins, 3), (r) => [r.m], (r) => ['지금', `${wins(r)}연승`, '']);
  feat('kills', () => true, (g) => g.k, 10, (g) => [`${total}판 중 최다 킬`, `${g.k}킬`, '']);
  solo.add('clean', '불사신', best(full, clean, 1), (r) => [r.m], (r) => [`최근 ${r.g.length}판에서 안 죽은 판`, `${clean(r)}번`, '']);
  solo.add('love', '한 우물', best(full, love, 0.3), (r) => [r.m], (r) => [`최근 ${r.g.length}판에서 ${x.champs[fav(r)[0]].name}`, `${fav(r)[1]}판`, '']);
  feat('deaths', (g) => g.w, (g) => g.d, 10, (g) => [`${total}판 중 이긴 판 최다 데스`, `${g.k}/${g.d}/${g.a}`, '']);
  feat('damage', (g) => !g.w, (g) => g.dm ?? 0, 30000, (g) => [`${total}판 중 진 판 최다 피해`, g.dm.toLocaleString('ko-KR'), '']);
  // 종류를 고르면 자리의 진짜 마지막 판을 알 수 없어 모두 볼 때만. 아직 앉아 있는 자리도 뺌
  const quits = full.filter((r) => r.g.length === x.recent[r.m.id].length).map((r) => {
    const s = sittings(r.g).filter((s) => s.length >= 2 && now - s.at(-1).at > SIT_GAP);
    return { m: r.m, n: s.length, won: count(s, (s) => s.at(-1).w), of: r.g.length, rate: count(r.g, (g) => g.w) / r.g.length };
    // 「언제 끊나」 칸과 다른 말을 하지 않게
  }).filter((r) => r.n >= LEAST.quits && (!x.quits?.[r.m.id] || quitSide(x.quits[r.m.id]) === 'won'));
  solo.add('quits', '이기고 끄는 사람', best(quits, (r) => r.won / r.n - r.rate, 0.15), (r) => [r.m], (r) => [`승률 ${pct(r.rate)} (${r.of}판), 마지막 판은`, `${r.n}번 중 ${r.won}번`, '승리']);
  const lengths = full.map((r) => {
    const g = r.g.filter((g) => g.q !== 'aram' && g.q !== 'etc'), short = g.filter((g) => g.s <= 25 * 60), late = g.filter((g) => g.s > 30 * 60);
    return { m: r.m, short, late, a: count(short, (g) => g.w) / short.length, b: count(late, (g) => g.w) / late.length };
  }).filter((r) => r.short.length >= LEAST.length && r.late.length >= LEAST.length);
  solo.add('early', '빨리 끝내야 하는 사람', best(lengths, (r) => r.a - r.b, 0.15), (r) => [r.m], (r) => [`승률 25분까지 ${pct(r.a)} (${r.short.length}판), 30분 넘으면`, pct(r.b), `(${r.late.length}판)`]);
  // 기타 (아레나 등) 는 편이 둘이 아닐 수 있어 짝을 안 셈
  const games = x.together.filter((g) => fits(g) && g.q !== 'etc');
  const pairs = allies(games, people).filter((d) => !same(d.a, d.b)), two = (d) => [d.a, d.b];
  const foes = [];
  people.forEach((a, i) => people.slice(i + 1).filter((b) => !same(a, b)).forEach((b) => foes.push({ a, b, n: count(games, (g) => { const p = g.r.find((r) => r.id === a.id), q = g.r.find((r) => r.id === b.id); return p && q && p.t !== q.t; }) })));
  duo.add('combo', '승리 콤비', best(pairs.filter((d) => d.n >= 5), (d) => d.w / d.n, 0.55), two, (d) => [`같은 편 ${d.n}판에서`, `${d.w}승`, '']);
  duo.add('foes', '적으로 만난 사이', best(foes, (d) => d.n, 1), two, (d) => ['서로 다른 편으로', `${d.n}판`, '']);
  duo.add('pal', '단짝', best(pairs, (d) => d.n, 3), two, (d) => ['같은 편으로', `${d.n}판`, '']);
  return cardRow(solo.out, duo.out, dayOf(now), turn, 'lol');
}

/** people = 멤버, x = 방 응답의 steam, groups = 사람 묶음 */
export function steamFun(people, x, groups, turn = {}, now = Date.now()) {
  const rows = people.flatMap((m) => (x.people[m.id] && !x.people[m.id].hidden ? [{ m, p: x.people[m.id] }] : []));
  const by = new Map(people.map((m) => [m.id, m])), name = (id) => x.games[id]?.name ?? '';
  const solo = maker(), duo = maker();
  const share = (r) => (r.p.total >= 600 && r.p.top[0] ? r.p.top[0][1] / r.p.total : 0), now2 = (r) => r.p.two.find(([id]) => id)?.[1] ?? 0;
  solo.add('deep', '한 우물', best(rows, share, 0.4), (r) => [r.m], (r) => [`모든 시간의 ${Math.round(share(r) * 100)}%가`, name(r.p.top[0][0]), '']);
  solo.add('hooked', '요즘 푹 빠짐', best(rows, now2, 300), (r) => [r.m], (r) => [`${name(r.p.two[0][0])}, 2주 동안`, hours(now2(r)), '']);
  solo.add('keeper', '수집가', best(rows, (r) => r.p.owned, 50), (r) => [r.m], (r) => ['가진 게임', `${r.p.owned.toLocaleString('ko-KR')}개`, '']);
  // 업적, 안 켠 게임, 가입한 해 (src/games/steam-home.ts)
  const rare = (x.feats?.rare ?? []).filter((f) => by.has(f.id)), kept = rows.filter((r) => r.p.feats), dated = rows.filter((r) => r.p.made);
  solo.add('rare', '아무나 못 따는 업적', best(rare, (f) => 5 - f.p, 0), (f) => [by.get(f.id)], (f) => [`${name(f.a)}, 온 세상에서 ${rate(f.p)}만`, f.n, '']);
  solo.add('hunter', '업적 사냥꾼', kept.length > 1 ? best(kept, (r) => r.p.feats, 100) : null, (r) => [r.m], (r) => ['지금까지 딴 업적', `${r.p.feats.toLocaleString('ko-KR')}개`, '']);
  solo.add('shelf', '사 놓고 안 켬', best(rows, (r) => r.p.shelf?.won ?? 0, 100_000), (r) => [r.m], (r) => [`안 켠 게임 ${r.p.shelf.n}개, 지금 정가로`, won(r.p.shelf.won), '']);
  solo.add('elder', '스팀 고참', dated.length > 1 ? best(dated, (r) => -Date.parse(r.p.made), -Infinity) : null, (r) => [r.m], (r) => ['스팀을 시작한 해', `${r.p.made.slice(0, 4)}년`, '']);
  // 둘 다 한 게임마다 적게 한 쪽의 시간
  const both = [], today = [], same = sameOwner(groups);
  for (const c of x.common) {
    const of = c.of.filter(([id]) => by.has(id) && !x.people[id]?.hidden).sort((a, b) => b[1] - a[1]);
    const next = of.find(([id]) => !same(by.get(of[0][0]), by.get(id)));
    if (next) both.push({ a: by.get(of[0][0]), b: by.get(next[0]), id: c.id, m: next[1] });
  }
  rows.forEach((a, i) => rows.slice(i + 1).filter((b) => !same(a.m, b.m)).forEach((b) => { for (const [id, m] of a.p.two) { const other = id && b.p.two.find((y) => y[0] === id); if (other) today.push({ a: a.m, b: b.m, id, m: Math.min(m, other[1]) }); } }));
  const two = (d) => [d.a, d.b];
  duo.add('same', '요즘 같은 게임', best(today, (d) => d.m, 30), two, (d) => ['둘 다 2주 안에', name(d.id), '']);
  duo.add('vets', '같은 게임 고인물', best(both, (d) => d.m, 1200), two, (d) => [`둘 다 ${Math.floor(d.m / 60).toLocaleString('ko-KR')}시간 넘게`, name(d.id), '']);
  return cardRow(solo.out, duo.out, dayOf(now), turn, 'steam');
}
