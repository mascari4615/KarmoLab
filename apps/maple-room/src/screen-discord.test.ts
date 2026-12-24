/** 디스코드 게임 기록의 글 (public/js/discord-view.js) */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error 화면 모듈은 형 없음
import { discordCard, discordHtml } from '../public/js/discord-view.js';

const sum = { min: 200, days: 2, games: 7, hour: 22, top: [{ g: '<b>X</b>', min: 150 }, { g: 'Y', min: 50 }] };
const SINCE = Date.parse('2026-12-24T16:00:00Z');

describe('디스코드 게임 기록 화면', () => {
  it('꺼져 있으면 끔이 골라져 있고 기록 칸이 없음', () => {
    const html = discordHtml({ mode: 'off' });
    assert.match(html, /value="off" checked/);
    assert.doesNotMatch(html, /d-state|d-sum/);
  });
  it('상태마다 다른 안내, 기록이 있으면 안내와 같이', () => {
    assert.match(discordHtml({ mode: 'me', state: 'away', since: SINCE, all: null, week: null }), /서버에 들어와/);
    assert.match(discordHtml({ mode: 'me', state: 'ok', since: SINCE, all: null, week: null }), /활동 상태 공유/);
    const html = discordHtml({ mode: 'friends', state: 'down', since: SINCE, all: sum, week: sum });
    assert.match(html, /받지 못함/);
    assert.match(html, /12\/25부터 모두 3\.3시간/);
    assert.match(html, /22시에 가장 많이/);
    assert.match(html, /그 밖에 5개/);
    assert.match(html, /&lt;b&gt;X/);
  });
  it('공개한 사람이 없거나 방에서 사라지면 카드 없음', () => {
    assert.equal(discordCard(undefined, () => null), '');
    assert.equal(discordCard([{ id: 'x', ...sum }], () => null), '');
    assert.match(discordCard([{ id: 'x', ...sum }], () => ({ name: '갓', face: '' })), /디스코드에서 한 게임/);
  });
});
