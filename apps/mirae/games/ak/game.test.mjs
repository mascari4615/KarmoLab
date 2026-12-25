// 이름과 번호는 지어낸 것. 표와 공지의 모양만 실제와 같음
import test from 'node:test';
import assert from 'node:assert/strict';
import game from './game.mjs';
const s = (d) => Date.parse(d + '+08:00') / 1000,
  act = (name, type, a, b, hasStage = true) => ({ name, type, hasStage, startTime: s(a), endTime: s(b) }),
  pool = (id, name, type, a, b, more = {}) => ({
    gachaPoolId: id,
    gachaPoolName: name,
    gachaRuleType: type,
    openTime: s(a),
    endTime: s(b),
    ...more,
  });
const T = {
  cn: {
    activity: {
      basicInfo: {
        act1side: act('甲', 'TYPE_ACT1', '2026-04-01T16:00', '2026-04-15T03:59'),
        act2side: act('乙', 'TYPE_ACT2', '2026-09-01T16:00', '2026-09-15T03:59'),
        act3arc: act('小', 'ARCADE', '2026-09-01T16:00', '2026-09-15T03:59'),
        login: act('签到', 'LOGIN_ONLY', '2026-09-01T16:00', '2026-09-15T03:59', false),
      },
    },
    gacha: {
      gachaPoolClient: [
        pool('CN_1', '一号', 'SINGLE', '2026-04-01T16:00', '2026-04-15T03:59'),
        pool('CN_2', '二号', 'LIMITED', '2026-09-01T16:00', '2026-09-15T03:59', { limitParam: { limitedCharId: 'char_3' } }),
        pool('CN_3', '三号', 'NORMAL', '2026-09-01T16:00', '2026-09-15T03:59'),
        pool('CN_4', '一号', 'SINGLE', '2026-09-15T16:00', '2026-09-29T03:59'),
      ],
    },
    crisis_v2: {
      seasonInfoDataMap: {
        c1: { name: '子', startTs: s('2026-03-01T16:00'), endTs: s('2026-03-15T03:59') },
        c2: { name: '丑', startTs: s('2026-08-01T16:00'), endTs: s('2026-08-15T03:59') },
      },
    },
    character: {
      char_1: { name: '一', appellation: 'One' },
      char_2: { name: '二', appellation: 'Two' },
      char_3: { name: '三', appellation: 'Three' },
    },
  },
  kr: {
    activity: { basicInfo: { act1side: act('하나', 'TYPE_ACT1', '2026-09-08T16:00', '2026-09-22T03:59') } },
    gacha: { gachaPoolClient: [pool('KR_9', '한국 풀 이름', 'SINGLE', '2026-09-08T16:00', '2026-09-22T03:59')] },
    crisis_v2: { seasonInfoDataMap: { c1: { name: '첫 작전', startTs: s('2026-08-08T16:00'), endTs: s('2026-08-22T03:59') } } },
    character: { char_1: { name: '일' } },
  },
};
const news = {
  10: [s('2025-06-01T12:00'), ['옛 공지']], // 250일 전까지만 넘김
  11: [
    s('2026-03-28T12:00'),
    ['一、【一号】限时寻访开启', '活动时间：04月01日 16:00 - 04月15日 03:59', '★★★★★★：一（占6★出率的50%）'],
  ],
  12: [s('2026-08-28T12:00'), ['一、【二号】限定寻访开启', '★★★★★★：三[限定] / 二（占6★出率的70%）']],
  13: [s('2026-09-12T12:00'), ['二、【一号】限时寻访复刻开启', '★★★★★★：一（占6★出率的50%）']],
};
const get = {
  json: async (url) => {
    const m = /master\/(cn|kr)\/gamedata\/excel\/(\w+)_table/.exec(url);
    if (m) return T[m[1]][m[2]];
    return {
      data: {
        list: /page=1$/.test(url)
          ? Object.entries(news)
              .reverse()
              .map(([cid, [t]]) => ({ cid, displayTime: t, title: `公告 ${cid}` }))
          : [],
      },
    };
  },
  text: async (url) => {
    const cid = url.split('/').at(-1);
    return `<title>公告 ${cid}</title>` + news[cid][1].map((l) => `<p>${l}</p>`).join('');
  },
};
const NOW = s('2026-10-01T00:00') * 1000;
test('픽업 대상은 공지에서, 한국 풀은 같은 날 연 이벤트로 중국 풀과 이어지고, 작은 활동은 빠진다', async () => {
  const { items, ahead } = await game.read(get, NOW);
  assert.deepEqual(
    ahead.filter((x) => x.kind === 'event').map((x) => x.id),
    ['event:act1side', 'event:act2side'],
  );
  assert.deepEqual(
    items.map((x) => [x.id, x.names[0].text ?? x.names[0]]),
    [
      ['event:act1side', '하나'],
      ['crisis:c1', '첫 작전'],
      ['pickup:CN_1', '일'],
    ],
    '한국 풀 번호 대신 중국 풀 번호를 쓴다',
  );
  assert.deepEqual(
    ahead.filter((x) => x.label === '위기협약').map((x) => [x.id, x.start, x.names[0].text, x.names[0].temp]),
    [
      ['crisis:c1', '2026-03-01', '첫 작전', undefined],
      ['crisis:c2', '2026-08-01', '丑', true],
    ],
  );
  const two = ahead.find((x) => x.id === 'pickup:CN_2');
  assert.deepEqual(
    two.names.map((n) => [n.text, n.orig, n.limited, n.temp]),
    [
      ['Three', '三', true, true],
      ['Two', '二', undefined, true],
    ],
    '한국 이름이 아직 없으면 임시 이름과 원문',
  );
  assert.equal(two.start, '2026-09-01');
  assert.equal(two.src, 'https://ak.hypergryph.com/news/12', '근거로 그 공지를 단다');
  assert.deepEqual(
    ahead.filter((x) => x.kind === 'pickup').map((x) => x.names[0].again),
    [false, false, true],
    '같은 이름으로 두 번째 열리면 복각',
  );
});
test('공지가 막히거나 끊기면 표로 아는 것은 그대로 내고 한 줄로 알린다. 표가 비면 던진다', async () => {
  const cut = async (url) => (/api\/news/.test(url) ? { data: { list: [] } } : get.json(url)),
    down = async (url) =>
      /api\/news/.test(url) ? Promise.reject(Object.assign(new Error('503'), { net: true })) : get.json(url),
    all = await game.read(get, NOW);
  for (const [bad, why, net] of [
    [{ text: async () => '<title>Just a moment</title>' }, /제목이 없음/, undefined],
    [{ json: cut }, /1쪽에서 끊김/, undefined],
    [{ json: down }, /503/, true],
  ]) {
    const { items, ahead, unread } = await game.read({ ...get, ...bad }, NOW);
    assert.deepEqual(
      [...items, ...ahead].map((x) => [x.id, x.start]),
      [...all.items, ...all.ahead].map((x) => [x.id, x.start]),
    );
    assert.match(unread[0].text, why);
    assert.equal(unread[0].net, net);
  }
  const bare = async (url) => (/kr.*character/.test(url) ? {} : get.json(url));
  await assert.rejects(game.read({ ...get, json: bare }, NOW), /빈 표: kr character/);
});
test('중국에서 열리기 전이면 대상 미공개, 열렸는데 공지에서 못 읽으면 알린다', async () => {
  const other = { ...get, text: async (url) => (await get.text(url)).replaceAll('寻访开启', '') },
    at = async (now) => (await game.read(other, now)).ahead.find((x) => x.id === 'pickup:CN_1');
  assert.equal((await at(s('2026-03-30T00:00') * 1000)).note, '대상 미공개');
  assert.match((await at(s('2026-04-03T00:00') * 1000)).miss, /一号/);
});
