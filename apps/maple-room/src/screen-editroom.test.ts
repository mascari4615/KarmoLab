/** 방 편집 창 맨 위 한 줄 (public/js/editroom.js standing): 내 방인지, 로그인 단추가 필요한지 */
import { it } from 'node:test';
import assert from 'node:assert/strict';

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
