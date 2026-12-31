/**
 * 오락실 화면 검사가 여는 자리. 한 곳 (memo change.karmotoys)
 *
 * 오락실은 KarmoLab 셸이 아니라 제 장 (`apps/arcade/src/index.html`) 에서 돎. 저장소를 그대로 내주는
 * 검사 서버 (`smoke-base.mjs`) 로 열 수 있음. 묶음은 `npm run build:arcade -- --bundles` 가 먼저
 *
 * `?all=1` 이면 모든 게임이 쪽 없이 한 번에 펴짐. `[data-obj="<게임>"]` 를 눌러 상세로
 */
export const ARCADE_PAGE = '/apps/arcade/src/index.html';

/**
 * 판만 재는 검사용. 뒤에 선 파티게임 그림 (WebGL) 과 로그인 묶음을 안 받음
 * 그림은 소프트웨어 그리기에서 CPU 를 다 먹고, 로그인 묶음은 실서버에 다녀감을 알림. 여는 창마다 goto 전에
 */
export async function quietArcade(page) {
  await page.route(/\/(apps\/arcade\/src\/app\.mjs|js\/account\.js)/, (route) => route.abort());
}

/** 첫 화면이 누를 준비가 됨. 링크로 들어온 창은 그 판이 섬 */
export const arcadeReady = (page, timeout = 30000) =>
  page.waitForFunction(() => document.body?.dataset.lobby === 'ready', null, { timeout });

/** 첫 화면의 이름 칸. 모든 게임을 펴 둔 동안 (`?all=1`) 에는 가려져 있어 값으로 넣음 */
export const setName = (page, name) =>
  page.evaluate((value) => { document.querySelector('#name').value = value; }, name);
