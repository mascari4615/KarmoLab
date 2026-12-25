// 한 게임: 새로 받은 것 + 지난 기록 → 새 기록. 기록 + 손 → 화면에 낼 것
import { check } from './contract.mjs';
import { foresee, cycle } from './forecast.mjs';
import { refuse, quiet } from './guard.mjs';
import { heirs, keep, open } from './records.mjs';
import { pair } from './pair.mjs';
import { day, lastDay, ms, diff, isTime, shift } from './time.mjs';
const said = (x) => x.names.map((n) => n.text).join(', ') || x.label || x.id;

/** 이름은 뒷걸음치지 않음. 글 하나를 못 읽었다고 알던 이름이 빠지거나 임시 이름으로 돌아가면 지난 이름을 두고 표시 */
function names(fresh, old, accept) {
  const had = new Map(old.map((x) => [x.id, x])),
    temps = (x) => x.names.filter((n) => n.temp).length,
    // 사람이 맞다고 했으면 통째로 빈 것만
    poorer = (x, w) =>
      !x.names.length || (!accept && ((x.miss && !w.miss) || x.names.length < w.names.length || temps(x) > temps(w)));
  return fresh.map((x) => {
    const w = had.get(x.id);
    if (!x.art && w?.art) x = { ...x, art: w.art }; // 오래된 공지가 목록에서 밀려나도 그림은 남음
    return w?.names.length && poorer(x, w) ? { ...x, names: w.names, miss: w.miss, kept: true } : x;
  });
}
/** 신규라던 것도 두 달 넘게 앞선 픽업이 기록에 있거나, 먼저 연 서버에서 복각이었으면 복각. 원본이 지난 줄을 지워도 기록이 기억함 */
function reruns(list, lead = new Map()) {
  const first = new Map(),
    key = (n) => n.orig ?? n.text;
  for (const x of list) if (x.kind === 'pickup') for (const n of x.names) if (!first.has(key(n))) first.set(key(n), x.start);
  const again = (n, x) =>
    n.again === false &&
    (diff(x.start, first.get(key(n)) ?? x.start) > 60 || lead.get(x)?.names.some((m) => m.again && key(m) === key(n)));
  return list.map((x) =>
    x.names.some((n) => again(n, x)) ? { ...x, names: x.names.map((n) => (again(n, x) ? { ...n, again: true } : n)) } : x,
  );
}

