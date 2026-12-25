import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Book, fileName, readPage, readSlip, writePage } from '../dist/index.js';

const temp = () => mkdtempSync(join(tmpdir(), 'magic-book-'));
const page = (o = {}) => ({ name: '눈이 쌓이는 마법', wish: '눈 내리는 마법', chant: '…차갑게.', after: '치우는 건 네가 해.', code: 'spell({ draw() {} });', from: 'her', took: 8.4, ...o });
const webp = Buffer.from('RIFF0000WEBPVP8 ');
/** 같은 밀리초에 바뀌면 못 알아챌 수 있어 시험에서만 폴더 시각을 밀어 줌 */
const touch = (folder, n) => utimesSync(folder, new Date(), new Date(Date.now() + n * 1000));

test('적은 그대로 읽힌다. 머리말 안에 주석 끝표가 와도 코드가 안 샌다', () => {
  const text = writePage({ ...page({ wish: '별이 */ 떨어지는 마법\n두 줄' }), at: 0 });
  const back = readPage('눈이 쌓이는 마법', text, 5);
  assert.equal(back.code, 'spell({ draw() {} });');
  assert.equal(back.wish, '별이 * / 떨어지는 마법 두 줄');
  assert.equal(back.at, 0);
  assert.equal(back.from, 'her');
  assert.equal(back.took, 8);
});

test('책에 적으면 이름 붙은 파일 하나와 그림이 생긴다', () => {
  const folder = temp();
  const book = new Book({ folder });
  const made = book.add(page(), webp, 1000);
  assert.deepEqual(readdirSync(folder).sort(), ['눈이 쌓이는 마법.js', '눈이 쌓이는 마법.webp']);
  assert.match(readFileSync(join(folder, '눈이 쌓이는 마법.js'), 'utf8'), /^\/\*\n이름: 눈이 쌓이는 마법\n소원: 눈 내리는 마법\n/);
  assert.deepEqual(book.picture(made.id), webp);
  // 껐다 켜도 그대로
  const again = new Book({ folder }).get('눈이 쌓이는 마법');
  assert.equal(again.chant, '…차갑게.');
  assert.equal(again.hasPicture, true);
});

test('같은 이름이면 번호를 붙이고 앞의 것을 안 덮는다', () => {
  const folder = temp();
  const book = new Book({ folder });
  book.add(page(), null, 1);
  assert.equal(book.add(page({ code: 'spell({ seconds: 3, draw() {} });' }), null, 2).id, '눈이 쌓이는 마법 2');
  assert.equal(book.get('눈이 쌓이는 마법').code, 'spell({ draw() {} });');
});

test('소원과 이름으로 찾고, 대충 불러도 찾는다', () => {
  const book = new Book({ folder: temp() });
  book.add(page(), null, 1);
  book.add(page({ name: '달팽이가 경주하는 마법', wish: '창문에 달팽이' }), null, 2);
  assert.equal(book.find('눈이 내리는 마법!').name, '눈이 쌓이는 마법');
  assert.equal(book.find('달팽이가 경주하는 마법').name, '달팽이가 경주하는 마법');
  assert.equal(book.like('달팽이').name, '달팽이가 경주하는 마법');
  assert.equal(book.find('비 내리는 마법'), null);
  assert.equal(book.like('코끼리'), null);
  assert.equal(book.find(''), null);
});

test('사람이 파일을 넣거나 지우면 책에 비친다', () => {
  const folder = temp();
  const book = new Book({ folder });
  book.add(page(), null, 1);
  writeFileSync(join(folder, '받은 것.js'), 'spell({ draw(t) { glow(9, 9, 9); } });');
  touch(folder, 1);
  assert.equal(book.list().length, 2);
  assert.equal(book.get('받은 것').name, '받은 것');
  assert.equal(book.get('받은 것').code, 'spell({ draw(t) { glow(9, 9, 9); } });');
  unlinkSync(join(folder, '받은 것.js'));
  touch(folder, 2);
  assert.equal(book.get('받은 것'), null);
});

test('빼면 옆 폴더로 가고, 고치면 옛 판이 남는다', () => {
  const folder = temp();
  const book = new Book({ folder });
  const made = book.add(page(), webp, 1);
  book.replace(made.id, page({ code: 'spell({ seconds: 9, draw() {} });' }), webp);
  assert.equal(book.get(made.id).code, 'spell({ seconds: 9, draw() {} });');
  assert.equal(readdirSync(join(folder, '옛 판')).length, 2);
  book.forget(made.id);
  assert.equal(book.get(made.id), null);
  assert.equal(readdirSync(join(folder, '버린 마법')).filter((f) => f.endsWith('.js')).length, 1);
  assert.equal(existsSync(join(folder, `${made.id}.js`)), false);
});

