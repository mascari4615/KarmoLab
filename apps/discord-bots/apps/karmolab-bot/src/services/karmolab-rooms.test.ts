/**
 * 같이 쓰기. 방 (TASK-KL-180).
 *
 * 여기가 틀리면 **유령 커서가 남거나 남의 커서가 안 사라진다**. 화면에는 아무 오류도 안 뜨고
 * 누가 계속 있는 것처럼 보인다. 그래서 나감, 조용함, 좌표 자르기를 눈으로 박는다.
 */
import { describe, it, expect } from 'vitest';
import { KarmolabRoomStore, IDLE_MS, MAX_TABS_PER_VISITOR, colorFor, type RoomEvent } from './karmolab-rooms';

const who = (id: string, name = id) => ({ id, name, handle: null });

describe('방 (KL-180)', () => {
  it('들어오면 남들에게 알리고, 나가면 사라진다', () => {
    const rooms = new KarmolabRoomStore();
    const seen: string[] = [];
    rooms.subscribe('pet', (event) => seen.push(`${event.type}`));

    rooms.join('pet', who('a'));
    rooms.join('pet', who('b'));
    expect(rooms.members('pet').map((m) => m.id).sort()).toEqual(['a', 'b']);

    rooms.leave('pet', 'a');
    expect(rooms.members('pet').map((m) => m.id)).toEqual(['b']);
    expect(seen).toEqual(['join', 'join', 'leave']);
  });

  it('같은 창이 다시 들어와도 커서가 둘이 되지 않는다 (새로고침)', () => {
    const rooms = new KarmolabRoomStore();
    rooms.join('pet', who('a', '카르모'));
    rooms.join('pet', who('a', '카르모2'));
    const members = rooms.members('pet');
    expect(members).toHaveLength(1);
    expect(members[0].name).toBe('카르모2');
  });

  it('조용하면 나간 것으로 본다. 창을 닫을 때 인사 안 하는 브라우저가 있다', () => {
    const rooms = new KarmolabRoomStore();
    const t0 = Date.now();
    rooms.join('pet', who('a'), t0);
    rooms.join('pet', who('b'), t0);
    rooms.move('pet', 'b', 0.5, 0.5, true, t0 + IDLE_MS);

    const later = t0 + IDLE_MS + 1;
    expect(rooms.members('pet', later).map((m) => m.id)).toEqual(['b']);
  });

  it('좌표는 0~1 로 자른다. 이상한 값이 남의 화면에서 커서를 날려 버리지 않게', () => {
    const rooms = new KarmolabRoomStore();
    rooms.join('pet', who('a'));
    rooms.move('pet', 'a', 5, -3, true);
    const me = rooms.members('pet')[0];
    expect(me.x).toBe(1);
    expect(me.y).toBe(0);
  });

  it('안 들어온 창의 좌표는 버린다', () => {
    const rooms = new KarmolabRoomStore();
    expect(rooms.move('pet', 'ghost', 0.1, 0.1, true)).toBe(false);
  });

  it('방 인원엔 상한이 없다 (사용자 요구). 한 사람의 창 수만 막는다', () => {
    const rooms = new KarmolabRoomStore();
    for (let i = 0; i < 50; i += 1) rooms.join('pet', { id: `v${i}:tab`, name: `n${i}`, handle: null, visitorKey: `v${i}` });
    expect(rooms.members('pet')).toHaveLength(50);

    for (let i = 0; i < MAX_TABS_PER_VISITOR; i += 1) {
      expect(rooms.join('pet', { id: `spam:t${i}`, name: 's', handle: null, visitorKey: 'spam' })).not.toBeNull();
    }
    expect(rooms.join('pet', { id: 'spam:over', name: 's', handle: null, visitorKey: 'spam' })).toBeNull();
  });

  it('창 이름표가 IP 열쇠와 달라도 상한이 걸리고, 그 열쇠는 밖으로 안 나간다', () => {
    const rooms = new KarmolabRoomStore();
    for (let i = 0; i < MAX_TABS_PER_VISITOR; i += 1) rooms.join('pet', { id: `dev${i}:t`, name: 's', handle: null, visitorKey: 'ip' });
    expect(rooms.join('pet', { id: 'devX:t', name: 's', handle: null, visitorKey: 'ip' })).toBeNull();
    expect(JSON.stringify(rooms.members('pet'))).not.toContain('visitorKey');
  });

  it('색은 이름에서 나온다. 같은 사람은 어느 방에서든 같은 색', () => {
    expect(colorFor('karmo')).toBe(colorFor('karmo'));
    expect(colorFor('karmo')).not.toBe(colorFor('ring'));
  });

  it('아무도 없고 아무도 안 보면 방 자체가 사라진다 (메모리에만 산다)', () => {
    const rooms = new KarmolabRoomStore();
    rooms.join('pet', who('a'));
    rooms.leave('pet', 'a');
    expect(rooms.snapshot()).toEqual([]);
  });
});

