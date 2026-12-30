// 챌린저스 월드 시즌5 값 (화면은 challengers-view.js). 다음 시즌에는 이 파일만 바꿈
// - 점수, 티어, 기간, 장비 단계 = 넥슨 1.2.422 업데이트 안내 (2026-12-17). 나머지는 유저 공략이라 화면에 「유저 공략」 표시
// - 표의 값 (장비, 받는 것, 메소) 은 challengers-items.js
// - 출처마다의 원문과 대조: memo projects/maple-room/challengers-guide-20261224.md

export const SEASON = { name: '챌섭 시즌5', start: '2026-12-17', weeks: 13, marks: [['2027-01-21', '1차 리프'], ['2027-02-18', '2차 리프'], ['2027-03-17', '마감']] };

/** 레벨 미션 점수: [첫 레벨, 끝 레벨, 레벨마다] */
const LEVEL = [[260, 260, 3000], [261, 269, 300], [270, 274, 700], [275, 279, 1000], [280, 284, 1500], [285, 285, 2000]];
export const levelPoints = (lv) => LEVEL.reduce((sum, [from, to, each]) => sum + Math.max(0, Math.min(lv, to) - from + 1) * each, 0);

/** 티어 계단. 뒤 계단은 앞 계단의 보스를 모두 포함. hexa = 유저 공략의 HEXA 환산 */
export const GOALS = [
  { name: '마스터', need: 70000, lv: 282, hexa: '3.5~4만', gift: '직업 변경권', boss: [['검은 마법사 아래 전부', '하드 진 힐라까지', 28700], ['검은 마법사', '하드', 6000], ['세렌', '노말', 6000], ['칼로스', '이지', 7000], ['힐데', '노말', 5000]] },
  { name: '그랜드마스터', need: 110000, lv: 282, hexa: '4.6~5만', gift: '솔 야누스 20레벨', boss: [['대적자', '이지', 7000], ['세렌', '하드', 8000], ['카링', '이지', 9000], ['벨로나', '이지', 9000], ['힐데', '하드', 9000]] },
  { name: '챌린저', need: 150000, lv: 285, hexa: '6.3만', gift: 'HEXA 스탯 8레벨', boss: [['칼로스', '노말', 10000], ['대적자', '노말', 12000], ['힐데', '익스트림', 13000]] },
];

/** 무과금 12주 영상의 주차별 점수. 영상 설명에 적힌 주만: [주, 점수, 레벨, 티어] */
export const PLAN = [[1, 20400, '275', '플래티넘'], [2, 33900, '280', '에메랄드'], [3, 47900, '285', '사파이어'], [4, 57400, '', '다이아'], [7, 77400, '', '마스터'], [11, 109400, '', ''], [12, 110400, '285 50%', '그마']];

/** 레벨 길: [도착 레벨, 방법, 자리나 재료] */
export const ROAD = [
  [200, '하이퍼 블링크', '사냥 없음'],
  [225, '숨겨진 호숫가', 'VIP 부스터'],
  [245, '다섯 갈래 동굴', '본맵 말고 윗길'],
  [260, '사상의 경계 2', '문브릿지'],
  [270, '상급 EXP 교환권', '262쯤까지 사냥 뒤'],
  [285, '몬스터파크, 에픽 던전', '버닝 BEYOND +1'],
];


export const CARE = [
  ['HEXA 버닝', '지정하면 취소 불가'], ['버닝 BEYOND', '260레벨에 직접 지정해야 시작'], ['직업 변경권', '에메랄드 (3만 점) 전에는 못 받음'],
  ['메멘토 큐브', '쓴 장비는 30일 동안 거래 불가'], ['솔 야누스 강화권', '30레벨 지원을 받은 캐릭터는 리프 뒤에 사용'], ['미라클, 샤이닝 스타포스', '12월 27일까지 공지 없음. 기다리지 말 것'],
];

export const SOURCES = [
  ['브하: 그마까지 장비 순서', 'https://www.youtube.com/watch?v=S55FSuqwcjk'],
  ['브하: 코인샵과 할 일', 'https://www.youtube.com/watch?v=WjtyxlNeMBA'],
  ['넥슨 공지', 'https://maplestory.nexon.com/News/Update/819'],
  ['챌린저스 상점 (공지)', 'https://maplestory.nexon.com/News/Event/1449'],
  ['겨울 상점 (공지)', 'https://maplestory.nexon.com/News/Event/1433'],
  ['스타포스 기대값', 'https://maplescanner.com/starforce/'],
  ['에브리메이플', 'https://everymaple.com/guide/challengers-season-5'],
  ['메애기 계산기', 'https://meaegi.com/calc/challengers-world-mission'],
  ['아카 정보글 모음', 'https://arca.live/b/maplestory/192441881'],
  ['아카 그마 템셋', 'https://arca.live/b/maplestory/192146866'],
  ['아카 챌린저 템셋', 'https://arca.live/b/maplestory/192143531'],
  ['유튜브 12주 플랜', 'https://www.youtube.com/watch?v=vcYw6cwbvBg'],
  ['260 루트', 'https://www.g-knowledge.com/2026/12/maple-challengers-season5-260-leveling-route.html'],
  ['1주차 숙제', 'https://begchi.com/39465'],
];
