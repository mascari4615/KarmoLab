/**
 * 서버 형식 함수 (derive/common.ts) 와 화면 형식 함수 (public/js/format.js) 가 같은 값을 같은 글자로 쓰는지 (점검 7차 중5, 하1).
 * 같은 표 + 고정 씨앗 난수로 둘을 맞댐
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { formatExp, formatPower } from './derive/common.ts';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js', 'format.js');
const f = (await import(pathToFileURL(file).href)) as { eok: (v: unknown) => string; big: (n: unknown) => string };

/** 고정 씨앗 난수 (mulberry32). 실행마다 같은 값 */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('경험치 표기 하나 (하1)', () => {
  it('표: 서버 formatExp 와 화면 eok (억 단위 수) 가 같음', () => {
    const table: Array<[bigint, string]> = [
      [7_094_999_999_999n, '7.09조'],
      [7_095_100_000_000n, '7.1조'],
      [45_559_000_000_000n, '45.6조'],
      [999_960_000_000n, '1조'],
      [999_940_000_000n, '9,999억'],
      [99_996_000n, '1억'],
      [2_049n, '2,049'],
      [9_999n, '9,999'],
      [10_000n, '1만'],
      [123_456_789_000n, '1,235억'],
    ];
    for (const [v, want] of table) {
      assert.equal(formatExp(v), want, `서버 ${v}`);
      assert.equal(f.eok(Number(v) / 1e8), want, `화면 ${v}`);
    }
  });

  it('무작위 2만 개 (1천 ~ 1천조) 도 서버와 화면이 같음', () => {
    const rnd = seeded(4615);
    const diff: string[] = [];
    for (let i = 0; i < 20000; i++) {
      const v = BigInt(Math.floor(10 ** (3 + rnd() * 12)));
      if (formatExp(v) !== f.eok(Number(v) / 1e8)) diff.push(`${v} ${formatExp(v)} ${f.eok(Number(v) / 1e8)}`);
    }
    assert.deepEqual(diff.slice(0, 5), []);
  });
});

describe('전투력 표기 하나 (중5)', () => {
  it('표: 서버 formatPower 와 화면 big 이 같음', () => {
    const table: Array<[number, string]> = [
      [102345678, '1.02억'],
      [99999999, '1억'],
      [99995000, '1억'],
      [99994999, '9,999만'],
      [150000000, '1.5억'],
      [100000000, '1억'],
      [45051234, '4,505만'],
      [8228, '8,228'],
      [0, '0'],
      [-99999999, '-1억'],
    ];
    for (const [n, want] of table) {
      assert.equal(formatPower(n), want, `서버 ${n}`);
      assert.equal(f.big(n), want, `화면 ${n}`);
    }
  });

  it('무작위 정수 2만 개도 서버와 화면이 같음', () => {
    const rnd = seeded(7);
    for (let i = 0; i < 20000; i++) {
      const n = Math.floor(10 ** (2 + rnd() * 10));
      assert.equal(formatPower(n), f.big(n), String(n));
    }
  });

  it('필요량 (up) 은 올림, 1만만에 닿으면 억', () => {
    assert.equal(formatPower(12001, true), '2만');
    assert.equal(formatPower(99990001, true), '1억');
    assert.equal(formatPower(12.3, true), '13');
  });
});
