/** 방 편집 창 맨 위 한 줄 (public/js/editroom.js standing): 내 방인지, 로그인 단추가 필요한지 */
import { it } from 'node:test';
import assert from 'node:assert/strict';

it('친구 줄: 로그인하면 이게 나, 편집하면 빼기. 본인 확인한 계정은 못 끔', async () => {
  const { listHtml } = await import(new URL('../public/js/editroom.js', import.meta.url).href);
  const roster = [{ id: 'a', name: '가', game: 'maple', mine: true }, { id: 'b', name: '나', game: 'steam' }, { id: 'c', name: '다', game: 'tft', mine: true, sure: true }];
  const count = (html: string, what: RegExp) => (html.match(what) ?? []).length;
  const friend = listHtml({ roster, canEdit: false, linked: false }), owner = listHtml({ roster, canEdit: true, linked: true }), key = listHtml({ roster, canEdit: true });
  assert.deepEqual([friend, owner, key].map((h) => [count(h, /data-mine/g), count(h, /data-out/g)]), [[3, 0], [3, 3], [0, 3]]);
  assert.deepEqual([count(friend, /aria-pressed="true"/g), count(friend, / disabled/g)], [2, 1]);
});

it('구경만은 어느 게임 친구든, 편집 권한이 있고 설정을 받은 뒤에만', async () => {
  const { listHtml } = await import(new URL('../public/js/editroom.js', import.meta.url).href);
  const roster = [{ id: 'a', name: '가', game: 'maple' }, { id: 'b', name: '나', game: 'steam' }], watch = new Set(['b']);
  const on = (html: string) => [...html.matchAll(/data-watch="(\w)" aria-pressed="(\w+)"/g)].map((m) => m[1] + m[2]);
  assert.deepEqual(on(listHtml({ roster, canEdit: true }, watch)), ['afalse', 'btrue']);
  assert.deepEqual([on(listHtml({ roster, canEdit: true }, null)), on(listHtml({ roster, canEdit: false }, watch))], [[], []]);
});

it('갱신이 멈춘 친구는 까닭과 할 일이 이름 아래에. 이름은 늘 글자로', async () => {
  const { listHtml } = await import(new URL('../public/js/editroom.js', import.meta.url).href);
  const html = listHtml({ roster: [{ id: 'a', name: '<b>가', game: 'tft', warning: 'identity' }, { id: 'b', name: '나', game: 'maple' }], canEdit: true });
  assert.match(html, /&lt;b&gt;가<small class="e-warn">Riot ID 확인 필요 \(이름이 바뀌었거나[^<]*지금 이름으로 다시 넣으면 이어짐\)<\/small>/);
  assert.equal(html.match(/e-warn/g)?.length, 1);
});

it('권한 한 줄: 로그아웃, 연결 전, 연결됨, 자리 없음, 켜 둔 사이 풀린 로그인', async () => {
  const { standing } = await import(new URL('../public/js/editroom.js', import.meta.url).href);
  const say = (room: object, name = '', key = false) => { const s = standing(room, name, key); return [s.ok, s.login, s.text.split('.')[0]]; };
  assert.deepEqual(say({ canEdit: false }), [false, true, '보기만 가능']);
  assert.deepEqual(say({ canEdit: false }, '욘'), [false, true, '보기만 가능'], '이름은 남았지만 로그인은 풀림');
  assert.deepEqual(say({ canEdit: true }, '', true), [true, true, '편집 링크로 여는 중']);
  assert.deepEqual(say({ canEdit: false, linked: false }, '욘'), [false, false, '욘 로그인에 연결 안 된 방']);
  assert.deepEqual(say({ canEdit: true, linked: true }, '욘'), [true, false, '내 방']);
  assert.match(standing({ canEdit: true, linked: false }, '욘', true).text, /가득 차/);
});
