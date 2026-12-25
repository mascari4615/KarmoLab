// 블루 아카이브. 일본 표와 한국 표가 같은 저장소의 두 가지 (jp, global) 에 있음
// 표의 시작 11:00 은 점검이 시작하는 시각이라 시작은 날짜만 씀
import { stamp, ms, DAY } from '../../core/time.mjs';
const TABLE = 'https://raw.githubusercontent.com/electricgoat/ba-data',
  NAME = 'https://schaledb.com/data/kr',
  PIC = 'https://schaledb.com/images';
const at = (s) => stamp(s, '+09:00'),
  from = (s) => at(s).slice(0, 10),
  forever = (s) => !s || s.startsWith('2099'),
  newest = (rows) =>
    JSON.stringify(rows)
      .match(/20(?!99)\d\d-\d\d-\d\d(?= \d\d:)/g)
      ?.sort()
      .at(-1) ?? '';
const GROUND = { Outdoor: '야외', Indoor: '실내', Street: '시가지' },
  SELECT = { SelectPickupFesGacha: '페스 선택 모집', SelectPickupLimitedGacha: '한정 선택 모집' }; // 학생을 직접 고르는 모집
const TEST = { Shooting: '사격', Defense: '방어', Destruction: '돌파', Escort: '호위' };
const ALIAS = {
  shirokuro: '시로&쿠로',
  kaitenger: 'KAITEN FX Mk.0',
  perorozilla: '페로로지라',
  hod: '호드',
  goz: '고즈',
  en0008: '세트의 분노',
  en0009: '호크마',
  en0011: '티페레트',
};