describe('한 창에 연결이 둘 겹칠 때 (다시 붙기)', () => {
  const watched = () => {
    const rooms = new KarmolabRoomStore();
    const seen: string[] = [];
    rooms.subscribe('pet', (event) => seen.push(event.type));
    return { rooms, seen };
  };

  it('새 연결이 붙은 뒤 옛 연결이 늦게 닫혀도 그 사람은 남고, 마지막 연결이 닫히면 바로 나간다', () => {
    const { rooms, seen } = watched();
    const older = {};
    const newer = {};
    rooms.join('pet', { ...who('a'), conn: older });
    rooms.join('pet', { ...who('a'), conn: newer });

    rooms.leave('pet', 'a', older);
    rooms.leave('pet', 'a', older); // close 와 error 로 두 번 불리는 판
    expect(rooms.members('pet').map((m) => m.id)).toEqual(['a']);
    expect(rooms.move('pet', 'a', 0.1, 0.1, true)).toBe(true);
    expect(seen).toEqual(['join', 'move']);

    rooms.leave('pet', 'a', newer);
    expect(rooms.members('pet')).toEqual([]);
    expect(seen).toEqual(['join', 'move', 'leave']);
  });

  it('조용해서 지워졌다 다시 들어온 사람을, 지워지기 전 연결이 닫히며 또 내보내지 않는다', () => {
    const { rooms, seen } = watched();
    const older = {};
    const newer = {};
    const t0 = Date.now();
    rooms.join('pet', { ...who('a'), conn: older }, t0);
    rooms.members('pet', t0 + IDLE_MS + 1);
    rooms.join('pet', { ...who('a'), conn: newer }, t0 + IDLE_MS + 2);
    rooms.leave('pet', 'a', older);
    expect(rooms.members('pet', t0 + IDLE_MS + 3).map((m) => m.id)).toEqual(['a']);
    expect(seen).toEqual(['join', 'leave', 'join']);
  });

  it('겹친 연결은 창 하나로 센다. 상한도 이름표 모양도 그대로', () => {
    const rooms = new KarmolabRoomStore();
    const conns = Array.from({ length: MAX_TABS_PER_VISITOR }, () => ({}));
    conns.forEach((conn, i) => rooms.join('pet', { ...who(`t${i}`), visitorKey: 'ip', conn }));
    const again = {};
    const me = rooms.join('pet', { ...who('t0'), visitorKey: 'ip', conn: again });
    expect(me).not.toBeNull();
    expect(Object.keys(me!)).not.toContain('conns');
    expect(rooms.join('pet', { ...who('over'), visitorKey: 'ip', conn: {} })).toBeNull();

    rooms.leave('pet', 't0', conns[0]);
    expect(rooms.join('pet', { ...who('over'), visitorKey: 'ip', conn: {} })).toBeNull();
    rooms.leave('pet', 't0', again);
    expect(rooms.join('pet', { ...who('over'), visitorKey: 'ip', conn: {} })).not.toBeNull();
  });

  it('듣기 끊기가 두 번 불려도 그 사이 새로 선 방을 안 지운다', () => {
    const rooms = new KarmolabRoomStore();
    const off = rooms.subscribe('pet', () => {});
    off();
    rooms.join('pet', who('b'));
    off();
    expect(rooms.members('pet').map((m) => m.id)).toEqual(['b']);
  });
});

describe('글 기준 자리 (change.copresence-hardening 4단계)', () => {
  it('실어 보내면 그대로 흐르고, 안 보내면 없는 것으로 남는다', () => {
    const rooms = new KarmolabRoomStore();
    const seen: RoomEvent[] = [];
    rooms.join('pet', { id: 'a', name: '카르모', handle: null });
    rooms.subscribe('pet', (event) => seen.push(event));
    rooms.move('pet', 'a', 0.5, 0.5, true, Date.now(), { dx: 0.2, dy: 3 });
    const moved = seen.find((e) => e.type === 'move');
    expect(moved).toMatchObject({ dx: 0.2, dy: 1 }); // 1 밖은 자른다
    rooms.move('pet', 'a', 0.5, 0.5, true);
    expect(rooms.members('pet')[0]).toMatchObject({ dx: null, dy: null });
  });
});
