/** 화면에 붙는 쪽 시험: 방 편집 창의 누르기와 초점 (public/js/editroom.js), 상세의 그래프 (chart.js, detail-sheet.js), 서버 묶음 다시 받기 (derived.js, account.js, spotlight.js). 창과 서버는 흉내 */
import assert from 'node:assert/strict';
import { afterEach, it } from 'node:test';

const g = globalThis as any;
const js = (file: string) => import(new URL(`../public/js/${file}`, import.meta.url).href) as Promise<any>;
const node = (more: object = {}) => ({ innerHTML: '', dataset: {} as Record<string, string>, on: {} as Record<string, (e: any) => void>, open: false, contains: () => false, append() {}, setAttribute() {}, querySelector: () => ({ scrollTop: 0, after() {}, focus() {} }), addEventListener(k: string, f: (e: any) => void) { this.on[k] = f; }, showModal() { this.open = true; }, close() { this.open = false; }, ...more });
let made: ReturnType<typeof node>[] = [];
g.location = { hash: '#abcdefghij/0123456789abcdef0123456789abcdef', href: 'http://x/', origin: 'http://x' };
g.matchMedia ??= () => ({ matches: false });
g.addEventListener ??= () => {};
g.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
g.CSS ??= { escape: (s: string) => s };
g.document = { getElementById: () => null, addEventListener() {}, querySelector: () => null, body: { append() {}, dataset: {}, classList: { contains: () => false, toggle() {}, add() {}, remove() {} } }, activeElement: null, createElement: () => { const n = node(); made.push(n); return n; } };

const core = await js('core.js');
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
let sent: Array<[string, any]> = [], down = new Set<string>();
let answers: Record<string, unknown> = {}, hold = false, posted: object = { changed: true };
g.fetch = async (url: string, o: any = {}) => {
  const key = String(url).split('/').slice(3).join('/').split('?')[0]!;
  if (o.method === 'POST') { sent.push([key, JSON.parse(o.body)]); return { ok: true, status: 200, headers: new Headers(), json: async () => posted }; }
  sent.push([key, null]);
  // 답이 오면 화면을 다시 그리므로, 받기 횟수만 세는 시험에서는 답을 안 줌
  if (hold) return new Promise(() => {});
  const bad = down.has(key);
  return { ok: !bad, status: bad ? 500 : 200, headers: new Headers(), json: async () => (bad ? { error: 'x' } : answers[key] ?? {}) };
};
afterEach(() => { sent = []; down = new Set(); hold = false; });

const setUp = () => {
  answers = {
    settings: { seasonStart: '2026-12-01', seasonEnd: null, today: '2026-12-20', pacer: { name: '빠름' } },
    seasons: { endLimit: null, seasons: [] },
    prefs: { members: [{ id: 'b', name: '나', spectator: true }], poses: { actions: [], emotions: [], labels: {} } },
  };
  core.state.room = { code: 'abcdefghij', canEdit: true, linked: false, members: [], roster: [{ id: 'b', name: '나', game: 'steam' }], games: [] };
};
const press = (box: any, k: string, v: string, pressed = '') => box.on.click({ target: { closest: (sel: string) => (sel === `[data-${k}]` ? { dataset: { [k]: v }, getAttribute: () => pressed } : null) } });

it('방 편집 창: 메이플 친구가 없어도 구경만과 페이서 풀기. 누르면 서버로, 받기에 실패하면 알리고 다시', async () => {
  setUp();
  const { openEdit } = await js('editroom.js');
  down.add('prefs');
  made = [];
  openEdit();
  const box = made[0]!;
  await settle();
  assert.match(box.innerHTML, /받기 실패[\s\S]*data-do="again"/);
  assert.doesNotMatch(box.innerHTML, /data-watch/);
  down.clear();
  press(box, 'do', 'again');
  await settle();
  assert.match(box.innerHTML, /data-watch="b" aria-pressed="true"/);
  assert.match(box.innerHTML, /<h3>페이서<\/h3>/);
  assert.doesNotMatch(box.innerHTML, /받기 실패|메이플 시즌|undefined/);
  sent = [];
  press(box, 'watch', 'b', 'true');
  await settle();
  press(box, 'do', 'pacer');
  await settle();
  assert.deepEqual(sent.filter(([, body]) => body), [['prefs/member', { member: 'b', spectator: false }], ['settings/pacer', { nickname: null }]]);
});

