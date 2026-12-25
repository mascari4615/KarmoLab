// 명일방주. 중국 표와 한국 표가 같은 저장소에 있고, 일반 픽업의 대상은 중국 공지에만 있음
import { epoch, day, diff, DAY } from '../../core/time.mjs';
import { lines } from '../../core/notice.mjs';
const TABLE = 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/master',
  NEWS = 'https://ak.hypergryph.com',
  PIC = 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsAssets2/cn/assets/dyn/arts/charportraits',
  SMALLER = '?x-oss-process=image/resize,w_640/format,webp'; // 배너 원본은 장마다 400KB 안팎
const STORY = /(side|sre|mini|mainss)$/,
  SMALL = /^(ARCADE|ACT_DP|ARK_HUB|ACT_FOOTBALL)$/,
  POOL = ['SINGLE', 'LIMITED', 'LINKAGE'];
const date = (sec) => epoch(sec).slice(0, 10); // 점검 날에는 표의 시각이 공지와 다름. 날짜만 씀

export default {
  name: '명일방주',
  short: '명방',
  place: 3,
  tone: 'gray',
  home: 'https://cafe.naver.com/arknightskor',
  basis: '한국 게임 데이터에 등록된 날짜',
  rule: 'recent',
  leadName: '중국',
  app: 1473903308,
  pics: [`${PIC}/`, 'https://web.hycdn.cn/upload/image/'],
  async read(get, now) {
    const table = async (s, n) => {
        const t = await get.json(`${TABLE}/${s}/gamedata/excel/${n}_table.json`);
        if (!Object.keys(t).length) throw new Error(`빈 표: ${s} ${n}`);
        return t;
      },
      T = {};
    for (const s of ['cn', 'kr'])
      T[s] = {
        acts: (await table(s, 'activity')).basicInfo,
        crisis: (await table(s, 'crisis_v2')).seasonInfoDataMap,
        pools: (await table(s, 'gacha')).gachaPoolClient.filter((p) => POOL.includes(p.gachaRuleType)),
        chars: await table(s, 'character'),
      };
    const idOf = {};
    for (const [k, c] of Object.entries(T.cn.chars)) if (k.startsWith('char_')) idOf[c.name] = k;
    const oper = (id, zh) => ({
      ...(T.kr.chars[id]
        ? { text: T.kr.chars[id].name }
        : { text: T.cn.chars[id]?.appellation || zh || T.cn.chars[id]?.name, orig: zh ?? T.cn.chars[id]?.name, temp: true }),
      img: id && `${PIC}/${id}_1.png`,
    });
    const big = (k, a) => a.hasStage && a.endTime < 4e9 && !SMALL.test(a.type) && !/fun$/.test(k);
    // 이벤트 이름: 한국 표, 재개방이면 처음 열렸을 때의 한국 이름, 그것도 없으면 원문
    const title = (k) => {
      if (T.kr.acts[k]) return { text: T.kr.acts[k].name.replace(/ ?\(재개방\)$/, ''), again: /sre$/.test(k) || undefined };
      const zh = T.cn.acts[k].name.replace('·复刻', '').trim(),
        old = Object.keys(T.cn.acts).find((i) => i !== k && T.cn.acts[i].name === zh && T.kr.acts[i]);
      return old
        ? { text: T.kr.acts[old].name, again: true }
        : { text: zh, orig: zh, temp: true, again: /sre$/.test(k) || undefined };
    };
    const events = (s) =>
      Object.entries(T[s].acts)
        .filter(([k, a]) => big(k, a))
        .map(([k, a]) => ({
          id: `event:${k}`,
          kind: STORY.test(k) ? 'event' : 'battle',
          names: [title(k)],
          start: date(a.startTime),
          end: epoch(a.endTime),
          art: art[k],
        }));

    const crises = (s) =>
      Object.entries(T[s].crisis).map(([k, c]) => ({
        id: `crisis:${k}`,
        kind: 'battle',
        label: '위기협약',
        names: [T.kr.crisis[k] ? { text: T.kr.crisis[k].name } : { text: c.name, orig: c.name, temp: true }],
        start: date(c.startTs),
        end: epoch(c.endTs),
        art: art[k],
      }));

    // 중국 픽업의 대상: 풀이 열리기 전 20일 안에 올라온 공지에서 풀 이름 아래 첫 여섯 별 줄
    const need = T.cn.pools.filter((p) => p.openTime * 1000 > now - 230 * DAY),
      who = {},
      page = {}, // 대상을 읽은 공지
      list = [],
      unread = [];
    // 공지를 못 읽어도 날짜와 이벤트는 표에 있음. 새 픽업의 대상만 비고, 알던 이름은 기록에 남음
    try {
      for (let n = 1; n < 20; n++) {
        const L = (await get.json(`${NEWS}/api/news?category=ACTIVITY&page=${n}`)).data.list;
        if (!L.length) throw new Error(`목록이 ${n}쪽에서 끊김`);
        list.push(...L);
        if (L.at(-1).displayTime * 1000 < now - 250 * DAY) break;
      }
      for (const x of list) {
        const open = need.filter(
          (p) => !who[p.gachaPoolId] && p.openTime - x.displayTime > -DAY / 1000 && p.openTime - x.displayTime < 20 * 86400,
        );
        if (!open.length) continue;
        const L = lines(await get.text(`${NEWS}/news/${x.cid}`));
        if (!L.some((l) => l.includes(x.title.replace(/\s+/g, ' ').trim()))) throw new Error(`${x.cid} 에 제목이 없음`);
        for (const p of open) {
          const i = L.findIndex((l) => l.includes(`【${p.gachaPoolName.trim()}】`) && /寻访.*开启/.test(l) && l.length < 90),
            s = i < 0 ? null : L.slice(i + 1, i + 14).find((l) => /^★{6}[：:]/.test(l));
          if (s) {
            page[p.gachaPoolId] = `${NEWS}/news/${x.cid}`;
            who[p.gachaPoolId] = s
              .replace(/^★{6}[：:]/, '')
              .replace(/[（(].*$/, '')
              .split(/[\\/]/)
              .map((n) => ({ zh: n.replace(/\[限定\]/, '').trim(), limited: /限定/.test(n) }));
          }
        }
      }
    } catch (e) {
      unread.push({ id: 'news', text: `중국 공지를 못 읽음. 새 픽업의 대상이 빔: ${e.message}`, net: e.net });
    }
    // 이벤트 배너: 중국 예고 공지의 첫 그림. 못 찾으면 그림 없이 냄
    const art = {};
    try {
      for (const [k, a] of [...Object.entries(T.cn.acts).filter(([k, a]) => big(k, a)), ...Object.entries(T.cn.crisis)]) {
        const at = a.startTime ?? a.startTs;
        if (at * 1000 < now - 230 * DAY) continue;
        // 제목에 이름이 있는 공지, 없으면 (축제 공지에 묶여 나옴) 글 안에 이름이 있는 활동 예고
        const near = list.filter((x) => at - x.displayTime > 0 && at - x.displayTime < 20 * 86400),
          name = a.name.replace('·复刻', '').trim(),
          read = async (x) => (x ? await get.text(`${NEWS}/news/${x.cid}`) : '');
        let body = await read(near.find((x) => x.title.includes(`「${name.split(' ').at(-1)}」`)));
        for (const x of body ? [] : near.filter((x) => /^\[活动预告\]/.test(x.title))) {
          const t = await read(x);
          if (!t.includes(name)) continue;
          body = t;
          break;
        }
        const src = /<img[^>]+src=\\?"(https:\/\/web\.hycdn\.cn\/upload\/image\/[\w/]+\.(?:jpg|png))/i.exec(body)?.[1];
        if (src) art[k] = src + SMALLER;
      }
    } catch {
      // 그림은 없어도 되는 것. 공지가 막힌 일은 위에서 이미 알림
    }
    const names = (p) => {
      const again = T.cn.pools.some((q) => q.gachaPoolName === p.gachaPoolName && q.openTime < p.openTime); // 같은 이름으로 전에 연 적이 있으면 복각
      const sure = p.limitParam?.limitedCharId ?? p.linkageParam?.guaranteeTarget6Char,
        read = who[p.gachaPoolId]?.map((n) => ({
          ...oper(idOf[n.zh], n.zh),
          limited: n.limited || p.gachaRuleType === 'LINKAGE' || undefined,
          again,
        }));
      return read ?? (sure ? [{ ...oper(sure), limited: true, again }] : []);
    };
    const lead = T.cn.pools.map((p) => ({
      id: `pickup:${p.gachaPoolId}`,
      kind: 'pickup',
      names: names(p),
      start: date(p.openTime),
      end: epoch(p.endTime),
      src: page[p.gachaPoolId],
    }));
    // 대상 공지는 중국에서 열리기 며칠 전에 나옴. 열렸는데도 못 읽었으면 알림
    lead.forEach((x, i) => {
      const p = T.cn.pools[i];
      if (who[p.gachaPoolId] || diff(day(now), x.start) >= 230) return;
      if (x.start <= day(now)) x.miss = `중국 픽업 ${p.gachaPoolName}`;
      else if (!x.names.length) x.note = '대상 미공개';
    });
    // 한국 풀은 번호가 다름. 대상 번호가 같거나, 같은 날 연 이벤트의 중국 개최일에 함께 연 풀로 이음
    const cnOf = (p) => {
      const sure = p.limitParam?.limitedCharId ?? p.linkageParam?.guaranteeTarget6Char;
      const a = sure && T.cn.pools.find((c) => (c.limitParam?.limitedCharId ?? c.linkageParam?.guaranteeTarget6Char) === sure);
      if (a) return a;
      const d = date(p.openTime),
        e = Object.keys(T.kr.acts).find(
          (k) => STORY.test(k) && T.cn.acts[k] && Math.abs(diff(date(T.kr.acts[k].startTime), d)) <= 1,
        );
      if (!e) return null;
      return T.cn.pools.find(
        (c) => c.gachaRuleType === p.gachaRuleType && Math.abs(diff(date(c.openTime), date(T.cn.acts[e].startTime))) <= 1,
      );
    };
    const used = new Set(),
      items = T.kr.pools.map((p) => {
        const c = cnOf(p),
          id = c && !used.has(c.gachaPoolId) ? `pickup:${c.gachaPoolId}` : `kr:${p.gachaPoolId}`;
        used.add(c?.gachaPoolId);
        const n = c ? names(c) : [];
        return {
          id,
          kind: 'pickup',
          names: n.length ? n : [p.gachaPoolName],
          ...(!n.length && { miss: `한국 픽업 ${p.gachaPoolName} 의 대상` }),
          start: date(p.openTime),
          end: epoch(p.endTime),
        };
      });
    return { items: [...events('kr'), ...crises('kr'), ...items], ahead: [...events('cn'), ...crises('cn'), ...lead], unread };
  },
};
