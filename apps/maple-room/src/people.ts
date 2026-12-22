/**
 * 사람 묶음: 한 사람의 캐릭터와 계정 (메이플, 롤토체스) 을 방 안에서 손으로 묶음. 순수 함수만. 저장은 Room.people
 * - 넥슨은 남의 계정 캐릭터 목록을 안 줌 (2026-12-23 문서 확인). 유니온 챔피언의 캐릭터 이름만 후보로 추천
 * - 멤버는 한 묶음에만. 둘 미만이 남은 묶음은 없어짐
 */
export interface Person {
  id: string;
  name: string;
  /** 멤버 공개 id */
  members: string[];
}

const NAME_MAX = 20;
// 제어 문자와 서식 문자 (양방향 뒤집기 등) 제거
const cleanName = (raw: string): string => Array.from(raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()).slice(0, NAME_MAX).join('').trim();

/** 묶음에서 빼기 */
export const leavePerson = (people: Person[], pid: string): Person[] =>
  people.map((p) => ({ ...p, members: p.members.filter((m) => m !== pid) })).filter((p) => p.members.length > 1);

/** pid 를 target 과 같은 사람으로. target 이 묶음에 없으면 target 이름으로 새 묶음. newId = 새 묶음 id */
export function joinPerson(people: Person[], pid: string, target: { pid: string; name: string }, newId: string): Person[] {
  const to = people.find((p) => p.members.includes(target.pid));
  if (pid === target.pid || to?.members.includes(pid)) return people;
  const rest = leavePerson(people, pid);
  if (to) return rest.map((p) => (p.id === to.id ? { ...p, members: [...p.members, pid] } : p));
  return [...rest, { id: newId, name: cleanName(target.name) || '이름 없음', members: [target.pid, pid] }];
}

/** 같은 사람으로 확인된 둘. 묶음이 있으면 통째로 합치고 (이름은 b 쪽 먼저) 아무도 빼지 않음 */
export function unitePeople(people: Person[], a: { pid: string; name: string }, b: { pid: string; name: string }, newId: string): Person[] {
  const from = people.find((p) => p.members.includes(a.pid)), to = people.find((p) => p.members.includes(b.pid));
  if (!from) return joinPerson(people, a.pid, b, newId);
  if (!to) return joinPerson(people, b.pid, a, newId);
  if (from === to) return people;
  return people.filter((p) => p !== from).map((p) => (p === to ? { ...p, members: [...p.members, ...from.members] } : p));
}

/** 묶음 이름 바꾸기. 빈 이름이나 묶음이 없으면 null */
export function renamePerson(people: Person[], pid: string, raw: string): Person[] | null {
  const name = cleanName(raw);
  if (!name || !people.some((p) => p.members.includes(pid))) return null;
  return people.map((p) => (p.members.includes(pid) ? { ...p, name } : p));
}

/** 유니온 챔피언 응답 -> 캐릭터 이름과 직업. 자기 자신과 모양이 다른 값은 뺌 */
export function championsOf(json: Record<string, unknown> | null, self: string): Array<{ name: string; cls: string }> {
  const list: unknown[] = Array.isArray(json?.union_champion) ? json.union_champion : [];
  const out = new Map<string, { name: string; cls: string }>();
  for (const it of list) {
    const c = it as { champion_name?: unknown; champion_class?: unknown } | null;
    if (typeof c?.champion_name === 'string' && c.champion_name && c.champion_name !== self) out.set(c.champion_name, { name: c.champion_name, cls: typeof c.champion_class === 'string' ? c.champion_class : '' });
  }
  return [...out.values()];
}
