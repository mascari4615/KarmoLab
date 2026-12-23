import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { dueKeyNotice, keyNoticeEmbed, readKeySetAt } from './key-expiry';

const H = 3_600_000;
const SET = Date.parse('2026-12-23T23:13:25Z');
const none = { setAt: 0, sent: null };

describe('개발 키 만료 예고', () => {
  it('만료 2시간 전에 한 번, 만료 때 한 번', () => {
    expect(dueKeyNotice(SET, SET + 21 * H, 2 * H, none)).toBeNull();
    expect(dueKeyNotice(SET, SET + 22 * H, 2 * H, none)).toBe('soon');
    expect(dueKeyNotice(SET, SET + 23 * H, 2 * H, { setAt: SET, sent: 'soon' })).toBeNull();
    expect(dueKeyNotice(SET, SET + 24 * H, 2 * H, { setAt: SET, sent: 'soon' })).toBe('expired');
    expect(dueKeyNotice(SET, SET + 25 * H, 2 * H, { setAt: SET, sent: 'expired' })).toBeNull();
  });

  it('다시 등록하면 처음부터, 오래 지난 만료는 안 보냄', () => {
    expect(dueKeyNotice(SET, SET + 22 * H, 2 * H, { setAt: SET - 24 * H, sent: 'expired' })).toBe('soon');
    expect(dueKeyNotice(SET, SET + 31 * H, 2 * H, none)).toBeNull();
  });

  it('안내 글: 시각과 할 일. 260자에서 잘리지 않음', () => {
    for (const notice of ['soon', 'expired'] as const) expect(keyNoticeEmbed(notice, SET).description).toMatch(/RIOT_API_KEY 에 등록$/);
    expect(keyNoticeEmbed('soon', SET).description).toContain(`<t:${(SET + 24 * H) / 1000}:t>`);
  });

  it('등록 시각 읽기: 없거나 깨진 기록은 null', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'key-expiry-')), 's.json');
    expect(readKeySetAt(file)).toBeNull();
    fs.writeFileSync(file, '{"NEXON_API_KEY":"2026-12-20T22:14:58.470Z"}');
    expect(readKeySetAt(file)).toBeNull();
    fs.writeFileSync(file, '{"RIOT_API_KEY":"2026-12-23T23:13:25.000Z"}');
    expect(readKeySetAt(file)).toBe(SET);
  });
});
