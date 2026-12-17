/**
 * 상태 표정과 동작 시험 (public/js/face.js 를 그대로 불러옴).
 * - 표정 우선순위: 1등 > 레벨업 > 역주행 > 99% 지옥 > 파괴 추정 > 기본
 * - 동작: 1등 A05, 3일 잠수 A04, 성장 A02, 그대로 A07
 * - 그림 주소에 붙는 것은 동작과 표정 코드뿐 (대리 경로가 아닌 그림은 안 씀)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Face = { mood: string; emotion: string; label: string; act: string; action: string };
type State = { isTop?: boolean; lvUp?: boolean; reverse?: boolean; rate?: number; destroyed?: boolean; grew?: boolean; idleDays?: number };
type Pt = { d: string; lv: number; rate: number };
type FaceMod = {
  faceOf: (s: State) => Face;
  roomFaces: (members: Array<{ id: string; name: string; cls: string; series: Pt[]; equipment?: unknown }>) => Record<string, Face>;
};

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js', 'face.js');
const face = (await import(pathToFileURL(file).href)) as FaceMod;
const base: State = { isTop: false, lvUp: false, reverse: false, rate: 50, destroyed: false, grew: false, idleDays: 0 };

describe('상태 표정', () => {
  it('우선순위 차례로', () => {
    const all: State = { ...base, isTop: true, lvUp: true, reverse: true, rate: 99.5, destroyed: true, grew: true };
    assert.equal(face.faceOf(all).emotion, 'E13');
    assert.equal(face.faceOf({ ...all, isTop: false }).emotion, 'E09');
    assert.equal(face.faceOf({ ...all, isTop: false, lvUp: false }).emotion, 'E03');
    assert.equal(face.faceOf({ ...all, isTop: false, lvUp: false, reverse: false }).emotion, 'E20');
    assert.equal(face.faceOf({ ...all, isTop: false, lvUp: false, reverse: false, rate: 98.9 }).emotion, 'E12');
    assert.equal(face.faceOf(base).emotion, '');
    assert.equal(face.faceOf(base).mood, 'base');
  });

  it('동작: 1등, 잠수 3일, 성장, 그대로', () => {
    assert.equal(face.faceOf({ ...base, isTop: true, grew: true }).action, 'A05');
    assert.equal(face.faceOf({ ...base, idleDays: 3 }).action, 'A04');
    assert.equal(face.faceOf({ ...base, idleDays: 2 }).action, 'A07');
    assert.equal(face.faceOf({ ...base, grew: true }).action, 'A02');
  });

  it('방 기록에서: 마지막 날 최고 증가가 1등, 레벨업, 99% 지옥, 사흘 잠수', () => {
    const mem = (id: string, rows: Array<[number, number]>, extra = {}) => ({ id, name: id, cls: '비숍', series: rows.map(([lv, rate], i) => ({ d: `2026-12-1${i}`, lv, rate })), ...extra });
    const faces = face.roomFaces([
      mem('top', [[260, 10], [260, 20], [260, 50]]),
      mem('lvup', [[259, 90], [259, 95], [260, 1]]),
      mem('hell', [[270, 99.1], [270, 99.2], [270, 99.3]]),
      mem('rest', [[250, 5], [250, 5], [250, 5]]),
      mem('boom', [[255, 1], [255, 2], [255, 3]], { equipment: { news: [{ d: '2026-12-12', kind: 'destroy_suspect' }] } }),
    ]);
    assert.equal(faces.top.mood, 'top');
    assert.equal(faces.lvup.mood, 'levelUp');
    assert.equal(faces.hell.mood, 'hell99');
    assert.equal(faces.rest.act, 'idle'); // 이틀 그대로
    const later = face.roomFaces([mem('away', [[250, 5], [250, 5], [250, 5], [250, 5]])]);
    assert.equal(later.away.act, 'away'); // 사흘 그대로
    assert.equal(later.away.action, 'A04');
    assert.equal(faces.boom.mood, 'destroy');
  });
});
