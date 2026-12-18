/**
 * 모의 방 레벨 기록 만들기. fixtures/demo-room.json (6명) 과 fixtures/demo-spectator.json (일곱째 구경꾼) 의
 * series 의 lv, rate 만 다시 씀 (날짜, 전투력, 유니온, 멤버 정보, 뉴비샛별, 오늘시작은 그대로).
 * 실행: node fixtures/make-demo-room.ts (apps/maple-room 에서). 난수는 멤버마다 고정 씨앗이라 몇 번 돌려도 같은 값
 *
 * 레벨 소수 (lv + rate / 100) 로 날마다 오른 양을 정함. 같은 레벨 안에서 경험치는 rate 에 비례하므로
 * 소수 레벨의 앞뒤가 곧 총 경험치 순위. 이야기 (모두 10/19 ~ 12/17, 주는 목요일 시작):
 * - 잠수함 (나이트로드): Lv.265 대라 늘 1위 (철벽). 하루 2~4% 라 경험치로는 다른 사람과 비슷해 메달이 나뉨.
 *   10/28 경험치 감소 (사망 추정), 11/08 ~ 11/27 잠수, 11/28 컴백 (평소의 몇 배)
 * - 꾸준토끼 (비숍): 매일 비슷하게. 12/17 Lv.260 도착
 * - 주말전사 (아델): 평일 조금, 토일 몰아치기. 주 합이 꾸준토끼와 비슷해 주말마다 앞서고 주 중반에 다시 밀림 (추월이 주마다).
 *   12/14 부터 쉼 (잠수왕, 12/10 주 두 배 도전 실패)
 * - 늦깎이 (카인): 11/27 까지 느림, 11/28 부터 몰아치기 (12/03 주 두 배 도전 성공), 구경꾼을 넘고 12/17 주말전사를 넘음 (마지막 날 순위 변동)
 * - 구경꾼 (아델, 구경만): 이삼일 하고 이삼일 쉼. 처음엔 꾸준토끼, 주말전사 앞이다가 밀림. 마지막 날 몰아치기 (구경만이 아니면 오늘 1등)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const roomFile = path.join(here, 'demo-room.json');
const specFile = path.join(here, 'demo-spectator.json');

const START = '2026-10-19';
const DAYS = 60;
const dateOf = (i: number) => new Date(Date.parse(START + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10);
/** 0 = 일요일 */
const dowOf = (i: number) => new Date(Date.parse(START + 'T00:00:00Z') + i * 86400000).getUTCDay();
const idx = (d: string) => Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(START + 'T00:00:00Z')) / 86400000);

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 날마다 오른 레벨 (첫날은 0) 에서 소수 레벨 줄 */
const walk = (x0: number, gains: number[]) => gains.map((_, i) => x0 + gains.slice(1, i + 1).reduce((a, b) => a + b, 0));

/** 꾸준토끼: 0.27 ~ 0.37. 끝을 260.07 에 맞춤 */
function steady(): number[] {
  const r = rng(1);
  const g = Array.from({ length: DAYS }, (_, i) => (i === 0 ? 0 : 0.27 + r() * 0.1));
  const want = 260.07178 - 241.2;
  const sum = g.reduce((a, b) => a + b, 0);
  return walk(241.2, g.map((x) => (x * want) / sum));
}

/** 주말전사: 평일 0.04 ~ 0.07, 토 0.95 ~ 1.15, 일 0.85 ~ 1.0. 12/14 부터 0 */
function weekend(): number[] {
  const r = rng(2);
  const rest = idx('2026-12-14');
  const g = Array.from({ length: DAYS }, (_, i) => {
    if (i === 0 || i >= rest) return 0;
    const w = dowOf(i);
    if (w === 6) return 0.95 + r() * 0.2;
    if (w === 0) return 0.85 + r() * 0.15;
    return 0.04 + r() * 0.03;
  });
  return walk(241.05, g);
}

