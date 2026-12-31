// 호스트별 경로 변환 표. 여기서 깨지면 뿌리가 엉뚱한 장을 냄
import test from 'node:test';
import assert from 'node:assert/strict';
import { originPath, kindOf, isMovedPath, emptyLab, arcadeMoved } from '../src/route.mjs';

test('lab 은 뿌리 그대로', () => {
  assert.equal(originPath('lab.mascari4615.com', '/'), '/');
  assert.equal(originPath('lab.mascari4615.com', '/t/arcade/'), '/t/arcade/');
});
test('dash 는 뿌리를 전용 front 로, 나머지는 그대로', () => {
  assert.equal(originPath('dash.mascari4615.com', '/'), '/');
  assert.equal(originPath('dash.mascari4615.com', '/index.html'), '/');
  assert.equal(originPath('dash.mascari4615.com', '/apps/karmolab/js/toolbox.js'), '/apps/karmolab/js/toolbox.js');
});
test('blog 는 뿌리를 글 목록으로', () => {
  assert.equal(originPath('blog.mascari4615.com', '/'), '/');
  assert.equal(originPath('blog.mascari4615.com', '/posts/x/'), '/posts/x/');
});
test('모르는 호스트는 lab 취급', () => {
  assert.equal(kindOf('site-router.workers.dev'), 'lab');
  assert.equal(kindOf(''), 'lab');
});
test('apex 와 www 는 안내 한 장 (원본에 안 간다)', () => {
  assert.equal(kindOf('mascari4615.com'), 'home');
  assert.equal(kindOf('www.mascari4615.com'), 'home');
  assert.equal(originPath('mascari4615.com', '/'), null);
});

test('호스트마다 제 배포에서 가져온다', async () => {
  const { originFor } = await import('../src/route.mjs');
  assert.equal(originFor('lab.mascari4615.com', 'x'), 'https://karmolab-lab.pages.dev');
  assert.equal(originFor('blog.mascari4615.com', 'x'), 'https://karmolab-blog.pages.dev');
  assert.equal(originFor('dash.mascari4615.com', 'x'), 'https://karmolab-dash.pages.dev');
  assert.equal(originFor('mascari4615.com', 'x'), 'x');
});

test('저장분을 건네는 장은 옛 주소 둘에서만', () => {
  for (const h of ['lab', 'edit']) assert.ok(isMovedPath(`${h}.mascari4615.com`, '/moved/') && isMovedPath(`${h}.mascari4615.com`, '/moved/send.js'), h);
  for (const h of ['toys', 'dash', 'blog']) assert.ok(!isMovedPath(`${h}.mascari4615.com`, '/moved/'), h);
  assert.ok(!isMovedPath('lab.mascari4615.com', '/moved/x'));
});
test('오락실의 옛 장과 공유 카드는 제 주소로', () => {
  const at = (p) => arcadeMoved(new URL('https://toys.mascari4615.com' + p))?.replace('https://arcade.mascari4615.com', '');
  assert.equal(at('/t/arcade'), '/');
  assert.equal(at('/t/arcade.md'), '/');
  assert.equal(at('/t/arcade/?g=x1'), '/?g=x1');
  assert.equal(at('/en/t/arcade/'), '/en/');
  assert.equal(at('/apps/karmolab/img/og/arcade.jpg'), '/card.jpg');
  assert.equal(at('/apps/karmolab/img/og/arcade-gomoku.jpg'), '/apps/karmolab/img/og/arcade-gomoku.jpg');
  for (const p of ['/t/duel/?r=AB3DE', '/t/calc/', '/', '/apps/karmolab/img/og/calc.jpg']) assert.equal(at(p), undefined, p);
});
test('빈 KarmoLab: 제 것은 뿌리와 서비스 워커, 나머지는 새 자리로', () => {
  const at = (p) => emptyLab(new URL('https://lab.mascari4615.com' + p));
  assert.deepEqual(at('/'), { file: '/at/lab/' });
  assert.deepEqual(at('/sw.js'), { file: '/at/lab/sw.js' });
  assert.deepEqual(at('/t/calc/?a=1'), { to: 'https://toys.mascari4615.com/t/calc/?a=1' });
  assert.deepEqual(at('/en/t/imgresize/'), { to: 'https://toys.mascari4615.com/en/t/imgresize/' });
  assert.deepEqual(at('/meok/'), { to: 'https://toys.mascari4615.com/t/meok/' });
  assert.deepEqual(at('/t/arcade/'), { to: 'https://arcade.mascari4615.com/' });
  assert.deepEqual(at('/t/arcade/gomoku/?r=AB3DE'), { to: 'https://arcade.mascari4615.com/gomoku/?r=AB3DE' });
  assert.deepEqual(at('/extension/'), { to: 'https://help.mascari4615.com/services/extension/' });
});
test('help 는 고객센터 배포에서, 뿌리 그대로', async () => {
  const { originFor } = await import('../src/route.mjs');
  assert.equal(kindOf('help.mascari4615.com'), 'help');
  assert.equal(originPath('help.mascari4615.com', '/'), '/');
  assert.equal(originPath('help.mascari4615.com', '/privacy/'), '/privacy/');
  assert.equal(originFor('help.mascari4615.com', 'x'), 'https://karmo-help.pages.dev');
});
test('portfolio 는 포트폴리오 배포에서, 뿌리 그대로', async () => {
  const { originFor } = await import('../src/route.mjs');
  assert.equal(kindOf('about.mascari4615.com'), 'about');
  assert.equal(originPath('about.mascari4615.com', '/'), '/');
  assert.equal(originFor('about.mascari4615.com', 'x'), 'https://karmo-portfolio.pages.dev');
});
