// 명일방주: 엔드필드. 모든 서버가 같은 날 엶. '버전 업데이트 설명' 공지 하나에 그 버전의 픽업과 이벤트가 다 있음
import { stamp, ms, DAY } from '../../core/time.mjs';
import { lines } from '../../core/notice.mjs';
const API = 'https://web-news.gryphline.com/api/bulletin',
  Q = 'lang=ko-kr&code=arknights_endfield_official',
  PAGE = 'https://endfield.gryphline.com/ko-kr/news',
  FACES = 'https://warfarin.wiki/kr/operators', // 한국 이름과 얼굴 그림이 한 장에
  SMALLER = '?x-oss-process=image/resize,w_640/format,webp'; // 표지 원본은 장마다 2MB 안팎
const at = (s) => stamp(s, '+08:00'),
  DATE = String.raw`\d{4}/\d{1,2}/\d{1,2}\s+\d{1,2}:\d{2}`;
const LABEL =
  /^[·•■▪]?\s*(?:(?:헤드헌팅 |신청 |이벤트 |판매 )?(?:개방|이벤트|진행|판매|신청)\s*(?:시간|기간)|업데이트 시간|시즌 업데이트)\s*[:：]\s*(.*)$/;
const HEAD = /^([^「·]{0,24})「(.+?)」\s*(.*)$/; // 앞말, 이름, 뒷말
const DAILY = /출석 체크|이성 보급|증정/; // 날마다 받는 것. 달력에 안 냄

