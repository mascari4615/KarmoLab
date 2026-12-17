// 조회 기간. 다른 구역은 state.days 로 기간을 읽음. 그래프 위 얇은 조작 줄 (카드 아님, 탭 없음)
import { $, state, visible, buttonRow } from '../core.js';

export default {
  html: '<section class="ctl" data-group="성장" data-notab id="rangeBox"><h2 class="sr">조회 기간</h2><span class="ctl-label">아래 그래프와 분석 탭의 기간, 멤버</span><div class="seg" id="range" role="group" aria-label="조회 기간"></div></section>',
  render() {
    $('rangeBox').classList.toggle('hide', !visible().length);
    buttonRow('range', [[7, '7일'], [14, '14일'], [30, '30일'], [60, '60일']], state.days, (k) => (state.days = k));
  },
};
