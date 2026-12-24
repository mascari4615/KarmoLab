/**
 * 기기 시계 보정. 서버 시각 (/api/time, ms) 을 몇 번 물어 왕복이 가장 짧은 표본으로 차를 잡음
 * /api/time 이 없으면 (로컬 미리보기 등) 응답의 Date 헤더로 대신한다. 그쪽은 1초 단위라 2초 넘는 차만 고침
 */
import { bestOffset } from './time.mjs';

const ROUNDS = 5;
const COARSE_MIN_MS = 2000;
const TIMEOUT_MS = 4000;

/** 응답이 매달리면 그 회차를 버린다 */
function timed(url, init) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  return fetch(url, { ...init, signal: ctl.signal }).finally(() => clearTimeout(timer));
}

async function sampleFine() {
  const sent = Date.now();
  const res = await timed('/api/time', { cache: 'no-store' });
  const received = Date.now();
  if (!res.ok) throw new Error('no time api');
  const body = await res.json();
  if (typeof body.now !== 'number') throw new Error('bad time body');
  return { sent, received, server: body.now };
}

async function sampleCoarse() {
  const sent = Date.now();
  const res = await timed(`/?t=${sent}`, { method: 'HEAD', cache: 'no-store' });
  const received = Date.now();
  const header = res.headers.get('date');
  if (!header) throw new Error('no date header');
  // Date 헤더는 초 아래를 버린 값이라 평균 0.5초 이른 값
  return { sent, received, server: new Date(header).getTime() + 500 };
}

/** @returns {{ offset: number, trip: number, kind: 'fine' | 'coarse' | 'none' }} */
export async function measureClock() {
  for (const [kind, sample] of [['fine', sampleFine], ['coarse', sampleCoarse]]) {
    const samples = [];
    for (let i = 0; i < ROUNDS; i += 1) {
      try {
        samples.push(await sample());
      } catch {
        break;
      }
    }
    const best = bestOffset(samples);
    if (!best) continue;
    if (kind === 'coarse' && Math.abs(best.offset) < COARSE_MIN_MS) return { offset: 0, trip: best.trip, kind };
    return { offset: best.offset, trip: best.trip, kind };
  }
  return { offset: 0, trip: 0, kind: 'none' };
}
