// 조회 기간 버튼. 다른 구역은 state.days 로 기간을 읽음
import { state, buttonRow } from '../core.js';

export default {
  html: '<section><h2>조회 기간</h2><div class="row" id="range"></div></section>',
  render() {
    buttonRow('range', [[7, '7일'], [14, '14일'], [30, '30일'], [60, '60일']], state.days, (k) => (state.days = k));
  },
};
