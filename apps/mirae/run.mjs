// 전체 한 번: dist/ 와 새 기록을 만듦. 한 게임이 실패하면 그 게임만 지난 기록으로 그림
import fs from 'node:fs';
import path from 'node:path';
import { receive, show } from './core/build.mjs';
import { text } from './core/records.mjs';
import { letter } from './core/alert.mjs';
import { day, ms } from './core/time.mjs';
import { page } from './page.mjs';
const GAMES = new URL('./games/', import.meta.url),
  SITE = 'https://mirae.mascari4615.com',
  read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : null);
/** 폴더마다 하나. [이름, game.mjs 의 default] 를 화면에서의 차례로 */
export async function games(dir = GAMES) {
  const L = [];
  for (const id of fs.readdirSync(dir).sort())
    if (fs.existsSync(new URL(`${id}/game.mjs`, dir))) L.push([id, (await import(new URL(`${id}/game.mjs`, dir))).default]);
  return L.sort(([, a], [, b]) => (a.place ?? 99) - (b.place ?? 99));
}
/** 올해와 다음 해의 공휴일. 앱이 쓰는 표를 그대로 읽음. 이 폴더만 떼어 돌릴 때는 없음 */
export async function holidays(now, file = new URL('../karmolab/src/lib/holidays.ts', import.meta.url)) {
  if (!fs.existsSync(new URL(file))) return [];
  const { holidayKeys } = await import(file),
    y = +day(now).slice(0, 4);
  return [y, y + 1]
    .flatMap((v) => [...holidayKeys('KR', v).keys()])
    .map((k) => k.replace(/\b\d\b/g, '0$&'))
    .sort();
}
/** live: 지금 떠 있는 data.json. 마지막으로 받은 때와 손볼 것의 첫 날이 거기 있음. store: 기록을 읽고 쓰는 곳 */
export async function run({ get, live, now, dir = GAMES, accept = [], store = dir }) {
  const at = new Date(now + 9 * 36e5).toISOString().slice(0, 16) + '+09:00',
    all = await games(dir),
    out = { at, told: live?.told ?? null, games: {}, todo: [] },
    changed = [],
    log = [];
  const stray = accept.filter((a) => !all.some(([id]) => id === a));
  if (stray.length) throw new Error(`accept 에 없는 게임: ${stray.join(' ')}. 쓸 수 있는 것: ${all.map(([id]) => id).join(' ')}`);
  for (const [id, game] of all) {
    const say = (t) => out.todo.push({ game: id, ...t }),
      file = new URL(`${id}/records.json`, store),
      old = read(file);
    let rec = old,
      ok = live?.games?.[id]?.ok ?? null,
      bad = game.hold && `멈춰 둠: ${game.hold}`;
    if (!bad)
      try {
        // read 가 없는 게임은 손으로 적은 것만으로 그림 (원본을 읽을 수 없는 게임)
        rec = game.read ? receive(game, await game.read(get, now), old, now, accept.includes(id)) : { items: [], ahead: [] };
        ok = at;
        const t = text(rec);
        if (game.read && (!old || t !== text(old))) {
          changed.push(id);
          fs.mkdirSync(new URL('./', file), { recursive: true });
          fs.writeFileSync(file, t);
        }
      } catch (e) {
        bad = e.message;
        say({ id: e.net ? 'net' : 'refused', text: bad, net: e.net, odd: e.odd });
      }
    const { name, short, tone, home, basis, leadName } = game;
    out.games[id] = { name, short, tone, home, basis, leadName, ok, items: [] };
    if (!rec) {
      log.push(`${short}: 못 받았고 지난 기록도 없음. ${bad}`);
      continue;
    }
    let r;
    try {
      const mine = new URL(`${id}/hand.mjs`, dir);
      r = show(game, rec, fs.existsSync(mine) ? await import(mine) : {}, now);
    } catch (e) {
      // 손으로 적은 줄의 오타. 그 줄들 없이 그리고 알림. 다른 게임까지 멈추지 않게
      r = show(game, rec, {}, now);
      say({ id: 'hand', text: `hand.mjs 가 틀려서 모두 빼고 그림: ${e.message}` });
    }
    out.games[id].items = r.items;
    r.todo.forEach(say);
    // 이어받을 것. 원본을 읽을 때만 나오는 것은 못 받은 실행에서 빠져, 다음에 받을 때 새 일처럼 또 알림. 멈춰 둔 게임은 사람이 이미 앎.
    // 사라졌다는 말은 그 실행에서만 나와, 디스코드로 못 보냈으면 잃어버림
    const said = new Set(out.todo.filter((t) => t.game === id).map((t) => t.id)),
      keeps = (t) => (t.id.startsWith('gone:') ? !live.told || ms(t.since) > ms(live.told) : bad && !game.hold && t.read);
    for (const t of live?.todo ?? []) if (t.game === id && !said.has(t.id) && keeps(t)) say(t);
    log.push(
      `${short}: ${bad ? `지난 기록을 씀 (${bad})` : '받음'}, 화면 ${r.items.length}건, 기록 ${rec.items.length}+${rec.ahead.length}건${changed.includes(id) ? ' (바뀜)' : ''}${r.gap ? `, 요즘 간격 ${r.gap}일, 범위 ${r.weeks.join(' ')}주` : ''}, 손볼 것 ${out.todo.filter((t) => t.game === id).length}${r.idle.length ? `, 지워도 되는 손 입력 ${r.idle.join(' ')}` : ''}`,
    );
  }
  if (!Object.values(out.games).some((g) => g.items.length)) throw new Error('낼 일정이 하나도 없음');
  const since = new Map((live?.todo ?? []).map((t) => [t.game + t.id, t.since]));
  out.todo = out.todo.map((t) => ({ ...t, since: since.get(t.game + t.id) ?? at }));
  return { data: out, changed, log };
}
/** 지금 떠 있는 data.json. 못 읽어도 멈추지 않음: 잃는 것은 마지막으로 받은 때와 알림의 첫 날뿐이고, 멈추면 고쳐 올릴 길도 막힘 */
async function standing(now) {
  const { load } = await import('./core/get.mjs');
  try {
    const j = JSON.parse(await load(`${SITE}/data.json?check=${now}`));
    if (j.at && j.games) return j;
    throw new Error('모양이 다름');
  } catch (e) {
    console.log(`떠 있는 자료를 못 읽어 처음부터 셈 (첫 배포 전이면 정상): ${e.message}`);
    return null;
  }
}
if (path.basename(process.argv[1] ?? '') === 'run.mjs') {
  const { getter } = await import('./core/get.mjs'),
    now = Date.now(),
    dist = new URL('./dist/', import.meta.url),
    accept = (process.env.ACCEPT ?? '').split(/[ ,;]+/).filter(Boolean),
    live = await standing(now),
    { data, changed, log } = await run({ get: getter(), live, now, accept });
  data.rest = await holidays(now);
  const said = letter(data, data.told ? ms(data.told) : 0, now, SITE);
  if (!said) data.told = data.at; // 보낼 것이 있으면 tell.mjs 가 보낸 뒤에 적음
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(new URL('data.json', dist), JSON.stringify(data));
  fs.writeFileSync(new URL('index.html', dist), page(data));
  fs.copyFileSync(new URL('./page/_headers', import.meta.url), new URL('_headers', dist));
  // 글꼴은 이 저장소에 이미 있는 것. 배포 조건에 따라 이용 허락 글도 함께
  const kl = new URL('../karmolab/', import.meta.url);
  if (fs.existsSync(new URL('fonts/pretendard/', kl))) {
    fs.cpSync(new URL('fonts/pretendard/', kl), new URL('font/', dist), { recursive: true });
    fs.copyFileSync(new URL('fonts/pretendard-OFL.txt', kl), new URL('font/OFL.txt', dist));
    const css = fs.readFileSync(new URL('css/pretendard.css', kl), 'utf8');
    fs.writeFileSync(new URL('font.css', dist), css.replaceAll('/apps/karmolab/fonts/pretendard/', '/font/'));
  }
  fs.writeFileSync(
    new URL('../letter.json', dist),
    said ? JSON.stringify({ username: '미래시', content: said, allowed_mentions: { parse: [] } }) : '',
  );
  console.log([...log, `바뀐 기록: ${changed.join(' ') || '없음'}`, said ? `알림:\n${said}` : '알림 없음'].join('\n'));
}
