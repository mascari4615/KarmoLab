import assert from 'node:assert/strict';
import test from 'node:test';

import { hearMagic, wishKey } from '../dist/index.js';

const heard = (text, o) => {
  const h = hearMagic(text, { name: '욘', ...o });
  if (h === null) return null;
  return h.kind === 'wish' ? h.wish : h.kind === 'again' ? `again:${h.of ?? ''}` : h.kind === 'change' ? 'change' : h.kind;
};

test('부탁으로 알아듣는 말', () => {
  const said = {
    '꽃밭을 만드는 마법 걸어줘': '꽃밭을 만드는 마법',
    '욘, 꽃밭을 만드는 마법 걸어 줘!': '꽃밭을 만드는 마법',
    '욘아 눈 내리는 마법 써봐': '눈 내리는 마법',
    '고양이가 창 위를 걸어다니는 마법 하나 만들어 줄래?': '고양이가 창 위를 걸어다니는 마법',
    '비 오는 마법 보여줘': '비 오는 마법',
    '사과가 떨어지는 마법': '사과가 떨어지는 마법',
    '마법: 창문에 달팽이 붙이기': '창문에 달팽이 붙이기',
    '마법으로 책상 위에 종이비행기 날려줘': '책상 위에 종이비행기 날려줘',
    '마법 써서 화면에 눈 좀 내려봐': '화면에 눈 좀 내려봐',
    '벚꽃이 흩날리는 마법 좀 걸어주세요': '벚꽃이 흩날리는 마법',
    '창문이 흔들리면 놀라는 새 마법 부려줘': '창문이 흔들리면 놀라는 새 마법',
    '혹시 별똥별 떨어지는 마법 해줄 수 있어?': '별똥별 떨어지는 마법',
    '꽃밭 마법 걸어줘': '꽃밭 마법',
    '조용히 눈 내리는 마법 걸어줘': '조용히 눈 내리는 마법',
    '별이 떨어지는 마법 걸어줘, 심심해': '별이 떨어지는 마법',
    '창에 이끼 끼는 마법 걸어 주면 좋겠어': '창에 이끼 끼는 마법',
    '작은 유령 마법 걸어줘ㅋㅋ': '작은 유령 마법',
    '별이 내리는 마법 걸어라': '별이 내리는 마법',
  };
  for (const [text, want] of Object.entries(said)) assert.equal(heard(text), want, text);
});

test('뭘 걸지 안 정한 부탁', () => {
  for (const text of ['마법 걸어줘', '아무 마법이나 걸어줘', '마법 하나 보여줘', '재밌는 마법 써봐', '욘 마법 좀 부려봐', '아무거나 마법 걸어줘']) assert.equal(heard(text), 'any', text);
});

test('마법 이야기일 뿐인 말은 두뇌가 받는다', () => {
  const others = [
    '마법이 뭐야?', '무슨 마법 할 줄 알아?', '마법사 캐릭터 추가해야 돼', '마법소녀 애니 봤어', '마법처럼 됐네',
    '마법 시스템 만들어야 돼', '마법 이펙트 좀 손봐야겠다', '게임에 마법 넣는 중이야', '네가 제일 좋아하는 마법은?',
    '프리렌이 좋아하는 마법', '네가 아는 마법', '오늘 마법 스킬 밸런스 고쳤어', '마법 걸어 놨어', '새로운 마법', '마법 만들어 놓은 거 어디 있지',
    '마법 걸어도 돼?', '이 마법 만들어야 되는데', '스킬 창에 마법 보여주는 UI 만들어줘', '마법 창 만들어줘', '마법 이름 지어줘',
    '마법진 그려줘', '시간 멈추는 마법 걸고 싶다', '마법 써서 놀자', '마법으로 싸우는 게임이야',
    '나중에 비 오는 마법 걸어줘', '이따 눈 내리는 마법 보여줘',
    '안녕', '꽃밭 예쁘다', '더 크게 해줘', '다시 해봐', '그만해',
  ];
  for (const text of others) assert.equal(heard(text), null, text);
});

test('그만, 다시, 고쳐 달라는 말', () => {
  for (const text of ['마법 그만', '마법 꺼줘', '마법 멈춰', '이제 마법 좀 치워줘', '마법 다 거둬줘']) assert.equal(heard(text), 'stop', text);
  assert.equal(heard('아까 마법 다시 걸어줘'), 'again:');
  assert.equal(heard('마법 다시 보여줘'), 'again:');
  assert.equal(heard('꽃밭 마법 다시 걸어줘'), 'again:꽃밭');
  assert.equal(heard('마법 더 크게 해줘'), 'change');
});