export default {
  name: '블루 아카이브',
  short: '블아',
  place: 1,
  tone: 'blue',
  home: 'https://forum.nexon.com/bluearchive/board_list?board=1018',
  basis: '한국 게임 데이터에 등록된 날짜',
  rule: 'shrinking',
  leadName: '일본',
  official: {
    article: '^https://forum\\.nexon\\.com/bluearchive/board_view\\?board=1018&thread=(\\d+)$',
    read: 'https://forum.nexon.com/api/v1/thread/$1?alias=bluearchive', // 포럼의 글은 화면을 그리는 스크립트가 따로 받아 옴
    must: { boardId: '1018' },
    posted: 'createDate',
  },
  notices:
    'https://forum.nexon.com/api/v1/board/1018/threads?alias=bluearchive&pageNo=1&paginationType=PAGING&pageSize=15&blockSize=5&hideType=WEB',
  app: 1571873795,
  pics: ['student/collection', 'stage', 'eventlogo', 'raid/icon', 'enemy'].map((d) => `${PIC}/${d}/`),
  async read(get) {
    // 저장소가 표마다 다른 때에 Excel 에서 DB 로 옮기고 옛 파일은 멈춘 채 남겨 둠 (2025년에 네 번, 2026년에 한 번). 더 뒤 날짜까지 있는 쪽을 읽음
    const table = async (branch, n) => {
      const from = async (dir) => {
          const j = await get.json(`${TABLE}/${branch}/${dir}/${n}ExcelTable.json`);
          return j.DataList ?? j;
        },
        [db, excel] = await Promise.all([from('DB'), from('Excel').catch(() => [])]);
      return newest(excel) > newest(db) ? excel : db;
    };
    // 이름 표가 막혀도 날짜는 알 수 있음. 이름은 지난 기록의 것이 남음
    const unread = [],
      named = (n, none) =>
        get.json(`${NAME}/${n}.min.json`).catch((e) => {
          unread.push({ id: `names:${n}`, text: `이름 표를 못 읽음: ${e.message}`, net: e.net });
          return none;
        });
    const [students, words, raids] = await Promise.all([
      named('students', {}),
      named('localization', { EventName: {} }),
      named('raids', { Raid: [] }),
    ]);
    const who = (id) => students[id]?.Name,
      bare = (c) => c.toLowerCase().replace(/^raid/, '');
    const boss = (group) => {
      const [code, ground] = group.replace(/_(Light|Heavy|Elastic)Armor|_Unarmed/g, '').split('_'),
        r = raids.Raid.find((x) => bare(x.DevName) === bare(code) || x.Name === ALIAS[bare(code)]);
      const name = raids.Raid.length ? (ALIAS[bare(code)] ?? r?.Name) : undefined, // 지형을 모른 채 이름만 바뀌지 않게
        g = GROUND[ground] ?? GROUND[r?.Terrain?.[0]];
      return {
        code: bare(code),
        names: name
          ? [
              {
                text: g ? `${name} (${g})` : name,
                ...(g && { short: name }),
                img: [...new Set([r?.DevName ?? code, code])].map((c) => `${PIC}/raid/icon/Icon_${c}.png`),
              },
            ]
          : [],
        ...(!name && { miss: `보스 ${code}` }),
      };
    };
    // 신규인지는 일본에서 처음 나온 날로 가림
    const first = {};
    for (const x of await table('jp', 'ShopRecruit'))
      for (const i of x.InfoCharacterId ?? [])
        if (x.SalePeriodFrom && !(first[i] <= x.SalePeriodFrom)) first[i] = x.SalePeriodFrom;
    const server = async (b) => {
      const out = [],
        jp = b === 'jp';
      // 픽업: 번호가 서로 달라 학생으로 이음. 한국이 두 기간을 합치거나 쪼개므로 학생마다 한 건
      const seen = new Map();
      for (const x of await table(b, 'ShopRecruit')) {
        if (
          x.IsNewbie ||
          forever(x.SalePeriodFrom) ||
          forever(x.SalePeriodTo) ||
          !/^(Pickup|Limited|Fes|SelectPickup.*)Gacha$/.test(x.CategoryType)
        )
          continue;
        const start = from(x.SalePeriodFrom),
          end = at(x.SalePeriodTo),
          sel = SELECT[x.CategoryType];
        if (sel) {
          seen.set(`select:${sel}:${start}`, {
            kind: 'pickup',
            same: `select:${sel}`,
            names: [{ text: sel }],
            start,
            end,
          });
          continue;
        }
        for (const i of x.InfoCharacterId ?? []) {
          const id = `pickup:${i}:${start}`,
            old = seen.get(id),
            text = who(i);
          const fresh = first[i] && (jp ? first[i] === x.SalePeriodFrom : ms(at(first[i])) > ms(start) - 200 * DAY);
          seen.set(id, {
            kind: 'pickup',
            same: `pickup:${i}`,
            ...(!text && { miss: `학생 ${i}` }),
            names: !text
              ? []
              : [
                  {
                    text,
                    limited: old?.names[0]?.limited || /Limited|Fes/.test(x.CategoryType) || undefined,
                    again: !fresh,
                    img: `${PIC}/student/collection/${i}.webp`,
                  },
                ],
            start,
            end: old && ms(old.end) > ms(end) ? old.end : end,
          });
        }
      }
      for (const [id, x] of seen) out.push({ id: `${b}:${id}`, ...x });
      // 이벤트: 번호가 같음. 90만대는 상설화, 한 주짜리 미니 이벤트는 이름이 표에 없어 뺌
      const rows = Object.groupBy(await table(b, 'EventContentSeason'), (x) => x.EventContentId);
      for (const [n, L] of Object.entries(rows)) {
        if (n >= 900000 || L.some((x) => /MiniEvent|SeasonalEvent/.test(x.EventContentType))) continue;
        // 줄마다 끝이 다름 (교환소는 더 늦게 닫음). 스테이지가 닫히는 때를 쓰고, 스테이지를 계속 열어 두면 나머지 가운데 가장 늦은 것
        const real = L.filter((x) => !forever(x.EventContentCloseTime)).sort((x, y) =>
            x.EventContentCloseTime < y.EventContentCloseTime ? 1 : -1,
          ),
          x = real.find((x) => x.EventContentType === 'Stage') ?? real[0];
        if (!x) continue;
        const text = words.EventName[n % 10000]?.replace(/\s*　\s*/g, ' '),
          short = text?.replace(/\s*~[^~]+~\s*/, ' ').trim();
        out.push({
          id: `event:${n}`,
          kind: 'event',
          ...(!text && { miss: `이벤트 ${n}` }),
          names: text ? [{ text, ...(short && short !== text && { short }), again: n >= 10000 || undefined }] : [],
          start: from(x.EventContentOpenTime),
          end: at(x.EventContentCloseTime),
          // 새 이벤트의 한국어 로고는 한국에서 열 무렵에 생김. 그 전에는 일본어 로고
          art: `${PIC}/stage/event_${n % 10000}.webp`,
          logo: ['Kr', 'Jp'].map((l) => `${PIC}/eventlogo/${n % 10000}_${l}.webp`),
        });
      }
      // 전투: 총력전만 회차가 서로 달라 보스로 이음. 마지막 줄의 보스가 앞줄과 같으면 아직 안 정해진 자리채움
      const battle = async (name, label, group, id, s, e, extra = () => ({})) => {
        let prev = null;
        const L = await table(b, name);
        L.forEach((x, i) => {
          const k = boss(group(x)),
            blank = i === L.length - 1 && k.code === prev;
          prev = k.code;
          if (forever(x[e])) return;
          out.push({
            id: id(x),
            ...(label === '총력전' && !blank && { same: `raid:${k.code}` }),
            kind: 'battle',
            label,
            names: blank ? [] : k.names,
            ...(blank ? { note: '보스 미정' } : k.miss && { miss: k.miss }),
            start: from(x[s]),
            end: at(x[e]),
            ...extra(x),
          });
        });
      };
      await battle(
        'RaidSeasonManage',
        '총력전',
        (x) => x.OpenRaidBossGroup[0],
        (x) => `${b}:raid:${x.SeasonId}`,
        'SeasonStartData',
        'SeasonEndData',
      );
      await battle(
        'EliminateRaidSeasonManage',
        '대결전',
        (x) => x.OpenRaidBossGroup01,
        (x) => `eliminate:${x.SeasonId}`,
        'SeasonStartData',
        'SeasonEndData',
      );
      await battle(
        'MultiFloorRaidSeasonManage',
        '제약해제결전',
        (x) => x.OpenRaidBossGroupId,
        (x) => `floor:${x.SeasonId}`,
        'SeasonStartDate',
        'SeasonEndDate',
      );
      const room = Object.fromEntries(
        (await table(b, 'TimeAttackDungeon')).map((x) => [
          x.Id,
          TEST[x.TimeAttackDungeonType] && {
            text: TEST[x.TimeAttackDungeonType],
            ...(x.IconPath && { img: `${PIC}/enemy/${x.IconPath.split('/').at(-1).toLowerCase()}.webp` }),
          },
        ]),
      );
      for (const x of await table(b, 'TimeAttackDungeonSeasonManage'))
        out.push({
          id: `test:${x.Id}`,
          kind: 'battle',
          label: '종합전술시험',
          names: room[x.DungeonId] ? [room[x.DungeonId]] : [],
          ...(!room[x.DungeonId] && { miss: `시험 ${x.DungeonId}` }),
          start: from(x.StartDate),
          end: at(x.EndDate),
        });
      return out;
    };
    return { items: await server('global'), ahead: await server('jp'), unread };
  },
};
