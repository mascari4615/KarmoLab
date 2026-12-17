/**
 * 메이플 친구방 저장소. 방 하나에 닉네임 여럿, 멤버마다 하루 한 점.
 * - 과거는 넥슨 날짜별 조회로 거슬러 채움 (캐릭터 생성일이 하한)
 * - 오늘 점은 실시간 값, 갱신마다 덮어씀. 날이 지나면 날짜별 값으로 교체
 * - 같은 방 작업은 하나씩 (busy 잠금). 잠금은 첫 await 전에 걸어 동시 요청 경합 차단
 * - 저장은 JSON 파일 하나, 임시 파일 뒤 rename
 * - 편집 키 = 방 생성 때 한 번만 알려 줌. 저장은 sha256 해시만
 * - 멤버 빼기 = 숨김. 기록은 남김, 갱신 대상에서 제외
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { kstDate, type CharacterMeta, type NexonMapleClient, type Point } from './collect/nexon.ts';

/** 방 수 상한. 넥슨 키 하루 약 1000회 한도 기준 (사용자 결정 2026-12-18) */
export const MAX_ROOMS = 20;
/** 방당 보이는 멤버 상한 */
export const MAX_MEMBERS_PER_ROOM = 12;
/** 숨김 포함 저장 멤버 상한. 숨김 뒤 재추가 반복으로 파일이 불어나는 것 차단 */
export const MAX_STORED_MEMBERS_PER_ROOM = 24;
/** 처음 넣을 때 거슬러 올라가는 최대 일수. 하루 3회 호출, 30일이면 약 90회 */
export const BACKFILL_DAYS = 30;
/** 수동 갱신 간격 */
export const REFRESH_COOLDOWN_MS = 60_000;
/** 방을 열 때 자동 갱신하는 기준 (마지막 갱신 뒤 경과) */
export const AUTO_REFRESH_AFTER_MS = 6 * 3600e3;
const DAY_MS = 86400e3;

export interface Member extends CharacterMeta {
  id: string;
  series: Point[];
  /** 방에서 뺀 멤버. 기록 보존, 보기 링크에 안 보임 */
  hidden?: boolean;
}

export interface Room {
  code: string;
  name: string;
  createdAt: number;
  refreshedAt: number;
  /** 마지막 멤버 추가 시각. 자동 갱신 판정에만 사용 (추가 직후 같은 값 재조회 방지) */
  lastAddedAt?: number;
  /** 편집 키 sha256 hex */
  editKeyHash: string;
  members: Member[];
}

interface State {
  version: 1;
  rooms: Record<string, Room>;
}

export type AddMemberError = 'no_room' | 'full' | 'not_found' | 'duplicate' | 'busy';
export type RefreshError = 'no_room' | 'busy' | 'cooldown';

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;

export const isValidRoomCode = (raw: unknown): raw is string => typeof raw === 'string' && /^[a-z0-9]{10}$/.test(raw);
export const isValidEditKey = (raw: unknown): raw is string => typeof raw === 'string' && /^[a-f0-9]{32}$/.test(raw);
/** 멤버 id = ocid 앞 12자. 조회 키로만 쓰고 화면에 안 넣음 */
export const isValidMemberId = (raw: unknown): raw is string => typeof raw === 'string' && /^[\p{L}\p{N}_-]{1,32}$/u.test(raw);

/** 메이플 닉네임 = 한글, 영문, 숫자 1~12자. 공백, 기호, 제어 문자 거절 */
export const isValidNickname = (raw: unknown): raw is string =>
  typeof raw === 'string' && /^[\p{L}\p{N}]{1,12}$/u.test(raw.trim());

export const cleanRoomName = (raw: unknown): string => {
  const text = typeof raw === 'string' ? raw.replace(CONTROL_CHARS, '').trim().slice(0, 30) : '';
  return text || '친구방';
};

const hashKey = (key: string): string => crypto.createHash('sha256').update(key).digest('hex');

export class MapleRoomStore {
  private state: State;
  /** 방 코드 -> 진행 중 작업. 같은 방 작업 겹침 방지 */
  private readonly busy = new Map<string, Promise<void>>();
  private readonly client: NexonMapleClient;
  private readonly statePath: string;
  private readonly now: () => number;

  constructor(client: NexonMapleClient, statePath: string, now: () => number = () => Date.now()) {
    this.client = client;
    this.statePath = statePath;
    this.now = now;
    this.state = this.load();
  }

  get hasKey(): boolean {
    return this.client.hasKey;
  }

