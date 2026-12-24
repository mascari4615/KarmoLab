/**
 * 로스트아크: 캐릭터 하나의 아이템 레벨과 전투력, 원정대 캐릭터 목록
 * - 공식 API 에 바뀌지 않는 식별값이 없어 캐릭터 이름이 신원. 이름을 바꾸면 못 따라가고 (갱신 실패로 보임) 새 이름으로 다시 넣어야 함
 * - 남이 옛 이름을 가져간 것은 원정대로 가름: 원정대 레벨이 줄었거나 (줄어들지 않는 값) 다른 캐릭터가 하나도 안 겹치면 다른 사람
 * - 하루 점: lv = 아이템 레벨, power = 전투력. 호출은 추가 = 3, 갱신 = 2. 지난 날은 못 받음
 * - 키 하나에 1분 100번. 몰아서 30번, 그 뒤는 1초에 하나 (어느 1분에도 90번까지). 한꺼번에 멈추면 기다리는 방이 다 잠김
 */
import crypto from 'node:crypto';
import { TransientError, type FetchResult } from '../collect/nexon.ts';
import type { PlayAdapter } from './play.ts';
import type { RiotMeter } from './riot-meter.ts';

export const LOA_KEY = 'LOSTARK_API_KEY';
const API = 'https://developer-lostark.game.onstove.com';
const BURST = 30, SPACING = 1000;
const ROSTER_KEEP = 40;

/** 원정대 캐릭터 하나 */
export interface LoaMate {
  name: string;
  cls: string;
  server: string;
  lv: number;
}

export interface LoaLog {
  /** 원정대 레벨 */
  exp: number;
  title?: string;
  /** 같은 서버 캐릭터, 아이템 레벨이 높은 순 (본인 포함) */
  roster: LoaMate[];
}

/** "1,760.00" -> 1760. 비었거나 숫자가 아니면 null */
export function loaNumber(raw: unknown): number | null {
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return null;
  const n = Number(String(raw).replaceAll(',', ''));
  return Number.isFinite(n) ? n : null;
}

const word = (raw: unknown, max = 40): string => Array.from(String(raw ?? '').replace(/<[^>]*>|[\p{Cc}\p{Cf}]/gu, '').trim()).slice(0, max).join('');
const idOf = (name: string): string => crypto.createHash('sha256').update(name).digest('hex');

export interface LoaOptions {
  fetch: (url: string, init: { headers: Record<string, string> }) => Promise<FetchResult>;
  apiKey: () => string | null;
  meter: RiotMeter;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

export function createLoaAdapter(o: LoaOptions): PlayAdapter {
  const now = o.now ?? Date.now, wait = o.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  /** 지금까지 받은 호출을 1초에 하나씩 보냈다면 끝나는 시각 */
  let booked = 0;

  async function call(path: string): Promise<any> {
    const key = o.apiKey();
    if (!key) throw new Error('no_key');
    o.meter.spend();
    booked = Math.max(booked, now()) + SPACING;
    const early = booked - now() - BURST * SPACING;
    if (early > 0) await wait(early);
    let res: FetchResult;
    try {
      res = await o.fetch(API + path, { headers: { accept: 'application/json', authorization: `bearer ${key}` } });
    } catch {
      throw new TransientError('loa');
    }
    if (res.status === 401 || res.status === 403) throw new Error('no_key');
    if (res.status === 404) return null;
    // 점검 중에는 503
    if (res.status !== 200) throw new TransientError(`loa ${res.status}`);
    return res.json().catch(() => { throw new TransientError('loa json'); });
  }
  /** 없는 캐릭터는 null */
  const profile = async (name: string): Promise<any> => {
    const p = await call(`/armories/characters/${encodeURIComponent(name)}/profiles`);
    return p && word(p.CharacterName) && loaNumber(p.ItemAvgLevel) !== null ? p : null;
  };

  return {
    id: 'loa',
    displayName: '로스트아크',
    get hasKey() {
      return o.apiKey() !== null;
    },
    supportsBackfill: false,
    get callsLeft() {
      return o.meter.left;
    },

    async resolveId(raw) {
      const p = await profile(raw.trim().normalize('NFC'));
      if (!p) return 'missing';
      const id = idOf(word(p.CharacterName));
      return { id, display: id.slice(0, 12) };
    },
    // 하루 점은 pull 이 만듦
    snapshot: async () => null,

    async pull(member, day) {
      // 기다리는 사이 「빼기」를 눌러도 다시 넣는 것으로 읽지 않게 먼저 봄
      const returning = member.hidden;
      const p = await profile(member.name);
      if (!p) return null;
      const old = member.loa, exp = loaNumber(p.ExpeditionLevel) ?? 0;
      const name = word(p.CharacterName), server = word(p.ServerName), title = word(p.Title);
      const list = await call(`/characters/${encodeURIComponent(name)}/siblings`);
      const roster = (Array.isArray(list) ? list : []).flatMap((c: any): LoaMate[] => {
        const lv = loaNumber(c?.ItemAvgLevel);
        return lv !== null && word(c.ServerName) === server ? [{ name: word(c.CharacterName), cls: word(c.CharacterClassName), server, lv }] : [];
      });
      const mates = (old?.roster ?? []).filter((c) => c.name !== name && c.server === server);
      if (old && (exp < old.exp || (mates.length > 0 && !mates.some((c) => roster.some((r) => r.name === c.name))))) {
        if (!returning) return null;
        // 뺐던 이름을 다시 넣음: 이제 그 이름은 다른 사람이라 옛 기록을 안 이음
        member.series = [];
      }
      Object.assign(member, { name, cls: word(p.CharacterClassName), world: server, guild: word(p.GuildName) });
      if (typeof p.CharacterImage === 'string') member.image = p.CharacterImage;
      else delete member.image;
      member.loa = { exp, ...(title ? { title } : {}), roster: roster.sort((a, b) => b.lv - a.lv).slice(0, ROSTER_KEEP) };
      return { d: day, lv: loaNumber(p.ItemAvgLevel)!, rate: null, power: loaNumber(p.CombatPower), union: null };
    },

    progress: (p) => p.lv,
    formatProgress: (p) => p.lv.toFixed(2),
    levelLabel: (p) => p.lv.toFixed(2),
  };
}
