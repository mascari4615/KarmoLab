/**
 * 장면 목록. 한 줄이 시각표의 한 편.
 *
 *   videoId  유튜브 영상
 *   hit      그 영상에서 자정에 와야 할 순간 (초). 영상마다 직접 잰 값이고, 같은 곡이라도 영상이 바뀌면 다시 재야 함
 *   from     어디서부터 틀지 (초, 기본 0)
 *   title, work 화면에 보일 이름과 작품. 영어. 한국어 화면에서 다르게 부르면 ko 에
 *   measured 잰 방법: frame (화면을 눈으로), audio (소리 크기 변화와 스펙트로그램), caption (공식 자막 시각을 소리로 대조),
 *            lyric (가사나 자막의 시각만 앎. 소리로 대조하지 못해 1초까지 어긋날 수 있음),
 *            user (사용자가 보고 정함. 다시 재서 바꾸지 않음)
 *   still    설정 창에 보일 그림. 없으면 올린 사람의 표지, 1~3 은 유튜브가 뽑은 프레임 (로고와 글씨가 없는 것으로 고름)
 *   crop, at 영상의 검은 띠를 잘라 낼 배율과 기준점
 *
 * 첫 장면은 자정에만 나오고, 자정 전 30분 (60자리) 은 나머지가 돌아가며 채움. 앞에 있을수록 자정에 가까움
 * 남은 장면은 사용자가 하나씩 보고 고른 것 (2026-12-31). 새로 넣을 때도 사용자가 먼저 봄
 *
 * 공식 자막의 줄 시각은 실제 노래보다 1초까지 이름. 자막만 보고 적은 hit 은 lyric 으로 표시
 * 영상이 지워지거나 다른 사이트 재생이 막히면 `npm run check:live` 가 알려 줌
 */
export const SCENES = [
  {
    id: 'arrivederci',
    title: 'Arrivederci',
    work: "JoJo's Bizarre Adventure: Golden Wind",
    ko: { title: '아리베데르치', work: '죠죠의 기묘한 모험 황금의 바람' },
    moment: '"아리베데르치" 뒤 정적을 깨고 음악이 터지는 순간',
    videoId: 'WKGs20VchQs',
    hit: 22.12,
    measured: 'audio',
    still: 3,
  },
  {
    id: 'guren-no-yumiya',
    title: 'Guren no Yumiya',
    work: 'Attack on Titan opening, Linked Horizon',
    ko: { title: '홍련의 화살', work: '진격의 거인 오프닝, Linked Horizon' },
    moment: '초대형 거인의 얼굴이 조사병단 날개 문장으로 바뀌는 순간',
    videoId: 'AW5_k_Cf4wM',
    hit: 67,
    measured: 'user',
    still: 1,
  },
  {
    id: 'kick-back',
    title: 'KICK BACK',
    work: 'Chainsaw Man opening, Kenshi Yonezu',
    ko: { title: 'KICK BACK', work: '체인소 맨 오프닝, 요네즈 켄시' },
    moment: '뮤직비디오에서 트럭이 들이받는 순간',
    videoId: 'M2cckDmNLMI',
    hit: 129.65,
    measured: 'frame',
    still: 2,
  },
  {
    id: 'cruel-angel',
    title: "A Cruel Angel's Thesis",
    work: 'Neon Genesis Evangelion opening',
    ko: { title: '잔혹한 천사의 테제', work: '신세기 에반게리온 오프닝' },
    moment: '푸른 빛이 걷히고 제목 로고가 떠오르는 순간',
    videoId: '-nKj7IWw9q8',
    hit: 15.5,
    measured: 'user',
    still: 2, crop: 1.34,
  },
  {
    id: 'avengers-assemble',
    title: 'Avengers Assemble',
    work: 'Avengers: Endgame',
    ko: { title: '어벤져스 어셈블', work: '어벤져스 엔드게임' },
    moment: '캡틴이 "어셈블" 을 말하는 순간',
    videoId: '4WGMhicoCa8',
    hit: 148.25,
    measured: 'audio',
    crop: 1.35,
  },
  {
    id: 'happy-new-year',
    work: 'ABBA',
    title: 'Happy New Year',
    moment: '첫 후렴 "Happy New Year" 가 시작되는 순간',
    videoId: '3Uo0JAUWijM',
    hit: 47.55,
    measured: 'audio',
    still: 1, crop: 1.24,
  },
  {
    id: 'gangnam-style',
    title: 'Gangnam Style',
    work: 'PSY',
    ko: { title: '강남스타일', work: '싸이' },
    moment: '"오빤 강남스타일" 뒤 비트가 터지는 순간',
    videoId: '9bZkp7q19f0',
    hit: 71.3,
    measured: 'audio',
    still: 1,
  },
  {
    id: 'rickroll',
    work: 'Rick Astley',
    title: 'Never Gonna Give You Up',
    moment: '첫 후렴이 시작되는 순간',
    videoId: 'dQw4w9WgXcQ',
    hit: 43.3,
    measured: 'lyric',
    still: 2, crop: 1.38,
  },
  {
    id: 'omedetou',
    title: 'Omedetou (Congratulations)',
    work: 'Neon Genesis Evangelion',
    ko: { title: '오메데토', work: '신세기 에반게리온' },
    moment: '첫 사람이 박수치며 축하를 건네는 순간',
    videoId: 'hf1DkBQRQj4',
    hit: 14.72,
    measured: 'frame',
    still: 1, crop: 1.34,
  },
  {
    id: 'zenzenzense',
    title: 'Zenzenzense',
    work: 'Your Name., RADWIMPS',
    ko: { title: '전전전세', work: '너의 이름은., RADWIMPS' },
    moment: '첫 후렴이 시작되는 순간',
    videoId: 'PDSkFeMVNFs',
    hit: 69.28,
    measured: 'lyric',
  },
  {
    id: 'dark-hour',
    title: 'The Dark Hour',
    work: 'Persona 3 Reload',
    ko: { title: '섀도 타임', work: '페르소나 3 리로드' },
    moment: '11시 59분이 0시로 넘어가며 시계가 초록으로 바뀌는 순간',
    videoId: '1CVyrAaZNEo',
    hit: 4.83,
    measured: 'frame',
    still: 2,
  },
];