  private load(): State {
    if (!fs.existsSync(this.statePath)) return { version: 1, rooms: {} };
    try {
      const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf-8')) as Partial<State>;
      return { version: 1, rooms: parsed.rooms ?? {} };
    } catch (error) {
      // 깨진 저장본은 덮어쓰기 전에 옆으로 보존
      const aside = `${this.statePath}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(this.statePath, aside);
      } catch {
        /* 보존 실패해도 시작은 계속 */
      }
      console.error(`[maple-room] 저장본 읽기 실패, 빈 상태로 시작. 원본 보존 위치: ${aside}`, error);
      return { version: 1, rooms: {} };
    }
  }

  private save(): void {
    const tmp = `${this.statePath}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.state));
      fs.renameSync(tmp, this.statePath);
    } catch (error) {
      console.error('[maple-room] 저장 실패:', error);
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* 임시 파일 정리 실패 무시 */
      }
    }
  }

  isBusy(code: string): boolean {
    return this.busy.has(code);
  }

  /** 시험과 종료 때 진행 중 작업 대기 */
  async idle(code: string): Promise<void> {
    while (this.busy.has(code)) await this.busy.get(code);
  }

  getRoom(code: string): Room | null {
    return Object.hasOwn(this.state.rooms, code) ? this.state.rooms[code] : null;
  }

  /** 편집 키 확인. 길이 고정 해시 비교라 timingSafeEqual 가능 */
  canEdit(code: string, key: unknown): boolean {
    const room = this.getRoom(code);
    if (!room || !isValidEditKey(key) || typeof room.editKeyHash !== 'string') return false;
    const want = Buffer.from(room.editKeyHash, 'hex');
    const got = Buffer.from(hashKey(key), 'hex');
    return want.length === got.length && crypto.timingSafeEqual(want, got);
  }

  /** 편집 키는 여기서만 평문으로 나감 */
  createRoom(name: unknown): { room: Room; editKey: string } | 'full' {
    if (Object.keys(this.state.rooms).length >= MAX_ROOMS) return 'full';
    let code = '';
    do code = crypto.randomBytes(8).toString('hex').slice(0, 10);
    while (Object.hasOwn(this.state.rooms, code));
    const editKey = crypto.randomBytes(16).toString('hex');
    const room: Room = { code, name: cleanRoomName(name), createdAt: this.now(), refreshedAt: 0, editKeyHash: hashKey(editKey), members: [] };
    this.state.rooms[code] = room;
    this.save();
    return { room, editKey };
  }

  /** 잠금을 지금 걸고, 놓는 함수를 돌려줌 */
  private lock(code: string): { release: () => void; hold: (job: Promise<void>) => void } {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    this.busy.set(code, gate);
    return {
      release: () => {
        if (this.busy.get(code) === gate) this.busy.delete(code);
        release();
      },
      hold: (job) => {
        const tracked = job.finally(() => {
          if (this.busy.get(code) === tracked) this.busy.delete(code);
          release();
        });
        this.busy.set(code, tracked);
      },
    };
  }

  /** 닉네임을 방에 넣음. 숨긴 멤버면 다시 보이게. 실시간 한 점은 바로, 과거 채우기는 뒤에서 */
  async addMember(code: string, nickname: string): Promise<{ ok: true; member: Member } | { ok: false; error: AddMemberError }> {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'no_room' };
    if (room.members.filter((m) => !m.hidden).length >= MAX_MEMBERS_PER_ROOM) return { ok: false, error: 'full' };
    if (this.busy.has(code)) return { ok: false, error: 'busy' };
    const guard = this.lock(code);
    let handedOff = false;
    try {
      const ocid = await this.client.ocid(nickname.trim());
      if (!ocid) return { ok: false, error: 'not_found' };
      const id = ocid.slice(0, 12);
      const existing = room.members.find((m) => m.id === id);
      if (existing && !existing.hidden) return { ok: false, error: 'duplicate' };
      if (existing) {
        // 숨긴 멤버 복귀. 빈 기간은 다음 갱신이 채움
        delete existing.hidden;
        this.save();
        return { ok: true, member: existing };
      }
      if (room.members.length >= MAX_STORED_MEMBERS_PER_ROOM) return { ok: false, error: 'full' };
      const live = await this.client.point(ocid);
      if (!live) return { ok: false, error: 'not_found' };
      live.point.d = kstDate(this.now());
      const member: Member = { id, ...live.meta, series: [live.point] };
      room.lastAddedAt = this.now();
      room.members.push(member);
      this.save();
      guard.hold(this.backfill(member, ocid));
      handedOff = true;
      return { ok: true, member };
    } finally {
      if (!handedOff) guard.release();
    }
  }

  /** 멤버 숨김과 복귀. 기록은 지우지 않음 */
  setHidden(code: string, id: string, hidden: boolean): 'ok' | 'no_room' | 'no_member' | 'full' {
    const room = this.getRoom(code);
    if (!room) return 'no_room';
    const member = room.members.find((m) => m.id === id);
    if (!member) return 'no_member';
    if (!hidden && member.hidden && room.members.filter((m) => !m.hidden).length >= MAX_MEMBERS_PER_ROOM) return 'full';
    if (hidden) member.hidden = true;
    else delete member.hidden;
    this.save();
    return 'ok';
  }

  private async backfill(member: Member, ocid: string): Promise<void> {
    try {
      const from = Math.max(Date.parse(member.created || '1970-01-01'), this.now() - BACKFILL_DAYS * DAY_MS);
      const have = new Set(member.series.map((p) => p.d));
      for (let ms = this.now() - DAY_MS; ms >= from - DAY_MS / 2; ms -= DAY_MS) {
        const date = kstDate(ms);
        if (date < member.created || have.has(date)) continue;
        const got = await this.client.point(ocid, date);
        if (got) member.series.push(got.point);
      }
      member.series.sort((a, b) => a.d.localeCompare(b.d));
    } catch (error) {
      console.error('[maple-room] 과거 채우기 실패:', error);
    }
    this.save();
  }

  /** 갱신 간격 안이면 남은 ms, 아니면 0 */
  cooldownLeft(code: string): number {
    const room = this.getRoom(code);
    if (!room) return 0;
    return Math.max(0, room.refreshedAt + REFRESH_COOLDOWN_MS - this.now());
  }

  /** 멤버 전원 기록 이어 채우기. 마지막 확정일 다음 날부터 어제까지 + 오늘 실시간 */
  refresh(code: string): { ok: true } | { ok: false; error: RefreshError; retryMs?: number } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'no_room' };
    if (this.busy.has(code)) return { ok: false, error: 'busy' };
    const left = this.cooldownLeft(code);
    if (left > 0) return { ok: false, error: 'cooldown', retryMs: left };
    room.refreshedAt = this.now();
    this.lock(code).hold(this.refreshAll(room));
    return { ok: true };
  }

  /**
   * 방을 열 때 부름. 마지막 갱신이 6시간 넘었으면 자동 갱신 시작.
   * - 보기 링크로도 일어남. 간격 6시간이 방별 상한 역할
   * - 멤버 없는 방, 키 없음, 작업 중이면 건너뜀
   */
  autoRefreshIfStale(code: string): boolean {
    const room = this.getRoom(code);
    if (!room || !this.hasKey || this.busy.has(code)) return false;
    if (!room.members.some((m) => !m.hidden)) return false;
    if (this.now() - Math.max(room.refreshedAt, room.lastAddedAt ?? 0) < AUTO_REFRESH_AFTER_MS) return false;
    return this.refresh(code).ok;
  }

  private async refreshAll(room: Room): Promise<void> {
    for (const member of room.members) {
      if (member.hidden) continue;
      try {
        const ocid = await this.client.ocid(member.name);
        if (!ocid) continue;
        const today = kstDate(this.now());
        // 실시간으로만 받은 지난 날은 확정값으로 다시 받음
        const last = member.series.filter((p) => p.d < today && !p.live).slice(-1)[0]?.d;
        const floor = this.now() - BACKFILL_DAYS * DAY_MS;
        const start = last ? Date.parse(last) + DAY_MS : floor;
        const byDate = new Map(member.series.map((p) => [p.d, p]));
        for (let ms = Math.max(start, floor); kstDate(ms) < today; ms += DAY_MS) {
          const date = kstDate(ms);
          if (date < member.created) continue;
          const got = await this.client.point(ocid, date);
          if (got) byDate.set(date, got.point);
        }
        const live = await this.client.point(ocid);
        if (live) {
          live.point.d = today;
          byDate.set(today, live.point);
          member.cls = live.meta.cls || member.cls;
          member.guild = live.meta.guild;
          member.name = live.meta.name || member.name;
        }
        member.series = [...byDate.values()].sort((a, b) => a.d.localeCompare(b.d));
      } catch (error) {
        console.error('[maple-room] 갱신 실패:', member.name, error);
      }
    }
    this.save();
  }
}