/** 그 줄 아래, 다음 제목 전까지. '■ 이벤트 기간:' 처럼 쌍점이 있으면 제목이 아니라 항목 */
function under(L, i, n) {
  const after = L.slice(i + 1, i + n),
    stop = after.findIndex((x) => /^\d+\.\s*「|^■[^:：]*$/.test(x));
  return stop < 0 ? after : after.slice(0, stop);
}
/** 라벨 뒤의 값. 같은 줄에 없으면 아래 줄에서 Asia 것만 */
function value(L, i, v) {
  if (v) return v;
  let asia = false;
  for (const x of L.slice(i + 1, i + 9)) {
    if (/^[·■]/.test(x) && !/^· ?Asia/.test(x)) break;
    if (/UTC[+-]\d+\s*$/.test(x) && !/\d{4}\//.test(x)) continue;
    const m = /^(?:· ?)?Asia[^:：]*[:：]\s*(.*)$/.exec(x);
    if (m) {
      if (m[1]) return m[1];
      asia = true;
      continue;
    }
    if (/^(?:· ?)?(?:Americas|Amercias|Europe)/.test(x)) {
      asia = false;
      continue;
    }
    if (asia || /^(?:\d{4}\/|「)/.test(x)) return x;
  }
  return '';
}
/** '버전 업데이트 후 ~ 2026/12/23 11:59' → { start, end, endText }. 못 읽으면 null */
function period(text, version) {
  const s = text
      .replace(/\((?:서버 시간|UTC[^)]*)\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    whole = /^(?:「[^」]+」\s*)?버전 기간/.test(s);
  const from = new RegExp(`^(${DATE})`).exec(s) ?? /^(?:「[^」]+」\s*)?버전 (?:업데이트|개방) (?:후|이후)/.exec(s);
  if (!from && !whole) return null;
  const start = from?.[1] ? at(from[1]) : version.start;
  if (whole) return { start, end: null, endText: '버전 끝까지' };
  const rest = s.slice(from[0].length).replace(/^[\s~\-,]*(?:개방(?:되며)?)?[\s,]*/, ''),
    to = new RegExp(`^(${DATE})`).exec(rest);
  if (to) return { start, end: at(to[1]) };
  if (/버전 업데이트 (?:점검 )?전/.test(rest)) return { start, end: null, endText: '버전 끝까지' };
  const count = /(\d)회의?\s*「?특별 허가 헤드헌팅|헤드헌팅」\s*(\d)회/.exec(rest);
  if (count) return { start, end: null, endText: `특별 허가 헤드헌팅 ${count[1] ?? count[2]}회 뒤` };
  return !rest || /상시|장기 개방/.test(rest) ? { start, end: null } : null;
}

export default {
  name: '명일방주: 엔드필드',
  short: '엔필',
  place: 2,
  tone: 'yellow',
  home: PAGE,
  basis: '공식 공지',
  official: { article: '^https://endfield\\.gryphline\\.com/ko-kr/news/\\d+$' },
  notices: `${API}?${Q}&page=1&pageSize=20`,
  app: 6752642477,
  pics: ['https://web-static.hg-cdn.com/upload/image/', 'https://static.warfarin.wiki/v5/charicon/'],
  cycle: true,
  async read(get, now) {
    const list = [],
      unread = [];
    for (let n = 1; n < 40; n++) {
      const L = (await get.json(`${API}?${Q}&page=${n}&pageSize=20`)).data.list;
      list.push(...L);
      if (L.length < 20) break;
    }
    // 표지: 버전은 그 공지의 것, 나머지는 제목에 그 이름이 든 가장 새 공지의 것
    const cover = (x) => (/^https:\/\/web-static\.hg-cdn\.com\/[\w/]+\.(?:jpg|png)$/i.test(x?.cover) ? x.cover + SMALLER : undefined),
      about = (name) =>
        cover(list.filter((x) => x.cover && x.title.includes(`「${name}」`)).sort((a, b) => b.displayTime - a.displayTime)[0]);
    const versions = [];
    for (const x of list
      .filter((x) => /버전 업데이트 설명$/.test(x.title))
      .sort((a, b) => b.displayTime - a.displayTime)
      .slice(0, 8)) {
      const L = lines((await get.json(`${API}/${x.cid}?${Q}`)).data.data),
        src = `${PAGE}/${x.cid}`,
        k = L.findIndex((l) => /업데이트 점검 시간/.test(l)),
        asia = k < 0 ? null : L.slice(k, k + 4).find((l) => /Asia/.test(l)),
        open = asia?.match(new RegExp(DATE, 'g'))?.[1], // 시작 ~ 끝 가운데 끝
        start = open && at(open);
      // 점검은 공지가 올라오는 날. 멀리 벗어나면 다른 줄을 읽은 것
      if (!start || Math.abs(ms(start) - x.displayTime * 1000) > 7 * DAY) {
        unread.push({ id: `version:${x.cid}`, text: `점검 시간을 못 찾음: ${x.title}`, src });
        continue;
      }
      versions.push({ cid: x.cid, art: cover(x), L, src, name: /「([^」]+)」/.exec(x.title)?.[1] ?? '새 버전', start });
    }
    if (!versions.length) throw new Error('버전 공지를 하나도 못 찾음');
    versions.sort((a, b) => (a.start < b.start ? -1 : 1));
    const items = versions.map((v) => ({
      id: `version:${v.cid}`,
      kind: 'version',
      names: [v.name],
      start: v.start,
      end: null,
      art: v.art,
      src: v.src,
    }));
    // 얼굴은 없어도 되는 것. 못 읽으면 이름만
    const wiki = await (async () => get.text(FACES))().catch(() => ''),
      faces = Object.fromEntries(
      (wiki ?? '')
        .split(/(?=https:\/\/static\.warfarin\.wiki\/v\d+\/charicon\/)/)
        .flatMap((s) => {
          const [, url, name] = /^(https:[^"]+\.webp)[\s\S]*?>([^<>]+)<\/span><br\/?><span[^>]*>★/.exec(s) ?? [];
          return name ? [[name, url]] : [];
        }),
    );
    const seen = new Set();
    // 새 공지부터. 지난 버전의 것을 다시 적으면 새 공지의 것을 씀
    for (const v of versions.slice(-2).reverse()) {
      const next = versions[versions.indexOf(v) + 1];
      v.L.forEach((l, i) => {
        const m = LABEL.exec(l);
        if (!m) return;
        // 시즌은 바로 윗줄이 이름이고, 그 위 번호 붙은 제목이 콘텐츠 이름
        const season = /시즌 업데이트\s*[:：]/.test(l),
          above = (re) =>
            v.L.slice(Math.max(0, i - 8), i)
              .findLast((x) => re.test(x))
              ?.match(re)[1];
        let h =
          season && above(/^○\s*「(.+?)」/)
            ? { name: above(/^○\s*「(.+?)」/), sort: '', label: above(/^\d+\.\s*「(.+?)」/) }
            : null;
        for (let j = i - 1; j >= Math.max(0, i - 6) && !h; j--) {
          const x = HEAD.exec(v.L[j]);
          if (x && !/버전 (업데이트|기간)/.test(x[3]) && /헤드헌팅|신청|이벤트|도전|콘텐츠|업데이트|출석/.test(x[0]))
            h = { name: x[2], sort: x[1] + x[3] };
          else if (LABEL.test(v.L[j]) && j < i - 1) break;
        }
        const text = value(v.L, i, m[1]),
          p = period(text, v);
        if (h && (/신청/.test(h.name + h.sort) || DAILY.test(h.name + h.sort))) return;
        if (!h || !p) {
          unread.push({
            id: `line:${v.cid}:${i}`,
            text: `${h?.name ?? v.L[i - 1]?.slice(0, 30)} / ${l}`.slice(0, 140),
            src: v.src,
          });
          return;
        }
        const pickup = /헤드헌팅/.test(h.sort),
          body = under(v.L, i, 8).join(' ');
        const who = pickup
          ? [...body.matchAll(/6성 오퍼레이터\s*[:：]?\s*((?:\[[^\]]+\][,\s]*)+)/g)]
              .filter((x) => /확률/.test(body.slice(Math.max(0, x.index - 10), x.index + x[0].length + 12)))
              .flatMap((x) => [...x[1].matchAll(/\[([^\]]+)\]/g)].map((y) => y[1]))
          : [];
        const kind = pickup ? 'pickup' : season ? 'battle' : 'event',
          id = `${kind}:${h.name}:${p.start.slice(0, 10)}`;
        if (seen.has(id)) return;
        seen.add(id);
        if (!p.end && p.endText === '버전 끝까지' && next) p.end = next.start;
        items.push({
          id,
          kind,
          ...(pickup && /재구축/.test(h.sort) && { label: '재구축' }),
          ...(h.label && { label: h.label }),
          names: who.length
            ? [...new Set(who)].map((text) => ({
                text,
                ...(faces[text] && { img: faces[text] }),
                again: /재구축/.test(h.sort) || (/특별 허가/.test(h.sort) ? false : undefined),
              }))
            : [{ text: h.name, ...(!pickup && !about(h.name) && v.art && { img: v.art }) }],
          ...(pickup && !who.length && { miss: `${h.name} 의 대상` }),
          ...p,
          art: about(h.name),
          src: v.src,
        });
      });
    }
    // 다음 버전: 이번 공지의 '이성 보급' 이 마지막으로 끝나는 날. 지난 버전에서도 그랬는지 함께 셈
    const supply = ({ L }) => {
      const k = L.findIndex((l) => /「이성 보급」.*이벤트/.test(l));
      return (k < 0 ? [] : under(L, k, 12))
        .filter((l) => !/Americas|Amercias|Europe/.test(l))
        .flatMap((l) => [...l.matchAll(new RegExp(`~\\s*(${DATE})`, 'g'))].map((m) => at(m[1]).slice(0, 10)))
        .sort()
        .at(-1);
    };
    const cur = versions.at(-1),
      end = supply(cur),
      past = versions.slice(0, -1).flatMap((v, i) => (supply(v) ? [supply(v) === versions[i + 1].start.slice(0, 10)] : []));
    // 여는 날 이틀에서 닷새 앞의 점검 예고에는 정식 이름과 시각이 있음
    const [soon] = list.filter((x) => /(업데이트 예고|점검 안내)$/.test(x.title)).sort((a, b) => b.displayTime - a.displayTime);
    let start = null;
    if (soon && soon.displayTime * 1000 > ms(cur.start)) {
      const L = lines((await get.json(`${API}/${soon.cid}?${Q}`)).data.data),
        asia = L.find((l) => /^Asia/.test(l))?.match(new RegExp(DATE, 'g'))?.[1];
      if (asia) start = at(asia);
      else unread.push({ id: `soon:${soon.cid}`, text: `점검 시간을 못 찾음: ${soon.title}`, src: `${PAGE}/${soon.cid}` });
    }
    if (start)
      items.push({
        id: `version:${soon.cid}`,
        kind: 'version',
        names: [/「([^」]+)」\s*(?:버전|사전)/.exec(soon.title)?.[1] ?? '새 버전'],
        start,
        end: null,
        note: '점검 예고. 픽업은 여는 날 버전 공지가 나오면 들어옴',
        src: `${PAGE}/${soon.cid}`,
      });
    else if (end)
      items.push({
        id: `version:after:${cur.cid}`,
        kind: 'version',
        names: ['새 버전'],
        start: end,
        end: null,
        guess: `이번 버전 공지의 '이성 보급' 이 끝나는 날. 지난 ${past.length}번 중 ${past.filter(Boolean).length}번 다음 버전 날짜와 같았음. 버전 도중에 옮겨지기도 함. 픽업은 버전 공지가 나오면 들어옴`,
        src: cur.src,
      });
    return { items, unread };
  },
};
