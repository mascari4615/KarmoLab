// 이름은 지어낸 것. 줄 모양만 실제 공지와 같음. 공지에 새 모양이 나오면 그 줄을 여기에 먼저 넣고 고칠 것
import test from 'node:test';
import assert from 'node:assert/strict';
import game from './game.mjs';
const notices = {
  a1: [
    '「첫 버전」 버전 업데이트 설명',
    '■ 업데이트 점검 시간',
    'Asia 서버: 2026/10/15 06:00 ~ 2026/10/15 12:00(UTC+8)',
    '1. 「이성 보급」 기간 한정 이벤트',
    '· 이벤트 시간:',
    'Asia 서버:',
    '2026/11/18 04:00 ~ 2026/11/25 04:00(서버 시간)',
    'Americas / Europe 서버:',
    '2026/11/18 04:00 ~ 2026/11/24 17:00(서버 시간)',
    '2. 「파하」 흥미 이벤트',
    '· 이벤트 시간: 2026/11/20 12:00 ~ 2026/12/01 04:00(서버 시간)',
  ],
  a2: [
    '「둘째 버전」 버전 업데이트 설명',
    '■ 업데이트 점검 시간',
    'Asia 서버: 2026/11/25 06:00 ~ 2026/11/25 12:00(UTC+8)',
    '1. 「가나다」특별 허가 헤드헌팅',
    '· 개방 시간: 「둘째 버전」 버전 업데이트 후 ~ 2026/12/23 11:59(서버 시간)',
    '· 헤드헌팅 설명: 「가나다」 특별 허가 헤드헌팅에서 6성 오퍼레이터 [홍길] 획득 확률 증가. 획득 가능한 6성 오퍼레이터 목록:홍길/임꺽.',
    '2. 「나다 신청」 무기고 신청 개방',
    '· 개방 시간: 「둘째 버전」 버전 업데이트 후 개방되며, 「가나다」 기준으로 3회의 「특별 허가 헤드헌팅」 이후 종료',
    '3. 「라마」 재구축 헤드헌팅#1',
    '· 개방 시간: 2026/12/16 12:00(서버 시간) ~ 버전 업데이트 점검 전',
    '· 헤드헌팅 설명: 「라마」 재구축 헤드헌팅#1에서 6성 오퍼레이터 [길동] 획득 확률 증가.',
    '1. 「바사」 스토리 이벤트',
    '· 이벤트 시간: 「둘째 버전」 버전 기간',
    '2. 「아자」 출석 체크 이벤트',
    '· 이벤트 시간: 「둘째 버전」 버전 업데이트 후 ~ 2026/12/23 11:59(서버 시간)',
    '3. 「이성 보급」 기간 한정 이벤트',
    '· 이벤트 시간:',
    'Asia 서버:',
    '2026/12/09 04:00 ~ 2026/12/16 04:00(서버 시간)',
    '2026/12/31 04:00 ~ 2027/01/07 04:00(서버 시간)',
    '4. 「차카」 흥미 이벤트',
    '· 이벤트 시간: 추후 공개',
    '5. 「파하」 흥미 이벤트',
    '· 이벤트 시간: 2026/11/20 12:00 ~ 2026/12/08 04:00(서버 시간)',
    '1. 「메아리」 상시 도전 콘텐츠 업데이트',
    '○「하나의 회상」',
    '· 시즌 업데이트: 「둘째 버전」 버전 업데이트 후 ~ 2026/12/16 11:59(서버 시간)',
    '· 업데이트 설명: 새로운 시즌 「하나의 회상」이 개방됩니다.',
    '○「두울의 회상」',
    '· 시즌 업데이트: 2026/12/16 12:00(서버 시간) ~ 버전 업데이트 점검 전',
    '2. 「숨은 방」 공간 그룹 업데이트',
    '· 업데이트 시간: 2026/12/27 12:00(서버 시간)',
  ],
};
const posted = { a1: '2026-10-15', a2: '2026-11-25', b1: '2027-01-04' };
const site = (texts) => ({
  json: async (url) => {
    const cid = /bulletin\/(\w+)/.exec(url)?.[1];
    if (cid) return { data: { data: texts[cid].map((l) => `<p>${l}</p>`).join('') } };
    const list = Object.entries(texts).map(([k, L]) => ({
      cid: k,
      title: L[0],
      displayTime: Date.parse(posted[k] + 'T09:00+08:00') / 1000,
    }));
    return { data: { list } };
  },
});
const get = site(notices);
test('버전 공지 두 개에서 버전, 픽업, 이벤트, 다음 버전', async () => {
  const { items, unread } = await game.read(get, 0),
    by = (name) => items.find((x) => (x.names[0]?.text ?? x.names[0]) === name);
  assert.deepEqual([by('홍길').start, by('홍길').end], ['2026-11-25T12:00+08:00', '2026-12-23T11:59+08:00']);
  assert.deepEqual(
    [by('길동').label, by('길동').start, by('길동').end, by('길동').endText],
    ['재구축', '2026-12-16T12:00+08:00', null, '버전 끝까지'],
  );
  assert.deepEqual([by('홍길').names[0].again, by('길동').names[0].again], [false, true], '재구축은 복각');
  assert.equal(by('바사').endText, '버전 끝까지');
  assert.equal(by('아자') ?? by('나다 신청') ?? by('이성 보급'), undefined, '출석, 무기 신청, 보급은 안 낸다');
  assert.deepEqual(
    ['하나의 회상', '두울의 회상', '숨은 방'].map((n) => [
      by(n).kind,
      by(n).label,
      by(n).start.slice(0, 10),
      by(n).endText ?? by(n).end,
    ]),
    [
      ['battle', '메아리', '2026-11-25', '2026-12-16T11:59+08:00'],
      ['battle', '메아리', '2026-12-16', '버전 끝까지'],
      ['event', undefined, '2026-12-27', null],
    ],
    '시즌은 윗줄이 이름, 번호 붙은 제목이 콘텐츠',
  );
  assert.deepEqual(
    items.filter((x) => x.names[0].text === '파하').map((x) => x.end),
    ['2026-12-08T04:00+08:00'],
    '두 공지에 다 있으면 새 공지의 것 하나',
  );
  assert.equal(by('새 버전').start, '2027-01-07');
  assert.match(by('새 버전').guess, /지난 1번 중 1번/);
  assert.deepEqual(
    unread.map((u) => u.text.slice(0, 2)),
    ['차카'],
    '못 읽은 줄은 버리지 않고 알린다',
  );
});
test('점검 시간을 못 읽거나 게시일에서 멀면 다른 줄을 대신 읽지 않고 알린다', async () => {
  const open = async (line) => {
    const { items, unread } = await game.read(site({ ...notices, a2: notices.a2.with(2, line) }), 0);
    return [items.find((x) => x.id === 'version:a2')?.start, unread.some((u) => /점검 시간을 못 찾음/.test(u.text))];
  };
  assert.deepEqual(await open('Asia 서버: 2026/11/25 06:00(서버 시간) ~ 2026/11/25 12:00(서버 시간)'), [
    '2026-11-25T12:00+08:00',
    false,
  ]);
  assert.deepEqual(await open('Asia 서버: 추후 안내'), [undefined, true]);
  assert.deepEqual(await open('Asia 서버: 2025/11/25 06:00 ~ 2025/11/25 12:00(UTC+8)'), [undefined, true]);
});
test('보급 제목 밑이 ■ 로 시작하는 줄이어도 다음 버전 날을 읽는다', async () => {
  const L = notices.a2,
    i = L.findIndex((l) => l.includes('「이성 보급」')),
    { items } = await game.read(site({ ...notices, a2: L.with(i + 1, '■ 이벤트 기간:') }), 0);
  assert.equal(items.find((x) => x.guess).start, '2027-01-07');
});
test('점검 예고가 올라오면 정식 이름과 시각으로 확정이 되고, 시각을 못 읽으면 보급이 끝나는 날을 그대로 쓰며 알린다', async () => {
  const soon = async (line) => {
    const b1 = [
        '「셋째 버전」사전 다운로드 및 업데이트 예고',
        '■ PC',
        line,
        'Americas / Europe 서버: 2027/01/06 17:00 ~ 2027/01/06 23:00(UTC-5)',
      ],
      { items, unread } = await game.read(site({ ...notices, b1 }), 0),
      L = items.filter((x) => x.kind === 'version' && x.start > '2026-12');
    return [L.map((x) => [x.names[0], x.start, !!x.guess]), unread.some((u) => u.id === 'soon:b1')];
  };
  assert.deepEqual(await soon('Asia 서버: 2027/01/07 06:00 ~ 2027/01/07 12:00(UTC+8)'), [
    [['셋째 버전', '2027-01-07T12:00+08:00', false]],
    false,
  ]);
  assert.deepEqual(await soon('Asia 서버: 추후 안내'), [[['새 버전', '2027-01-07', true]], true]);
});