it('방 편집 창: 되돌리면 설정을 다시 받음, 해제한 뒤 초점은 시즌 단추로, 지워진 지난 시즌은 알림', async () => {
  setUp();
  // 되돌린 뒤에는 방도 다시 받음. 여기서는 그 받기가 실패해도 (둘레 화면이 없음) 설정은 받아야 함
  down.add('');
  const any: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : any), set: () => true, apply: () => any });
  g.document.getElementById = () => any;
  const { openEdit } = await js('editroom.js');
  openEdit();
  await settle();
  const box: any = made.find((x) => x.on.click);
  const looked: string[] = [], find = box.querySelector;
  box.contains = () => true;
  box.querySelector = (sel: string) => { looked.push(sel); return find(sel); };
  g.document.activeElement = { dataset: { do: 'pacer' } };
  try {
    sent = [];
    press(box, 'do', 'pacer');
    await settle();
    assert.ok(looked.includes('[data-do="pacer"]'), '누른 것부터 찾음');
    sent = [];
    press(box, 'back', 'b');
    await settle();
    assert.ok(sent.some(([k, body]) => k === 'members/b/hidden' && body?.hidden === false));
    assert.ok(sent.some(([k, body]) => k === 'prefs' && !body), '되돌린 친구의 구경만을 다시 받음');
    posted = { changed: true, dropped: true };
    press(box, 'do', 'season');
    await settle();
    assert.match(box.innerHTML, /가장 오래된 지난 시즌은 지워짐/);
  } finally { g.document.getElementById = () => null; posted = { changed: true }; g.document.activeElement = null; box.contains = () => false; box.querySelector = find; }
});

it('다시 그린 뒤 초점: 누른 것, 없어졌으면 가까운 것, 아니면 닫기', async () => {
  const { focusOrder } = await js('editroom.js');
  assert.deepEqual(focusOrder({}), []);
  assert.deepEqual(focusOrder({ close: '' }), ['[data-close]', '[data-close]']);
  assert.deepEqual(focusOrder({ out: 'a' }), ['[data-out="a"]', '[data-back="a"]', '[data-close]']);
  assert.deepEqual(focusOrder({ do: 'pacer' }), ['[data-do="pacer"]', '[data-do=season]', '[data-do=ask]', '[data-close]']);
});

it('상세 그래프: 높은 값이 위, 빈 날에서 끊김, 이름은 글자로', async () => {
  await js('detail-sheet.js');
  const { drawLine } = await js('chart.js');
  const tip = { innerHTML: '' }, svg: any = { innerHTML: '', dataset: {}, classList: { toggle() {} }, setAttribute() {}, getBoundingClientRect: () => ({ width: 800, height: 300, left: 0 }), querySelector: () => tip };
  const draw = (vs: Array<number | null>) => { drawLine(svg, { name: '<b>가', color: '#fff', points: vs.map((v, i) => ({ d: `2026-12-1${i}`, v })), tick: String }); return svg.innerHTML as string; };
  const html = draw([1, 5, null, 3, 2]);
  const runs = [...html.matchAll(/<polyline[^>]*points="([^"]+)"/g)].map((m) => m[1]!.split(' ').map((p) => p.split(',').map(Number)));
  assert.deepEqual(runs.map((r) => r.length), [2, 2]);
  assert.ok(runs[0]![1]![1]! < runs[0]![0]![1]! && runs[0]![1]![0]! > runs[0]![0]![0]!, '오른 값은 오른쪽 위');
  assert.doesNotMatch(html, /<b>가|NaN|undefined/);
  assert.match(draw([null, null]), /기록 없음/);
});

it('서버 묶음은 고친 뒤와 새 기록 뒤에 다시 받고, 그대로면 안 받음', async () => {
  hold = true;
  for (const [file, name] of [['derived.js', 'derived'], ['account.js', 'account'], ['spotlight.js', 'spotlight']] as const) {
    setUp();
    const get = (await js(file))[name], count = () => sent.filter(([k]) => k === name).length;
    sent = [];
    core.state.room.rev = 1;
    get(); get();
    assert.equal(count(), 1, name);
    core.state.edits = (core.state.edits ?? 0) + 1;
    get();
    assert.equal(count(), 2, `${name} 고친 뒤`);
    core.state.room.rev = 2;
    get();
    assert.equal(count(), 3, `${name} 새 기록`);
  }
});
