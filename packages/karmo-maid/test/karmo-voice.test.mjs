import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { VoiceStore, choseong, matchSounds, parseResults, defaultEmoji } from '../dist/index.js';

const fresh = () => mkdtempSync(join(tmpdir(), 'karmo-voice-'));

/** 옛 Python 판 폴더 흉내 */
function legacy() {
  const dir = fresh();
  mkdirSync(join(dir, 'sounds'));
  for (const f of ['쿵.mp3', '랄로 이거지.mp3', '박수.mp3']) writeFileSync(join(dir, 'sounds', f), 'x');
  writeFileSync(join(dir, 'soundboard.json'), JSON.stringify([
    { file: '쿵.mp3', name: '쿵', vol: 100, slot: 1, group: '밈', emoji: '💥', fav: true, wheel: 0 },
    { file: '랄로 이거지.mp3', name: '랄로 이거지', vol: 80, slot: 0, group: '랄로', emoji: '', fav: false, wheel: 3 },
    { file: '박수.mp3', name: '박수', vol: 100, slot: 0, group: '밈', emoji: '👏', fav: false, wheel: 0 },
  ]));
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ voice: '인준 (남)', rate: 10, sb_vol: 30, x: -654, y: 261 }));
  writeFileSync(join(dir, 'phrases.txt'), '잠깐만\nㅋㅋ\n');
  return dir;
}

test('처음 열 때 옛 Python 판 목록, 소리, 설정, 자주 쓰는 말을 복사한다', () => {
  const home = fresh();
  const old = legacy();
  const s = new VoiceStore(home, old);
  assert.equal(s.items.length, 3);
  assert.ok(existsSync(join(home, 'sounds', '쿵.mp3')));
  assert.ok(existsSync(join(old, 'sounds', '쿵.mp3')), '원본은 그대로');
  assert.equal(s.config.voice, 'ko-KR-InJoonNeural', '옛 목소리 이름을 edge 이름으로');
  assert.equal(s.config.sb_vol, 30);
  assert.equal(s.config.x, null, '옛 Tk 창 자리는 버림');
  assert.deepEqual(s.phrases, ['잠깐만', 'ㅋㅋ']);
  assert.equal(s.find('랄로 이거지.mp3').emoji, '🧔', '빈 이모지는 이름으로 채움');
});

test('두 번째부터는 옛 폴더를 다시 읽지 않는다', () => {
  const home = fresh();
  const old = legacy();
  new VoiceStore(home, old).remove('박수.mp3');
  assert.equal(new VoiceStore(home, old).items.length, 2);
});

test('단축키와 휠 칸은 한 소리만 가진다', () => {
  const s = new VoiceStore(fresh(), legacy());
  s.update('박수.mp3', { slot: 1, wheel: 3 });
  assert.equal(s.find('쿵.mp3').slot, 0);
  assert.equal(s.find('랄로 이거지.mp3').wheel, 0);
  assert.equal(s.find('박수.mp3').slot, 1);
  const again = JSON.parse(readFileSync(join(s.home, 'soundboard.json'), 'utf8'));
  assert.equal(again.find((i) => i.file === '박수.mp3').wheel, 3, '바로 저장');
});

test('휠은 지정 칸 자리를 지키고 빈칸을 즐겨찾기부터 채운다', () => {
  const s = new VoiceStore(fresh(), legacy());
  const wheel = s.wheelItems();
  assert.equal(wheel.length, 3);
  assert.equal(wheel[0].name, '쿵', '즐겨찾기가 빈 첫 칸');
  assert.equal(wheel[2].name, '랄로 이거지', '3번 칸 지정');
});

test('폴더에 직접 넣은 파일도 목록에 붙는다', () => {
  const home = fresh();
  const s = new VoiceStore(home, null);
  writeFileSync(join(s.soundsDir, '07 에어혼.wav'), 'x');
  writeFileSync(join(s.soundsDir, 'memo.txt'), 'x');
  s.load();
  assert.deepEqual(s.items.map((i) => i.name), ['에어혼']);
});

test('addBytes 는 같은 이름이면 번호를 붙인다', () => {
  const s = new VoiceStore(fresh(), null);
  s.addBytes('쿵/쾅', Buffer.from('a'), '밈');
  s.addBytes('쿵/쾅', Buffer.from('b'), '밈');
  assert.deepEqual(s.items.map((i) => i.file), ['쿵_쾅.mp3', '쿵_쾅 2.mp3']);
});

test('초성과 이름으로 찾는다. 이름에서 맞은 것이 먼저', () => {
  assert.equal(choseong('랄로 이거지'), 'ㄹㄹ ㅇㄱㅈ');
  const items = [{ name: '랄로 이게죽냐' }, { name: '랄로 이거지' }, { name: 'FBI Open Up' }];
  // 이게죽냐 (ㅇㄱㅈㄴ) 도 초성이 겹쳐 같이 나옴. Python 판과 같음
  assert.deepEqual(matchSounds(items, 'ㅇㄱㅈ').map((i) => i.name).sort(), ['랄로 이거지', '랄로 이게죽냐']);
  assert.deepEqual(matchSounds(items, '이거지').map((i) => i.name), ['랄로 이거지']);
  assert.deepEqual(matchSounds(items, 'fbi').map((i) => i.name), ['FBI Open Up']);
  assert.equal(matchSounds(items, '').length, 3);
});

test('기본 이모지는 이름과 분류로 고른다', () => {
  assert.equal(defaultEmoji({ name: '에어혼', group: '밈' }), '📯');
  assert.equal(defaultEmoji({ name: '아무거나', group: '랄로' }), '🧔');
  assert.equal(defaultEmoji({ name: '아무거나', group: '밈' }), '🔊');
});

test('Myinstants 결과 페이지에서 제목과 주소를 뽑는다', () => {
  const page = `<button class="small-button" onclick="play('/media/sounds/vine-boom.mp3', 'loader-1', 'vine-boom-1')" title="Play Vine Boom &amp; Co sound" type="button"></button>
  <button onclick="play('/media/sounds/vine-boom.mp3', 'x')" title="Play Vine Boom &amp; Co sound"></button>
  <button onclick="play('/media/sounds/bruh.mp3', 'x')" title="Play Bruh sound"></button>`;
  assert.deepEqual(parseResults(page), [
    { title: 'Vine Boom & Co', url: 'https://www.myinstants.com/media/sounds/vine-boom.mp3' },
    { title: 'Bruh', url: 'https://www.myinstants.com/media/sounds/bruh.mp3' },
  ]);
});

test('화면이 파일 경로를 바꾸거나 폴더 밖 이름을 넣을 수 없다', () => {
  const home = fresh();
  writeFileSync(join(home, 'outside.txt'), 'keep');
  const s = new VoiceStore(home, legacy());
  s.update('쿵.mp3', { file: '..\\outside.txt', name: '새 이름' });
  assert.equal(s.find('쿵.mp3').name, '새 이름');
  s.remove('쿵.mp3');
  assert.ok(existsSync(join(home, 'outside.txt')));
  writeFileSync(join(home, 'soundboard.json'), JSON.stringify([{ file: '..\\outside.txt', name: 'x' }]));
  s.load();
  assert.ok(!s.items.some((i) => i.file.includes('outside')));
});
