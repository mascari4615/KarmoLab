/**
 * 「이게 나」: 로그인 계정마다 이 방에서 자기 캐릭터와 계정을 고름. 고른 본인 화면에만 보임. 순수 함수만, 저장은 Room.me
 * - 하나만 골라도 같은 사람: 손으로 묶은 것 (people.ts) 과 같은 라이엇 계정의 다른 게임
 * - 라이엇 본인 확인 (claims.ts) 은 고르지 않아도 나. 남이 확인한 계정은 못 고름
 */
import type { Claim } from './claims.ts';
import { leavePerson, type Person } from './people.ts';

/** 방 하나에 고른 것을 저장하는 계정 수. 보기 링크로도 고를 수 있어서 */
export const MAX_ME_ACCOUNTS = 100;
/** 계정 하나가 하루에 바꾸는 횟수. 한 번마다 저장본 전체를 씀 */
export const ME_CHANGES_PER_DAY = 200;

export interface MeMember { pid?: string; hidden?: boolean; riotId?: string; claim?: Claim }
export interface MeRoom { members: MeMember[]; people?: Person[]; me?: Record<string, string[]> }
export type PickResult = 'ok' | 'same' | 'no_member' | 'taken' | 'verified' | 'me_full';

const riot = (m: MeMember) => m.riotId?.toLowerCase();
/** 남이 확인한 라이엇 계정 (확인은 롤토체스 멤버에만 남으므로 같은 계정의 다른 게임도 봄) */
const isTaken = (room: MeRoom, m: MeMember, account: string) => room.members.some((x) => x.claim && x.claim.accountId !== account && (x === m || (riot(m) !== undefined && riot(x) === riot(m))));

/** seeds 와 같은 사람인 멤버. 남이 확인한 계정은 뺌. hidden = 숨긴 멤버도 */
function samePerson(room: MeRoom, account: string, seeds: Iterable<string>, hidden = false): Set<string> {
  const able = room.members.filter((m) => m.pid && (hidden || !m.hidden) && !isTaken(room, m, account));
  const wanted = new Set(seeds), out = new Set(able.filter((m) => wanted.has(m.pid!)).map((m) => m.pid!));
  for (let before = -1; before !== out.size;) {
    before = out.size;
    const ids = new Set(able.filter((m) => out.has(m.pid!) && riot(m)).map(riot));
    const near = new Set((room.people ?? []).filter((p) => p.members.some((id) => out.has(id))).flatMap((p) => p.members));
    for (const m of able) if (near.has(m.pid!) || (riot(m) && ids.has(riot(m)))) out.add(m.pid!);
  }
  return out;
}

/** ids = 나, sure = 그중 본인 확인으로 정해져 끌 수 없는 것 */
export function mineOf(room: MeRoom, account: string): { ids: Set<string>; sure: Set<string> } {
  const claimed = room.members.filter((m) => m.pid && m.claim?.accountId === account).map((m) => m.pid!);
  return { ids: samePerson(room, account, [...claimed, ...(room.me?.[account] ?? [])]), sure: samePerson(room, account, claimed) };
}

/** 고르기와 끄기. 끄면 같은 사람으로 이어진 것까지 꺼짐. room.me 를 고침 */
export function pickMe(room: MeRoom, account: string, pid: string, on: boolean): PickResult {
  const member = room.members.find((m) => m.pid === pid && !m.hidden);
  if (!member) return 'no_member';
  if (isTaken(room, member, account)) return 'taken';
  const now = mineOf(room, account);
  if (now.ids.has(pid) === on) return 'same';
  if (!on && now.sure.has(pid)) return 'verified';
  const mine = room.me?.[account] ?? [];
  if (on && !mine.length && Object.keys(room.me ?? {}).length >= MAX_ME_ACCOUNTS) return 'me_full';
  const alive = new Set(room.members.map((m) => m.pid));
  const next = on ? [...mine.filter((id) => alive.has(id)), pid] : mine.filter((id) => !samePerson(room, account, [id], true).has(pid));
  setMine(room, account, next);
  return 'ok';
}

function setMine(room: MeRoom, account: string, ids: string[]): void {
  const { [account]: _, ...rest } = room.me ?? {};
  const next = ids.length ? { ...rest, [account]: ids } : rest;
  if (Object.keys(next).length) room.me = next;
  else delete room.me;
}

/** 합쳐진 계정은 고른 것과 본인 확인을 옮기고, 지워진 계정 (to 없음) 은 지움. 바뀌었으면 true */
export function moveMe(room: MeRoom, from: string, to: string | null): boolean {
  const mine = room.me?.[from], claimed = room.members.filter((m) => m.claim?.accountId === from);
  if (mine) {
    setMine(room, from, []);
    if (to) setMine(room, to, [...new Set([...(room.me?.[to] ?? []), ...mine])]);
  }
  for (const m of claimed) {
    if (to) m.claim!.accountId = to;
    else {
      // 확인으로 들어간 묶음에서도 뺌 (store.claim 의 풀기와 같음)
      if (m.claim!.joined && room.people) room.people = leavePerson(room.people, m.pid!);
      delete m.claim;
    }
  }
  if (!room.people?.length) delete room.people;
  return Boolean(mine) || claimed.length > 0;
}
