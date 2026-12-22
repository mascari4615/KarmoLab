/**
 * KarmoLab 계정의 **사회 데이터** (기록, 발자국, 공개 범위, 명함, 작업실, 알림, 따라가기).
 *
 * 신원 (id, handle, 이름, 그림, 디스코드) 과 로그인은 계정 서버 (`apps/auth`) 소유
 * 여기는 `AccountMirror` 읽기 전용, 봇 로그인은 `BotSessions` 담당
 * 부르는 쪽에 내주는 것은 둘을 합친 `Account`
 *
 * 저장 = `data/karmolab-social-state.json` (`{ version: 1, accounts: { <id>: SocialData } }`).
 * 계정 서버의 옮기기, 되돌리기 도구가 읽고 쓰는 모양
 */
import path from 'path';
import { PKG_ROOT } from '../paths';
import { AccountMirror } from './karmolab-account-mirror';
import type { AuthAccount } from './karmolab-auth-client';
import { BotSessions } from './karmolab-bot-sessions';
import { readStateFile, writeStateFile } from './karmolab-state-file';

/** 도구들이 쌓는 기록. 브라우저에 있던 모양을 그대로 받는다 (변환 없이 왕복). */
export interface AccountRecords {
  /** 달성한 도전과제 id */
  achievements: string[];
  /** 획득한 뱃지 id */
  badges: string[];
  /** 누적 카운터. 예: `pet_strokes` */
  progress: Record<string, number>;
  /** 연속 기록. 트랙 id → 현재, 최장, 마지막 활동일 */
  streaks: Record<string, { current: number; longest: number; lastActivityDate: string | null }>;
}

/**
 * 계정별 발자국 (TASK-KL-152 C1).
 *
 * 서버는 어느 도구가 열렸나를 오래전부터 세고 있었다. 그런데 **익명 집계뿐**이라
 * 내가 무엇을 했나는 아무도 못 봤다. 모으기만 하고 안 돌려주면 없는 것과 같다.
 * 잔디(C2), 돌아보기(C3)가 전부 이 한 벌 위에 선다.
 *
 * 로그인한 사람만 쌓인다. 안 한 사람 것은 지금까지처럼 익명 집계로만 남는다.
 */
export interface AccountFootprint {
  /** `YYYY-MM-DD`(KST) → 그날 연 도구 수. 그냥 다녀가기만 해도 그날은 0 으로 찍힌다. */
  days: Record<string, number>;
  /** 도구 id → 연 횟수 (누적) */
  tools: Record<string, number>;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
}

/** 잔디는 1년 남짓이면 된다. 그보다 오래된 날은 지운다. 파일이 끝없이 커지지 않게. */
export const FOOTPRINT_KEEP_DAYS = 400;

/** 이 사이트는 KST 로 말한다. 날짜 칸이 UTC 면 밤에 연 것이 어제로 찍힌다. */
export function kstDayKey(at: Date = new Date()): string {
  // en-CA 는 `YYYY-MM-DD` 로 준다. 손으로 자르지 않는다.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(at);
}

/** 날짜 칸에서 하루 뒤로 (문자열만으로 옮긴다. 시간대에 다시 안 걸리게). */
function prevDayKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** 봇이 갖는 것. 계정 id 마다 한 벌 */
export interface SocialData {
  records: AccountRecords;
  recordsUpdatedAt: string | null;
  /** 내가 언제 무엇을 열었나 (TASK-KL-152 C1). 없을 수 있다. 옛 계정은 이 칸 없이 저장돼 있다. */
  footprint?: AccountFootprint;
  /** 남에게 무엇을 보일지 (TASK-KL-152 C4). 없으면 지금까지처럼 전부 공개. */
  visibility?: Partial<AccountVisibility>;
  /** 프로필 꾸미기 (TASK-KL-152 C5). 안 채우면 지금과 똑같은 모습이다. */
  card?: ProfileCard;
  /**
   * 내가 따라가는 사람 (TASK-KL-152 C8). handle 소문자.
   *
   * 팔로워 목록을 따로 두지 않는 이유: 두 벌이면 언젠가 갈라진다. 따라가는 쪽만 적고,
   * 팔로워는 전수에서 센다 (계정 수가 만 단위가 되면 그때 색인을 만든다. 지금은 아니다).
   */
  following?: string[];
  /**
   * 내가 막은 사람 (TASK-KL-156 D2). handle 소문자.
   *
   * 따라갈 수만 있고 막을 수 없으면 그건 반쪽이다. 막으면 **내 피드, 알림에서 사라지고**,
   * 그쪽이 나를 따라가는 것도 끊긴다. 안 보이게와 못 하게를 같이 해야 뜻이 있다.
   */
  blocked?: string[];
  /**
   * 주간 발자국을 디스코드로 받을까 (TASK-KL-156 D6). 기본 꺼짐.
   *
   * 남들은 이 자리에 메일을 붙이느라 고생한다. 우리는 봇이 이미 그 사람과 대화하는 창이 있다.
   * 다만 **부르지도 않았는데 말 거는 것**이라 켠 사람에게만 간다.
   */
  weeklyDm?: boolean;
  /** 마지막으로 보낸 주 (`YYYY-Www`). 같은 주에 두 번 보내지 않으려고 적는다. */
  weeklyDmSentWeek?: string;
  /**
   * 작업실에 건 것 (TASK-KL-182 F3, F4).
   *
   * 프로필은 이 사람이 무엇을 했나까지 왔지만 **무엇을 만들었나**는 없다.
   * 도구로 만든 결과를 여기 걸면 프로필이 명함에서 **작업실**이 된다.
   * 그림 자체는 업로드 자리에 있고, 여기엔 그 이름표만 담는다.
   */
  works?: AccountWork[];
  /** 어떤 알림을 받을까 (TASK-KL-175 E1). 없으면 지금까지처럼 전부 받는다. */
  notify?: Partial<NotifyPrefs>;
}

