/**
 * 3D 게임 장면 하나를 찍어 봄. 다른 게임 파일이 고장나 있어도 돌아감
 * node test/play.mjs <주소> <사진 폴더> <게임> [스킨 0] [사람 0] [from,to]
 *   <게임>-play  봇이 하는 동안 여덟 때 (맞은 직후와 틀린 직후 포함)      <게임>-big  크게 한 장
 *   <게임>-mini  친구 화면 크기로 여덟 명      <게임>-title  제목 세 컷을 넓은 화면과 폰에      <게임>-how  요령 시범
 *   from,to 를 주면 그 사이 열두 장을 <게임>-strip 으로 (움직임 볼 때)
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [base, dir, id, skin = 0, who = 0, strip = ''] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 800, height: 600 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|favicon/.test(m.text()) && errs.push(m.text().slice(0, 400)));
await p.route('**/look', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset=utf8><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gothic+A1:wght@700;900&display=swap"><body>' }));
await p.goto(`${base.replace(/\/$/, '')}/look`);
const out = await p.evaluate(async ([id, skin, who, strip]) => {
  const { GAMES, fresh, flow, push, rng } = await import('/games.mjs');
  const { problem } = await import('/party.mjs');
  const stage = await import('/3d/stage.mjs');
  const { setSkin } = await import('/3d/skin.mjs');
  const ui = await import('/ui.mjs');
  const mod = await import(`/3d/play/${id}.mjs`);
  await Promise.race([Promise.all([document.fonts.load("900 40px 'Gothic A1'", '가나다'), document.fonts.load("900 40px 'Gothic A1'", GAMES[id].title.join('') + GAMES[id].how)]), new Promise((ok) => setTimeout(ok, 4000))]);
  stage.boot();
  setSkin(skin);
  const t0 = performance.now(); const one = mod.make(); const made = performance.now() - t0;
  const g = GAMES[id];
  const sheet = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); c.fillStyle = '#7cc8f6'; c.fillRect(0, 0, w, h); return [cv, c]; };
  const pic = (c, x, y, w, t, s, d, i) => { c.save(); c.setTransform(w / 400, 0, 0, w / 400, x, y); c.beginPath(); c.rect(0, 0, 400, 300); c.clip(); ui.use(c); stage.drawGame(c, id, mod, t, s, d, i); c.restore(); };
  const res = {};
  const run = (seed, skill, visit) => {
    const d = problem(id, seed, 3); const s = fresh(g, d); const q = { skill, r: rng(seed + 5), next: 0.3 };
    for (let t = 0.02; t < g.dur; t += 0.02) {
      flow(g, s, t, d);
      if (t >= s.stun) { const x = q.r() < 0.004 ? Math.floor(q.r() * 3) : g.bot(s, t, d, q); if (x >= 0) push(g, s, x, t, d); }
      visit(t, s, d);
    }
    return s;
  };
  { // 여덟 때
    const [cv, c] = sheet(1920, 720); let n = 0; const notes = []; let good = 0; let bad = 0; let was = 0;
    const even = [0.35, g.dur * 0.3, g.dur * 0.5, g.dur * 0.72, g.dur - 0.05]; let e = 0;
    const put = (t, s, d, why) => { if (n >= 8) return; pic(c, (n % 4) * 480, Math.floor(n / 4) * 360, 478, t, s, d, who); notes.push(`${n + 1}:${why} ${t.toFixed(2)}초 ${s.score}점`); n += 1; };
    run(21, 0.45, (t, s, d) => {
      if (s.score > was) good = t; if (s.stun > t && !bad) bad = t; was = s.score;
      if (good && !run.g && t > 3 && t >= good + 0.12) { run.g = 1; put(t, s, d, '맞은 직후'); }
      if (good && run.g === 1 && t >= good + 0.3 && t > 3.2) { run.g = 2; put(t, s, d, '맞고 조금 뒤'); }
      if (bad && !run.b && t >= bad + 0.16) { run.b = 1; put(t, s, d, '틀린 직후'); }
      if (e < even.length && t >= even[e]) { put(t, s, d, '그냥'); e += 1; }
    });
    res.play = cv.toDataURL(); res.notes = notes;
  }
  { // 크게, 작게
    const [cv, c] = sheet(1200, 900); let done = 0; let last = 0;
    run(33, 0.8, (t, s, d) => { if (s.score > last) { last = s.score; if (t > g.dur * 0.35) done ||= t; } if (done > 0 && t > done + 0.1) { done = -1; pic(c, 0, 0, 1200, t, s, d, who); } });
    res.big = cv.toDataURL();
    const [cm, m] = sheet(1300, 250); let k = 0;
    run(33, 0.6, (t, s, d) => { if (k < 8 && t > 1 + (k * (g.dur - 1.6)) / 8) { pic(m, 8 + k * 160, 8, 150, t, s, d, k); pic(m, 8 + k * 160, 140, 92, t, s, d, k); k += 1; } });
    res.mini = cm.toDataURL();
  }
  { // 제목
    const [cv, c] = sheet(1990, 1080); const col = ['#fff', '#fff', '#ffd84a'];
    [[0, 0, 1280, 720, 0.5], [0, 0, 390, 700, 1]].forEach(([, , w, h, k], r) => [0, 1, 2].forEach((beat) => {
      const [x, y] = [r ? beat * 400 : beat * 660, r ? 370 : 0]; c.save(); c.translate(x, y); c.scale(k, k); ui.use(c);
      stage.drawShot(c, [0, 0, w, h], 1, id, mod, beat, who, 0.3 + beat * 0.72, 0);
      const longest = Math.max(...g.title.map((s) => { c.font = `900 100px ${ui.FONT}`; return c.measureText(s).width; })); const px = Math.min(((w * (r ? 0.9 : 0.86)) / longest) * 100, (h * (r ? 0.3 : 0.46)) / 3.6, 132);
      g.title.forEach((s, i) => i <= beat && ui.card(s, w / 2, h - px * (3.05 - i * 1.16), px, { col: col[i] })); c.restore();
    }));
    res.title = cv.toDataURL();
  }
  { // 요령 시범
    const { loop, hits, d } = mod.demo; const [cv, c] = sheet(1600, 600);
    for (let i = 0; i < 8; i += 1) { const at = (i / 8) * loop; const s = fresh(g, d); for (const [b, x] of hits) if (x <= at) push(g, s, b, x, d); flow(g, s, at, d); pic(c, (i % 4) * 400, Math.floor(i / 4) * 300, 398, at, s, d, who); }
    res.how = cv.toDataURL();
  }
  if (strip) { const [a, z] = strip.split(',').map(Number); const [cv, c] = sheet(1600, 900); let i = 0; run(21, 0.45, (t, s, d) => { if (i < 12 && t >= a + ((z - a) * i) / 11) { pic(c, (i % 4) * 400, Math.floor(i / 4) * 300, 398, t, s, d, who); i += 1; } }); res.strip = cv.toDataURL(); }
  { // 걸린 시간. 그리는 것은 빼고 자리 잡는 계산만. 그리고 시간을 거슬러도, 사람이 바뀌어도 탈이 없는지
    const d = problem(id, 5, 3); const s = fresh(g, d); let ms = 0; for (let i = 0; i < 300; i += 1) { const t = (i / 300) * g.dur; flow(g, s, t, d); const a = performance.now(); one.set(t, s, d, i % 8, {}); ms += performance.now() - a; }
    let tri = 0; one.s.traverse((x) => { if (x.geometry && x.visible) tri += (x.geometry.index?.count || x.geometry.attributes.position.count) / 3; });
    res.info = `만들기 ${made.toFixed(0)}ms, 자리잡기 ${(ms / 300).toFixed(2)}ms, 삼각형 ${Math.round(tri)}`;
  }
  return res;
}, [id, +skin, +who, strip]).catch((e) => { errs.push(e.message); return {}; });
const { writeFile } = await import('node:fs/promises');
for (const k of ['play', 'big', 'mini', 'title', 'how', 'strip']) if (out[k]) await writeFile(`${dir}/${id}-${k}.png`, Buffer.from(out[k].split(',')[1], 'base64'));
console.log(id, out.info || '', (out.notes || []).join(' | '), '오류', errs.length, errs.slice(0, 4));
await b.close();
