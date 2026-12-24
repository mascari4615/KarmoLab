/** 방 서버가 연결을 다루는 법. `npm run serve` 를 켠 뒤 node test/room.mjs <주소>. 1분 안에 끝남 */
import assert from 'node:assert/strict';
const base = new URL(process.argv[2] || 'http://localhost:8824/');
const code = () => Array.from({ length: 6 }, () => 'abcdefghjkmnpqrstuvwxyz'[Math.floor(Math.random() * 23)]).join('');
const nap = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (f, what, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await nap(30)) if (f()) return; assert.fail(`기다리다 못 봄: ${what}`); };
/** 자리 하나. 받은 말을 그대로 모음 */
const sit = async (room, key, name = '욘') => {
  const ws = new WebSocket(`${base.href.replace('http', 'ws')}api/room?r=${room}`, { headers: { origin: base.origin } });
  const o = { ws, got: [], shut: 0, send: (m) => ws.send(JSON.stringify(m)), get state() { return o.got.findLast((m) => m.t === 'state'); }, get id() { return o.got.find((m) => m.t === 'you')?.id; } };
  ws.onmessage = (e) => o.got.push(JSON.parse(e.data));
  ws.onclose = (e) => { o.shut = e.code || 1; };
  await new Promise((ok) => { ws.onopen = ok; ws.onerror = ok; });
  if (key !== undefined) { o.send({ t: 'j', name, key }); await until(() => o.id || o.shut, '자리'); }
  return o;
};
const seat = (o, id) => o.state.p.find((q) => q[0] === id);
const tests = {
  async '연결이 바뀌면 앉던 자리와 하트가 그대로'() {
    const room = code();
    const [a, b] = [await sit(room, 'aa'), await sit(room, 'bb')];
    a.send({ t: 's' });
    await until(() => b.state.phase === 'play', '시작');
    const again = await sit(room, 'bb'); // 옛 연결은 아직 살아 있음
    assert.equal(again.id, b.id);
    await until(() => b.shut, '옛 연결');
    assert.equal(b.shut, 4001);
    assert.equal(again.state.p.length, 4);
    assert.equal(seat(again, b.id)[4], 3);
  },
  async '혼자 1초 끊겨도 경기가 남고, 하던 판의 누름을 다시 받음'() {
    const room = code();
    const a = await sit(room, 'aa');
    a.send({ t: 's' });
    await until(() => a.state.phase === 'play', '시작');
    for (let i = 0; i < 8; i += 1) { a.send({ t: 'b', b: i % 3, at: 0.2 + i * 0.1 }); await nap(100); }
    const { seed } = a.state;
    a.ws.close();
    await nap(1000);
    const b = await sit(room, 'aa');
    assert.equal(b.id, a.id);
    assert.equal(b.state.seed, seed);
    await until(() => b.got.some((m) => m.t === 'log'), '누름 기록', 3000);
    assert.equal(b.got.find((m) => m.t === 'log').log.filter((x) => x[0] === a.id).length, 8);
    await until(() => b.got.filter((m) => m.t === 'c' && m.now > 0).length >= 2, '시계');
  },
  async '나가면 자리가 비고, 아홉 번째는 바로 거절'() {
    const room = code();
    const all = await Promise.all(Array.from({ length: 8 }, (_, i) => sit(room, `k${i}`)));
    const nine = await sit(room, 'k9');
    assert.equal(nine.shut, 1013);
    all[7].send({ t: 'x' }); all[7].ws.close();
    await until(() => all[0].state.p.length === 7, '빈자리');
    assert((await sit(room, 'k9')).id);
  },
  async '쏟아붓는 연결은 끊고, 다른 사람은 그대로'() {
    const room = code();
    const [a, b] = [await sit(room, 'aa'), await sit(room, 'bb')];
    for (let i = 0; i < 400 && !b.shut; i += 1) b.send({ t: 'b', b: 0, at: 1 });
    await until(() => b.shut, '끊김', 5000);
    assert.equal(b.shut, 1008);
    await until(() => a.state.p.length === 1, '나감');
    assert.equal(a.shut, 0);
  },
  async '이상한 말과 주소'() {
    const room = code();
    const a = await sit(room, 'aa', '아주아주긴이름을적어보자👾');
    assert.equal([...seat(a, a.id)[1]].length, 10);
    for (const m of ['', '{', 'null', '[]', '1', '{"t":"j"}', '{"t":"b","b":9,"at":"x"}', 'x'.repeat(5000)]) a.ws.send(m);
    a.send({ t: 's' });
    await until(() => a.state.phase === 'title', '그래도 시작');
    for (const bad of ['abc', 'ABCDEF', '../../', '가나다라마바']) assert.equal((await sit(encodeURIComponent(bad))).shut > 0, true, bad);
    const stranger = new WebSocket(`${base.href.replace('http', 'ws')}api/room?r=${room}`, { headers: { origin: 'https://example.com' } });
    assert.notEqual(await new Promise((ok) => { stranger.onclose = () => ok('막힘'); stranger.onerror = () => ok('막힘'); stranger.onopen = () => ok('열림'); }), '열림');
  },
  async '방 마흔 개가 같이 돌아도 누름이 금방 감'() {
    const pairs = await Promise.all(Array.from({ length: 40 }, async () => { const room = code(); return [await sit(room, 'aa'), await sit(room, 'bb')]; }));
    for (const [a] of pairs) a.send({ t: 's' });
    await until(() => pairs.every(([, b]) => b.state.phase === 'play'), '모두 시작');
    const took = [];
    await Promise.all(pairs.map(async ([a, b]) => {
      for (let i = 0; i < 20; i += 1) {
        const n = b.got.filter((m) => m.t === 'p' && m.id === a.id).length;
        const t = performance.now();
        a.send({ t: 'b', b: i % 3, at: i * 0.2 });
        await until(() => b.got.filter((m) => m.t === 'p' && m.id === a.id).length > n, '누름');
        took.push(performance.now() - t);
        await nap(150);
      }
    }));
    took.sort((x, y) => x - y);
    console.log(`  방 40개, 누름 ${took.length}번: 가운데 ${took[took.length >> 1].toFixed(0)}ms, 느린 5% ${took[Math.floor(took.length * 0.95)].toFixed(0)}ms (30ms 는 재는 틈)`);
    assert(took[Math.floor(took.length * 0.95)] < 250);
  },
};
const heavy = Object.keys(tests).at(-1);
const run = async (n) => { try { await tests[n](); console.log('ok', n); } catch (e) { process.exitCode = 1; console.log('FAIL', n, e.message.split('\n').slice(0, 4).join(' / ')); } };
await Promise.all(Object.keys(tests).filter((n) => n !== heavy).map(run));
await run(heavy);
process.exit();
