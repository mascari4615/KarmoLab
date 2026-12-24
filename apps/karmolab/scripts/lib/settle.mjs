/**
 * **재우지 말고 멎기를 기다리는** 작은 자 (2026-08-16, TASK-KAR-220)
 *
 * 왜: 검사 249자리가 `waitForTimeout(N)` 뒤에 곧바로 값을 읽는다. 바쁜 판에서는 그 사이에
 * 다시 그리기가 안 끝나 **옛 값**이 읽히고, 그래서 판마다 엉뚱한 검사가 빨개진다
 * (2026-08-16 하루에만 아홉 번 고쳤다. `memo/rules/quality.md § 순간을 나중에 보지 마라`).
 *
 * 갚기가 더딘 이유는 자리마다 무엇을 기다려야 하나를 새로 생각해야 해서다.
 * 그래서 **두 가지 흔한 꼴**을 한 줄로 만든다:
 *   ① `untilSettled(page, read)`. 값이 두 번 연속 같으면 멎은 것으로 본다(무엇이 될지 모를 때)
 *   ② `untilTrue(page, predicate)`. 원하는 상태를 알 때(그쪽이 더 정확하니 가능하면 이걸 써라)
 *
 * 둘 다 **페이지를 안 건드린다**. 재는 자가 재려는 것을 바꾸면 안 된다(같은 날 실측).
 *
 * ★ **아무 데나 갈아 끼우면 안 된다** (2026-08-16, 실제로 깨뜨려 보고 되돌렸다).
 *   `untilSettled` 는 값이 **어떤 값으로 수렴**할 때만 맞다(거른 결과, 그려진 칸 수...).
 *   재우는 까닭이 그동안 **쌓이라고**인 자리. 박자 소리를 몇 번 냈나, 자동 저장이 돌았나 . 
 *   에 끼우면 **쌓이기 전에 멎었다고 판단**해 버린다(흥 화면에서 세 검사가 그렇게 깨졌다:
 *   `oscillator 42→42`). 그런 자리는 그냥 재우는 게 맞고, `재움-의도` 를 적어 세지 않게 한다.
 *   가르는 물음: **기다리면 값이 멈추나(→ 이 자), 늘어나나(→ 재우기)**.
 */

import { WAIT } from './waits.mjs';

/**
 * 값이 멎을 때까지 기다린다. `읽기` 는 페이지에서 값을 가져오는 함수(비동기 가능).
 * 두 번 연속 같은 값이면 멎은 것으로 보고 그 값을 준다. 끝내 안 멎으면 마지막 값을 준다.
 */
export async function untilSettled(page, read, { interval = 120, max = WAIT } = {}) {
  let head = await read();
  const done = Date.now() + max;
  while (Date.now() < done) {
    await page.waitForTimeout(interval);   // 재움-의도: 두 번 재서 견주려면 사이에 틈이 있어야 한다
    const current = await read();
    if (JSON.stringify(current) === JSON.stringify(head)) return current;
    head = current;
  }
  return head;
}

/**
 * 원하는 상태가 될 때까지 기다린다. 끝내 안 되면 **거짓**을 주고 넘어간다 . 
 * 던지지 않는다(그 자리에서 죽으면 무엇이 안 됐는지 못 적는다. 같은 날 세 번 겪었다).
 */
export async function untilTrue(page, predicate, { max = WAIT, args } = {}) {
  return page
    .waitForFunction(predicate, args, { timeout: max })
    .then(() => true)
    .catch(() => false);
}

/**
 * 읽은 값이 조건에 맞을 때까지 다시 읽기. 끝내 안 맞으면 **마지막 값** 반환 (던지지 않음)
 * - `untilTrue` 로 못 쓰는 자리용. 읽기가 locator, 여러 프레임, 노드 쪽 상태를 거칠 때
 * - 전에 잰 값과 견주는 자리의 기본꼴. `untilRead(page, readCount, (n) => n > before)`
 * - 받은 값을 그대로 단언에 넘김. 조건과 단언이 같아야 검사가 안 약해짐
 */
export async function untilRead(page, read, accept, { interval = 60, max = WAIT } = {}) {
  let value = await read();
  const done = Date.now() + max;
  while (!accept(value) && Date.now() < done) {
    await page.waitForTimeout(interval);   // 재움-의도: 다시 읽기 전의 틈
    value = await read();
  }
  return value;
}

/**
 * 회선이 조용해질 때까지, 되는 만큼만. 끝내 안 조용해져도 던지지 않음
 * - `networkidle` 은 봇, 통계의 답까지 세어, 그쪽이 늦으면 멀쩡한 화면이 시간 초과로 죽음
 */
export async function untilQuiet(page) {
  await page.waitForLoadState('networkidle', { timeout: WAIT }).catch(() => {});
}

/** 장 열기. 꼭 기다리는 것은 load 까지 (안 열리면 던짐), 조용해지는 것은 `untilQuiet` */
export async function openPage(page, url, { timeout = 30000 } = {}) {
  const res = await page.goto(url, { waitUntil: 'load', timeout });
  await untilQuiet(page);
  return res;
}