test('건 횟수와 한 번만 할 일은 껐다 켜도 남는다', () => {
  const folder = temp();
  const book = new Book({ folder });
  const made = book.add(page(), null, 1);
  book.counted(made.id, 500);
  book.counted(made.id, 900);
  assert.equal(book.once('소개'), true);
  assert.equal(book.once('소개'), false);
  const again = new Book({ folder });
  assert.equal(again.get(made.id).casts, 2);
  assert.equal(again.get(made.id).castAt, 900);
  assert.equal(again.once('소개'), false);
});

test('처음부터 든 것은 한 번만 넣고, 지운 것을 다시 안 넣고, 스스로 지은 수에 안 센다', () => {
  const [folder, first] = [temp(), temp()];
  mkdirSync(first, { recursive: true });
  writeFileSync(join(first, '종이비행기 마법.js'), writePage({ ...page({ name: '종이비행기 마법', from: 'first' }), at: 0 }));
  writeFileSync(join(first, '종이비행기 마법.webp'), webp);
  const book = new Book({ folder, first });
  assert.equal(book.list().length, 1);
  assert.equal(book.get('종이비행기 마법').hasPicture, true);
  assert.equal(book.made, 0);
  book.forget('종이비행기 마법');
  assert.equal(new Book({ folder, first }).list().length, 0);
  book.add(page(), null, 1);
  assert.equal(book.made, 1);
});

test('윈도우가 못 쓰는 글자와 길 글자는 파일 이름에 안 남는다', () => {
  assert.equal(fileName('별/똥\\별: "쿵" <마법>?*|'), '별 똥 별 쿵 마법');
  assert.equal(fileName('../../밖으로'), '.. .. 밖으로');
  assert.equal(fileName('...'), '이름 없는 마법');
  assert.equal(fileName('NUL'), 'NUL 마법', '윈도우가 장치 이름으로 쓰는 것');
  const folder = temp();
  const book = new Book({ folder });
  book.add(page({ name: '../../밖으로' }), null, 1);
  assert.deepEqual(readdirSync(folder), ['.. .. 밖으로.js']);
  assert.equal(book.get('../../../etc/passwd'), null, '주소로 온 이름은 목록에서만 찾는다');
});

test('처음부터 들어 있는 마법은 다 읽히고, 그림이 있고, 지어낸 수에는 안 든다', () => {
  const first = join(import.meta.dirname, '..', 'assets', 'spells');
  const folder = mkdtempSync(join(tmpdir(), 'karmo-maid-first-'));
  const book = new Book({ folder, first });
  const pages = book.list();
  assert.ok(pages.length >= 3);
  for (const page of pages) {
    assert.equal(page.from, 'first', page.id);
    assert.equal(page.id, page.name);
    assert.ok(page.wish !== '' && page.chant !== '' && page.after !== '' && page.hasPicture, page.id);
    assert.equal(readSlip(page), null, page.id);
  }
  assert.equal(book.made, 0);
  assert.notEqual(book.find('창 위에 눈이 쌓이는 마법'), null, '소개 카드가 거는 장');
  rmSync(folder, { recursive: true, force: true });
});

test('열어서 그 자리에서 고쳐 저장한 것이 바로 비친다. 폴더의 시각은 안 바뀐다', () => {
  const folder = temp();
  const book = new Book({ folder });
  const made = book.add(page(), null, 1);
  const path = join(folder, `${made.id}.js`);
  const mine = readFileSync(path, 'utf8').replace(made.code, 'spell({ seconds: 77, draw() {} });');
  writeFileSync(path, mine);
  assert.match(book.get(made.id).code, /77/);
});

test('새 판을 못 적으면 원래 것이 책에 남는다', () => {
  const folder = temp();
  const book = new Book({ folder });
  const made = book.add(page(), null, 1);
  // 적을 자리에 폴더가 있어서 쓰기가 실패하는 경우
  mkdirSync(join(folder, `${made.id}.js.tmp`));
  assert.throws(() => book.replace(made.id, { ...page(), code: '새것' }, null));
  assert.equal(new Book({ folder }).get(made.id)?.code, made.code);
});

test('대소문자만 다른 이름은 딴 파일로. 윈도우에서는 같은 파일이라 덮어쓴다', () => {
  const book = new Book({ folder: temp() });
  assert.equal(book.add(page({ name: 'RGB 파티' }), null, 1).id, 'RGB 파티');
  assert.equal(book.add(page({ name: 'rgb 파티' }), null, 2).id, 'rgb 파티 2');
});

test('한 일인지 안 적고 물어볼 수 있다', () => {
  const book = new Book({ folder: temp() });
  assert.equal(book.did('소개'), false);
  book.once('소개');
  assert.equal(book.did('소개'), true);
  assert.equal(book.did('혼자 짓기', '2026-12-24'), false);
  book.onceOn('2026-12-24', '혼자 짓기');
  assert.equal(book.did('혼자 짓기', '2026-12-24'), true);
  assert.equal(book.did('혼자 짓기', '2026-12-25'), false);
});
