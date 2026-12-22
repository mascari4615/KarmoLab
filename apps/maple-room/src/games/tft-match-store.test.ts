import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMatchStore } from './tft-match-store.ts';

describe('판 상세 저장', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tft-matches-'));
  const match = { info: { game_datetime: 1, queue_id: 1160, participants: [] } };

  it('남긴 것을 새 저장소에서 다시 읽음', () => {
    createMatchStore(dir).write('KR_1', match);
    assert.deepEqual(createMatchStore(dir).read('KR_1'), match);
    assert.equal(createMatchStore(dir).read('KR_2'), undefined);
  });

  it('판 번호 모양이 아닌 이름과 깨진 파일은 무시', () => {
    const store = createMatchStore(dir);
    store.write('../x', match);
    assert.equal(store.read('../x'), undefined);
    fs.writeFileSync(path.join(dir, 'KR_3.json'), '{');
    assert.equal(store.read('KR_3'), undefined);
  });
});
