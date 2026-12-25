// 사람이 넣는 자리. 한 줄에 하나. 쓰는 법은 games/ak/hand.mjs
export const items = [
  { id: 'test', start: '2026-13-40' },
  {
    id: 'live:2.0',
    kind: 'etc',
    names: [{ text: '2.0 미리보기 방송' }],
    start: '2026-12-29T20:30+09:00',
    guess: '공식 방송 예고를 전한 기사. 공식 공지에는 아직 없음',
    src: 'https://www.gematsu.com/event/arknights-endfield-1st-anniversary-celebration-and-2-0-preview-special-program',
  },
  // 방송에서 날짜가 나오면 이 줄에 start 와 src 를 더함. 예측이 확정이 되고, 점검 예고가 올라오면 저절로 안 쓰임
  { id: 'version:after:0740', names: [{ text: '2.0 버전' }] },
];