/** 잠수함: 하루 0.015 ~ 0.04. 10/28 감소, 11/08 ~ 11/27 쉼, 11/28 컴백 */
function sub(): number[] {
  const r = rng(3);
  const loss = idx('2026-10-28');
  const restFrom = idx('2026-11-08');
  const back = idx('2026-11-28');
  const g = Array.from({ length: DAYS }, (_, i) => {
    if (i === 0) return 0;
    if (i === loss) return -0.006;
    if (i >= restFrom && i < back) return 0;
    if (i === back) return 0.11;
    return 0.015 + r() * 0.025;
  });
  const want = 266.79233 - 265.5;
  const sum = g.reduce((a, b) => a + b, 0);
  const k = want / sum;
  return walk(265.5, g.map((x) => x * k));
}

/** 늦깎이: 11/27 까지 0.06 ~ 0.12, 11/28 ~ 12/02 1.1 ~ 1.4, 12/03 ~ 12/09 1.9 ~ 2.2, 12/10 ~ 12/16 1.4 ~ 1.7, 12/17 마무리 */
function late(target: { pass: number; below: number }): number[] {
  const r = rng(4);
  const g = Array.from({ length: DAYS }, (_, i) => {
    if (i === 0) return 0;
    const d = dateOf(i);
    if (d < '2026-11-28') return 0.06 + r() * 0.06;
    if (d < '2026-12-03') return 1.1 + r() * 0.3;
    if (d < '2026-12-10') return 1.9 + r() * 0.3;
    return 1.4 + r() * 0.3;
  });
  // 12/16 까지를 (주말전사 쉼 값 - 0.35) 에 맞추고, 12/17 에 주말전사와 꾸준토끼 사이로
  const x0 = 221.8;
  const slowSum = g.slice(0, idx('2026-11-28')).reduce((a, b) => a + b, 0);
  const fastIdx = g.map((_, i) => i).filter((i) => dateOf(i) >= '2026-11-28' && dateOf(i) < '2026-12-17');
  const fastSum = fastIdx.reduce((a, i) => a + g[i], 0);
  const k = (target.pass - 0.35 - x0 - slowSum) / fastSum;
  for (const i of fastIdx) g[i] *= k;
  g[DAYS - 1] = (target.pass + target.below) / 2 - (target.pass - 0.35);
  return walk(x0, g);
}

/** 구경꾼: 이틀 하고 하루 쉬고 사흘 하고 이틀 쉬고 (7일 주기), 마지막 날 몰아치기 */
function watcher(): number[] {
  const r = rng(7);
  const on = [1, 1, 0, 1, 1, 1, 0];
  const g = Array.from({ length: DAYS }, (_, i) => {
    if (i === 0) return 0;
    if (i === DAYS - 1) return 1.85;
    return on[i % 7] ? 0.3 + r() * 0.12 : 0;
  });
  return walk(241.9, g);
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
function apply(series: Array<{ d: string; lv: number; rate: number | null }>, xs: number[]): void {
  for (const p of series) {
    const x = xs[idx(p.d)];
    let lv = Math.floor(x);
    let rate = round3((x - lv) * 100);
    if (rate >= 100) {
      lv += 1;
      rate = round3(rate - 100);
    }
    p.lv = lv;
    p.rate = rate;
  }
}

const room = JSON.parse(fs.readFileSync(roomFile, 'utf8'));
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const byId = (id: string) => room.members.find((m: { id: string }) => m.id === id);

const A = steady();
const B = weekend();
const C = sub();
const G = watcher();
const D = late({ pass: B[DAYS - 1], below: A[DAYS - 1] });
apply(byId('demo00000001').series, A);
apply(byId('demo00000002').series, B);
apply(byId('demo00000003').series, C);
apply(byId('demo00000004').series, D);
apply(spec.member.series, G);

fs.writeFileSync(roomFile, JSON.stringify(room, null, 1) + '\n');
fs.writeFileSync(specFile, JSON.stringify(spec, null, 1) + '\n');
console.log('ok', { A: round3(A.at(-1)!), B: round3(B.at(-1)!), C: round3(C.at(-1)!), D: round3(D.at(-1)!), G: round3(G.at(-1)!) });