test('방금 건 마법이 있을 때만 짧은 말로도 통한다', () => {
  const now = { recent: true };
  assert.equal(heard('더 크게', now), 'change');
  assert.equal(heard('좀 더 많이 나오게 해줘', now), 'change');
  assert.equal(heard('파란색으로 바꿔줘', now), 'change');
  assert.equal(heard('고양이 말고 강아지로 해줘', now), 'change');
  assert.equal(heard('다시', now), 'again:');
  assert.equal(heard('한 번 더 해줘', now), 'again:');
  assert.equal(heard('이제 그만', now), 'stop');
  assert.equal(heard('치워줘', now), 'stop');
  for (const text of ['오늘 더 할 일 있나?', '그만두고 싶다', '다시 생각해 보니까 이상해', '이쁘다', '파란색 좋아해?', '회의 말고 다른 얘기 하자는 거지']) assert.equal(heard(text, now), null, text);
});

test('마법이 떠 있는 동안에도 보통 말은 보통 말이다. 잘못 들으면 지어 둔 것이 바뀐다', () => {
  const others = [
    '조금 더 하다 잘게', '더 해야 돼', '좀 더 자고 싶다', '더 이상 못 하겠어', '더 할 거 있나', '캐릭터 색 바꿔야 해', '몬스터 숫자 줄여야 해', '속도 때문에 고민해',
    '커피 말고 차', '밥 대신 라면', '오늘 야근 많이 해', '목소리 크게 해줘', '글씨 크게 해줘', '목소리 좀 더 크게 해줘', '많이', '천천히', '더 자세히 알려줘', '더 설명해 줘',
    '말 좀 더 천천히 해줘', '오늘은 일찍 자려고', '빨리 끝내고 싶다', '속도가 안 나와', '모양이 별로야', '더워', '더 없어?',
  ];
  for (const text of others) assert.equal(heard(text, { recent: true, live: true }), null, text);
  for (const [text, want] of Object.entries({
    '더 크게 해줘': 'change', '조금만 더 느리게 해줘': 'change', '눈 더 많이 오게 해줘': 'change', '색 좀 바꿔줘': 'change', '크기 줄여줘': 'change',
    '눈 대신 비로 바꿔줘': 'change', '훨씬 더 많이': 'change', '귀엽게 만들어줘': 'change', '더 크게 해줄래?': 'change',
  })) assert.equal(heard(text, { recent: true, live: true }), want, text);
});

test('건 지 오래된 마법은 그만두라는 말만 짧게 통한다', () => {
  const old = { live: true };
  for (const text of ['그만', '치워줘', '이제 꺼줘']) assert.equal(heard(text, old), 'stop', text);
  for (const text of ['더 크게', '더 크게 해줘', '다시', '고양이 말고 강아지로 해줘']) assert.equal(heard(text, old), null, text);
  assert.equal(heard('마법 더 크게 해줘', old), 'change');
});

test('마법이 나오는 게임을 만드는 얘기는 부탁이 아니다', () => {
  const others = [
    '마법은 좀 더 화려해야 할 것 같아', '마법을 더 넣을까 말까', '마법 바꿔 끼는 시스템 어때', '마법을 수정해야 하나', '우리 주인공은 마법 써', '요즘 게임은 다 마법 써',
    '오늘은 마법 만들어 볼래', '팀장님이 마법 만들어 달라 했어', '내일까지 마법 만들어 주면 된대', '제일 오래 걸린 마법', '마법으로 적을 때리면 넉백 되게 해봐',
    '마법: 데미지 30 쿨타임 5초', '마법 취소되는 버그 있어', '마법 끄는 버튼 만들어야겠다', '마법 좀 풀어서 설명해 줘', '마법 이펙트 만들어줘', '어제 구현한 마법',
    '주인공이 마법 써', '마법 없애야 되나', '내가 만드는 마법', '게임에 넣을 마법 만들어줘', '마법 하나 만들어 놨어', '애들이 마법 써',
  ];
  for (const text of others) assert.equal(heard(text, { recent: true, live: true }), null, text);
  assert.equal(heard('게임 캐릭터가 창을 걸어 다니는 마법 걸어줘'), '게임 캐릭터가 창을 걸어 다니는 마법');
});

test('띄어쓰기와 조사만 다르면 같은 소원', () => {
  assert.equal(wishKey('꽃밭을 만드는 마법'), wishKey('꽃밭 만드는마법'));
  assert.equal(wishKey('눈이 내리는 마법!'), wishKey('눈 내리는 마법'));
  assert.notEqual(wishKey('눈 내리는 마법'), wishKey('비 내리는 마법'));
});