/** 신원 사본 + 사회 데이터 */
export type Account = AuthAccount & SocialData;

/**
 * 알림 종류 (TASK-KL-175 E1).
 *
 * 알림 울릴 일이 답글 하나였을 때는 고를 것이 없었다. 팔로우한 사람의 새 글이 붙으면서
 * **전부 받거나 안 받거나** 두 갈래만 남았다. 그러면 사람은 종을 통째로 끈다.
 *
 * 여기 이름은 알림의 `source` 와 **같은 말**이다. 두 벌로 적으면 언젠가 갈라진다.
 */
export interface NotifyPrefs {
  /** 내 글에 달린 답글 */
  community: boolean;
  /** 따라가는 사람의 새 글 */
  follow: boolean;
  /** 그 밖(계정, 도구, 봇) */
  system: boolean;
}

export const DEFAULT_NOTIFY: NotifyPrefs = { community: true, follow: true, system: true };

/** 알림 출처를 사람이 고른 갈래로 옮긴다. 모르는 출처는 그 밖이다. */
export function notifyBucket(source: string): keyof NotifyPrefs {
  if (source === 'community') return 'community';
  if (source === 'follow') return 'follow';
  return 'system';
}

/** ISO 주 이름 (`2026-W32`). KST 기준. 주간 발송이 같은 주에 두 번 나가지 않게 하는 열쇠. */
export function kstWeekKey(at: Date = new Date()): string {
  const kst = new Date(at.getTime() + 9 * 60 * 60 * 1000);
  const day = (kst.getUTCDay() + 6) % 7; // 월=0
  const thursday = new Date(kst);
  thursday.setUTCDate(kst.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((thursday.getTime() - firstThursday.getTime()) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * 프로필 꾸미기 (TASK-KL-152 C5).
 *
 * 지금 프로필은 **아무나 똑같이 생겼다**. 이름, 아바타, 숫자뿐이라 누구 것인지 말해 주는
 * 자리가 없다. 한 줄 소개와 내가 자주 쓰는 것이 있으면 그때부터 명함이 된다
 * (GitHub 프로필 README, Steam 쇼케이스가 같은 자리를 그렇게 쓴다).
 *
 * 자유 HTML 은 안 받는다. 글 한 줄과 **우리 도구 id 목록**뿐이라, 남의 화면에서 무엇이
 * 그려질지 우리가 전부 안다.
 */
export interface ProfileCard {
  /** 한 줄 소개 */
  bio: string;
  /** 대표 도구 id (최대 3개) */
  pins: string[];
}

/**
 * 걸린 것이 **무엇인가** (TASK-KL-191 축3).
 *
 * 작업실은 그림만 받았다. 그런데 도구 160개 중 그림을 내놓는 것은 스물 남짓이고, 나머지가
 * 만든 것(PDF, 소리, 영상, 표, 글)은 걸 자리가 없었다. 만든 것을 건다고 해 놓고 대부분의
 * 만든 것을 안 받은 셈이다.
 */
export type WorkKind = 'image' | 'pdf' | 'audio' | 'video' | 'text' | 'file';

export interface AccountWork {
  /** 갤러리 열쇠. 그림, PDF 는 미리보기 업로드 id 를 겸한다 (`/kl/img/<id>`) */
  id: string;
  /** 한 줄 이름 */
  title: string;
  /** 어느 도구로 만들었나 (모르면 null) */
  toolId: string | null;
  at: string;
  /** 무엇인가. 옛 기록에는 없다(그때는 그림뿐이었다). 읽을 때 그림으로 본다. */
  kind?: WorkKind;
  /** 그림으로 보여 줄 수 있나. 소리, 영상, 글은 못 보여 준다. 없는 그림을 부르면 깨진 칸이 남는다. */
  preview?: boolean;
  /** 크기 한 줄 또는 글 앞머리. 미리보기가 없을 때 **이것이 유일한 단서**다. */
  note?: string | null;
}

/** 걸 수 있는 개수. 벽이 넓으면 아무것도 안 보인다. 고르는 것이 작업실의 절반이다. */
export const WORKS_MAX = 12;
export const WORK_TITLE_MAX = 40;

export const BIO_MAX = 80;
export const PIN_MAX = 3;

/** 도구 id 로 받아들일 모양. 주소에 그대로 들어가는 값이라 좁게 잡는다. */
function isToolIdLike(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(value);
}

/**
 * 공개 범위 (TASK-KL-152 C4).
 *
 * 지금까지 프로필은 **전부 공개**였고 숨길 방법이 하나도 없었다. 사람이 늘어난 뒤에
 * 잠그는 것은 이미 늦다. 0건인 지금이 잠글 때다.
 *
 * 기본값은 지금까지와 같은 전부 공개다. 잠금을 기본으로 바꾸면 이미 프로필을 걸어 둔
 * 사람의 링크가 하루아침에 죽는다.
 */
export interface AccountVisibility {
  /** 프로필 자체를 남이 볼 수 있나. false 면 주소를 알아도 안 보인다. */
  profile: boolean;
  achievements: boolean;
  badges: boolean;
  streaks: boolean;
  /** 커뮤니티에 남긴 글, 답글 */
  community: boolean;
  /** 발자국(잔디, 연속, 써 본 도구) */
  activity: boolean;
  /**
   * 지금 접속 중을 남에게 보이나 (TASK-KL-156 D5).
   *
   * 이것만 **기본이 꺼짐**이다. 다른 칸은 이미 공개돼 있던 것을 잠그는 것이라 기본을 바꾸면
   * 걸어 둔 링크가 죽지만, 이건 새로 생기는 노출이다. 새 노출은 켜는 사람만 켠다.
   */
  presence: boolean;
}

export const DEFAULT_VISIBILITY: AccountVisibility = {
  profile: true,
  achievements: true,
  badges: true,
  streaks: true,
  community: true,
  activity: true,
  presence: false,
};

interface SocialState {
  version: 1;
  accounts: Record<string, SocialData>;
}

const SOCIAL_FILE = 'karmolab-social-state.json';

export function emptyRecords(): AccountRecords {
  return { achievements: [], badges: [], progress: {}, streaks: {} };
}

/**
 * 두 벌의 기록을 합친다. **어느 쪽도 잃지 않는 방향으로만**.
 *
 * 왜 덮어쓰기가 아닌가: 로그인은 보통 이미 한참 쓴 뒤에 한다. 덮어쓰면 로그인했더니
 * 내 기록이 사라졌다가 된다. 그래서 도전과제, 뱃지는 합집합, 누적값은 큰 쪽,
 * 연속기록은 최장, 최신을 남긴다. 이 함수는 순서를 바꿔 불러도 결과가 같다.
 */
export function mergeRecords(a: AccountRecords, b: AccountRecords): AccountRecords {
  const merged = emptyRecords();

  merged.achievements = [...new Set([...(a.achievements ?? []), ...(b.achievements ?? [])])].sort();
  merged.badges = [...new Set([...(a.badges ?? []), ...(b.badges ?? [])])].sort();

  for (const source of [a.progress ?? {}, b.progress ?? {}]) {
    for (const [key, value] of Object.entries(source)) {
      const n = Number(value);
      if (!Number.isFinite(n)) continue;
      merged.progress[key] = Math.max(merged.progress[key] ?? 0, n);
    }
  }

  for (const source of [a.streaks ?? {}, b.streaks ?? {}]) {
    for (const [key, value] of Object.entries(source)) {
      if (!value || typeof value !== 'object') continue;
      const prev = merged.streaks[key];
      const current = Math.max(prev?.current ?? 0, Number(value.current) || 0);
      const longest = Math.max(prev?.longest ?? 0, Number(value.longest) || 0, current);
      // 날짜는 문자열 비교로 최신을 고른다. YYYY-MM-DD 는 사전순 = 시간순.
      const dates = [prev?.lastActivityDate ?? null, value.lastActivityDate ?? null].filter(
        (d): d is string => typeof d === 'string' && d.length > 0,
      );
      merged.streaks[key] = {
        current,
        longest,
        lastActivityDate: dates.length ? dates.sort()[dates.length - 1] : null,
      };
    }
  }

  return merged;
}

/**
 * 공개 프로필에 내보낼 모양. 안쪽 id, 세션, 디스코드 id 는 절대 안 나간다.
 *
 * `avatarPath` 가 디스코드 주소가 아닌 이유: 디스코드 아바타 주소에는 **그 사람의 디스코드 id 가
 * 그대로 박혀 있다** (`cdn.discordapp.com/avatars/<id>/...`). 프로필에 그 주소를 실으면 사이트를
 * 쓴 것만으로 디스코드 계정이 공개된다. 본인이 그러겠다고 한 적이 없다. 그래서 우리 주소로
 * 한 겹 감싸고, 그림 자체는 서버가 대신 받아 보낸다.
 */
export interface PublicProfile {
  handle: string;
  displayName: string;
  /** 우리 서버의 그림 주소 (`/kl/u/<handle>/avatar`). 그림이 없으면 null. */
  avatarPath: string | null;
  joinedAt: string;
  achievements: string[];
  badges: string[];
  streaks: Record<string, { current: number; longest: number }>;
  updatedAt: string | null;
  /** 프로필 꾸미기 (TASK-KL-152 C5). 안 채웠으면 빈 값. 그때는 지금까지와 같은 모습이다. */
  card?: ProfileCard;
  /** 본인이 **일부러 가린** 칸들 (TASK-KL-152 C4). 없는 것과 가린 것은 다르다. */
  hidden?: string[];
}

export class KarmolabAccountStore {
  private social: SocialState = { version: 1, accounts: {} };
  /** 파일이 있는데 못 읽었으면 false. 덮어쓰지 않는다 */
  private writable = true;
  private readonly socialPath: string;
  readonly mirror: AccountMirror;
  readonly sessions: BotSessions;

  constructor(dataDir = path.join(PKG_ROOT, 'data')) {
    this.socialPath = path.join(dataDir, SOCIAL_FILE);
    this.mirror = new AccountMirror(dataDir);
    this.sessions = new BotSessions(dataDir);
    try {
      this.social = readStateFile<SocialState>(this.socialPath) ?? this.social;
    } catch (error) {
      this.writable = false;
      console.error('[karmolab-accounts] 사회 데이터를 못 읽었다. 저장을 멈춘다. 백업에서 되살릴 것:', error);
    }
  }

  private save(): boolean {
    if (!this.writable) return false;
    try {
      writeStateFile(this.socialPath, this.social);
      return true;
    } catch (error) {
      console.error('[karmolab-accounts] 상태 저장 실패:', error);
      return false;
    }
  }

  /** 계정 서버의 변경을 반영할 때. 못 적었으면 던져서 cursor 가 안 넘어가게 */
  private saveOrThrow(): void {
    if (!this.save()) throw new Error('사회 데이터를 저장하지 못함');
  }

  /** 쓰려는 자리. 계정이 없으면 null */
  private edit(accountId: string): SocialData | null {
    if (!this.mirror.byId(accountId)) return null;
    return (this.social.accounts[accountId] ??= { records: emptyRecords(), recordsUpdatedAt: null });
  }

  private compose(identity: AuthAccount): Account {
    return { records: emptyRecords(), recordsUpdatedAt: null, ...this.social.accounts[identity.id], ...identity };
  }

  private all(): Account[] {
    return this.mirror.all().map((identity) => this.compose(identity));
  }

  createSession(accountId: string, authSessionId: string): { token: string; expiresAt: number } | null {
    return this.sessions.create(accountId, authSessionId);
  }

  accountForSession(token: string | undefined | null): Account | null {
    const id = this.sessions.accountId(token);
    return id ? this.byId(id) : null;
  }

  destroySession(token: string | undefined | null): void {
    this.sessions.destroy(token);
  }

  /**
   * 지운 계정. 사회 데이터 폐기, 남의 따라가기와 막기에서 이름 제거
   * 반복 호출해도 같은 결과
   */
  forgetAccount(accountId: string, handles: string[]): void {
    delete this.social.accounts[accountId];
    const gone = new Set(handles);
    for (const data of Object.values(this.social.accounts)) {
      if (data.following) data.following = data.following.filter((h) => !gone.has(h));
      if (data.blocked) data.blocked = data.blocked.filter((h) => !gone.has(h));
    }
    this.saveOrThrow();
    this.sessions.destroyAccount(accountId);
  }

  /**
   * 계정 병합 (TASK-KL-156 D8).
   *
   * **아무것도 잃지 않는 방향으로만** 합친다: 기록은 합집합, 큰 쪽, 발자국은 날짜별 합,
   * 따라가기/막기는 합집합. 합친 것과 지우는 것을 한 번에 적으므로, 같은 변경을 다시 받아도
   * 같은 변경을 다시 받아도 발자국 이중 합산 없음
   */
  absorbAccount(keepId: string, mergedId: string, keepHandle: string, mergedHandle: string): void {
    const gone = this.social.accounts[mergedId];
    if (gone) {
      const keep = (this.social.accounts[keepId] ??= { records: emptyRecords(), recordsUpdatedAt: null });
      keep.records = mergeRecords(keep.records ?? emptyRecords(), gone.records ?? emptyRecords());
      keep.recordsUpdatedAt = new Date().toISOString();

      // 발자국은 날짜별 합. 두 계정을 번갈아 쓴 날이 하나로
      const a = keep.footprint ?? { days: {}, tools: {}, firstSeenAt: null, lastSeenAt: null };
      const b = gone.footprint ?? { days: {}, tools: {}, firstSeenAt: null, lastSeenAt: null };
      const days: Record<string, number> = { ...a.days };
      for (const [day, count] of Object.entries(b.days)) days[day] = (days[day] ?? 0) + count;
      const tools: Record<string, number> = { ...a.tools };
      for (const [id, count] of Object.entries(b.tools)) tools[id] = (tools[id] ?? 0) + count;
      const firstSeen = [a.firstSeenAt, b.firstSeenAt].filter(Boolean).sort()[0] ?? null;
      const lastSeen = [a.lastSeenAt, b.lastSeenAt].filter(Boolean).sort().pop() ?? null;
      keep.footprint = { days, tools, firstSeenAt: firstSeen, lastSeenAt: lastSeen };

      keep.following = [...new Set([...(keep.following ?? []), ...(gone.following ?? [])])];
      keep.blocked = [...new Set([...(keep.blocked ?? []), ...(gone.blocked ?? [])])];
      delete this.social.accounts[mergedId];
    }
    // 지운 이름을 따라가던, 막던 사람은 받는 쪽으로 이전
    for (const [id, data] of Object.entries(this.social.accounts)) {
      const rename = (list: string[]) =>
        [...new Set(list.map((h) => (h === mergedHandle ? keepHandle : h)))]
          .filter((h) => !(id === keepId && h === keepHandle))
          .sort();
      if (data.following) data.following = rename(data.following);
      if (data.blocked) data.blocked = rename(data.blocked);
    }
    this.saveOrThrow();
    this.sessions.destroyAccount(mergedId);
  }

  /**
   * 발자국 한 줄 남기기 (TASK-KL-152 C1).
   *
   * 도구를 열면 `toolId` 와 함께, 그냥 다녀가기만 하면 `toolId` 없이 부른다.
   * 다녀간 날도 잔디에 칠해져야 한다. 도구를 안 연 날을 안 온 날로 적으면 거짓말이 된다.
   */
  noteFootprint(accountId: string, input: { toolId?: string | null; at?: Date } = {}): void {
    const account = this.edit(accountId);
    if (!account) return;
    const at = input.at ?? new Date();
    const key = kstDayKey(at);
    const footprint: AccountFootprint = account.footprint ?? {
      days: {},
      tools: {},
      firstSeenAt: null,
      lastSeenAt: null,
    };

    // 날 칸은 **다녀간 것만으로도 생긴다**(0). 도구를 열면 그 위에 센다.
    if (footprint.days[key] === undefined) footprint.days[key] = 0;
    const toolId = typeof input.toolId === 'string' ? input.toolId : null;
    if (toolId) {
      footprint.days[key] += 1;
      footprint.tools[toolId] = (footprint.tools[toolId] ?? 0) + 1;
    }

    const iso = at.toISOString();
    footprint.firstSeenAt = footprint.firstSeenAt ?? iso;
    footprint.lastSeenAt = iso;

    // 오래된 날은 버린다. 자르는 기준도 KST 날짜 칸이라 시간대에 두 번 안 걸린다.
    const keys = Object.keys(footprint.days).sort();
    if (keys.length > FOOTPRINT_KEEP_DAYS) {
      for (const old of keys.slice(0, keys.length - FOOTPRINT_KEEP_DAYS)) delete footprint.days[old];
    }

    account.footprint = footprint;
    this.save();
  }

  /**
   * 내 발자국. 잔디, 돌아보기가 읽는 자리.
   *
   * 연속일은 **오늘 또는 어제**에서 이어져야 살아 있는 것으로 본다. 오늘 아직 안 왔다고
   * 어제까지의 연속을 0 으로 지우면, 아침에 열어 본 사람은 늘 끊겼다를 본다.
   */
  footprintFor(accountId: string, now: Date = new Date()): {
    days: Record<string, number>;
    tools: Record<string, number>;
    totals: { opens: number; activeDays: number; distinctTools: number };
    streak: { current: number; longest: number };
    firstSeenAt: string | null;
    lastSeenAt: string | null;
  } {
    const account = this.byId(accountId);
    const footprint = account?.footprint;
    const days = { ...(footprint?.days ?? {}) };
    const tools = { ...(footprint?.tools ?? {}) };
    const opens = Object.values(tools).reduce((sum, n) => sum + (Number(n) || 0), 0);

    const present = new Set(Object.keys(days));
    const today = kstDayKey(now);
    const yesterday = prevDayKey(today);

    let current = 0;
    let cursor = present.has(today) ? today : present.has(yesterday) ? yesterday : null;
    while (cursor && present.has(cursor)) {
      current += 1;
      cursor = prevDayKey(cursor);
    }

    let longest = 0;
    let run = 0;
    for (const key of [...present].sort()) {
      run = present.has(prevDayKey(key)) ? run + 1 : 1;
      if (run > longest) longest = run;
    }

    return {
      days,
      tools,
      totals: { opens, activeDays: present.size, distinctTools: Object.keys(tools).length },
      streak: { current, longest },
      firstSeenAt: footprint?.firstSeenAt ?? account?.createdAt ?? null,
      lastSeenAt: footprint?.lastSeenAt ?? null,
    };
  }

  /** 브라우저가 보낸 기록을 서버 기록과 합쳐 저장한다. 반환값 = 합쳐진 결과(브라우저가 이걸로 맞춘다). */
  mergeRecordsForAccount(accountId: string, incoming: AccountRecords): AccountRecords {
    const account = this.edit(accountId);
    if (!account) throw new Error(`없는 계정: ${accountId}`);
    account.records = mergeRecords(account.records ?? emptyRecords(), incoming ?? emptyRecords());
    account.recordsUpdatedAt = new Date().toISOString();
    this.save();
    return account.records;
  }

  /** 디스코드 id 로 계정 찾기. 주인에게 알림 보낼 때 쓴다. */
  accountForDiscordId(discordId: string): Account | null {
    const identity = this.mirror.byDiscordId(discordId);
    return identity ? this.compose(identity) : null;
  }

  /** 계정 id 로 찾기. 알림이 들고 있는 것은 id 뿐이다 (TASK-KL-157). */
  byId(accountId: string): Account | null {
    const identity = this.mirror.byId(accountId);
    return identity ? this.compose(identity) : null;
  }

  byHandle(handle: string): Account | null {
    const id = this.mirror.idByHandle(handle);
    return id ? this.byId(id) : null;
  }

  /**
   * 따라가기 켜고 끄기 (TASK-KL-152 C8).
   * 자기 자신은 못 따라간다. 자기 글이 자기 피드에 두 번 뜨는 것뿐이라 아무 뜻이 없다.
   */
  setFollowing(accountId: string, targetHandle: string, on: boolean): string[] | null {
    const account = this.edit(accountId);
    if (!account) return null;
    const handle = String(targetHandle ?? '').toLowerCase();
    const target = this.mirror.idByHandle(handle);
    if (!target || target === accountId) return null;

    const set = new Set(account.following ?? []);
    if (on) set.add(handle);
    else set.delete(handle);
    account.following = [...set].sort();
    this.save();
    return account.following;
  }

  /** 내가 따라가는 사람들 (handle). 막은 사람은 여기서 이미 빠져 있다. */
  followingOf(accountId: string): string[] {
    return [...(this.social.accounts[accountId]?.following ?? [])];
  }

  /**
   * 막기, 풀기 (TASK-KL-156 D2).
   *
   * 막으면 **양쪽 팔로우를 함께 끊는다**. 안 그러면 막아 놓고도 그쪽 피드에는 내 글이 계속 간다.
   * 안 보이게와 못 하게를 같이 해야 막은 것이다.
   */
  setBlocked(accountId: string, targetHandle: string, on: boolean): string[] | null {
    const account = this.edit(accountId);
    if (!account) return null;
    const own = this.mirror.byId(accountId)!.handle;
    const handle = String(targetHandle ?? '').toLowerCase();
    const targetId = this.mirror.idByHandle(handle);
    if (!targetId || targetId === accountId) return null;

    const set = new Set(account.blocked ?? []);
    if (on) {
      set.add(handle);
      account.following = (account.following ?? []).filter((h) => h !== handle);
      const target = this.social.accounts[targetId];
      if (target) target.following = (target.following ?? []).filter((h) => h !== own);
    } else {
      set.delete(handle);
    }
    account.blocked = [...set].sort();
    this.save();
    return account.blocked;
  }

  /** 내가 막은 사람들. */
  blockedBy(accountId: string): string[] {
    return [...(this.social.accounts[accountId]?.blocked ?? [])];
  }

  /** 저 사람이 나를 막았나. 팔로우를 막을 때 쓴다(막은 사실 자체는 안 알려 준다). */
  isBlockedBy(targetHandle: string, viewerHandle: string): boolean {
    const target = this.byHandle(targetHandle);
    return !!target?.blocked?.includes(String(viewerHandle ?? '').toLowerCase());
  }

  /**
   * 도전과제 희귀도 (TASK-KL-156 D1). 전체 계정 중 몇 %가 가졌나.
   *
   * Steam 이 하는 그것과 같다. 값은 **전수에서 세고**, 계정이 너무 적으면 비율을 안 내놓는다 . 
   * 세 명 중 한 명이 가졌다고 33%라고 말하면 그건 수치가 아니라 착시다.
   */
  achievementRarity(minAccounts = 5): { total: number; enough: boolean; counts: Record<string, number> } {
    const accounts = this.all();
    const counts: Record<string, number> = {};
    for (const account of accounts) {
      for (const id of account.records?.achievements ?? []) {
        counts[id] = (counts[id] ?? 0) + 1;
      }
    }
    return { total: accounts.length, enough: accounts.length >= minAccounts, counts };
  }

  /**
   * 이 사람을 따라가는 사람들의 계정 id (TASK-KL-156 D3).
   * 막은 사이는 뺀다. 막아 놓고 알림이 오면 막은 것이 아니다.
   */
  followerIdsOf(handle: string): string[] {
    const target = String(handle ?? '').toLowerCase();
    const ids: string[] = [];
    for (const account of this.all()) {
      if (!(account.following ?? []).includes(target)) continue;
      if ((account.blocked ?? []).includes(target)) continue;
      ids.push(account.id);
    }
    return ids;
  }

  /**
   * 명예의 전당 (TASK-KL-156 D4). 연속, 다녀간 날 상위.
   *
   * 프로필이나 발자국을 가린 사람은 **애초에 목록에 안 들어간다**. 가렸는데 순위표에 이름이
   * 뜨면 그건 가린 것이 아니다.
   */
  leaders(limit = 10): Array<{ handle: string; displayName: string; streak: number; activeDays: number }> {
    const rows: Array<{ handle: string; displayName: string; streak: number; activeDays: number }> = [];
    for (const account of this.all()) {
      const visible = this.visibilityFor(account.id);
      if (!visible.profile || !visible.activity) continue;
      const footprint = this.footprintFor(account.id);
      if (footprint.totals.activeDays === 0) continue;
      rows.push({
        handle: account.handle,
        displayName: account.displayName,
        streak: footprint.streak.longest,
        activeDays: footprint.totals.activeDays,
      });
    }
    return rows.sort((a, b) => b.streak - a.streak || b.activeDays - a.activeDays).slice(0, limit);
  }

  /**
   * 지금 보고 있다를 계정에 적는다 (TASK-KL-156 D5).
   * 발자국의 마지막 시각을 그대로 쓴다. 같은 뜻을 두 곳에 적지 않는다.
   */
  touchPresence(accountId: string, at: Date = new Date()): void {
    const account = this.edit(accountId);
    if (!account) return;
    const footprint = account.footprint ?? { days: {}, tools: {}, firstSeenAt: null, lastSeenAt: null };
    footprint.firstSeenAt = footprint.firstSeenAt ?? at.toISOString();
    footprint.lastSeenAt = at.toISOString();
    account.footprint = footprint;
    this.save();
  }

  /** 이 사람이 지금 보고 있나 (본인이 켜 뒀을 때만 대답한다). */
  onlineNow(handle: string, windowMs = 5 * 60 * 1000, now: Date = new Date()): boolean | null {
    const account = this.byHandle(handle);
    if (!account) return null;
    if (!this.visibilityFor(account.id).presence) return null;
    const last = account.footprint?.lastSeenAt ? Date.parse(account.footprint.lastSeenAt) : 0;
    return last > 0 && now.getTime() - last <= windowMs;
  }

  /** 이 사람을 따라가는 사람 수. 목록을 두 벌 두지 않으려고 셀 때 훑는다. */
  followerCount(handle: string): number {
    const target = String(handle ?? '').toLowerCase();
    let count = 0;
    for (const account of this.all()) {
      if ((account.following ?? []).includes(target)) count += 1;
    }
    return count;
  }

  /** 내가 저 사람을 따라가고 있나. */
  isFollowing(accountId: string, handle: string): boolean {
    return (this.social.accounts[accountId]?.following ?? []).includes(String(handle ?? '').toLowerCase());
  }

  /**
   * 오래 안 온 계정 (TASK-KL-156 D10).
   *
   * 지우지 않는다. **알리기 위한 목록**이다. 자동으로 지우는 규칙은 사람 몫이고, 그 전에
   * 곧 정리될 수 있다를 본인이 볼 수 있어야 한다. 지금은 세는 것과 보여 주는 것까지만 한다.
   */
  dormantAccounts(days = 365, now: Date = new Date()): Array<{ handle: string; lastSeenAt: string | null; days: number }> {
    const rows: Array<{ handle: string; lastSeenAt: string | null; days: number }> = [];
    for (const account of this.all()) {
      const last = account.footprint?.lastSeenAt ?? account.createdAt;
      const gap = Math.floor((now.getTime() - Date.parse(last)) / 86400000);
      if (gap >= days) rows.push({ handle: account.handle, lastSeenAt: account.footprint?.lastSeenAt ?? null, days: gap });
    }
    return rows.sort((x, y) => y.days - x.days);
  }

  /** 내가 마지막으로 다녀간 뒤 며칠 지났나. 보관 안내에 쓴다. */
  idleDaysOf(accountId: string, now: Date = new Date()): number {
    const account = this.byId(accountId);
    if (!account) return 0;
    const last = account.footprint?.lastSeenAt ?? account.createdAt;
    return Math.max(0, Math.floor((now.getTime() - Date.parse(last)) / 86400000));
  }

  /**
   * 팔로잉, 팔로워 목록 (TASK-KL-175 E5).
   *
   * 수만 보이고 누구인지 못 보면 그건 사회가 아니라 계기판이다.
   * **프로필을 잠근 사람은 목록에서 빠진다**. 잠갔는데 남의 목록에 이름이 뜨면 잠근 게 아니다.
   * 맞팔 여부는 보는 사람 기준으로 계산한다.
   */
  followList(
    handle: string,
    kind: 'following' | 'followers',
    viewerId: string | null = null,
  ): Array<{ handle: string; displayName: string; avatarPath: string | null; mutual: boolean }> {
    const target = this.byHandle(handle);
    if (!target) return [];

    const handles =
      kind === 'following'
        ? (target.following ?? [])
        : this.all()
            .filter((account) => (account.following ?? []).includes(target.handle))
            .map((account) => account.handle);

    const viewerFollowing = viewerId ? new Set(this.followingOf(viewerId)) : new Set<string>();
    const rows: Array<{ handle: string; displayName: string; avatarPath: string | null; mutual: boolean }> = [];
    for (const h of handles) {
      const account = this.byHandle(h);
      if (!account) continue;
      if (!this.visibilityFor(account.id).profile) continue;
      rows.push({
        handle: account.handle,
        displayName: account.displayName,
        avatarPath: account.avatarUrl ? `/kl/u/${encodeURIComponent(account.handle)}/avatar` : null,
        mutual: viewerFollowing.has(account.handle),
      });
    }
    return rows.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  /**
   * 남에게 보일 잔디 (TASK-KL-175 E6).
   * 발자국을 가렸으면 **null**. 빈 잔디가 아니라 아예 없는 것이다.
   */
  publicFootprint(handle: string): { days: Record<string, number>; streak: { current: number; longest: number } } | null {
    const account = this.byHandle(handle);
    if (!account) return null;
    const visible = this.visibilityFor(account.id);
    if (!visible.profile || !visible.activity) return null;
    const footprint = this.footprintFor(account.id);
    if (footprint.totals.activeDays === 0) return null;
    return { days: footprint.days, streak: footprint.streak };
  }

  /* ── 작업실 (TASK-KL-182 F3, F4) ─────────────────────────────────── */

  /**
   * 옛 기록에는 무엇인가가 없다. 그때는 그림뿐이었다 (TASK-KL-191 축3).
   * 읽는 자리에서 그림으로 채운다. 저장된 것을 고쳐 쓰지 않는다(마이그레이션 없이 늙는다).
   */
  private static fillWork(work: AccountWork): AccountWork {
    return {
      ...work,
      kind: work.kind ?? 'image',
      preview: work.preview ?? true,
      note: work.note ?? null,
    };
  }

  worksOf(accountId: string): AccountWork[] {
    return (this.social.accounts[accountId]?.works ?? []).map(KarmolabAccountStore.fillWork);
  }

  /** 하나 건다. 벽이 다 차면 **가장 오래된 것을 내린다**. 거는 순간 실패하면 만든 것이 사라진다. */
  addWork(
    accountId: string,
    input: { id: string; title?: unknown; toolId?: unknown; kind?: unknown; preview?: unknown; note?: unknown },
  ): AccountWork[] | null {
    const account = this.edit(accountId);
    if (!account) return null;
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(String(input.id ?? ''))) return null;
    const works = account.works ?? [];
    if (works.some((work) => work.id === input.id)) return works;
    const KINDS: WorkKind[] = ['image', 'pdf', 'audio', 'video', 'text', 'file'];
    const kind = KINDS.includes(input.kind as WorkKind) ? (input.kind as WorkKind) : 'file';
    works.unshift({
      id: input.id,
      title: String(input.title ?? '').replace(/[<>&"]/g, '').trim().slice(0, WORK_TITLE_MAX) || '작업',
      toolId: isToolIdLike(input.toolId) ? input.toolId : null,
      at: new Date().toISOString(),
      kind,
      /* 그림이 있다는 **올린 쪽만** 안다. 여기서 추측하면 없는 그림을 부르는 칸이 남는다. */
      preview: input.preview === true,
      note: String(input.note ?? '').replace(/[<>&"]/g, '').trim().slice(0, 80) || null,
    });
    account.works = works.slice(0, WORKS_MAX);
    this.save();
    return account.works;
  }

  removeWork(accountId: string, workId: string): AccountWork[] {
    const account = this.edit(accountId);
    if (!account) return [];
    account.works = (account.works ?? []).filter((work) => work.id !== workId);
    this.save();
    return account.works;
  }

  /** 남에게 보일 작업실. 프로필을 잠갔으면 아예 없다. */
  publicWorks(handle: string): AccountWork[] | null {
    const account = this.byHandle(handle);
    if (!account) return null;
    if (!this.visibilityFor(account.id).profile) return null;
    const works = (account.works ?? []).map(KarmolabAccountStore.fillWork);
    return works.length ? works : null;
  }

  /** 지금 이 계정이 받기로 한 알림 갈래 (안 정했으면 전부). */
  notifyPrefsOf(accountId: string): NotifyPrefs {
    return { ...DEFAULT_NOTIFY, ...(this.social.accounts[accountId]?.notify ?? {}) };
  }

  /** 알림 갈래 바꾸기. 보낸 칸만. */
  setNotifyPrefs(accountId: string, patch: unknown): NotifyPrefs | null {
    const account = this.edit(accountId);
    if (!account) return null;
    const next: Partial<NotifyPrefs> = { ...(account.notify ?? {}) };
    const source = (patch ?? {}) as Record<string, unknown>;
    for (const key of Object.keys(DEFAULT_NOTIFY) as (keyof NotifyPrefs)[]) {
      if (typeof source[key] === 'boolean') next[key] = source[key] as boolean;
    }
    account.notify = next;
    this.save();
    return this.notifyPrefsOf(accountId);
  }

  /** 이 출처의 알림을 이 사람이 받기로 했나. 알림을 **쌓기 전에** 묻는다. */
  wantsNotification(accountId: string, source: string): boolean {
    return this.notifyPrefsOf(accountId)[notifyBucket(source)];
  }

  /** 주간 발자국 DM 켜고 끄기 (TASK-KL-156 D6). */
  setWeeklyDm(accountId: string, on: boolean): boolean | null {
    const account = this.edit(accountId);
    if (!account) return null;
    account.weeklyDm = !!on;
    this.save();
    return account.weeklyDm;
  }

  /** 지금 보낼 사람들. 켜 뒀고, 디스코드가 붙어 있고, 이번 주에 아직 안 보낸 계정. */
  weeklyDmTargets(week: string = kstWeekKey()): Array<{ accountId: string; discordId: string; displayName: string }> {
    const rows: Array<{ accountId: string; discordId: string; displayName: string }> = [];
    for (const account of this.all()) {
      if (!account.weeklyDm) continue;
      const discordId = account.discordId;
      if (!discordId) continue;
      if (account.weeklyDmSentWeek === week) continue;
      rows.push({ accountId: account.id, discordId, displayName: account.displayName });
    }
    return rows;
  }

  /** 보냈다고 적는다. 같은 주에 두 번 안 가게. */
  markWeeklyDmSent(accountId: string, week: string = kstWeekKey()): void {
    const account = this.edit(accountId);
    if (!account) return;
    account.weeklyDmSentWeek = week;
    this.save();
  }

  /** 이 사람이 주간 DM 을 켜 뒀나. */
  weeklyDmOn(accountId: string): boolean {
    return !!this.social.accounts[accountId]?.weeklyDm;
  }

  /** 프로필 꾸미기 읽기 (안 채웠으면 빈 것). */
  cardFor(accountId: string): ProfileCard {
    const account = this.social.accounts[accountId];
    return { bio: account?.card?.bio ?? '', pins: account?.card?.pins ?? [] };
  }

  /**
   * 프로필 꾸미기 바꾸기. 보낸 칸만.
   * 도구 id 는 모양을 확인하고 최대 3개까지만 받는다(같은 것 두 번은 하나로).
   */
  setCard(accountId: string, patch: unknown): ProfileCard | null {
    const account = this.edit(accountId);
    if (!account) return null;
    const source = (patch ?? {}) as Record<string, unknown>;
    const card: ProfileCard = { ...this.cardFor(accountId) };
    if (typeof source.bio === 'string') {
      card.bio = source.bio.replace(/\s+/g, ' ').trim().slice(0, BIO_MAX);
    }
    if (Array.isArray(source.pins)) {
      card.pins = [...new Set(source.pins.filter(isToolIdLike))].slice(0, PIN_MAX);
    }
    account.card = card;
    this.save();
    return card;
  }

  /** 지금 이 계정의 공개 범위 (안 정했으면 전부 공개). */
  visibilityFor(accountId: string): AccountVisibility {
    const account = this.social.accounts[accountId];
    return { ...DEFAULT_VISIBILITY, ...(account?.visibility ?? {}) };
  }

  /** 공개 범위 바꾸기. 보낸 칸만 바꾼다(모르는 칸은 무시). */
  setVisibility(accountId: string, patch: unknown): AccountVisibility | null {
    const account = this.edit(accountId);
    if (!account) return null;
    const next: Partial<AccountVisibility> = { ...(account.visibility ?? {}) };
    const source = (patch ?? {}) as Record<string, unknown>;
    for (const key of Object.keys(DEFAULT_VISIBILITY) as (keyof AccountVisibility)[]) {
      if (typeof source[key] === 'boolean') next[key] = source[key] as boolean;
    }
    account.visibility = next;
    this.save();
    return this.visibilityFor(accountId);
  }

  /**
   * 남에게 보이는 모습.
   *
   * **꺼 둔 항목은 응답에서 아예 사라진다**. 화면에서만 숨기면 주소를 직접 열어 본 사람에게는
   * 그대로 나간다. 숨긴다는 말은 안 보낸다여야 한다.
   */
  publicProfile(account: Account): PublicProfile {
    const visible = this.visibilityFor(account.id);
    const streaks: PublicProfile['streaks'] = {};
    if (visible.streaks) {
      for (const [key, value] of Object.entries(account.records?.streaks ?? {})) {
        streaks[key] = { current: value.current, longest: value.longest };
      }
    }
    return {
      handle: account.handle,
      displayName: account.displayName,
      avatarPath: account.avatarUrl ? `/kl/u/${encodeURIComponent(account.handle)}/avatar` : null,
      joinedAt: account.createdAt,
      achievements: visible.achievements ? account.records?.achievements ?? [] : [],
      badges: visible.badges ? account.records?.badges ?? [] : [],
      streaks,
      updatedAt: account.recordsUpdatedAt,
      card: this.cardFor(account.id),
      /* 가렸다에 `presence` 는 안 넣는다 (TASK-KL-156 D5). 그건 원래 꺼져 있는 것을
       * 켜는 칸이라, 안 켠 것을 가렸다고 적으면 아무것도 안 한 사람에게 늘 그 문구가 붙는다. */
      hidden: (Object.keys(DEFAULT_VISIBILITY) as (keyof AccountVisibility)[]).filter(
        (key) => key !== 'profile' && key !== 'presence' && !visible[key],
      ),
    };
  }

  /** 관측용. 지어낸 수가 아니라 실제 계정 수. */
  stats(): { accounts: number; sessions: number } {
    return {
      accounts: this.mirror.all().length,
      sessions: this.sessions.count(),
    };
  }
}

let singleton: KarmolabAccountStore | null = null;

export function getKarmolabAccountStore(): KarmolabAccountStore {
  if (!singleton) singleton = new KarmolabAccountStore();
  return singleton;
}
