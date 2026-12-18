/**
 * 화면 숫자와 날짜 형식 시험 (public/js/format.js 를 그대로 불러옴).
 * - 경험치, 전투력, 레벨, 날짜, 시각이 구역마다 같은 모양
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Format = {
  num: (n: unknown) => string;
  signed: (n: unknown) => string;
  eok: (v: unknown) => string;
  big: (n: unknown) => string;
  lv: (level: number, rate?: number | null, digits?: number) => string;
  md: (d: string, year?: number) => string;
  clock: (t: number | string) => string;
  tidy: (s: unknown) => string;
};

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js', 'format.js');
const f = (await import(pathToFileURL(file).href)) as Format;

describe('화면 형식', () => {
  it('정수는 천 단위 쉼표', () => {
    assert.equal(f.num(3843), '3,843');
    assert.equal(f.num(null), '-');
    assert.equal(f.signed(12), '+12');
    assert.equal(f.signed(0), '0');
  });

  it('억 단위 경험치: 조는 유효 숫자 셋, 억은 쉼표 정수, 0 은 단위 없이', () => {
    assert.equal(f.eok(0), '0');
    assert.equal(f.eok(6635), '6,635억');
    assert.equal(f.eok(17700), '1.77조');
    assert.equal(f.eok(177000), '17.7조');
    assert.equal(f.eok(0.5), '5,000만');
    assert.equal(f.eok(-2000), '-2,000억');
  });

  it('전투력은 억 소수 둘, 만은 쉼표 정수', () => {
    assert.equal(f.big(102000000), '1.02억');
    assert.equal(f.big(45046000), '4,505만');
    assert.equal(f.big(8228), '8,228');
  });

  it('레벨 한 모양과 날짜, KST 시각', () => {
    assert.equal(f.lv(266, 79.233), 'Lv.266 79.23%');
    assert.equal(f.lv(10), 'Lv.10');
    assert.equal(f.md('2026-12-07'), '12/7');
    assert.equal(f.clock(Date.UTC(2026, 11, 17, 12, 0)), '12/17 21:00');
  });

  it('서버 글자는 쉼표와 화살표만 맞추고 날짜, 소수는 그대로', () => {
    assert.equal(f.tidy('+3843'), '+3,843');
    assert.equal(f.tidy('Lv 9349 -> 9350'), 'Lv 9,349 → 9,350');
    assert.equal(f.tidy('2026-12-19 까지 79.2억'), '2026-12-19 까지 79.2억');
    assert.equal(f.tidy('12/17 1.95조'), '12/17 1.95조');
  });
});