/** 받아도 되면 새 기록을, 아니면 까닭을 던짐. accept: 사람이 '새 값이 맞다' 고 돌렸을 때 */
export function receive(game, got, old, now, accept = false) {
  if (got.ahead?.length && !game.leadName) throw new Error('ahead 를 냈는데 leadName 이 없음');
  const c = check(got, now),
    rec = { unread: c.unread };
  for (const [k, where] of [
    ['items', '한국'],
    ['ahead', game.leadName],
  ]) {
    let was = old?.[k] ?? [];
    if (k === 'ahead' && !game.leadName) {
      rec[k] = [];
      continue;
    }
    const why = accept && c[k].length ? null : refuse(was, c[k], now, game.partial);
    if (why) throw Object.assign(new Error(`${where}: ${why}`), { odd: true }); // odd: 사람이 보고 accept 할 수 있는 것
    const have = new Set(c[k].map((x) => x.id));
    c[k] = names(c[k], was, accept);
    if (accept && !game.partial) was = was.filter((x) => have.has(x.id) || !open(x, now)); // 새 값에 없는 것은 버림. 안 버리면 다음 실행이 또 걸림
    rec[k] = keep(was, c[k], now, game.partial);
    if (k === 'ahead') rec[k] = reruns(rec[k]);
    const next = heirs(was, c[k], now, game.partial),
      still = new Set(rec[k].map((x) => x.id));
    for (const x of was)
      if (!x.guess && !still.has(x.id) && !next.has(x.id) && day(x.start) >= day(now))
        rec.unread.push({ id: `gone:${k}:${x.id}`, text: `${where} 원본에 있던 ${said(x)} (${day(x.start)}) 이 사라짐` });
  }
  rec.items = reruns(rec.items, new Map([...pair(rec.items, rec.ahead)].map(([a, m]) => [m, a])));
  return rec;
}
/** 손으로 적은 줄 얹기. 쓸모가 없어진 줄은 idle 로 알림: 갈 곳이 없음, 원본이 고쳐짐, 같은 것이 원본에 올라옴, 끝난 지 두 주 */
export function byHand({ items, ahead }, { names = {}, items: rows = [] } = {}, now) {
  const idle = [],
    // 끝이 글로만 있는 것 ('버전 끝까지') 은 화면에서 내리는 두 달까지
    past = (x) => diff(day(now), lastDay(x.end ?? x.start)) > (!x.end && x.endText ? 60 : 14);
  items = [...items];
  ahead = [...ahead];
  for (const { was, ...row } of rows) {
    for (const t of [row.start, row.end, was]) if (t && !isTime(t)) throw new Error(`${row.id} 의 날짜 ${t}`);
    const i = items.findIndex((x) => x.id === row.id),
      a = ahead.findIndex((x) => x.id === row.id),
      on = items[i],
      lead = ahead[a],
      // 이름을 적으면 모르던 이름이 풀림. 이름 자리에 있던 말 ('보스 미정') 도
      h = row.names ? { miss: undefined, kept: undefined, ...(!(on ?? lead)?.names.length && { note: undefined }), ...row } : row,
      as = (t) => (was.length === 10 ? day(t) : ms(t));
    let x = null;
    if (on && (was ? as(on.start) === as(was) : !row.start || on.guess)) {
      const end = row.start && !row.end && on.end && { end: shift(on.end, diff(row.start, on.start)) }; // 시작만 적으면 끝도 같은 날수만큼
      const firm = row.start && on.guess && { guess: undefined, src: undefined }; // 공식 날짜를 적었으니 확정
      x = { ...on, ...end, ...firm, ...h, ...(row.start && { hand: on.start }) };
    } else if (!on && !was && row.start && (lead || row.kind)) {
      // 공식 발표를 먼저 옮긴 줄: 예측이 확정이 됨. 번호가 달라도 같은 것이 원본에 올라왔으면 물러남.
      // 원본에 없던 새 일정은 kind 를 적은 것만. 안 그러면 원본에서 번호가 바뀐 것이 둘로 보임
      const up = lead?.same && items.some((y) => y.same === lead.same && Math.abs(diff(y.start, row.start)) <= 28);
      if (!up) x = { names: [], end: null, ...(lead && { ...lead, end: null, src: undefined }), ...h, hand: true };
    } else if (lead && !on && !was) {
      ahead[a] = { ...lead, ...h };
      continue;
    }
    if (!x || past(x)) idle.push(row.id);
    else if (on) items[i] = x;
    else items.push(x);
  }
  const used = new Set(),
    name = (x) => ({
      ...x,
      names: x.names.map((n) =>
        n.temp && names[n.orig] ? (used.add(n.orig), { ...n, text: names[n.orig], short: undefined }) : n,
      ),
    });
  const out = { items: items.map(name), ahead: ahead.map(name) };
  return { ...out, idle: [...idle, ...Object.keys(names).filter((k) => !used.has(k))] };
}
/** 날짜만 올라오고 이름은 아직인 것 (보스 미정). 먼저 연 서버의 같은 번호에 이름이 있으면 그것을 보이고, 빌린 것이라고 적음 */
const borrow = (items, ahead, who) => {
  const lead = new Map(ahead.map((x) => [x.id, x.names]));
  return items.map((x) =>
    !x.names.length && x.note && lead.get(x.id)?.length
      ? { ...x, names: lead.get(x.id), note: `한국은 아직 ${x.note}. 이름은 ${who} 것` }
      : x,
  );
};
/** 기록에서 화면에 낼 것 만들기. 예측은 저장하지 않고 여기서 매번 다시 계산 */
export function show(game, records, hand, now) {
  const h = byHand(records, hand, now),
    c = check({ items: h.items, ahead: h.ahead }, now),
    today = day(now),
    f = game.leadName
      ? foresee(game, c.items, c.ahead, now)
      : game.cycle
        ? cycle(
            c.items.filter((x) => x.kind === 'version' && !x.hide),
            now,
          )
        : { items: [], late: [] };
  const items = [
    ...borrow(c.items, c.ahead, game.leadName).map(({ guess, ...x }) => ({ ...x, sure: !guess, ...(guess && { note: guess }) })),
    ...f.items,
  ]
    .filter((x) => !x.hide)
    .map(({ same, hand, ...x }) => x)
    .filter((x) =>
      // 예측과 끝을 모르는 것은 그날까지만. 끝이 글로만 있으면 두 달
      !x.sure || (!x.end && !x.endText) ? day(x.start) >= today : x.end ? lastDay(x.end) >= today : diff(today, x.start) < 60,
    )
    .sort((a, b) => ms(day(a.start)) - ms(day(b.start)) || (a.id < b.id ? -1 : 1));
  const kept = items.filter((x) => x.kept);
  const todo = [
    ...(records.unread ?? []).map((t) => ({ ...t, read: true })), // read: 원본을 읽을 때만 나오는 것. 못 받은 실행이 이어받음
    ...c.unread, // 손으로 적은 날짜가 거꾸로라 빠진 것
    ...f.late,
    ...c.items
      .filter((x) => x.guess && !x.hand && !x.hide && diff(today, x.start) > 1)
      .map((x) => ({ id: `late:${x.id}`, text: `${said(x)}: ${day(x.start)} 로 봤는데 지나도 공식 소식이 없음`, src: x.src })),
    ...quiet(records.items, '한국', now),
    ...quiet(records.ahead, game.leadName, now),
    ...items.filter((x) => x.miss).map((x) => ({ id: `name:${x.miss}`, text: `이름을 모름: ${x.miss} (${day(x.start)})` })),
    ...(kept.length
      ? [
          {
            id: 'kept',
            text: `이름을 이번에 못 읽어 지난 이름을 씀: ${kept.map((x) => `${said(x)} (${day(x.start)})`).join(', ')}`,
            net: records.unread?.some((t) => t.net), // 접속 실패 때문이면 그것처럼 하루 기다림
          },
        ]
      : []),
  ];
  return { items, todo, idle: h.idle, gap: f.gap, weeks: f.weeks, beyond: f.beyond };
}
