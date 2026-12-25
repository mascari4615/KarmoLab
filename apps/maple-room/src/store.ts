/**
 * KarmoGG 저장소. 방 하나에 닉네임 여럿, 멤버마다 하루 한 점.
 * - 과거는 넥슨 날짜별 조회로 거슬러 채움 (캐릭터 생성일이 하한). 받을 날짜는 멤버의 pending 목록
 * - 오늘 점은 실시간 값, 갱신마다 덮어씀. 날이 지나면 날짜별 값으로 교체
 * - 같은 방 작업은 하나씩 (busy 잠금). 잠금은 첫 await 전에 걸어 동시 요청 경합 차단
 * - 저장은 JSON 파일 하나, 임시 파일 뒤 rename
 * - 편집 키 = 방 생성 때 한 번만 알려 줌. 저장은 sha256 해시만
 * - 멤버 빼기 = 숨김. 기록은 남김, 갱신 대상에서 제외
 * - 신원 = ocid 전체 (서버 전용). 갱신은 ocid 로만, 닉네임은 basic 응답을 따라감
 * - 남용 방지 = 방 생성 IP 당 하루 상한, 빈 방 (생성 뒤 하루) 과 오래 안 열린 방, 활동과 열람이 둘 다 14일 없는 방 정리, 방마다 하루 넥슨 몫
 */
import { apiKey } from './api-keys.ts';
import { createLolAdapter, LOL_KEY } from './games/lol.ts';
import { LolClient } from './games/lol/client.ts';
import type { LolLog } from './games/lol/log.ts';
import { isPlayGame, isRiotGame, type PlayAdapter, type SteamFriend, type PlayGame } from './games/play.ts';
import { RiotMeter } from './games/riot-meter.ts';
import { createLoaAdapter, LOA_KEY, type LoaLog } from './games/loa.ts';
import { createSteamAdapter, parseSteam, STEAM_KEY, type SteamLog } from './games/steam.ts';
import { SteamShop } from './games/steam-shop.ts';
import { createMatchStore } from './games/tft-match-store.ts';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DailyHmac, ipSecret } from './daily-hmac.ts';
import { DEFAULT_DAILY_CALLS, TransientError, confirmedUntil, detailDailyCallsFor, kstDate, type CallMeter, type CharacterMeta, type NexonMapleClient, type Point } from './collect/nexon.ts';
import { collectEquipmentDaily, nexonEquipmentSource } from './collect/equipment.ts';
import type { EquipmentLog } from './derive/equipment-news.ts';
import { collectSnapshotDaily, nexonSnapshotSource, type SnapshotLog } from './collect/snapshot.ts';
import type { DaySnapshotResult, GameAdapter, GameId } from './games/adapter.ts';
import { DEFAULT_GAME, gameIds, getAdapter, isAvailableGame } from './games/registry.ts';
import { createTftDeps, type TftDeps } from './games/tft-runtime.ts';
import { DDRAGON_FALLBACK_VERSION, DdragonVersions, emblemUrl, profileIconUrl, type TftChampion } from './games/tft/ddragon.ts';
import { TFT_CLOSE_WINDOW_MIN, tftClosingPoint, tftTierLabel, type TftPoint } from './games/tft.ts';
import { championsOf, joinPerson, leavePerson, renamePerson, unitePeople, type Person } from './people.ts';
import { ClaimDesk, type Claim } from './claims.ts';
import type { Shame } from './crew-stories.ts';
import { ME_CHANGES_PER_DAY, moveMe, pickMe, type PickResult } from './me.ts';
import { TftRecentFiller } from './games/tft-recent-fill.ts';
import { RECENT_PAGE, addRecent, newestAt, emptyRecent, knowsGame, type CheckedGame, type RecentLog } from './games/tft/recent.ts';
import { shiftDay } from './games/tft/stats.ts';
import { lastAddedOf, defaultGameOf, memberGame, pickGame, roomGames, roomView } from './room-view.ts';
import { autoRefreshInterval, CONFIRM_CALLS_PER_MEMBER as CONFIRM_CALLS } from './derive/refresh-plan.ts';
import type { WeeklyLog } from './derive/ranking.ts';
import { mergePacerPoint, pruneDuelPairs, type DuelPair, type RoomSettings } from './room-settings.ts';
import type { FrozenSeason } from './derive/season-archive.ts';
import { WEEKLY_CALLS_PER_MEMBER } from './collect/weekly.ts';

/** 방 수 상한 기본값. 넥슨 개발 단계 키 하루 약 1000회 기준 (사용자 결정 2026-12-18). 운영은 MAPLE_ROOM_MAX_ROOMS (서비스 단계 키 뒤 100, 사용자 2026-12-21) */
export const MAX_ROOMS = 20;
/** 방당 보이는 멤버 상한 */
export const MAX_MEMBERS_PER_ROOM = 12;
/** 숨김 포함 저장 멤버 상한. 숨김 뒤 재추가 반복으로 파일이 불어나는 것 차단 */
export const MAX_STORED_MEMBERS_PER_ROOM = 24;
/** 처음 넣을 때 거슬러 올라가는 최대 일수. 하루 3회 호출, 30일이면 약 90회 */
export const BACKFILL_DAYS = 30;
/** 과거 날짜 하나를 일시 오류 (5xx, 네트워크, 429 소진) 로 다시 부르는 최대 횟수. 넘으면 그 날은 빈 날로 둠 */
export const DATE_RETRY_LIMIT = 5;
/** 수동 갱신 간격 */
export const REFRESH_COOLDOWN_MS = 60_000;
/** 방을 열 때 자동 갱신하는 최소 간격. 실제 간격은 방 몫에 맞춰 늘어남 (derive/refresh-plan.ts) */
export const AUTO_REFRESH_AFTER_MS = 6 * 3600e3;
const DAY_MS = 86400e3;
/**
 * 멤버 추가 전용 하루 몫 (방마다). 추가 한 번 = ocid 1 + 실시간 3, 없는 닉네임은 1.
 * 12명을 하루에 넣을 수 있는 48. 없는 닉네임 반복도 여기서 멈춤
 */
export const ROOM_ADD_DAILY_CALLS = MAX_MEMBERS_PER_ROOM * 4;
/**
 * 멤버 추가가 서비스 전체에서 하루에 쓰는 몫 = 전역 예산의 10% (방 하나 12명분 48 아래로는 안 내림).
 * 추가는 방 몫이 0 이어도 통과하는 길이라 예산 분배 안에 따로 떼어 둠 (방 몫 합 + 상세 + 추가 <= 예산, 점검 6차 하1)
 */
export const addDailyCallsFor = (dailyBudget: number): number => Math.max(ROOM_ADD_DAILY_CALLS, Math.floor(dailyBudget * 0.1));
/**
 * 방마다 하루 넥슨 몫 = (전역 예산 - 상세 탭 몫 - 멤버 추가 몫) / 방 상한 (900 이면 720 / 20 = 36). 과거 채우기도 여기서 차감, 넘으면 다음 날.
 * 12명 방의 오늘 기록 한 회차 (실시간 2 + 그날 첫 union 1 = 36회) 가 들어가야 함 (시험 store-quota.test.ts)
 */
export const roomDailyCallsFor = (dailyBudget: number, maxRooms: number = MAX_ROOMS): number =>
  Math.max(1, Math.floor((dailyBudget - detailDailyCallsFor(dailyBudget) - addDailyCallsFor(dailyBudget)) / maxRooms));
export const ROOM_DAILY_CALLS = roomDailyCallsFor(DEFAULT_DAILY_CALLS);
/** 넥슨에 없던 닉네임을 다시 묻지 않는 시간 (같은 닉네임 반복 조회로 추가 몫을 태우지 않게) */
export const MISSING_NICKNAME_TTL_MS = 3600e3;
/** 없음 기억 (missing) 최대 수. 넘으면 만료분을 지우고, 그래도 넘으면 가장 오래된 것부터 버림 (메모리가 무한히 불어나지 않게) */
export const MISSING_CACHE_MAX_ENTRIES = 5000;
/**
 * TFT 멤버 추가 시도 (성공 + 없음) 하루 몫. 방마다 12명 x 2 (오타 한 번씩), 서비스 전체 100.
 * Riot 호출 한 번이 아니라 시도 한 번 단위: 추가 하나는 계정 1 + 순위 1 + 매치 목록 1 + 오늘 매치 (최대 20) 라 호출 수로 세면 예측이 어려움
 */
/** 순위와 띠에 쓰는 판 수 (화면 lol-view.js COUNTED) */
const LOL_FIRST = 20;
const MAX_EDITORS_PER_ROOM = 30;
const FRIENDS_CACHE_MS = 10 * 60_000;
/** 다른 게임 기록이 없던 라이엇 계정을 다시 보는 간격 */
const OTHER_CHECK_MS = 7 * 24 * 3600_000;
export const ROOM_TFT_ADD_DAILY_ATTEMPTS = MAX_MEMBERS_PER_ROOM * 2;
export const TFT_ADD_DAILY_ATTEMPTS = 100;
/**
 * TFT 방마다 하루 Riot 호출 몫 (추가, 갱신, 매일 수집, 최근 판 채우기 전부). 멤버 첫 추가와 최근 20판 = 최대 23 안팎, 8명이 첫날에 다 차는 값.
 * 12명 방 한 회차는 보통 60 안쪽, 최악은 12 x 22 = 264.
 * 방 하나가 Riot 하루 상한 (기본 1000) 을 혼자 태우지 못하게 함. 상한은 방 전체 합이 아니라 방 하나의 몫
 */
export const ROOM_TFT_DAILY_CALLS = 3000;
/**
 * 최근 판 채우기 (games/tft-recent-fill.ts) 가 방 몫에서 남기는 양. 채우기는 급하지 않으므로 추가와 갱신이 먼저
 * - 아직 안 들어온 친구 한 명 = 6 (계정, 순위, 목록, 오늘 판 셋). 방을 만든 날에만 빈 자리만큼
 * - 이미 있는 멤버 한 명 = 4 (그날 갱신 한 회차)
 */
/** 지난 판을 받을 때 남기는 몫 (친구 추가, 추천, 갱신) */
export const TFT_KEEP_FOR_USE = 300;
export const TFT_KEEP_PER_OPEN_SEAT = 6;
export const TFT_KEEP_PER_MEMBER = 4;
/** 채우기가 Riot 하루 상한에서 남기는 양 (다른 방의 추가, 갱신, 매일 수집) */
export const TFT_KEEP_GLOBAL = 200;
/** 롤과 스팀 각각의 하루 호출 상한 (서비스 전체) */
export const PLAY_DAILY_CALLS = 10_000;
/** 뒤에서 채우는 일의 열쇠. 한 게임이 오래 걸려도 다른 게임을 안 막음 */
const fillKey = (code: string, game: PlayGame): string => `${code}|${game}`;
/** 롤과 스팀: 방을 열 때 이만큼 지났으면 다시 받음 (한 사람에 2회 안팎) */
export const PLAY_REFRESH_MS = 30 * 60_000;
/** 같이 한 사람 찾기는 방 몫이 이만큼 넘게 남아 있을 때만 (한 번에 20번 남짓 씀, 갱신 몫을 먹지 않게) */
export const TFT_MATES_KEEP_ROOM = 100;
/** 같은 IP (IPv6 는 /64) 가 하루에 만들 수 있는 방 수 */
export const ROOM_CREATES_PER_IP_PER_DAY = 2;
/** 서비스 전체 하루 방 생성 상한 기본값. MAPLE_ROOM_CREATES_PER_DAY 로 조정 */
export const ROOM_CREATES_PER_DAY = 5;
/** 누구나 만들기를 연 서버에서 소유자 몫으로 남기는 방 자리와 하루 만들기 수. 전체 상한은 그대로라 호출 예산 분배도 그대로 */
export const OWNER_ROOMS = 5;
export const OWNER_CREATES_PER_DAY = 1;
/** 멤버 0명인 방은 열람과 무관하게 생성 뒤 이만큼 지나면 정리 (열어 두기만 해서 방 자리를 붙잡지 못하게) */
export const EMPTY_ROOM_TTL_MS = DAY_MS;
/** 방 활동 (갱신 때 기록 변화, 생성, 성공한 편집 키 행동) 도 열람도 이만큼 없는 방은 정리. 방 생성은 남의 방을 회수하지 않음 */
export const STALE_ROOM_TTL_MS = 14 * DAY_MS;
/** 넥슨 기록 변화가 이만큼 없으면 열람, 편집과 무관하게 정리 (열어 두거나 설정을 찔러서는 최대 이만큼만 자리를 붙잡음) */
export const INACTIVE_ROOM_TTL_MS = 60 * DAY_MS;
/** 어떤 방이든 이만큼 안 열리면 정리 (기록 있으면 보관 파일로) */
export const IDLE_ROOM_TTL_MS = 30 * DAY_MS;
/** 정리된 방 보관 파일의 수명. 고객센터 KarmoGG 부록의 보관 기간과 같은 값 (apps/help site.json karmogg-archive-retention) */
export const ARCHIVE_KEEP_DAYS = 30;
/** 보관 파일 이름 = <방 코드>-<정리한 KST 날짜>.json. 이 모양이 아닌 파일은 안 건드림 */
const ARCHIVE_FILE = /^[a-z0-9]+-(\d{4}-\d{2}-\d{2})\.json$/i;
/** 묘비 보관 기간과 개수 상한 */
export const TOMBSTONE_TTL_MS = 90 * DAY_MS;
export const TOMBSTONE_MAX = 500;
/** 열람 시각 저장 간격. 열 때마다 전체 파일을 쓰지 않게 */
const OPENED_SAVE_GAP_MS = 3600e3;
/** 주간 수집이 남길 몫에 더하는 여유. 멤버 한 묶음 (6회) 이 문턱 확인 뒤 겹친 갱신과 맞물려도 방 몫을 안 넘게 */
const WEEKLY_MARGIN_CALLS = WEEKLY_CALLS_PER_MEMBER;

export interface Member extends CharacterMeta {
  /** ocid 앞 12자. 서버 안의 중복 판정용 (API 에 안 나감) */
  id: string;
  /** 무작위 공개 id. API 와 화면의 멤버 지칭 (옛 저장본은 읽을 때 부여) */
  pid?: string;
  /** 실시간 union 을 마지막으로 받은 날 (KST). union 은 하루 한 번 */
  unionDay?: string;
  /** 오늘 기록 (실시간) 을 마지막으로 받은 시각. 갱신은 이 값이 오래된 멤버부터 */
  liveAt?: number;
  /** ocid 전체. 서버 전용 (화면과 API 응답에 안 나감). 옛 저장본에는 없음. TFT 멤버에는 없음 (넥슨 수집기가 건너뜀) */
  ocid?: string;
  /** TFT 멤버의 puuid 전체. 서버 전용. id 는 이 앞 12자 */
  puuid?: string;
  /** TFT 멤버의 'gameName#tagLine' (서버 전용, 조회용). name 에는 gameName 만 */
  riotId?: string;
  /** TFT 멤버의 이름을 Account API 로 마지막에 확인한 시각 (하루 한 번만 물어 호출 몫을 아낌) */
  nameCheckedAt?: number;
  /** TFT 멤버의 프로필 아이콘 id (Summoner-V4). 그림 주소는 Data Dragon 버전과 조립 (routes/rooms.ts) */
  profileIconId?: number;
  /** 라이엇 계정 본인 확인 (claims.ts). 화면에는 확인됐다는 것만 */
  claim?: Claim;
  /** 프로필 아이콘을 마지막에 확인한 시각. 이름 확인과 같은 간격 */
  iconCheckedAt?: number;
  /** TFT 멤버의 최근 랭크 판 (games/tft/recent.ts). 공개 응답에는 시각과 등수만. 옛 저장본에는 없음 = 다음 갱신이 채움 */
  recent?: RecentLog;
  /** 라이엇 계정의 다른 게임 (롤토체스면 롤) 에 기록이 없던 마지막 확인 시각 */
  otherCheckedAt?: number;
  /** 롤 판 기록 (games/lol/log.ts) */
  lol?: LolLog;
  /** 스팀 계정 번호와 게임별 시간 (games/steam.ts) */
  steamId?: string;
  steam?: SteamLog;
  /** 로스트아크 원정대 (games/loa.ts). 신원은 캐릭터 이름 */
  loa?: LoaLog;
  series: Point[];
  /** 멤버가 속한 게임. 옛 저장본에는 없음 = 읽을 때 방 게임 (없으면 메이플) 으로 채움 */
  game?: GameId;
  /** 방에서 뺀 멤버. 기록 보존, 보기 링크에 안 보임 */
  hidden?: boolean;
  /** 아직 못 받은 날짜 (몫 초과로 미룸). 다음 갱신이 이어서 받음 */
  pending?: string[];
  /** 오늘 물어봤는데 넥슨에 기록이 없던 날짜. 갱신마다 또 묻지 않게. 뒤늦게 나올 수 있어 다음 날 다시 물음 */
  blank?: { day: string; dates: string[] };
  /** 날짜별 일시 오류 횟수. DATE_RETRY_LIMIT 에 닿으면 그 날은 포기 (영구 장애로 몫을 계속 태우지 않게) */
  retries?: Record<string, number>;
  /** identity = 옛 저장본의 닉네임이 다른 캐릭터를 가리킴. 갱신 건너뜀 */
  warning?: 'identity';
  /** 장비 스냅샷과 소식 (collect/equipment.ts). 옛 저장본에는 없음 */
  equipment?: EquipmentLog;
  /** 심볼, 헥사 일일 스냅샷 (collect/snapshot.ts). 옛 저장본에는 없음 */
  snapshots?: SnapshotLog;
  /** 주간 계정 정보 (collect/weekly.ts). 옛 저장본에는 없음 */
  weekly?: WeeklyLog;
}

export interface Room {
  code: string;
  name: string;
  /** 방이 쓰는 게임 (games/registry.ts). 옛 저장본에는 없음 = 읽을 때 maple 로 채움 */
  game?: GameId;
  /** 비메이플 게임의 갱신 시각과 마지막 갱신 결과 (메이플은 refreshedAt, lastRun 칸). room-view.ts 가 읽음 */
  runs?: Partial<Record<GameId, { refreshedAt: number; lastRun?: LastRun }>>;
  createdAt: number;
  refreshedAt: number;
  /** 마지막 멤버 추가 시각. 자동 갱신 판정에만 사용 (추가 직후 같은 값 재조회 방지) */
  lastAddedAt?: number;
  /** 게임마다 마지막 추가 시각. 다른 게임의 추가가 기준 시각과 자동 갱신을 미루지 않게 (room-view.ts lastAddedOf) */
  addedAt?: Partial<Record<GameId, number>>;
  /** 갱신 때 새 점의 레벨이나 경험치가 실제로 바뀐 마지막 시각 (넥슨 기록 변화). 정리 판정 14일, 60일 규칙 */
  lastChangedAt?: number;
  /** 편집 키 행동이 실제로 상태를 바꾼 마지막 시각. 정리 판정 14일 규칙에만 (60일 규칙은 넥슨 기록 변화만) */
  editedAt?: number;
  /** 마지막 열람 시각 (1시간 단위로 저장). 정리 판정 */
  openedAt?: number;
  /** 오늘 (KST) 이 방이 쓴 넥슨 호출 수 */
  calls?: { day: string; count: number };
  /** 오늘 (KST) 이 방이 멤버 추가로 쓴 넥슨 호출 수 (추가 전용 몫) */
  addCalls?: { day: string; count: number };
  /** 오늘 (KST) 이 방의 TFT 멤버 추가 시도 수 (성공 + 없음) */
  tftAddCalls?: { day: string; count: number };
  /** 오늘 (KST) 이 방이 쓴 Riot 호출 수 (추가, 갱신, 매일 수집) */
  tftCalls?: { day: string; count: number };
  /** 마지막 갱신 결과. 끝난 시각과 일시 오류로 못 받은 수 */
  lastRun?: LastRun;
  /** 과거 채우기 차례. 마지막으로 하루를 받은 멤버의 공개 id, 다음은 그 뒤 멤버부터 */
  backfillCursor?: string;
  /** 편집 키 sha256 hex */
  editKeyHash: string;
  /** 로그인만으로 편집하는 계정 id (editors.ts). 화면에는 안 나감 */
  editors?: string[];
  /** 소유자 (운영자 계정 또는 소유자 값) 가 롤토체스 방을 만들었거나 라이엇 ID 를 넣은 방. 로그인한 친구가 편집 링크로 라이엇 ID 를 더할 수 있음 */
  ownerMade?: boolean;
  members: Member[];
  /** 같은 사람의 캐릭터 묶음 (people.ts). 옛 저장본에는 없음 */
  people?: Person[];
  /** 계정마다 고른 「이게 나」 (me.ts). 고른 본인에게만 보임 */
  me?: Record<string, string[]>;
  /** 본인이 끈 흑역사 (멤버 공개 id 마다. routes/crew.ts). 확인한 본인에게만 보임 */
  quiet?: Record<string, Shame[]>;
  /** 방 설정 (시즌, 페이서, 배경, 결투 짝). room-settings.ts. 옛 저장본에는 없음 = 기본값 */
  settings?: RoomSettings;
  /** 지난 시즌 보관함 (2차 B28, derive/season-archive.ts). 얼린 글자와 수만. 옛 저장본에는 없음 */
  seasons?: FrozenSeason[];
}

interface State {
  version: 1;
  rooms: Record<string, Room>;
  /** IP 해시 -> 그날 만든 방 수 */
  creations?: Record<string, { day: string; count: number }>;
  /** 그날 서비스 전체에서 만든 방 수 */
  createdToday?: { day: string; count: number };
  /** 그날 서비스 전체에서 멤버 추가로 쓴 넥슨 호출 수 */
  addCallsToday?: { day: string; count: number };
  /** 그날 서비스 전체 TFT 멤버 추가 시도 수 */
  tftAddCallsToday?: { day: string; count: number };
  /** 그날 정리된 방이 풀에서 차지하던 양 (방마다 max(보장 몫, 풀 사용량)). 정리돼도 쓴 호출은 사라지지 않게 roomLimit 의 others 에 더함 */
  retiredSpentToday?: { day: string; count: number };
  /** 정리된 방 묘비. 방 코드 -> 정리 시각 (ms). 없는 방이 정리돼서인지 알려 주는 용도 (이유는 늘 오래 안 써서) */
  retired?: Record<string, number>;
}

export interface StoreOptions {
  roomDailyCalls?: number;
  /**
   * 방 몫 전체 풀 (방 몫 x 방 상한). 방이 적은 날 남는 몫을 먼저 온 방이 더 쓰게 하는 한도.
   * 생략하면 roomDailyCalls 도 생략한 운영 기본은 ROOM_DAILY_CALLS x MAX_ROOMS, roomDailyCalls 만 준 시험은 늘리지 않음 (방 몫 그대로)
   */
  roomPoolCalls?: number;
  /** 멤버 추가 전용 몫. 방마다, 서비스 전체 */
  roomAddDailyCalls?: number;
  addDailyCalls?: number;
  /** TFT 추가 시도 몫 (방마다, 서비스 전체) 과 방마다 Riot 호출 몫 */
  roomTftAddDailyAttempts?: number;
  tftAddDailyAttempts?: number;
  roomTftDailyCalls?: number;
  /** 최근 창 밖의 지난 판까지 받기 (기본 켬. 최근 창만 보는 시험에서 끔) */
  tftOlder?: boolean;
  createsPerIpPerDay?: number;
  createsPerDay?: number;
  /** 방 수 상한. 생략 = MAX_ROOMS. 방 몫 (roomDailyCalls) 도 이 값으로 나눈 것을 같이 줌 */
  maxRooms?: number;
  /** 상세 탭 하루 몫 (collect/detail.ts 와 같은 값). 주간 수집이 남겨 둘 몫 계산에 씀 */
  detailDailyCalls?: number;
  /** TFT 재료 (시험이 주입). 생략하면 환경 (RIOT_API_KEY, TFT_FIXTURES) 에서 처음 쓸 때 만듦 */
  tft?: TftDeps | null;
  /** 롤과 스팀 어댑터 (시험이 주입). 생략하면 환경의 키로 */
  plays?: Partial<Record<PlayGame, PlayAdapter>>;
  /** 스팀 상점 정보. 생략하면 plays 를 준 시험은 없음, 운영은 처음 볼 때 만듦 */
  steamShop?: SteamShop | null;
}

/** 마지막 갱신 결과. stop = 한도나 키 거절 (no_key) 로 멈춘 회차 (일시 오류와 구분해 화면이 이유를 말함) */
export interface LastRun {
  at: number;
  failed: number;
  stop?: 'budget' | 'quota' | 'no_key';
}
export type AddMemberError = 'no_room' | 'full' | 'not_found' | 'duplicate' | 'busy' | 'pacer';
/** 추가 결과. duplicate 는 이미 방에 있는 멤버를 같이 돌려줌 (화면이 지금 이름을 말하게). 그 밖의 오류는 오류 이름만 */
export type AddMemberResult = { ok: true; member: Member } | { ok: false; error: AddMemberError; member?: Member };
/** 이름 확인 간격 (갱신이 하루 한 번보다 잦아도 Account 조회는 이만큼 간격) */
const NAME_CHECK_EVERY_MS = 20 * 3_600_000;
export type RefreshError = 'no_room' | 'busy' | 'cooldown' | 'quota' | 'budget';

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;

/** 새 방 코드 = 36진 12자 (약 62비트). 옛 10자 코드도 유효 */
export const isValidRoomCode = (raw: unknown): raw is string => typeof raw === 'string' && /^[a-z0-9]{10}(?:[a-z0-9]{2})?$/.test(raw);
const CODE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const newRoomCode = (): string => Array.from({ length: 12 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
const newPid = (): string => crypto.randomBytes(6).toString('hex');
export const isValidEditKey = (raw: unknown): raw is string => typeof raw === 'string' && /^[a-f0-9]{32}$/.test(raw);
/**
 * 화면과 API 가 쓰는 멤버 id. 실제 방은 무작위 공개 id (pid, ocid 와 무관), 모의 방 (pid 없음) 은 고정 id.
 * 내부 id (ocid 앞 12자) 는 저장과 수집기 안에서만
 */
export const publicId = (m: Pick<Member, 'id' | 'pid'>): string => m.pid ?? m.id;

/** 방의 멤버 id 를 공개 id 로 바꾼 사본 (파생 계산 입력용) */
export const withPublicIds = (room: Room): Room => ({ ...room, members: room.members.map((m) => ({ ...m, id: publicId(m) })) });

/** API 의 멤버 지칭 = 공개 id (pid, 16진 12자). 형식만 넓게 확인 */
export const isValidMemberId = (raw: unknown): raw is string => typeof raw === 'string' && /^[\p{L}\p{N}_-]{1,32}$/u.test(raw);

/** 메이플 닉네임 = 한글, 영문, 숫자 1~12자. 공백, 기호, 제어 문자 거절 */
export const isValidNickname = (raw: unknown): raw is string =>
  typeof raw === 'string' && /^[\p{L}\p{N}]{1,12}$/u.test(raw.trim());

/** 제어 문자와 서식 문자 (양방향 뒤집기 등) 제거, 글자 단위 30자 */
export const cleanRoomName = (raw: unknown): string => {
  const text = typeof raw === 'string' ? Array.from(raw.replace(CONTROL_CHARS, '').replace(/\p{Cf}/gu, '').trim()).slice(0, 30).join('').trim() : '';
  return text || '친구방';
};

/**
 * 라이엇 ID = 'gameName#tagLine'. gameName 3~16자 (글자, 숫자, 공백, _ . -, 앞뒤 공백 없음), tagLine 글자와 숫자 3~5자 (한글, 일본어 포함).
 * 글자 수는 글자 단위 (한글 1자 = 1)
 */
export const isValidRiotId = (raw: unknown): raw is string => {
  if (typeof raw !== 'string') return false;
  // NFC 로 합친 뒤 검사 (조합형 한글이 글자 수에서 달라지지 않게). 화면 games.js 의 splitRiotId 와 같은 규칙
  const text = raw.normalize('NFC').trim();
  const at = text.lastIndexOf('#');
  if (at < 0) return false;
  const name = text.slice(0, at);
  const tag = text.slice(at + 1);
  const length = Array.from(name).length;
  return length >= 3 && length <= 16 && /^[\p{L}\p{M}\p{N}_.-]+(?: [\p{L}\p{M}\p{N}_.-]+)*$/u.test(name) && /^[\p{L}\p{M}\p{N}]{3,5}$/u.test(tag);
};

/** 게임별 멤버 입력 검사. 메이플은 닉네임 규칙 그대로 */
/** 입력 한 줄의 게임: '#' 이 있으면 라이엇 ID (TFT), 아니면 메이플 닉네임 */
export const detectGame = (raw: string): GameId => (raw.includes('#') ? 'tft' : 'maple');

export const isValidMemberInput = (game: GameId | undefined, raw: unknown): raw is string => (isRiotGame(game) ? isValidRiotId(raw) : game === 'steam' ? parseSteam(raw) !== null : isValidNickname(raw));

/** 'gameName#tagLine' -> [gameName, tagLine] (isValidRiotId 통과한 값만) */
const splitRiotId = (riotId: string): [string, string] => {
  const text = riotId.trim().normalize('NFC');
  const at = text.lastIndexOf('#');
  return [text.slice(0, at), text.slice(at + 1)];
};

const hashKey = (key: string): string => crypto.createHash('sha256').update(key).digest('hex');

/** 방 몫이나 전역 예산 초과. 남은 날짜는 pending 에 남기고 멈춤 */
const isOutOfCalls = (error: unknown): boolean => error instanceof Error && (error.message === 'quota' || error.message === 'budget');

/** 옛 저장본 보정. 공개 id 없는 멤버에 부여 */
function migrate(state: State): State {
  for (const room of Object.values(state.rooms)) {
    for (const member of room.members) member.pid ??= newPid();
    // 게임 칸이 없던 옛 방은 메이플 (저장 버전은 그대로, 다음 저장에 칸이 같이 써짐)
    room.game ??= DEFAULT_GAME;
    // 멤버 게임 칸이 없던 저장본: 방 게임을 물려받음 (옛 TFT 방 = TFT 멤버만 있는 방)
    for (const member of room.members) member.game ??= room.game;
    // 옛 TFT 방의 갱신 시각과 결과는 TFT 칸으로 옮김 (방 칸은 메이플 몫)
    if (room.game === 'tft' && !room.runs?.tft && room.members.length) {
      room.runs = { ...room.runs, tft: { refreshedAt: room.refreshedAt, ...(room.lastRun ? { lastRun: room.lastRun } : {}) } };
      room.refreshedAt = 0;
      delete room.lastRun;
    }
    // TFT 점에 추가 칸이 빠진 옛 저장본 (lv 만 있는 점) 은 lv 를 랭크 점수로 읽어 채움. 배치 전 (lv 0) 은 그대로
    {
      for (const member of room.members.filter((m) => m.game === 'tft')) {
        // puuid 가 ocid 칸에 들어 있던 저장본: 넥슨 수집기가 집지 않게 옮김
        if (member.ocid) {
          member.puuid ??= member.ocid;
          delete member.ocid;
        }
        for (const point of member.series as Array<Point & { rankScore?: number | null; tierLabel?: string }>) {
          if (point.rankScore === undefined && point.lv > 0) point.rankScore = point.lv;
          if (point.tierLabel === undefined) point.tierLabel = tftTierLabel({ rankScore: point.rankScore ?? null });
        }
      }
    }
    // 활동 시각이 없던 옛 방은 마지막 갱신 시각 (없으면 생성) 부터
    room.lastChangedAt ??= room.refreshedAt || room.createdAt;
  }
  return state;
}

/** 매일 수집 방 하나의 결과 (runDaily) */
export type DailyResult = 'ok' | 'no_room' | 'empty' | 'quota' | 'budget' | 'closing' | 'retry' | 'no_key' | 'skipped';
/** 매일 수집이 게임별 멈춤을 주고받는 상자. skip = 이미 멈춘 게임 (건너뜀), stopped = runDaily 가 새로 멈춘 게임을 채움 */
export interface DailyControl {
  skip: ReadonlySet<GameId>;
  stopped: Set<GameId>;
}

export class MapleRoomStore {
  private state: State;
  /** 방 코드 -> 진행 중 작업. 같은 방 작업 겹침 방지 */
  private readonly busy = new Map<string, Promise<void>>();
  private readonly client: NexonMapleClient;
  /** 게임별 어댑터 (처음 쓸 때 만듦). 게임 서버 호출은 여기를 거침 */
  private readonly adapters = new Map<GameId, GameAdapter>();
  private readonly statePath: string;
  private readonly now: () => number;
  private readonly roomDailyCalls: number;
  private readonly roomPoolCalls: number;
  private readonly roomAddDailyCalls: number;
  private readonly addDailyCalls: number;
  private readonly roomTftAddDailyAttempts: number;
  private readonly tftAddDailyAttempts: number;
  private readonly roomTftDailyCalls: number;
  private readonly tftOlder: boolean;
  private readonly createsPerIpPerDay: number;
  private readonly createsPerDay: number;
  private readonly maxRooms: number;
  private readonly detailDailyCalls: number;
  /** 방 생성 IP 가명 (날마다 바뀌는 열쇠, 열쇠는 환경 변수 MAPLE_ROOM_IP_SECRET 에서 만들어 재시작해도 그날 IP 별 생성 수가 이어짐, daily-hmac.ts) */
  private readonly ipTags: DailyHmac;
  /** 종료 중. 새 작업 거절 */
  private closing = false;
  /** '방 코드|넥슨에 보낸 닉네임 (trim, NFC)' -> 확정 「없음」 기록 시각. 1시간 안 같은 방 같은 닉네임은 넥슨을 안 부름 (메모리, 방마다 따로) */
  private readonly missing = new Map<string, number>();
  /** TFT 재료. undefined = 아직 안 만듦 */
  private tft: TftDeps | null | undefined;
  /** 최근 판 채우기 (방 잠금 밖) */
  private readonly filler = new TftRecentFiller();
  /** 롤 판 상세를 뒤에서 받는 방 */
  private readonly playFills = new Map<string, Promise<void>>();
  /** 일시 오류로 멈춘 채우기를 다시 시작할 때까지. 라이엇의 2분 한도가 지나는 만큼 */
  playRetryMs = 130_000;
  /** 하나도 못 받고 이어서 멈춘 횟수 */
  private readonly playStalls = new Map<string, number>();
  private shop: SteamShop | null | undefined;
  /** 스팀 친구 추천. 방 -> 잠깐 기억한 목록 */
  private readonly steamCircles = new Map<string, { key: string; at: number; list: SteamFriend[] | null }>();
  /** 라이엇 계정의 다른 게임을 뒤에서 찾는 중인 방 */
  private readonly riotLinks = new Map<string, Promise<void>>();
  /** 롤 챔피언 이름과 그림 (Data Dragon, 키 없음) */
  private readonly lolArt = new DdragonVersions({ now: () => this.now(), fetch: (url) => fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) }) });

  constructor(client: NexonMapleClient, statePath: string, now: () => number = () => Date.now(), options: StoreOptions = {}) {
    this.client = client;
    this.statePath = statePath;
    this.now = now;
    this.maxRooms = options.maxRooms ?? MAX_ROOMS;
    this.roomDailyCalls = options.roomDailyCalls ?? ROOM_DAILY_CALLS;
    this.roomPoolCalls = options.roomPoolCalls ?? (options.roomDailyCalls === undefined ? ROOM_DAILY_CALLS * this.maxRooms : this.roomDailyCalls);
    this.roomAddDailyCalls = options.roomAddDailyCalls ?? ROOM_ADD_DAILY_CALLS;
    this.addDailyCalls = options.addDailyCalls ?? addDailyCallsFor(DEFAULT_DAILY_CALLS);
    this.roomTftAddDailyAttempts = options.roomTftAddDailyAttempts ?? ROOM_TFT_ADD_DAILY_ATTEMPTS;
    this.tftAddDailyAttempts = options.tftAddDailyAttempts ?? TFT_ADD_DAILY_ATTEMPTS;
    this.roomTftDailyCalls = options.roomTftDailyCalls ?? ROOM_TFT_DAILY_CALLS;
    this.tftOlder = options.tftOlder ?? true;
    this.createsPerIpPerDay = options.createsPerIpPerDay ?? ROOM_CREATES_PER_IP_PER_DAY;
    this.createsPerDay = options.createsPerDay ?? ROOM_CREATES_PER_DAY;
    this.detailDailyCalls = options.detailDailyCalls ?? detailDailyCallsFor(DEFAULT_DAILY_CALLS);
    this.tft = options.tft ?? undefined;
    this.shop = options.steamShop ?? (options.plays ? null : undefined);
    for (const [game, adapter] of Object.entries(options.plays ?? {})) this.adapters.set(game as PlayGame, adapter);
    this.ipTags = new DailyHmac(now, kstDate, { secret: statePath ? ipSecret() : null, purpose: 'store' });
    this.state = this.load();
  }

  /** 넥슨 키가 있나 (메이플 방 기준. TFT 는 hasKeyFor, 둘 중 하나는 hasAnyKey) */
  get hasKey(): boolean {
    return this.client.hasKey;
  }

  /** TFT 재료. 시험이 준 것이나 환경에서 처음 쓸 때 만든 것. 환경에 키가 없으면 null (다음에 다시 봄) */
  private tftDeps(): TftDeps | null {
    if (this.tft === undefined) this.tft = createTftDeps(process.env, { budgetPath: this.statePath ? path.join(path.dirname(this.statePath), 'riot-budget.json') : '', now: this.now }) ?? undefined;
    return this.tft ?? null;
  }

  /** 게임 id 의 어댑터. 알 수 없거나 닫혀 있으면 game_unavailable 을 던짐 */
  adapter(game: GameId = DEFAULT_GAME): GameAdapter {
    let found = this.adapters.get(game);
    if (!found) {
      found = isPlayGame(game) ? this.playAdapter(game) : getAdapter(game, { nexon: this.client, tft: game === 'tft' ? this.tftDeps() : null });
      this.adapters.set(game, found);
    }
    return found;
  }

  /** 스팀 상점 정보. 스팀 키가 없는 서버와 시험에서는 null */
  get steamShop(): SteamShop | null {
    if (this.shop === undefined && this.hasKeyFor('steam')) {
      this.shop = new SteamShop({ now: this.now, fetch: (url) => fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) }), filePath: this.statePath ? path.join(path.dirname(this.statePath), 'steam-shop.json') : '' });
    }
    return this.shop ?? null;
  }

  /** 롤과 스팀 어댑터. 키가 없으면 game_unavailable (다음에 다시 봄) */
  private playAdapter(game: PlayGame): PlayAdapter {
    if (!isAvailableGame(game)) throw new Error('game_unavailable');
    const dir = this.statePath ? path.dirname(this.statePath) : '';
    const meter = new RiotMeter(PLAY_DAILY_CALLS, this.now, dir ? path.join(dir, `${game}-budget.json`) : '');
    if (game === 'loa') {
      return createLoaAdapter({ meter, now: this.now, apiKey: () => apiKey(LOA_KEY), fetch: (url, init) => fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) }) });
    }
    if (game === 'steam') {
      return createSteamAdapter({ meter, now: this.now, apiKey: () => apiKey(STEAM_KEY), fetch: (url) => fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) }) });
    }
    return createLolAdapter({
      client: new LolClient({ fetch: globalThis.fetch as never, apiKey: () => apiKey(LOL_KEY) }),
      meter,
      now: this.now,
      hasKey: () => apiKey(LOL_KEY) !== null,
      ...(dir ? { matches: createMatchStore(path.join(dir, 'lol-matches')) } : {}),
    });
  }

  /** 한 게임의 방 보기 (멤버만 그 게임). game 생략 = 방 기본 게임. 방이 없으면 null */
  view(code: string, raw?: unknown): Room | null {
    const room = this.getRoom(code);
    return room ? roomView(room, pickGame(room, raw)) : null;
  }

  /** 게임 칸 값 -> 방 기본 게임 (모르는 값도 기본) */
  gameOf(room: Room, raw?: unknown): GameId {
    return pickGame(room, raw);
  }

  /** 한 게임의 보이는 멤버 */
  private visibleOf(room: Room, game: GameId): Member[] {
    return room.members.filter((m) => !m.hidden && memberGame(m) === game);
  }

  /** 게임별 갱신 시각 (메이플은 방 칸, 나머지는 runs) */
  private refreshedAtOf(room: Room, game: GameId): number {
    return game === DEFAULT_GAME ? room.refreshedAt : (room.runs?.[game]?.refreshedAt ?? 0);
  }

  private setRefreshedAt(room: Room, game: GameId, at: number): void {
    if (game === DEFAULT_GAME) room.refreshedAt = at;
    else (room.runs ??= {})[game] = { ...room.runs?.[game], refreshedAt: at };
  }

  private setLastRun(room: Room, game: GameId, lastRun: LastRun): void {
    if (game === DEFAULT_GAME) room.lastRun = lastRun;
    else (room.runs ??= {})[game] = { refreshedAt: room.runs?.[game]?.refreshedAt ?? 0, lastRun };
  }

  /** 방 게임의 키가 있나. 어댑터를 못 만들면 (TFT 키를 뺀 서버에 남은 옛 방) false */
  hasKeyFor(game: GameId | undefined): boolean {
    try {
      return this.adapter(game).hasKey;
    } catch {
      return false;
    }
  }

  /** 어느 게임이든 키가 있나 (매일 수집을 돌릴지) */
  get hasAnyKey(): boolean {
    return gameIds().some((game) => this.hasKeyFor(game));
  }

  /** 방 게임의 오늘 남은 호출 수. 어댑터가 없으면 0 */
  callsLeftFor(game: GameId | undefined): number {
    try {
      return this.adapter(game).callsLeft;
    } catch {
      return 0;
    }
  }

  private load(): State {
    if (!fs.existsSync(this.statePath)) return { version: 1, rooms: {} };
    try {
      const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf-8')) as Partial<State>;
      return migrate({ version: 1, rooms: parsed.rooms ?? {}, creations: parsed.creations ?? {}, createdToday: parsed.createdToday, addCallsToday: parsed.addCallsToday, tftAddCallsToday: parsed.tftAddCallsToday, retiredSpentToday: parsed.retiredSpentToday, retired: parsed.retired });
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

  /** 최근 판을 뒤에서 채우는 중인가 (방은 안 잠김). 게임을 대면 화면이 기다릴 것만: 이미 받은 롤 판의 핑을 다시 받는 것은 안 셈 */
  isFilling(code: string, game?: GameId): boolean {
    if (game === 'steam') return this.playFills.has(fillKey(code, 'steam'));
    const room = this.getRoom(code), lol = this.playFills.has(fillKey(code, 'lol')) && (!game || !!room && this.visibleOf(room, 'lol').some((m) => m.lol?.todo.length));
    return this.filler.isFilling(code) || lol || this.riotLinks.has(code) || (!game && this.isFilling(code, 'steam'));
  }

  /** 시험과 종료 때 진행 중 작업 대기 (뒤에서 도는 최근 판 채우기까지) */
  async idle(code: string): Promise<void> {
    while (this.busy.has(code) || this.isFilling(code)) {
      await this.busy.get(code);
      await this.riotLinks.get(code);
      await Promise.all([this.playFills.get(fillKey(code, 'lol')), this.playFills.get(fillKey(code, 'steam'))]);
      await this.filler.idle(code);
    }
  }

  /** 종료 신호 때. 새 작업을 막고 진행 중 작업을 상한까지 기다린 뒤 저장 */
  async shutdown(timeoutMs = 10_000): Promise<void> {
    this.closing = true;
    let timer: NodeJS.Timeout | undefined;
    const waitAll = Promise.all([...new Set([...this.busy.keys(), ...this.filler.codes(), ...[...this.playFills.keys()].map((key) => key.split('|')[0]!), ...this.riotLinks.keys()])].map((code) => this.idle(code)));
    await Promise.race([waitAll, new Promise<void>((resolve) => (timer = setTimeout(resolve, timeoutMs)))]);
    clearTimeout(timer);
    this.save();
  }

  getRoom(code: string): Room | null {
    return Object.hasOwn(this.state.rooms, code) ? this.state.rooms[code] : null;
  }

  /** 방을 열 때. 정리 판정용 열람 시각 */
  touch(code: string): void {
    const room = this.getRoom(code);
    if (!room) return;
    if (this.now() - (room.openedAt ?? 0) < OPENED_SAVE_GAP_MS) return;
    room.openedAt = this.now();
    this.save();
  }

  /** 방이 오늘 쓴 넥슨 호출 수 */
  private spentToday(room: Room): number {
    return room.calls?.day === kstDate(this.now()) ? room.calls.count : 0;
  }

  /** 풀 계산용 사용량 = 오늘 쓴 호출에서 멤버 추가 호출을 뺀 양 (추가는 전용 몫으로 따로 세어 예산 합에 이미 들어 있음) */
  private poolSpent(room: Room): number {
    const today = kstDate(this.now());
    const add = room.addCalls?.day === today ? room.addCalls.count : 0;
    return Math.max(0, this.spentToday(room) - add);
  }

  /** 오늘 정리된 방들이 풀에서 차지한 양 */
  private retiredToday(): number {
    return this.state.retiredSpentToday?.day === kstDate(this.now()) ? this.state.retiredSpentToday.count : 0;
  }

  /**
   * 이 방의 오늘 한도 = 보장 몫 (roomDailyCalls) + 풀에 남는 여유.
   * - 여유 = 풀 - 다른 방들의 max(보장 몫, 쓴 양) 합 - 오늘 더 만들 수 있는 방 x 보장 몫. 방이 적은 날 처음 넣은 멤버의 과거 채우기가 빨라짐
   * - 쓴 양 = 멤버 추가 호출을 뺀 방 호출 (poolSpent). 추가는 전용 몫 (addDailyCalls) 으로 따로 막으므로 방 합 + 상세 + 추가 <= 하루 예산
   * - 어떤 방 수에서도 (남은 방 + 오늘 정리된 방) 의 max(보장 몫, 쓴 양) 합이 풀 (방 상한 x 보장 몫) 을 안 넘음. 방이 중간에 생기거나 정리돼도 보장 몫은 그대로 (생성 수와 정리 합은 저장본이라 재시작해도 같음)
   */
  private roomLimit(room: Room): number {
    const base = this.roomDailyCalls;
    if (this.roomPoolCalls <= base) return base;
    const rooms = Object.values(this.state.rooms);
    const others = rooms.reduce((n, r) => (r === room ? n : n + Math.max(base, this.poolSpent(r))), this.retiredToday());
    return Math.max(base, this.roomPoolCalls - others - this.newRoomsToday() * base);
  }

  /** 오늘 더 만들 수 있는 방 수 (하루 생성 상한과 방 상한 안) */
  private newRoomsToday(): number {
    const today = kstDate(this.now());
    const created = this.state.createdToday?.day === today ? this.state.createdToday.count : 0;
    return Math.max(0, Math.min(this.createsPerDay - created, this.maxRooms - Object.keys(this.state.rooms).length));
  }

  /** 오늘 이 방에 남은 넥슨 호출 몫 (보장 몫 + 풀 여유) */
  quotaLeft(code: string, game?: GameId): number {
    const room = this.getRoom(code);
    if (!room) return 0;
    // TFT: 방 몫과 Riot 하루 상한 중 작은 쪽
    if ((game ?? DEFAULT_GAME) === 'tft') {
      const used = room.tftCalls?.day === kstDate(this.now()) ? room.tftCalls.count : 0;
      return Math.max(0, Math.min(this.roomTftDailyCalls - used, this.callsLeftFor('tft')));
    }
    if (isPlayGame(game)) return this.callsLeftFor(game);
    return Math.max(0, this.roomLimit(room) - this.spentToday(room));
  }

  /** 몫 초과로 못 받은 날짜가 남은 방 */
  isDeferred(code: string, game: GameId = DEFAULT_GAME): boolean {
    return Boolean(this.getRoom(code)?.members.some((m) => !m.hidden && memberGame(m) === game && m.pending?.length));
  }

  /** 방 몫 계량기. 몫을 넘으면 quota 로 던짐. reserve = 이 작업이 남겨 둘 몫 (매일 수집이 오늘 기록 몫을 남김) */
  private meter(room: Room, reserve = 0): CallMeter {
    return {
      spend: () => {
        const today = kstDate(this.now());
        if (room.calls?.day !== today) room.calls = { day: today, count: 0 };
        if (room.calls.count >= this.roomLimit(room) - reserve) throw new Error('quota');
        room.calls.count += 1;
      },
    };
  }

  /**
   * 멤버 추가 계량기. 일반 방 몫과 따로 막음 (방 몫이 다해도 추가는 됨), 대신 추가 전용 몫 두 개로 hard 제한.
   * - 방마다 하루 roomAddDailyCalls, 서비스 전체 하루 addDailyCalls. 넘으면 add_quota
   * - 없는 닉네임 조회도 차감. 쓴 호출은 방 몫에도 세어 과거 채우기가 그만큼 뒤로 밀림
   */
  private addMeter(room: Room): CallMeter {
    return {
      spend: () => {
        const today = kstDate(this.now());
        if (room.addCalls?.day !== today) room.addCalls = { day: today, count: 0 };
        if (this.state.addCallsToday?.day !== today) this.state.addCallsToday = { day: today, count: 0 };
        if (room.addCalls.count >= this.roomAddDailyCalls || this.state.addCallsToday.count >= this.addDailyCalls) throw new Error('add_quota');
        room.addCalls.count += 1;
        this.state.addCallsToday.count += 1;
        if (room.calls?.day !== today) room.calls = { day: today, count: 0 };
        room.calls.count += 1;
      },
    };
  }

  /**
   * TFT 방 Riot 호출 계량기. 어댑터가 Riot 호출마다 먼저 이 계량기를 지남 (전역 Riot 계량기보다 앞).
   * 방마다 하루 roomTftDailyCalls 를 넘으면 Error('quota'), 이때 Riot 호출도 전역 계량기 차감도 없음
   */
  private tftRoomMeter(room: Room): CallMeter {
    return {
      spend: () => {
        const today = kstDate(this.now());
        if (room.tftCalls?.day !== today) room.tftCalls = { day: today, count: 0 };
        if (room.tftCalls.count >= this.roomTftDailyCalls) throw new Error('quota');
        room.tftCalls.count += 1;
      },
    };
  }

  /**
   * TFT 멤버 추가 시도 한 번 차감 (Riot 를 부르기 직전에만). 방 몫이나 서비스 전체 몫을 넘으면 Error('add_quota'),
   * 메이플 추가 (addMeter) 와 같은 오류. 메이플 추가 몫 (addCallsToday) 과는 따로 셈
   */
  private spendTftAddAttempt(room: Room): void {
    const today = kstDate(this.now());
    if (room.tftAddCalls?.day !== today) room.tftAddCalls = { day: today, count: 0 };
    if (this.state.tftAddCallsToday?.day !== today) this.state.tftAddCallsToday = { day: today, count: 0 };
    if (room.tftAddCalls.count >= this.roomTftAddDailyAttempts || this.state.tftAddCallsToday.count >= this.tftAddDailyAttempts) throw new Error('add_quota');
    room.tftAddCalls.count += 1;
    this.state.tftAddCallsToday.count += 1;
  }

  /** 없음 기억 하나 넣기. 만료분을 지우고, 상한이면 가장 오래된 것부터 버림 */
  private rememberMissing(key: string): void {
    const now = this.now();
    this.missing.delete(key);
    if (this.missing.size >= MISSING_CACHE_MAX_ENTRIES) {
      for (const [k, at] of this.missing) if (now - at >= MISSING_NICKNAME_TTL_MS) this.missing.delete(k);
      // Map 은 넣은 순서 = 시각 순서
      while (this.missing.size >= MISSING_CACHE_MAX_ENTRIES) this.missing.delete(this.missing.keys().next().value as string);
    }
    this.missing.set(key, now);
  }

  /** 편집 키 확인. 길이 고정 해시 비교라 timingSafeEqual 가능 */
  canEdit(code: string, key: unknown): boolean {
    const room = this.getRoom(code);
    if (!room || !isValidEditKey(key) || typeof room.editKeyHash !== 'string') return false;
    const want = Buffer.from(room.editKeyHash, 'hex');
    const got = Buffer.from(hashKey(key), 'hex');
    return want.length === got.length && crypto.timingSafeEqual(want, got);
  }

  isEditor(code: string, accountId: string): boolean {
    return this.getRoom(code)?.editors?.includes(accountId) ?? false;
  }

  /** 계정을 방에 연결. 가득 찼으면 그대로 (편집 링크로는 계속 편집) */
  addEditor(code: string, accountId: string): void {
    const room = this.getRoom(code);
    if (!room || room.editors?.includes(accountId) || (room.editors?.length ?? 0) >= MAX_EDITORS_PER_ROOM) return;
    (room.editors ??= []).push(accountId);
    this.save();
  }

  dropEditor(code: string, accountId: string): void {
    const room = this.getRoom(code);
    if (!room?.editors?.includes(accountId)) return;
    room.editors = room.editors.filter((id) => id !== accountId);
    if (!room.editors.length) delete room.editors;
    this.save();
  }

  /** 지워진 (to 없음) 계정과 합쳐진 계정의 연결, 고른 나, 본인 확인을 모든 방에서 바꿈 */
  moveAccount(from: string, to: string | null): void {
    const linked = this.roomsOf(from);
    for (const room of linked) {
      if (to) room.editors = [...new Set(room.editors!.map((id) => (id === from ? to : id)))];
      else this.dropEditor(room.code, from);
    }
    const moved = Object.values(this.state.rooms).filter((room) => moveMe(room, from, to));
    if (linked.length || moved.length) this.save();
  }

  /** 「이게 나」 고르기와 끄기 */
  pickMe(code: string, accountId: string, pid: string, on: boolean): PickResult | 'me_limit' {
    const room = this.getRoom(code);
    if (!room) return 'no_member';
    if (!this.picks.spend(accountId, kstDate(this.now()), ME_CHANGES_PER_DAY)) return 'me_limit';
    const result = pickMe(room, accountId, pid, on);
    if (result === 'ok') this.save();
    return result;
  }

  /** 흑역사 끄기와 켜기. ids = 확인한 본인의 멤버 */
  setQuiet(code: string, ids: string[], shame: Shame, on: boolean): boolean {
    const room = this.getRoom(code), known = new Set(room?.members.map((m) => m.pid));
    if (!room) return false;
    const quiet = Object.fromEntries(Object.entries(room.quiet ?? {}).filter(([id]) => known.has(id)));
    for (const id of ids) {
      const next = (quiet[id] ?? []).filter((s) => s !== shame);
      if (on) next.push(shame);
      if (next.length) quiet[id] = next;
      else delete quiet[id];
    }
    if (Object.keys(quiet).length) room.quiet = quiet;
    else delete room.quiet;
    this.save();
    return true;
  }

  /** 계정에 연결된 방. 최근에 연 순 */
  roomsOf(accountId: string): Room[] {
    return Object.values(this.state.rooms).filter((r) => r.editors?.includes(accountId)).sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0));
  }

  /**
   * 편집 키 행동이 검증을 통과해 실제로 상태를 바꾼 뒤에만 부름 (같은 값 재저장, 404, 속도 제한, 키 틀림은 부르지 않음).
   * 14일 규칙의 방 활동. 저장은 다음 쓰기에 묻어감
   */
  markActive(code: string): void {
    const room = this.getRoom(code);
    if (room) room.editedAt = this.now();
  }

  /**
   * 14일 규칙의 방 활동 시각 = max(넥슨 기록 변화, 편집, 생성, 마지막 멤버 추가). 열람과 매일 수집 자체는 안 셈.
   * 시계열의 과거 날짜는 안 씀 (오래 안 큰 캐릭터를 넣은 새 방이 곧바로 정리되지 않게). 옛 저장본은 읽을 때 마지막 갱신 시각으로 채움
   */
  private lastChangeAt(room: Room): number {
    return Math.max(room.lastChangedAt ?? 0, room.editedAt ?? 0, room.createdAt, room.lastAddedAt ?? 0);
  }

  /** 60일 규칙의 기준 = 넥슨 기록 변화만 (없으면 생성) */
  private recordChangeAt(room: Room): number {
    return Math.max(room.lastChangedAt ?? 0, room.createdAt);
  }

  /** 기록 있는 방은 data/archive/<코드>-<날짜>.json 으로 보관 뒤 지움. 보관 실패면 안 지우고 false */
  private retire(room: Room, now: number): boolean {
    if (room.members.some((m) => m.series.length)) {
      try {
        const dir = path.join(path.dirname(this.statePath), 'archive');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${room.code}-${kstDate(now)}.json`), JSON.stringify(room));
      } catch (error) {
        // 방 코드는 보기 링크 비밀이라 로그에 안 남김. fs 오류 문구는 파일 경로 (코드 포함) 를 담아 오류 코드만
        console.error('[maple-room] 보관 실패, 방 유지:', (error as NodeJS.ErrnoException).code ?? 'unknown');
        return false;
      }
    }
    // 정리돼도 오늘 쓴 호출은 풀에서 안 빠지게 (max(보장 몫, 쓴 양) 을 그대로 이월)
    const today = kstDate(now);
    if (this.state.retiredSpentToday?.day !== today) this.state.retiredSpentToday = { day: today, count: 0 };
    this.state.retiredSpentToday.count += Math.max(this.roomDailyCalls, this.poolSpent(room));
    delete this.state.rooms[room.code];
    this.bury(room.code, now);
    return true;
  }

  /** 정리한 날부터 30일 된 보관 파일 완전 삭제. 실패는 다음 정리 주기에 다시. 파일 이름에 방 코드가 있어 로그에는 개수와 오류 코드만 */
  private pruneArchive(now: number): void {
    if (!this.statePath) return;
    const dir = path.join(path.dirname(this.statePath), 'archive');
    const cut = kstDate(now - ARCHIVE_KEEP_DAYS * DAY_MS);
    let names: string[];
    try {
      names = fs.readdirSync(dir);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? 'unknown';
      if (code !== 'ENOENT') console.error('[maple-room] 보관 폴더 읽기 실패:', code);
      return;
    }
    let removed = 0;
    for (const name of names) {
      const date = ARCHIVE_FILE.exec(name)?.[1];
      if (!date || date > cut) continue;
      try {
        fs.rmSync(path.join(dir, name));
        removed += 1;
      } catch (error) {
        console.error('[maple-room] 보관 파일 지우기 실패:', (error as NodeJS.ErrnoException).code ?? 'unknown');
      }
    }
    if (removed) console.log(`[maple-room] ${ARCHIVE_KEEP_DAYS}일 지난 보관 파일 ${removed}개 삭제`);
  }

  /** 묘비 기록. 90일 지난 것과 500개 넘는 오래된 것은 버림 */
  private bury(code: string, now: number): void {
    const tombs = (this.state.retired ??= {});
    tombs[code] = now;
    for (const [c, at] of Object.entries(tombs)) if (now - at > TOMBSTONE_TTL_MS) delete tombs[c];
    const extra = Object.entries(tombs).sort((a, b) => a[1] - b[1]).slice(0, Math.max(0, Object.keys(tombs).length - TOMBSTONE_MAX));
    for (const [c] of extra) delete tombs[c];
  }

  /** 오래 안 써서 정리된 방이면 정리 시각, 아니면 null (90일 지난 묘비는 없는 셈) */
  retiredAt(code: string): number | null {
    const at = Object.hasOwn(this.state.retired ?? {}, code) ? this.state.retired![code] : undefined;
    return at !== undefined && this.now() - at <= TOMBSTONE_TTL_MS ? at : null;
  }

  /**
   * 오래된 방 정리. 멤버 0명이고 생성 뒤 하루 지난 방 (열람 무관), 30일 넘게 안 열린 방,
   * 방 활동과 열람이 둘 다 14일 넘게 없는 방, 열람과 편집과 무관하게 넥슨 기록 변화가 60일 넘게 없는 방. 기록 있는 방은 지우기 전에 보관 파일로 (retire).
   * 보관 파일은 30일 뒤 완전 삭제 (pruneArchive)
   */
  sweep(): number {
    const now = this.now();
    this.pruneArchive(now);
    let removed = 0;
    for (const room of Object.values(this.state.rooms)) {
      const idle = now - Math.max(room.createdAt, room.openedAt ?? 0, room.lastAddedAt ?? 0);
      const stale = (now - this.lastChangeAt(room) > STALE_ROOM_TTL_MS && idle > STALE_ROOM_TTL_MS) || now - this.recordChangeAt(room) > INACTIVE_ROOM_TTL_MS;
      const expired = (room.members.length === 0 && now - room.createdAt > EMPTY_ROOM_TTL_MS) || idle > IDLE_ROOM_TTL_MS || stale;
      if (!expired || this.busy.has(room.code)) continue;
      if (this.retire(room, now)) removed += 1;
    }
    if (removed) {
      console.log(`[maple-room] 오래된 방 ${removed}개 정리`);
      this.save();
    }
    return removed;
  }

  /** keepForOwner = 소유자가 아닌 요청 (OWNER_ROOMS, OWNER_CREATES_PER_DAY 를 남김). 편집 키는 여기서만 평문으로 나감. ip (정규화된 값) 는 날마다 바뀌는 열쇠의 HMAC 으로만 저장 (하루 생성 수 세기) */
  createRoom(name: unknown, ip = '', game: GameId = DEFAULT_GAME, keepForOwner = false): { room: Room; editKey: string } | 'full' | 'ip_limit' | 'day_limit' | 'busy' {
    if (this.closing) return 'busy';
    this.sweep();
    const today = kstDate(this.now());
    const creations = (this.state.creations ??= {});
    // 지난 날 기록은 버림
    for (const [key, value] of Object.entries(creations)) if (value.day !== today) delete creations[key];
    const ipKey = ip ? this.ipTags.tag(ip) : '';
    if (ipKey && (creations[ipKey]?.count ?? 0) >= this.createsPerIpPerDay) return 'ip_limit';
    if (this.state.createdToday?.day !== today) this.state.createdToday = { day: today, count: 0 };
    if (this.state.createdToday.count >= this.createsPerDay - (keepForOwner ? OWNER_CREATES_PER_DAY : 0)) return 'day_limit';
    if (Object.keys(this.state.rooms).length >= this.maxRooms - (keepForOwner ? OWNER_ROOMS : 0)) return 'full';
    let code = '';
    do code = newRoomCode();
    while (Object.hasOwn(this.state.rooms, code));
    const editKey = crypto.randomBytes(16).toString('hex');
    const room: Room = { code, name: cleanRoomName(name), game, createdAt: this.now(), refreshedAt: 0, openedAt: this.now(), editKeyHash: hashKey(editKey), members: [] };
    this.state.rooms[code] = room;
    if (ipKey) creations[ipKey] = { day: today, count: (creations[ipKey]?.count ?? 0) + 1 };
    this.state.createdToday.count += 1;
    this.save();
    return { room, editKey };
  }

  markOwnerMade(code: string): void {
    const room = this.getRoom(code);
    if (!room || room.ownerMade) return;
    room.ownerMade = true;
    this.save();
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
        // 작업이 던져도 프로세스가 죽지 않게 여기서 받음
        const tracked = job.catch((error) => console.error('[maple-room] 방 작업 실패:', error)).finally(() => {
          if (this.busy.get(code) === tracked) this.busy.delete(code);
          release();
        });
        this.busy.set(code, tracked);
      },
    };
  }

  /** 거슬러 채울 날짜. 확정값이 나온 마지막 날 (KST 2시 전이면 그제) 부터 과거로 (최근 날짜를 먼저 받음) */
  private backfillDates(created: string, have: Set<string>): string[] {
    const from = Math.max(Date.parse(created || '1970-01-01'), this.now() - BACKFILL_DAYS * DAY_MS);
    const until = confirmedUntil(this.now());
    const dates: string[] = [];
    for (let ms = this.now() - DAY_MS; ms >= from - DAY_MS / 2; ms -= DAY_MS) {
      const date = kstDate(ms);
      if (date < created || date > until || have.has(date)) continue;
      dates.push(date);
    }
    return dates;
  }

  /**
   * 닉네임을 방에 넣음. 숨긴 멤버면 다시 보이게.
   * - 즉시 받는 것은 오늘 기록뿐 (ocid 1 + 실시간 3). 방 몫이 다해도 추가는 성공, 대신 추가 전용 몫 (addMeter) 과 전역 예산으로 막음
   * - 이미 보이는 멤버와 같은 닉네임은 넥슨 호출 전에 duplicate
   * - 페이서와 같은 캐릭터는 pacer (닉네임이 같으면 넥슨 호출 전, 바꾼 닉네임은 ocid 로. 점검 8차 하2: 겹쳐 그려지고 매일 수집이 2회 더 씀)
   * - 과거 채우기는 뒤에서 방에 남은 몫으로, 멤버 사이를 돌아가며 하루씩. 모자라면 다음 날 이어서
   */
  async addMember(code: string, nickname: string, game: GameId = detectGame(nickname)): Promise<AddMemberResult> {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'no_room' };
    // 상한은 게임마다 따로 (한 게임이 차도 다른 게임은 넣을 수 있음)
    // 닉네임이 바뀌어 멈춘 친구가 있으면 그 사람일 수 있어, 누구인지 확인한 뒤에 자리를 봄 (롤과 스팀, 로아는 잇는 경고가 없음)
    const crowded = this.visibleOf(room, game).length >= MAX_MEMBERS_PER_ROOM;
    if (crowded && !this.visibleOf(room, game).some((m) => m.warning && !isPlayGame(game))) return { ok: false, error: 'full' };
    if (this.busy.has(code) || this.closing) return { ok: false, error: 'busy' };
    if (game === 'tft') return this.addTftMember(room, nickname);
    if (isPlayGame(game)) return this.addPlayMember(room, game, nickname);
    const wanted = nickname.trim().toLowerCase();
    if (this.visibleOf(room, 'maple').some((m) => m.name.toLowerCase() === wanted)) return { ok: false, error: 'duplicate' };
    if (room.settings?.pacer?.name.toLowerCase() === wanted) return { ok: false, error: 'pacer' };
    const asked = nickname.trim().normalize('NFC');
    const missKey = `${code}|${asked}`;
    if (this.now() - (this.missing.get(missKey) ?? -Infinity) < MISSING_NICKNAME_TTL_MS) return { ok: false, error: 'not_found' };
    const guard = this.lock(code);
    let handedOff = false;
    try {
      const meter = this.addMeter(room);
      const adapter = this.adapter('maple');
      const found = await adapter.resolveId(asked, meter);
      if (found === 'missing') {
        for (const [key, at] of this.missing) if (this.now() - at >= MISSING_NICKNAME_TTL_MS) this.missing.delete(key);
        this.missing.set(missKey, this.now());
      }
      if (!found || found === 'missing') return { ok: false, error: 'not_found' };
      const { id: ocid, display: id } = found;
      if (room.settings?.pacer?.ocid === ocid) return { ok: false, error: 'pacer' };
      const existing = room.members.find((m) => m.id === id && memberGame(m) === 'maple');
      if (existing && !existing.hidden && !existing.warning) return { ok: false, error: 'duplicate', member: existing };
      if (existing ? existing.hidden && this.visibleOf(room, 'maple').length >= MAX_MEMBERS_PER_ROOM : this.noSeat(room, 'maple')) {
        // 쓴 호출 몫을 남김
        this.save();
        return { ok: false, error: 'full' };
      }
      if (existing) {
        // 숨긴 멤버 복귀, 이름이 바뀌어 멈춘 멤버 잇기. 같은 ocid 로 확인됐으니 신원 경고도 풂. 빈 기간은 다음 갱신이 채움
        existing.ocid = ocid;
        if (existing.name.toLowerCase() !== wanted) existing.name = asked;
        delete existing.warning;
        delete existing.hidden;
        this.save();
        return { ok: true, member: existing };
      }
      const live = await adapter.snapshot(ocid, undefined, meter, true);
      if (!live) return { ok: false, error: 'not_found' };
      live.point.d = kstDate(this.now());
      const member: Member = { id, pid: newPid(), game: 'maple', ocid, unionDay: live.point.d, liveAt: this.now(), ...live.meta, series: [live.point] };
      const pending = this.backfillDates(member.created, new Set([live.point.d]));
      if (pending.length) member.pending = pending;
      room.lastAddedAt = this.now();
      (room.addedAt ??= {}).maple = room.lastAddedAt;
      room.members.push(member);
      this.save();
      guard.hold(this.backfillRound(room).then(({ failed }) => {
        room.lastRun = { at: this.now(), failed };
        this.save();
      }));
      handedOff = true;
      return { ok: true, member };
    } finally {
      if (!handedOff) guard.release();
    }
  }

  /**
   * TFT 방 멤버 추가. 넥슨 호출 없음, 호출은 Riot 계량기 (어댑터 안) 만.
   * - 신원 = puuid 앞 12자 (id). 이름 칸에는 gameName 만, 'gameName#tag' 는 riotId 에 (조회용)
   * - 오늘 점 하나만 받음. 지난 날 채우기 없음 (pending 안 만듦)
   */
  private async addTftMember(room: Room, riotId: string): Promise<AddMemberResult> {
    const [gameName, tagLine] = splitRiotId(riotId);
    const full = `${gameName}#${tagLine}`;
    // 같은 계정의 다른 철자 (대소문자, 앞뒤 공백, 유니코드 조합) 가 한 칸을 쓰도록 키를 맞춤
    const wanted = full.trim().normalize('NFC').toLowerCase();
    // Riot 를 부르기 전에 거를 것 전부 먼저: 이미 있는 멤버, 저장 상한, 없음 기억
    const tftMembers = room.members.filter((m) => memberGame(m) === 'tft');
    // 경고가 붙은 멤버 (키를 바꾼 뒤 못 이은 친구) 는 다시 넣어 이을 수 있게 지나감
    const sameId = tftMembers.find((m) => !m.hidden && !m.warning && m.riotId?.toLowerCase() === wanted);
    if (sameId) return { ok: false, error: 'duplicate', member: sameId };
    if (tftMembers.length >= MAX_STORED_MEMBERS_PER_ROOM && !tftMembers.some((m) => m.warning || m.riotId?.toLowerCase() === wanted)) return { ok: false, error: 'full' };
    const missKey = `${room.code}|${wanted}`;
    if (this.now() - (this.missing.get(missKey) ?? -Infinity) < MISSING_NICKNAME_TTL_MS) return { ok: false, error: 'not_found' };
    // 시도 몫 (방, 전체). 넘으면 Riot 호출 없이 add_quota (메이플 추가와 같은 오류)
    this.spendTftAddAttempt(room);
    const guard = this.lock(room.code);
    try {
      const adapter = this.adapter('tft');
      const roomMeter = this.tftRoomMeter(room);
      const found = await adapter.resolveId(full, roomMeter);
      if (found === 'missing') this.rememberMissing(missKey);
      if (!found || found === 'missing') {
        // 쓴 시도와 호출 몫을 남김 (재시작으로 되돌아가지 않게)
        this.save();
        return { ok: false, error: 'not_found' };
      }
      const { id: puuid, display: id } = found;
      let existing = tftMembers.find((m) => m.id === id);
      if (!existing) {
        // 키를 바꾸기 전에 숨겼거나 못 이은 친구: 식별값이 달라 안 찾아짐. 저장한 판에 있으면 그 기록을 이어 씀 (이름이 바뀌었어도).
        // 견줄 판이 없으면 같은 이름일 때만 (넣는 사람이 그 친구라고 한 것)
        for (const before of tftMembers.filter((m) => m.warning || (m.hidden && m.riotId?.toLowerCase() === wanted))) {
          const same = await this.samePlayer(adapter, before, puuid, roomMeter);
          if (same === false || (same === null && before.riotId?.toLowerCase() !== wanted)) continue;
          existing = before;
          break;
        }
      }
      if (existing && !existing.hidden && !existing.warning) return { ok: false, error: 'duplicate' };
      if (existing ? existing.hidden && this.visibleOf(room, 'tft').length >= MAX_MEMBERS_PER_ROOM : this.noSeat(room, 'tft')) {
        // 쓴 시도와 호출 몫을 남김
        this.save();
        return { ok: false, error: 'full' };
      }
      if (existing) {
        // 숨긴 멤버 복귀, 또는 못 이은 멤버 잇기. 이름이 바뀌었을 수 있어 새 Riot ID 로 갱신
        existing.puuid = puuid;
        existing.id = id;
        existing.riotId = full;
        existing.name = gameName;
        delete existing.warning;
        delete existing.hidden;
        this.save();
        this.fillRecent(room, [existing]);
        this.linkRiot(room);
        return { ok: true, member: existing };
      }
      const live = await adapter.snapshot(puuid, undefined, roomMeter);
      if (!live) return { ok: false, error: 'not_found' };
      const member: Member = { id, pid: newPid(), game: 'tft', puuid, riotId: full, liveAt: this.now(), ...live.meta, name: gameName, series: [live.point] };
      MapleRoomStore.noteGames(member, live.games);
      const late = this.cameMeanwhile(room, 'tft', id);
      if (late) return late;
      room.lastAddedAt = this.now();
      (room.addedAt ??= {}).tft = room.lastAddedAt;
      room.members.push(member);
      // 사진을 못 받아도 추가는 됨 (다음 갱신에서 다시)
      await this.followTftIcon(adapter, member, roomMeter).catch(() => {});
      this.save();
      this.fillRecent(room, [member]);
      this.linkRiot(room);
      return { ok: true, member };
    } finally {
      guard.release();
    }
  }

  /** 로스트아크의 하루는 새벽 6시에 바뀜 */
  private loaDay(): string {
    return kstDate(this.now() - 6 * 3600e3);
  }

  /** 롤, 스팀, 로스트아크 멤버 추가. 신원 = 게임사 식별값. 시도 몫은 롤토체스 추가와 같이 셈 */
  private async addPlayMember(room: Room, game: PlayGame, raw: string): Promise<AddMemberResult> {
    const input = game === 'lol' ? splitRiotId(raw).join('#') : raw.trim();
    const mine = room.members.filter((m) => memberGame(m) === game);
    const same = game === 'lol' ? mine.find((m) => !m.hidden && m.riotId?.toLowerCase() === input.toLowerCase()) : undefined;
    if (same) return { ok: false, error: 'duplicate', member: same };
    const missKey = `${room.code}|${game}|${input.toLowerCase()}`;
    if (this.now() - (this.missing.get(missKey) ?? -Infinity) < MISSING_NICKNAME_TTL_MS) return { ok: false, error: 'not_found' };
    this.spendTftAddAttempt(room);
    const guard = this.lock(room.code);
    try {
      const adapter = this.adapter(game) as PlayAdapter;
      const found = await adapter.resolveId(input);
      if (!found || found === 'missing') {
        this.rememberMissing(missKey);
        this.save();
        return { ok: false, error: 'not_found' };
      }
      // 키가 바뀌면 롤 식별값도 바뀜: 숨긴 멤버는 라이엇 ID 로도 찾아 옛 기록에 이어 붙임
      const old = mine.find((m) => m.id === found.display) ?? (game === 'lol' ? mine.find((m) => m.hidden && m.riotId?.toLowerCase() === input.toLowerCase()) : undefined);
      if (old && !old.hidden) return { ok: false, error: 'duplicate', member: old };
      if (old && game === 'lol') Object.assign(old, { id: found.display, puuid: found.id });
      if (!old && mine.length >= MAX_STORED_MEMBERS_PER_ROOM) return { ok: false, error: 'full' };
      const today = kstDate(this.now());
      const member: Member = old ?? {
        id: found.display, pid: newPid(), game, name: game === 'lol' ? splitRiotId(input)[0] : input, cls: '', world: '', guild: '', created: today, series: [],
        ...(game === 'lol' ? { puuid: found.id, riotId: input } : game === 'steam' ? { steamId: found.id } : {}),
      };
      const point = await adapter.pull(member, game === 'loa' ? this.loaDay() : today);
      if (!point) return { ok: false, error: 'not_found' };
      const late = old ? null : this.cameMeanwhile(room, game, member.id);
      if (late) return late;
      MapleRoomStore.upsert(member, point, room, this.now());
      member.liveAt = this.now();
      delete member.hidden;
      if (!old) room.members.push(member);
      room.lastAddedAt = this.now();
      (room.addedAt ??= {})[game] = room.lastAddedAt;
      this.save();
      this.fillPlay(room);
      if (game === 'lol') this.linkRiot(room);
      return { ok: true, member };
    } finally {
      guard.release();
    }
  }

  /** 롤, 스팀 갱신 한 회차. closing = 새벽 수집: 늘어난 양을 어제 것으로 적음 */
  private async refreshPlay(room: Room, game: PlayGame, closing = false): Promise<{ failed: number; retryable: boolean; stop?: 'budget' | 'no_key' }> {
    const adapter = this.adapter(game) as PlayAdapter;
    const today = kstDate(this.now());
    // 스팀은 새벽 6시 전에 받은 몫을 늘 어제 것으로 (자정 직후 방을 열어도 어젯밤이 오늘로 안 넘어감)
    const day = game === 'loa' ? this.loaDay() : (closing || game === 'steam') && new Date(this.now() + 9 * 3600e3).getUTCHours() < 6 ? shiftDay(today, -1) : today;
    const order = this.visibleOf(room, game).sort((a, b) => (a.liveAt ?? 0) - (b.liveAt ?? 0));
    let failed = 0;
    let retryable = false;
    let stop: 'budget' | 'no_key' | undefined;
    for (const [i, member] of order.entries()) {
      try {
        const point = await adapter.pull(member, day);
        if (!point) {
          failed += 1;
          continue;
        }
        MapleRoomStore.upsert(member, point, room, this.now());
        member.series.sort((a, b) => a.d.localeCompare(b.d));
        member.liveAt = this.now();
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message === 'budget' || message === 'no_key') {
          stop = message;
          if (message === 'budget') failed += order.length - i;
          else console.error(`[maple-room] ${game}: 키가 거절됨 (Dash 의 값 확인)`);
          break;
        }
        failed += 1;
        if (error instanceof TransientError) retryable = true;
        else console.error(`[maple-room] ${game} 갱신 실패:`, message);
      }
    }
    this.setLastRun(room, game, { at: this.now(), failed, ...(stop ? { stop } : {}) });
    this.save();
    if (!stop) this.fillPlay(room);
    if (!stop && game === 'lol') this.linkRiot(room);
    return { failed, retryable: retryable || stop === 'budget', stop };
  }

  /**
   * 롤토체스와 롤은 라이엇 계정이 같음: 한쪽에만 있는 친구를 다른 쪽에도 넣음 (사용자 2026-12-23). 방 잠금 밖, 기다리지 않음
   * - 그 게임 기록이 없으면 안 넣고 일주일 뒤에 다시 봄. 한쪽에서 뺀 (hidden) 친구는 다시 안 넣음
   * - 추가 시도 몫은 안 씀 (사람이 넣은 것이 아님). 호출은 각 계량기 안에서
   */
  private linkRiot(room: Room): void {
    if (this.closing || this.riotLinks.has(room.code) || !this.hasKeyFor('tft') || !this.hasKeyFor('lol')) return;
    const tried = new Set<Member>();
    const next = () => room.members.find((m) => !tried.has(m) && this.lacksOther(room, m));
    if (!next()) return;
    const run = async (): Promise<void> => {
      const added: Member[] = [];
      try {
        for (let m = next(); m && !this.closing && this.getRoom(room.code) === room; m = next()) {
          tried.add(m);
          let other: Member | null;
          try {
            other = await this.otherGame(room, m);
          } catch (error) {
            // 한도와 키는 모두에게 같으니 멈춤. 나머지는 이 친구만 다음 갱신에
            if (['budget', 'quota', 'no_key'].includes(error instanceof Error ? error.message : '')) throw error;
            console.warn('[maple-room] 라이엇 계정 잇기 실패:', error instanceof Error ? error.message : '');
            continue;
          }
          // 받는 사이에 방이 사라졌거나, 뺐거나, 사람이 먼저 넣었으면 그만
          if (this.getRoom(room.code) !== room || !this.lacksOther(room, m)) continue;
          const mine = other ? room.members.filter((x) => memberGame(x) === other.game) : [];
          if (!other || mine.some((x) => x.id === other.id)) m.otherCheckedAt = this.now();
          else {
            room.members.push(other);
            added.push(other);
            tried.add(other);
            (room.addedAt ??= {})[other.game!] = this.now();
          }
          this.save();
        }
      } catch (error) {
        console.warn('[maple-room] 라이엇 계정 잇기 멈춤:', error instanceof Error ? error.message : '');
      }
      const tft = added.filter((m) => memberGame(m) === 'tft');
      if (tft.length) this.fillRecent(room, tft);
      if (added.length > tft.length) this.fillPlay(room);
    };
    this.riotLinks.set(room.code, run().finally(() => this.riotLinks.delete(room.code)));
  }

  /** 추가하느라 묻는 사이에 계정 잇기 (linkRiot) 가 먼저 넣었거나 자리를 채웠나 */
  private cameMeanwhile(room: Room, game: GameId, id: string): { ok: false; error: AddMemberError; member?: Member } | null {
    const mine = room.members.filter((m) => memberGame(m) === game), member = mine.find((m) => m.id === id);
    if (member) return { ok: false, error: 'duplicate', member };
    return this.noSeat(room, game) ? { ok: false, error: 'full' } : null;
  }

  private noSeat(room: Room, game: GameId): boolean {
    const mine = room.members.filter((m) => memberGame(m) === game);
    return mine.length >= MAX_STORED_MEMBERS_PER_ROOM || mine.filter((m) => !m.hidden).length >= MAX_MEMBERS_PER_ROOM;
  }

  /** 라이엇 계정인데 다른 쪽 게임에 없는 멤버인가 (그 게임에 자리가 없으면 묻지도 않음) */
  private lacksOther(room: Room, m: Member): boolean {
    const game = memberGame(m), name = m.riotId?.toLowerCase();
    if (!name || m.hidden || m.warning || (game !== 'tft' && game !== 'lol') || this.now() - (m.otherCheckedAt ?? -Infinity) < OTHER_CHECK_MS) return false;
    const other = game === 'tft' ? 'lol' : 'tft';
    return !room.members.some((x) => memberGame(x) === other && x.riotId?.toLowerCase() === name) && !this.noSeat(room, other);
  }

  /** 같은 계정의 다른 게임 멤버. 그 게임 기록이 없으면 null */
  private async otherGame(room: Room, from: Member): Promise<Member | null> {
    const riotId = from.riotId!, base = { pid: newPid(), riotId, name: from.name };
    if (memberGame(from) === 'tft') {
      const adapter = this.adapter('lol') as PlayAdapter;
      const found = await adapter.resolveId(riotId);
      if (!found || found === 'missing') return null;
      const today = kstDate(this.now());
      const member: Member = { ...base, id: found.display, game: 'lol', cls: '', world: '', guild: '', created: today, series: [], puuid: found.id };
      const point = await adapter.pull(member, today);
      if (!point || !(member.lol?.todo.length || point.lv > 0)) return null;
      MapleRoomStore.upsert(member, point, room, this.now());
      member.liveAt = this.now();
      return member;
    }
    const adapter = this.adapter('tft'), meter = this.tftRoomMeter(room);
    const found = await adapter.resolveId(riotId, meter);
    if (!found || found === 'missing' || !adapter.recentIds) return null;
    // 이름과 키가 다 바뀌어 못 알아보는, 뺐거나 못 이은 친구일 수 있음. 그 사람이면 다시 안 넣음
    for (const before of room.members.filter((m) => memberGame(m) === 'tft' && m.id !== found.display && (m.hidden || m.warning))) {
      if (await this.samePlayer(adapter, before, found.id, meter)) return null;
    }
    if (!(await adapter.recentIds(found.id, 0, 1, meter)).length) return null;
    const live = await adapter.snapshot(found.id, undefined, meter);
    if (!live) return null;
    const member: Member = { id: found.display, game: 'tft', puuid: found.id, liveAt: this.now(), ...live.meta, ...base, series: [live.point] };
    MapleRoomStore.noteGames(member, live.games);
    await this.followTftIcon(adapter, member, meter).catch(() => {});
    return member;
  }

  /** 롤 판 상세와 스팀 업적을 뒤에서, 두 게임을 나란히. 일시 오류나 남길 몫만 남으면 멈추고 다음 갱신이 이어 받음 */
  private fillPlay(room: Room): void {
    for (const game of ['lol', 'steam'] as const) {
      const key = fillKey(room.code, game), run = this.playFills.has(key) ? null : this.fillGame(room, game);
      if (run) this.playFills.set(key, run.finally(() => this.playFills.delete(key)));
    }
  }

  /** 롤은 모두의 최근 판 (순위에 쓰는 만큼) 먼저, 그다음 한 사람씩 끝까지, 이미 받은 판의 빠진 값 (핑) 은 맨 뒤. 버릇은 호출 없이 디스크에서 재므로 핑보다 먼저 */
  private fillGame(room: Room, game: PlayGame): Promise<void> | null {
    if (!this.hasKeyFor(game)) return null;
    const adapter = this.adapter(game) as PlayAdapter;
    const next = () => {
      const left = this.visibleOf(room, game).filter((m) => adapter.behind?.(m));
      const fresh = game === 'lol' ? left.filter((m) => m.lol!.todo.length) : left;
      return (game === 'lol' ? fresh.find((m) => m.lol!.games.length < LOL_FIRST) : undefined) ?? fresh[0] ?? left.find((m) => m.lol?.games.some((g) => g.y === undefined)) ?? left[0];
    };
    if (!adapter.fillOne || !next()) return null;
    const run = async (): Promise<void> => {
      let got = 0;
      try {
        for (let m = next(); m && !this.closing && this.getRoom(room.code) === room; m = next()) {
          if (!(await adapter.fillOne!(m))) break;
          // 새 판도 기록 변화 (배치 전이라 점수가 늘 0 인 방이 정리되지 않게)
          if (game === 'lol') room.lastChangedAt = this.now();
          if (++got % 10 === 0) this.save();
        }
      } catch (error) {
        console.warn(`[maple-room] ${game} 채우기 멈춤:`, error instanceof Error ? error.message : '');
        if (error instanceof TransientError) this.retryFill(room, game, got > 0);
      }
      if (got) this.save();
    };
    return run();
  }

  /** 서버를 다시 켜면 호출 간격을 잊어 라이엇이 잠깐 막음. 쉬었다 이어 받고, 하나도 못 받은 채 세 번이면 다음 갱신에 맡김 */
  private retryFill(room: Room, game: PlayGame, moved: boolean): void {
    const key = fillKey(room.code, game), stalls = moved ? 0 : (this.playStalls.get(key) ?? 0) + 1;
    this.playStalls.set(key, stalls);
    if (stalls >= 3) return void this.playStalls.delete(key);
    setTimeout(() => {
      if (!this.closing && this.getRoom(room.code) === room) this.fillPlay(room);
    }, this.playRetryMs).unref();
  }

  /** 모든 방의 코드 (지난 기록 남기기, history.ts) */
  roomCodes(): string[] {
    return Object.keys(this.state.rooms);
  }

  /** 롤 챔피언 이름과 그림 주소 */
  lolChampionOf(no: number): TftChampion | undefined {
    return this.lolArt.lolChampion(no);
  }

  /** 하루 점을 만들며 받은 판을 최근 판 목록에도 (새 호출 없음) */
  private static noteGames(member: Member, games: CheckedGame[] = [], room?: Room, now = 0): void {
    const log = (member.recent ??= emptyRecent(RECENT_PAGE)), before = newestAt(log);
    for (const game of games) addRecent(log, game);
    // 배치가 없는 사람은 하루 점이 늘 0 이라, 새 판이 곧 기록 변화
    if (room && before && newestAt(log) > before) room.lastChangedAt = now;
  }

  /**
   * 최근 판 채우기 시작 (기다리지 않음, 방 잠금 밖). 방 몫과 전역 몫에 남길 양이 있으면 거기서 멈추고 다음 갱신이 이어 받음.
   * 남길 양은 호출마다 다시 셈 (친구가 들어올수록 빈 자리 몫이 줄어듦)
   */
  /** 서버를 켤 때: 덜 받았거나 옛 형식 (비랭크를 안 남김) 인 방의 최근 판을 이어 받음. 몫 규칙은 채우기와 같음 */
  resumeRecent(): void {
    for (const room of Object.values(this.state.rooms)) {
      this.fillPlay(room);
      this.linkRiot(room);
    }
    if (!this.hasKeyFor('tft')) return;
    void this.measureTft().catch((error) => console.error('[maple-room] 롤토체스 판 다시 읽기 실패:', error));
    for (const room of Object.values(this.state.rooms)) {
      const linked = this.visibleOf(room, 'tft').filter((m) => m.puuid && !m.warning);
      const members = linked.filter((m) => !m.recent?.kinds || m.recent.todo > 0 || !m.recent.ids || m.recent.ids.some((id) => !knowsGame(m.recent!, id)));
      if (members.length) this.fillRecent(room, members);
    }
  }

  /**
   * 키 거절로 멈춘 방을 다시 받음. 서버를 켤 때와 Dash 에서 키를 바꾼 때 (server.ts)
   * - 새 키도 거절되면 그 게임은 호출 하나로 멈추고 다음 키를 기다림
   */
  async resumeStopped(): Promise<void> {
    const dead = new Set<GameId>();
    for (const code of this.roomCodes()) for (const game of gameIds()) {
      if (game === DEFAULT_GAME || dead.has(game) || !this.stoppedByKey(code, game) || !this.hasKeyFor(game)) continue;
      while (this.busy.has(code)) await this.busy.get(code);
      if (this.closing) return;
      // 기다리는 사이 다른 갱신이 이미 받았으면 그만
      const room = this.stoppedByKey(code, game);
      if (!room || this.callsLeftFor(game) === 0) continue;
      this.setRefreshedAt(room, game, this.now());
      const guard = this.lock(code);
      try {
        const run = isPlayGame(game) ? await this.refreshPlay(room, game) : await this.refreshTft(room);
        if (run.stop === 'no_key') dead.add(game);
        else console.log(`[maple-room] ${game}: 키가 돌아와 멈춘 방을 다시 받음 (못 받은 멤버 ${run.failed}명)`);
      } finally {
        guard.release();
      }
    }
  }

  /** 마지막 갱신이 키 거절로 멈춘 방. 아니면 null */
  private stoppedByKey(code: string, game: GameId): Room | null {
    const room = this.getRoom(code);
    return room && room.runs?.[game]?.lastRun?.stop === 'no_key' && this.visibleOf(room, game).length ? room : null;
  }

  /** 버릇을 안 잰 옛 판을 디스크의 상세에서 채움 (호출 없음). 몇 판마다 쉬어 요청을 막지 않음 */
  private async measureTft(): Promise<void> {
    const adapter = this.adapter('tft');
    if (!adapter.keptGame) return;
    let read = 0, got = 0;
    for (const room of Object.values(this.state.rooms)) for (const m of room.members) {
      if (memberGame(m) !== 'tft' || !m.puuid || !m.recent) continue;
      const all = () => [...m.recent!.games, ...(m.recent!.casual ?? [])];
      for (const { id } of all().filter((x) => !x.y)) {
        if (this.closing) return;
        const y = m.puuid && adapter.keptGame(m.puuid, id)?.y;
        // 쉬는 사이 새 판이 들어오면 목록의 판이 새 객체로 바뀌므로 지금 것을 다시 찾음
        const g = y && all().find((x) => x.id === id);
        if (g) { g.y = y; got += 1; }
        if (++read % 10 === 0) await new Promise((done) => setImmediate(done));
      }
    }
    if (got) this.save();
  }

  private fillRecent(room: Room, members: Member[]): void {
    const adapter = this.adapter('tft');
    if (!adapter.recentIds || !adapter.recentGame) return;
    const mayCall = (): boolean => {
      const today = kstDate(this.now());
      const visible = this.visibleOf(room, 'tft').length;
      const seats = kstDate(room.createdAt) === today ? Math.max(0, MAX_MEMBERS_PER_ROOM - visible) : 0;
      const used = room.tftCalls?.day === today ? room.tftCalls.count : 0;
      return this.roomTftDailyCalls - used > seats * TFT_KEEP_PER_OPEN_SEAT + visible * TFT_KEEP_PER_MEMBER && adapter.callsLeft > TFT_KEEP_GLOBAL;
    };
    this.filler.start(room.code, members, {
      adapter,
      meter: this.tftRoomMeter(room),
      mayCall,
      mayDig: () => this.tftOlder && (room.tftCalls?.day !== kstDate(this.now()) || room.tftCalls.count < this.roomTftDailyCalls - TFT_KEEP_FOR_USE) && adapter.callsLeft > TFT_KEEP_FOR_USE,
      members: () => this.visibleOf(room, 'tft').filter((m) => !m.warning),
      alive: () => !this.closing && this.getRoom(room.code) === room,
      save: () => this.save(),
      played: () => {
        room.lastChangedAt = this.now();
      },
    });
  }

  /**
   * TFT 방 갱신 한 회차 = 보이는 멤버의 오늘 점 하나씩 (오래 안 받은 멤버부터). 지난 날 채우기, 장비, 주간 수집 없음.
   * - Riot 계량기가 다하거나 키가 틀리면 멈춤 (남은 멤버는 다음 회차). 일시 오류와 못 찾음은 그 멤버만 건너뜀
   * - failed = 못 받은 멤버 수 (한도로 멈추면 남은 멤버도 셈 = 화면의 일시 오류). 키 거절 (no_key) 은 운영 문제라 남은 멤버를 세지 않음
   * - closePrevious (매일 수집만): 지난 날을 못 받는 게임이라, 어제 점이 없는 멤버에게 지금 값을 어제의 마감 점으로도 씀 (tftClosingPoint)
   */
  private async refreshTft(room: Room, closePrevious = false): Promise<{ failed: number; retryable: boolean; stop?: 'budget' | 'quota' | 'no_key' }> {
    const adapter = this.adapter('tft');
    const roomMeter = this.tftRoomMeter(room);
    let failed = 0;
    let retryable = false;
    let stop: 'budget' | 'quota' | 'no_key' | undefined;
    const order = room.members.filter((m) => !m.hidden && m.puuid && memberGame(m) === 'tft').sort((a, b) => (a.liveAt ?? 0) - (b.liveAt ?? 0));
    let left = order.length;
    for (const member of order) {
      try {
        const live = await this.tftSnapshot(adapter, room, member, roomMeter);
        if (!live) {
          failed += 1;
          left -= 1;
          continue;
        }
        delete member.warning;
        MapleRoomStore.upsert(member, live.point, room, this.now());
        MapleRoomStore.noteGames(member, live.games, room, this.now());
        if (closePrevious) this.closePreviousTft(member, live.point as TftPoint, room);
        member.series.sort((a, b) => a.d.localeCompare(b.d));
        member.liveAt = this.now();
        member.cls = live.meta.cls || member.cls;
        await this.followTftName(adapter, member, roomMeter);
        await this.followTftIcon(adapter, member, roomMeter);
        left -= 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message === 'budget' || message === 'quota' || message === 'no_key') {
          stop = message;
          break;
        }
        failed += 1;
        left -= 1;
        if (error instanceof TransientError) retryable = true;
        else console.error('[maple-room] TFT 갱신 실패:', error);
      }
    }
    // 한도로 멈춘 회차의 남은 멤버도 못 받은 것 (조용히 성공으로 보이지 않게)
    if (stop === 'budget' || stop === 'quota') {
      failed += left;
      retryable = true;
    }
    this.setLastRun(room, 'tft', { at: this.now(), failed, ...(stop ? { stop } : {}) });
    this.save();
    // 하루 점을 다 받은 뒤 남은 몫으로. 한도나 키로 멈춘 회차는 다음에
    if (!stop) this.fillRecent(room, order);
    if (!stop) this.linkRiot(room);
    return { failed, retryable, stop };
  }

  /** 오늘 점. 다른 앱의 키로 받은 식별값이면 라이엇 ID 로 다시 찾아 한 번 더. null = 못 찾음 */
  private async tftSnapshot(adapter: GameAdapter, room: Room, member: Member, meter: CallMeter): Promise<DaySnapshotResult | null> {
    try {
      return await adapter.snapshot(member.puuid!, undefined, meter);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'bad_id') throw error;
    }
    if (!(await this.relinkTft(adapter, room, member, meter))) return null;
    return adapter.snapshot(member.puuid!, undefined, meter);
  }

  /**
   * 키를 다른 앱의 것으로 바꾼 뒤 라이엇 ID 로 식별값을 새로 받음. 화면용 pid 와 기록은 그대로.
   * 저장한 판으로 같은 사람인 것이 확인될 때만. 아니거나 견줄 판이 없으면 남의 기록을 잇지 않게 경고만 (친구를 다시 넣으면 이어짐)
   */
  private async relinkTft(adapter: GameAdapter, room: Room, member: Member, meter: CallMeter): Promise<boolean> {
    const found = member.riotId ? await adapter.resolveId(member.riotId, meter) : 'missing';
    if (!found) return false;
    const other = found === 'missing' || room.members.some((m) => m !== member && memberGame(m) === 'tft' && m.id === found.display) || !(await this.samePlayer(adapter, member, found.id, meter));
    if (other) {
      member.warning = 'identity';
      return false;
    }
    member.puuid = found.id;
    member.id = found.display;
    return true;
  }

  /** 저장한 최근 판 (랭크가 없으면 안 세는 판) 에 그 식별값이 있나. null = 견줄 판이 없음 */
  private async samePlayer(adapter: GameAdapter, member: Member, puuid: string, meter: CallMeter): Promise<boolean | null> {
    const game = member.recent?.games[0]?.id ?? member.recent?.casual?.[0]?.id ?? member.recent?.seen.at(-1) ?? member.recent?.old?.at(-1);
    return game && adapter.playedIn ? adapter.playedIn(puuid, game, meter) : null;
  }

  /**
   * 이름을 바꾼 친구 따라가기. 신원은 puuid 라 Account API (puuid 로 조회) 의 값으로 name 과 riotId 를 새로 씀.
   * - 하루 한 번만 물음. 일시 오류는 다음 회차에 다시, 한도와 키 오류는 위로 (갱신 루프가 멈춤)
   */
  private async followTftName(adapter: GameAdapter, member: Member, meter: CallMeter): Promise<void> {
    if (!adapter.currentName || !member.puuid) return;
    if (this.now() - (member.nameCheckedAt ?? -Infinity) < NAME_CHECK_EVERY_MS) return;
    let current: string | null;
    try {
      current = await adapter.currentName(member.puuid, meter);
    } catch (error) {
      if (error instanceof TransientError) return;
      throw error;
    }
    member.nameCheckedAt = this.now();
    if (!current) return;
    const text = current.normalize('NFC').trim();
    const at = text.lastIndexOf('#');
    if (at < 1 || text === member.riotId) return;
    member.riotId = text;
    member.name = text.slice(0, at);
  }

  /**
   * 프로필 아이콘 따라가기. 이름 확인과 같은 간격 (20시간) 에 한 번만 Summoner-V4 를 물음.
   * - 일시 오류는 다음 회차에 다시, 한도와 키 오류는 위로 (갱신 루프가 멈춤). 못 찾거나 이상한 값이면 이전 값을 유지
   */
  private async followTftIcon(adapter: GameAdapter, member: Member, meter: CallMeter): Promise<void> {
    if (!adapter.profileIcon || !member.puuid) return;
    if (this.now() - (member.iconCheckedAt ?? -Infinity) < NAME_CHECK_EVERY_MS) return;
    let iconId: number | null;
    try {
      iconId = await adapter.profileIcon(member.puuid, meter);
    } catch (error) {
      // 사진은 덤: 호출 몫이 다한 것만 위로, 나머지 (키에 그 API 가 없음 등) 는 사진만 건너뜀
      const message = error instanceof Error ? error.message : '';
      if (message === 'budget' || message === 'quota') throw error;
      return;
    }
    member.iconCheckedAt = this.now();
    if (iconId != null) member.profileIconId = iconId;
  }

  /** TFT 멤버의 프로필 아이콘 그림 주소 (Data Dragon). 아이콘을 아직 모르면 null. 화면에는 대리 경로로만 나감 */
  profileIconUrlOf(member: Member): string | null {
    if (member.profileIconId === undefined) return null;
    // 버전 갱신 (하루 한 번, 키와 Riot 몫 없음). 기다리지 않음. 재시작하면 버전 기억이 비므로 아이콘 확인이 아니라 주소를 만들 때
    const art = memberGame(member) === 'lol' ? this.lolArt : this.tft?.ddragon;
    void art?.refresh();
    return profileIconUrl(member.profileIconId, art?.current() ?? DDRAGON_FALLBACK_VERSION);
  }

  /** 티어 문장 그림 주소 (Data Dragon). 배치 전은 배치 중 문장 */
  emblemUrlOf(member: Member): string | null {
    const last = member.series[member.series.length - 1] as Partial<TftPoint> | undefined;
    return emblemUrl(last?.tier, this.tft?.ddragon?.current() ?? DDRAGON_FALLBACK_VERSION);
  }

  /** 챔피언 이름과 그림 주소. 목록을 아직 못 받았으면 undefined */
  championOf(id: string): TftChampion | undefined {
    return this.tft?.ddragon?.champion(id);
  }

  /** 챔피언 목록 준비를 짧게 기다림 (재시작 뒤 첫 열람이 이름 없이 뜨지 않게). 늦으면 그냥 진행 */
  async artReady(waitMs = 2500, game: GameId = 'tft'): Promise<void> {
    const job = (game === 'lol' ? this.lolArt : this.tft?.ddragon)?.refresh();
    if (job) await Promise.race([job, new Promise((resolve) => setTimeout(resolve, waitMs).unref())]);
  }

  /**
   * 어제 마감 점 (TFT 매일 수집 전용). 점을 지난 날로 못 받는 게임이라 KST 새벽 수집이 새 날의 점만 만들고 어제의 마지막 값이 비었음.
   * 어제 점이 없고 (방을 늦게 연 날은 그 실제 점을 지킴) 멤버가 어제 이전부터 있고 수집이 새벽 창 안일 때만, 지금 값을 어제 점으로도 씀.
   * 마감 시각과 최대 TFT_CLOSE_WINDOW_MIN 분 어긋남. 어제 게임 수와 순위 통계는 모르니 0 과 null
   */
  private closePreviousTft(member: Member, point: TftPoint, room: Room): void {
    const yesterday = shiftDay(point.d, -1);
    const kst = new Date(this.now() + 9 * 3600e3);
    if (kst.getUTCHours() * 60 + kst.getUTCMinutes() > TFT_CLOSE_WINDOW_MIN) return;
    if (member.created > yesterday || member.series.some((p) => p.d === yesterday)) return;
    MapleRoomStore.upsert(member, tftClosingPoint(point, yesterday), room, this.now());
  }

  /** 이 멤버와 최근에 여러 번 같이 한 사람 중 방에 없는 사람. 저장하지 않음. pid = 공개 id */
  async mates(code: string, pid: string): Promise<'no_member' | 'no_key' | Array<{ riotId: string; games: number; image?: string }>> {
    const room = this.getRoom(code);
    const member = room?.members.find((m) => m.pid === pid);
    if (!room || !member?.puuid || memberGame(member) !== 'tft') return 'no_member';
    const adapter = this.hasKeyFor('tft') ? this.adapter('tft') : null;
    if (!adapter?.mates) return 'no_key';
    const used = room.tftCalls?.day === kstDate(this.now()) ? room.tftCalls.count : 0;
    if (this.roomTftDailyCalls - used <= TFT_MATES_KEEP_ROOM || adapter.callsLeft <= TFT_KEEP_GLOBAL) throw new Error('quota');
    const inRoom = new Set(room.members.flatMap((m) => (m.puuid && memberGame(m) === 'tft' ? [m.puuid] : [])));
    try {
      const found = await adapter.mates(member.puuid, inRoom, this.tftRoomMeter(room));
      return found.map(({ icon, ...m }) => {
        const image = icon === undefined ? null : this.profileIconUrlOf({ profileIconId: icon } as Member);
        return { ...m, ...(image ? { image } : {}) };
      });
    } finally {
      this.save();
    }
  }

  /** 방의 스팀 멤버들과 친구인데 방에 없는 사람. 10분 동안만 메모리에 (저장 안 함). null = 친구 목록이 모두 비공개 */
  async steamFriends(code: string): Promise<'no_member' | 'no_key' | SteamFriend[] | null> {
    const room = this.getRoom(code), ids = room ? this.visibleOf(room, 'steam').flatMap((m) => m.steamId ?? []) : [];
    if (!room || !ids.length) return 'no_member';
    const adapter = this.hasKeyFor('steam') ? (this.adapter('steam') as PlayAdapter) : null;
    if (!adapter?.friends) return 'no_key';
    const key = ids.toSorted().join();
    let known = this.steamCircles.get(code);
    if (known?.key !== key || this.now() - known.at > FRIENDS_CACHE_MS) {
      known = { key, at: this.now(), list: await adapter.friends(ids) };
      this.steamCircles.set(code, known);
      for (const [c, k] of this.steamCircles) if (this.now() - k.at > FRIENDS_CACHE_MS) this.steamCircles.delete(c);
    }
    const inRoom = new Set(room.members.map((m) => m.steamId));
    return known.list && known.list.filter((f) => !inRoom.has(f.id)).slice(0, 100);
  }

  /** 같은 사람으로 묶기 (with = 그 사람의 다른 멤버, null = 빼기) 나 묶음 이름 바꾸기. pid = 공개 id */
  setPerson(code: string, pid: string, change: { with: string | null } | { name: string }): 'ok' | 'no_member' | 'bad_request' {
    const room = this.getRoom(code);
    const shown = (id: string) => room?.members.find((m) => m.pid === id && !m.hidden);
    if (!room || !shown(pid)) return 'no_member';
    const people = room.people ?? [];
    let next: Person[] | null;
    if ('name' in change) next = renamePerson(people, pid, change.name);
    else if (change.with === null) next = leavePerson(people, pid);
    else {
      const target = shown(change.with);
      if (!target) return 'no_member';
      next = joinPerson(people, pid, { pid: change.with, name: target.name }, crypto.randomBytes(6).toString('hex'));
    }
    if (!next) return 'bad_request';
    if (next.length) room.people = next;
    else delete room.people;
    this.save();
    return 'ok';
  }

  private readonly claims = new ClaimDesk();
  private readonly picks = new ClaimDesk();

  /**
   * 라이엇 계정 본인 확인. start = 바꿀 아이콘 지정 (그림 주소), check = 바뀌었는지 확인, release = 풀기 (확인한 본인이나 방 편집자)
   * 같은 KarmoLab 계정으로 확인한 계정들은 한 사람으로 묶음
   */
  async claim(code: string, pid: string, accountId: string, step: 'start' | 'check' | 'release', canEdit = false): Promise<'ok' | 'taken' | 'no_member' | 'no_key' | 'no_icon' | 'not_yet' | 'expired' | 'claim_limit' | 'forbidden' | { image: string }> {
    const room = this.getRoom(code);
    const member = room?.members.find((m) => m.pid === pid && !m.hidden);
    if (!room || !member?.puuid || memberGame(member) !== 'tft') return 'no_member';
    if (step === 'release') {
      if (!canEdit && member.claim?.accountId !== accountId) return 'forbidden';
      if (member.claim?.joined && room.people) room.people = leavePerson(room.people, pid);
      if (!room.people?.length) delete room.people;
      delete member.claim;
      this.save();
      return 'ok';
    }
    const taken = () => member.claim !== undefined && member.claim.accountId !== accountId;
    if (taken()) return 'taken';
    const adapter = this.hasKeyFor('tft') ? this.adapter('tft') : null;
    if (!adapter?.profileIcon) return 'no_key';
    const key = `${code}/${pid}/${accountId}`;
    const wanted = this.claims.wanted(key, this.now());
    if (step === 'check' && wanted === null) return 'expired';
    if (!this.claims.spend(accountId, kstDate(this.now()))) return 'claim_limit';
    try {
      const icon = await adapter.profileIcon(member.puuid, this.tftRoomMeter(room));
      if (icon === null) return 'no_icon';
      // 확인용으로 잠시 바꾼 아이콘이라 멤버의 프로필 사진으로는 안 남김
      if (step === 'start') {
        const wantedIcon = this.claims.start(key, [icon, member.profileIconId], this.now());
        const image = this.profileIconUrlOf({ profileIconId: wantedIcon } as Member);
        return image ? { image } : 'no_icon';
      }
      if (icon !== wanted) return 'not_yet';
      if (taken()) return 'taken';
      this.claims.done(key);
      member.claim = { accountId, at: this.now(), ...(member.claim?.joined ? { joined: true as const } : {}) };
      const mine = room.members.find((m) => m !== member && !m.hidden && m.claim?.accountId === accountId);
      if (mine?.claim) {
        const before = new Set((room.people ?? []).flatMap((p) => p.members));
        room.people = unitePeople(room.people ?? [], { pid, name: member.name }, { pid: publicId(mine), name: mine.name }, crypto.randomBytes(6).toString('hex'));
        for (const m of [member, mine]) if (!before.has(publicId(m))) m.claim!.joined = true;
      }
      return 'ok';
    } finally {
      this.save();
    }
  }

  /** 같은 계정으로 보이는 캐릭터: 유니온 챔피언 이름. 방에 있으면 그 멤버의 공개 id 도. 넥슨 호출 1 (추가 몫), 저장 안 함 */
  async alts(code: string, pid: string): Promise<'no_member' | 'no_key' | Array<{ name: string; cls: string; id?: string }>> {
    const room = this.getRoom(code);
    const member = room?.members.find((m) => m.pid === pid && !m.hidden);
    if (!room || !member?.ocid || memberGame(member) !== 'maple') return 'no_member';
    if (!this.hasKeyFor('maple')) return 'no_key';
    try {
      const found = championsOf(await this.client.get('/user/union-champion', { ocid: member.ocid }, this.addMeter(room)), member.name);
      return found.map((c) => {
        const here = room.members.find((m) => !m.hidden && memberGame(m) === 'maple' && m.name === c.name);
        return here ? { ...c, id: publicId(here) } : c;
      });
    } finally {
      this.save();
    }
  }

  /** 멤버 숨김과 복귀. 기록은 지우지 않음. pid = 공개 id */
  setHidden(code: string, pid: string, hidden: boolean): 'ok' | 'no_room' | 'no_member' | 'full' {
    const room = this.getRoom(code);
    if (!room) return 'no_room';
    const member = room.members.find((m) => m.pid === pid);
    if (!member) return 'no_member';
    if (!hidden && member.hidden && this.visibleOf(room, memberGame(member)).length >= MAX_MEMBERS_PER_ROOM) return 'full';
    if (hidden) member.hidden = true;
    else delete member.hidden;
    this.save();
    return 'ok';
  }

  /**
   * 점 하나 넣기. 맨 앞 (가장 최근 날 이후) 에 붙은 점의 레벨이나 경험치 (로스트아크는 전투력도) 가 바로 앞 점과 다르면 방 기록 변화 시각 (lastChangedAt) 을 지금으로.
   * 지난 날 채우기로 들어온 과거 점은 변화로 치지 않음 (방 회수 판정이 과거 날짜에 끌려가지 않게)
   */
  private static upsert(member: Member, point: Point, room?: Room, now = 0): void {
    const latest = member.series.reduce((d, p) => (p.d > d ? p.d : d), '');
    const prev = member.series.filter((p) => p.d < point.d).reduce<Point | null>((a, p) => (!a || p.d > a.d ? p : a), null);
    const at = member.series.findIndex((p) => p.d === point.d);
    if (at >= 0) member.series[at] = point;
    else member.series.push(point);
    if (room && point.d >= latest && prev && (prev.lv !== point.lv || prev.rate !== point.rate || (member.game === 'loa' && prev.power !== point.power))) room.lastChangedAt = now;
  }

  /** 과거 채우기 차례대로 줄 세움. 커서 (지난번 마지막 멤버) 다음부터 한 바퀴 */
  private static rotate(members: Member[], cursor: string | undefined): Member[] {
    const at = cursor ? members.findIndex((m) => publicId(m) === cursor) : -1;
    return at < 0 ? members : [...members.slice(at + 1), ...members.slice(0, at + 1)];
  }

  /**
   * 방에 남은 몫으로 멤버들의 못 받은 날짜를 돌아가며 하루씩 받음 (라운드 로빈).
   * - 하루 = 확정값 3회. 방 몫이나 전역 예산이 3회 아래면 멈춤 (반쯤 받다 버리는 호출 없음). 남은 날은 다음에
   * - 데이터 없음 (생성 전 등) 은 받은 것으로 치고 목록에서 뺌
   * - 일시 오류는 그 날짜를 그 멤버 목록 끝으로 보내고 다음 멤버로. 세 번 연달아면 멈춤 (넥슨 장애)
   * - 그 밖의 오류는 그 멤버를 이번 회차에서 뺌
   */
  private async backfillRound(room: Room, reserve = 0, fromDate = ''): Promise<{ outOfCalls: boolean; failed: number }> {
    // 지난 날을 못 받는 게임 (TFT) 은 채우지 않음
    if (!this.adapter('maple').supportsBackfill) return { outOfCalls: false, failed: 0 };
    const meter = this.meter(room, reserve);
    const skip = new Set<Member>();
    // 이번 회차에 일시 오류가 난 날짜. 같은 회차에서는 다시 안 부름 (다음 갱신에)
    const failedNow = new Set<string>();
    // 확정값이 아직 안 나온 날 (KST 2시 전의 어제) 은 목록에 두고 건너뜀. fromDate 가 있으면 그날 이후만 (매일 수집의 어제 확정값)
    const until = confirmedUntil(this.now());
    const nextDate = (m: Member): string | undefined => m.pending?.find((d) => d <= until && d >= fromDate && !failedNow.has(`${publicId(m)}|${d}`));
    let failed = 0;
    let streak = 0;
    for (;;) {
      const queue = MapleRoomStore.rotate(
        room.members.filter((m) => !m.hidden && memberGame(m) === 'maple' && m.ocid && !skip.has(m) && nextDate(m)),
        room.backfillCursor,
      );
      if (!queue.length) return { outOfCalls: false, failed };
      for (const member of queue) {
        if (this.quotaLeft(room.code) - reserve < CONFIRM_CALLS || this.adapter('maple').callsLeft < CONFIRM_CALLS) return { outOfCalls: true, failed };
        const pending = member.pending!;
        const date = nextDate(member)!;
        room.backfillCursor = publicId(member);
        try {
          const got = await this.adapter('maple').snapshot(member.ocid!, date, meter);
          if (got) MapleRoomStore.upsert(member, got.point, room, this.now());
          else {
            const today = kstDate(this.now());
            if (member.blank?.day !== today) member.blank = { day: today, dates: [] };
            member.blank.dates.push(date);
          }
          pending.splice(pending.indexOf(date), 1);
          if (member.retries) delete member.retries[date];
          streak = 0;
        } catch (error) {
          if (isOutOfCalls(error)) return { outOfCalls: true, failed };
          if (error instanceof TransientError) {
            failed += 1;
            streak += 1;
            failedNow.add(`${publicId(member)}|${date}`);
            // 일시 오류는 목록에 남겨 다음 갱신에 다시. 횟수 상한에 닿으면 포기
            const retries = (member.retries ??= {});
            retries[date] = (retries[date] ?? 0) + 1;
            if (retries[date] >= DATE_RETRY_LIMIT) {
              pending.splice(pending.indexOf(date), 1);
              delete retries[date];
              console.error(`[maple-room] 과거 날짜 ${date} 일시 오류 ${DATE_RETRY_LIMIT}회, 빈 날로 둠`);
            }
            if (streak >= 3) return { outOfCalls: false, failed };
          } else {
            console.error('[maple-room] 과거 채우기 실패:', error);
            skip.add(member);
          }
        } finally {
          if (!pending.length) delete member.pending;
          if (member.retries && !Object.keys(member.retries).length) delete member.retries;
          member.series.sort((a, b) => a.d.localeCompare(b.d));
        }
      }
    }
  }

  /** 갱신 간격 안이면 남은 ms, 아니면 0 */
  cooldownLeft(code: string, game?: GameId): number {
    const room = this.getRoom(code);
    if (!room) return 0;
    return Math.max(0, this.refreshedAtOf(room, game ?? defaultGameOf(room)) + REFRESH_COOLDOWN_MS - this.now());
  }

  /** 멤버 전원 기록 이어 채우기. 마지막 확정일 다음 날부터 어제까지 + 못 받은 날 + 오늘 실시간 */
  refresh(code: string, game?: GameId): { ok: true } | { ok: false; error: RefreshError; retryMs?: number } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: 'no_room' };
    const which = game ?? defaultGameOf(room);
    if (this.busy.has(code) || this.closing) return { ok: false, error: 'busy' };
    const left = this.cooldownLeft(code, which);
    if (left > 0) return { ok: false, error: 'cooldown', retryMs: left };
    if (which === 'tft') {
      if (this.callsLeftFor('tft') === 0) return { ok: false, error: 'budget' };
      if (this.quotaLeft(code, 'tft') === 0) return { ok: false, error: 'quota' };
      this.setRefreshedAt(room, 'tft', this.now());
      this.lock(code).hold(this.refreshTft(room).then(() => undefined));
      return { ok: true };
    }
    if (isPlayGame(which)) {
      if (this.callsLeftFor(which) === 0) return { ok: false, error: 'budget' };
      this.setRefreshedAt(room, which, this.now());
      this.lock(code).hold(this.refreshPlay(room, which).then(() => undefined));
      return { ok: true };
    }
    if (this.quotaLeft(code) === 0) return { ok: false, error: 'quota' };
    if (this.adapter('maple').callsLeft === 0) return { ok: false, error: 'budget' };
    room.refreshedAt = this.now();
    this.lock(code).hold(this.refreshAll(room));
    return { ok: true };
  }

  /** 이 방의 자동 갱신 간격. 보이는 멤버 수와 방 몫으로 6시간 ~ 24시간. 롤, 스팀, 로스트아크는 30분. 롤토체스도 앞 갱신이 일시 오류나 키 거절로 못 받았으면 30분 */
  autoRefreshAfter(code: string, game?: GameId): number {
    const room = this.getRoom(code);
    const which = game ?? (room && defaultGameOf(room));
    if (isPlayGame(which)) return PLAY_REFRESH_MS;
    const last = which === 'tft' ? room?.runs?.tft?.lastRun : undefined;
    if (last && (last.stop === 'no_key' || (!last.stop && last.failed > 0))) return PLAY_REFRESH_MS;
    const members = room ? this.visibleOf(room, game ?? defaultGameOf(room)).length : 0;
    return Math.max(AUTO_REFRESH_AFTER_MS, autoRefreshInterval(members, this.roomDailyCalls));
  }

  /**
   * 방을 열 때 부름. 마지막 갱신 뒤 자동 갱신 간격이 지났으면 시작.
   * - 보기 링크로도 일어남. 간격과 방별 하루 몫이 상한 역할
   * - 멤버 없는 방, 키 없음, 작업 중, 오늘 몫 소진이면 건너뜀
   */
  autoRefreshIfStale(code: string, game?: GameId): boolean {
    const room = this.getRoom(code);
    if (!room) return false;
    const which = game ?? defaultGameOf(room);
    if (!this.hasKeyFor(which) || this.busy.has(code)) return false;
    if (!this.visibleOf(room, which).length) return false;
    if (this.now() - Math.max(this.refreshedAtOf(room, which), lastAddedOf(room, which) ?? 0) < this.autoRefreshAfter(code, which)) return false;
    return this.refresh(code, which).ok;
  }

  /**
   * 갱신에 쓸 ocid. 저장된 ocid 가 있으면 그대로 (닉네임 조회 없음).
   * 옛 저장본은 닉네임으로 찾되, 돌아온 ocid 앞 12자가 멤버 id 와 다르면 남의 캐릭터라 건너뛰고 경고
   */
  private async resolveOcid(adapter: GameAdapter, member: Member, meter: CallMeter): Promise<string | null> {
    if (member.ocid) return member.ocid;
    const resolved = await adapter.resolveId(member.name, meter);
    if (!resolved || resolved === 'missing') return null;
    const found = resolved.id;
    if (resolved.display !== member.id) {
      member.warning = 'identity';
      return null;
    }
    member.ocid = found;
    delete member.warning;
    return found;
  }

  /**
   * 갱신 한 회차.
   * 1. 오늘 기록 (실시간) 을 모든 멤버에 먼저. 마지막으로 받은 지 오래된 멤버부터라 몫이 모자라도 다음 회차에 뒤 멤버 차례
   * 2. 확정값과 과거 채우기는 남은 몫으로 라운드 로빈 (backfillRound)
   * 3. 장비는 그 뒤 남은 몫으로
   * 4. 심볼, 헥사 스냅샷은 장비 뒤 남은 몫으로 (collect/snapshot.ts)
   * live = false 면 1 의 실시간 호출을 건너뜀 (매일 수집). reserve = 이 회차가 쓰지 않고 남길 방 몫
   */
  private async refreshAll(room: Room, opts: { live?: boolean; reserve?: number } = {}): Promise<void> {
    const reserve = opts.reserve ?? 0;
    const withLive = opts.live ?? true;
    const meter = this.meter(room, reserve);
    const adapter = this.adapter('maple');
    const roomLeft = () => Math.max(0, this.quotaLeft(room.code) - reserve);
    let failed = 0;
    const order = this.visibleOf(room, 'maple').sort((a, b) => (a.liveAt ?? 0) - (b.liveAt ?? 0));
    for (const member of order) {
      try {
        const ocid = await this.resolveOcid(adapter, member, meter);
        if (!ocid) continue;
        const today = kstDate(this.now());
        // 실시간으로만 받은 지난 날은 확정값으로 다시 받음
        const last = member.series.filter((p) => p.d < today && !p.live).slice(-1)[0]?.d;
        const floor = this.now() - BACKFILL_DAYS * DAY_MS;
        const start = last ? Date.parse(last) + DAY_MS : floor;
        const fresh: string[] = [];
        // 어제 확정값은 KST 2시 이후에만 (그 전에는 그제까지)
        const until = confirmedUntil(this.now());
        for (let ms = Math.max(start, floor); kstDate(ms) <= until; ms += DAY_MS) {
          const date = kstDate(ms);
          if (date >= member.created && !(member.blank?.day === today && member.blank.dates.includes(date))) fresh.push(date);
        }
        // 최근 날짜 먼저, 이전에 못 받은 날은 뒤에
        const pending = [...new Set([...fresh.reverse(), ...(member.pending ?? [])])];
        if (pending.length) member.pending = pending;
        if (!withLive) continue;
        // 실시간 union 은 하루 한 번. 같은 날 다음 갱신은 그날 받은 값을 이어 씀
        const withUnion = member.unionDay !== today;
        // 한 점을 다 못 받을 몫이면 이 멤버는 부르지 않음 (basic, stat 만 받고 union 에서 막히면 그 호출이 버려짐). union 을 이미 받은 뒤 멤버는 2회로 될 수 있어 다음으로
        if (roomLeft() < (withUnion ? 3 : 2) || adapter.callsLeft < (withUnion ? 3 : 2)) continue;
        const live = await adapter.snapshot(ocid, undefined, meter, withUnion);
        if (live) {
          live.point.d = today;
          if (withUnion) member.unionDay = today;
          else live.point.union = member.series.find((p) => p.d === today)?.union ?? null;
          MapleRoomStore.upsert(member, live.point, room, this.now());
          member.series.sort((a, b) => a.d.localeCompare(b.d));
          member.liveAt = this.now();
          member.cls = live.meta.cls || member.cls;
          member.guild = live.meta.guild;
          member.name = live.meta.name || member.name;
          if (live.meta.image) member.image = live.meta.image;
        }
      } catch (error) {
        if (isOutOfCalls(error)) break;
        failed += 1;
        if (!(error instanceof TransientError)) console.error('[maple-room] 갱신 실패:', error);
      }
    }
    // 확정값과 과거 채우기는 오늘 기록 뒤 남은 몫으로, 멤버 사이를 돌아가며
    // 매일 수집 (live = false) 은 어제 확정값만. 더 지난 날 채우기는 방을 열 때의 갱신이 맡음 (뒤 방의 스냅샷 몫을 앞 방 채우기가 먹지 않게)
    failed += (await this.backfillRound(room, reserve, withLive ? '' : confirmedUntil(this.now()))).failed;
    // 장비는 성장 기록 뒤 남은 몫으로 멤버마다 하루 1회 (collect/equipment.ts). 몫이 다하면 그날은 멈춤
    const equipSource = nexonEquipmentSource(this.client, meter, roomLeft);
    for (const member of room.members) {
      if (member.hidden || !member.ocid || memberGame(member) !== 'maple') continue;
      try {
        await collectEquipmentDaily(member, member.ocid, this.now(), equipSource);
      } catch (error) {
        if (isOutOfCalls(error)) break;
        if (error instanceof TransientError) {
          failed += 1;
          continue;
        }
        console.error('[maple-room] 장비 수집 실패:', member.name, error);
      }
    }
    // 심볼, 헥사는 장비 뒤. 몫이 모자라면 그 멤버는 건너뛰고 다음 날
    const snapSource = nexonSnapshotSource(this.client, meter, roomLeft);
    for (const member of room.members) {
      if (member.hidden || !member.ocid || memberGame(member) !== 'maple') continue;
      try {
        const result = await collectSnapshotDaily(member, member.ocid, this.now(), snapSource);
        if (result === 'low_budget') break;
      } catch (error) {
        if (isOutOfCalls(error)) break;
        if (error instanceof TransientError) {
          failed += 1;
          continue;
        }
        console.error('[maple-room] 스냅샷 수집 실패:', member.name, error);
      }
    }
    room.lastRun = { at: this.now(), failed };
    this.save();
  }

  /** 매일 수집 차례. 보이는 멤버의 오늘 기록 (liveAt) 이 가장 오래된 방부터. 멤버 없는 방 제외 */
  dailyOrder(): string[] {
    const oldest = (room: Room): number => Math.min(...room.members.filter((m) => !m.hidden).map((m) => m.liveAt ?? 0));
    return Object.values(this.state.rooms)
      .filter((room) => room.members.some((m) => !m.hidden))
      .sort((a, b) => oldest(a) - oldest(b))
      .map((room) => room.code);
  }

  /**
   * 매일 수집 (collect/daily-run.ts) 의 방 하나. 어제 확정값, 장비, 심볼, 헥사를 방 몫 안에서.
   * - 실시간 오늘 기록은 안 부름. 새벽에는 오늘 값이 아직 의미 없어 어제 확정값이 먼저:
   *   남길 몫 = min(오늘 기록 못 받은 멤버 x 3, 남은 방 몫 - 어제 확정값이 필요한 멤버 x 3).
   *   방 몫이 둘 다 담으면 (6명 이하, 방 몫 36) 오늘 기록 한 회차를 남기고, 못 담으면 확정값을 먼저 받고 남은 만큼만 남김
   *   (우선순위 어제 확정값 > 오늘 기록 > 장비 > 스냅샷)
   * - 갱신 간격 (cooldown) 무시. 같은 방 작업 중이면 끝날 때까지 기다림
   * - budget = 넥슨 전역 예산 소진 (메이플만 멈춤), quota = 이 방 몫 없음 (다음 방, TFT 는 Riot 한도라 TFT 만 멈춤), closing = 종료 중
   * - retry = TFT 일부를 못 받음 (한도, 일시 오류): 방을 끝낸 것으로 안 치고 같은 날 나중에 다시. no_key = 키 없음이나 거절 (끝낸 것으로 안 침, 재시도 없음)
   * - skipped = 이 방의 게임이 모두 멈춘 상태라 건드리지 않음. ctl 로 collect/daily-run.ts 가 게임별 멈춤을 주고받음
   */
  async runDaily(code: string, ctl?: DailyControl): Promise<DailyResult> {
    // 기다린 뒤 잠금까지는 동기 코드라 사이에 다른 작업이 못 끼어듦
    // 최근 판 채우기는 잠금 밖이라 안 기다림
    while (this.busy.has(code)) await this.busy.get(code);
    const room = this.getRoom(code);
    if (!room) return 'no_room';
    if (this.closing) return 'closing';
    // 멤버가 있는 게임마다 자기 어댑터로 (메이플 멤버만 넥슨, TFT 멤버만 Riot). 멈춘 게임 (ctl.skip) 은 건너뜀.
    // 합친 결과: closing > retry > budget > ok > 나머지 첫 결과
    const results: DailyResult[] = [];
    let skipped = 0;
    for (const game of roomGames(room)) {
      if (ctl?.skip.has(game)) {
        skipped += 1;
        continue;
      }
      const result = await this.runDailyGame(code, room, game);
      results.push(result);
      // 게임별 멈춤: 넥슨 예산 소진은 메이플만, Riot 한도와 키 거절은 TFT 만 멈춤 (서로의 방을 막지 않음)
      if (result === 'budget' || (game !== 'maple' && (result === 'quota' || result === 'no_key'))) ctl?.stopped.add(game);
      if (result === 'retry' && game === 'tft' && this.callsLeftFor('tft') < 3) ctl?.stopped.add(game);
    }
    if (!results.length) return skipped ? 'skipped' : 'empty';
    if (this.closing) return 'closing';
    return results.includes('retry') ? 'retry' : results.includes('budget') ? 'budget' : results.includes('ok') ? 'ok' : results[0];
  }

  private async runDailyGame(code: string, room: Room, game: GameId): Promise<DailyResult> {
    const visible = this.visibleOf(room, game);
    if (!visible.length) return 'empty';
    if (!this.hasKeyFor(game)) return game === 'maple' ? 'empty' : 'no_key';
    if (isPlayGame(game)) {
      const playGuard = this.lock(code);
      try {
        const run = await this.refreshPlay(room, game, true);
        return run.stop === 'no_key' ? 'no_key' : run.stop ? 'quota' : run.failed > 0 && run.retryable ? 'retry' : 'ok';
      } finally {
        playGuard.release();
      }
    }
    if (game === 'tft') {
      // 지난 날 채우기 없음 (supportsBackfill false): 오늘 점 한 회차만 (+ 어제 마감 점). 한도가 다하면 'quota' (넥슨 방 수집은 계속)
      if (this.callsLeftFor('tft') < 3) return 'quota';
      const tftGuard = this.lock(code);
      let run: Awaited<ReturnType<MapleRoomStore['refreshTft']>>;
      try {
        run = await this.refreshTft(room, true);
      } finally {
        tftGuard.release();
      }
      // 키 거절은 운영 문제라 재시도도 실패로 세지도 않음 (방은 끝낸 것으로 안 침). 한도와 일시 오류는 같은 날 나중에 다시
      if (run.stop === 'no_key') return 'no_key';
      return run.failed > 0 && run.retryable ? 'retry' : 'ok';
    }
    if (this.adapter('maple').callsLeft < CONFIRM_CALLS) return 'budget';
    const today = kstDate(this.now());
    const until = confirmedUntil(this.now());
    const waiting = visible.filter((m) => !m.liveAt || kstDate(m.liveAt) !== today).length;
    // 어제 확정값이 아직 없는 멤버 (생성 전 날은 빼고). 이 몫은 남기지 않고 먼저 씀
    const needConfirm = visible.filter((m) => until >= m.created && !m.series.some((p) => p.d === until && !p.live)).length;
    const reserve = Math.max(0, Math.min(waiting * CONFIRM_CALLS, this.quotaLeft(code) - needConfirm * CONFIRM_CALLS));
    if (this.quotaLeft(code) - reserve <= 0) return 'quota';
    const guard = this.lock(code);
    try {
      await this.refreshAll(room, { live: false, reserve });
    } finally {
      guard.release();
    }
    return 'ok';
  }

  // ---- 방 설정 (routes/settings.ts, collect/pacer.ts). 바꾸는 메서드는 실제로 바뀌었는지 돌려주고, 바뀐 것만 방 활동으로 셈 ----

  /** 설정 하나 바꾸기. 같은 값이면 'same' (저장, 방 활동, 캐시 무효화 없음) */
  private changeSettings(code: string, apply: (s: RoomSettings) => void): 'ok' | 'same' | 'no_room' {
    const room = this.getRoom(code);
    if (!room) return 'no_room';
    const next: RoomSettings = structuredClone(room.settings ?? {});
    apply(next);
    // 빈 값은 지워 「지정 없음」 이 한 모양 (없는 것을 지우기 = 같은 값)
    if (!next.duelPairs?.length) delete next.duelPairs;
    if (next.backdrops && !Object.keys(next.backdrops).length) delete next.backdrops;
    if (next.pacer === null) delete next.pacer;
    const { rev: _a, ...before } = room.settings ?? {};
    const { rev: _b, ...after } = next;
    if (JSON.stringify(before) === JSON.stringify(after)) return 'same';
    next.rev = (room.settings?.rev ?? 0) + 1;
    room.settings = next;
    room.editedAt = this.now();
    this.save();
    return 'ok';
  }

  /** 시즌 시작일과 끝날 (검증은 경로가 room-settings.ts checkSeason 으로) */
  setSeason(code: string, start: string, end: string | null): 'ok' | 'same' | 'no_room' {
    return this.changeSettings(code, (s) => {
      s.seasonStart = start;
      s.seasonEnd = end;
    });
  }

  /** 순위 줄 배경 고르기. key null = 고르기 취소 (가장 높은 것) */
  setBackdrop(code: string, pid: string, key: string | null): 'ok' | 'same' | 'no_room' {
    return this.changeSettings(code, (s) => {
      const map = { ...(s.backdrops ?? {}) };
      if (key) map[pid] = key;
      else delete map[pid];
      s.backdrops = map;
    });
  }

  /** 결투 짝 지정. pair null = 그 주 지정 취소 (자동 짝) */
  setDuelPair(code: string, week: string, pair: [string, string] | null, today: string): 'ok' | 'same' | 'no_room' {
    return this.changeSettings(code, (s) => {
      const list: DuelPair[] = (s.duelPairs ?? []).filter((p) => p.week !== week);
      if (pair) list.push({ week, a: pair[0], b: pair[1] });
      s.duelPairs = pruneDuelPairs(list, today);
    });
  }

  /**
   * 페이서 등록. 넥슨 호출은 멤버 추가와 같은 경로와 몫 (추가 전용 몫 addMeter): ocid 1 + 실시간 basic, stat 2.
   * 같은 캐릭터 (ocid) 를 다시 넣으면 'same'. 방 멤버와 같은 캐릭터는 'member'
   */
  async setPacer(code: string, nickname: string): Promise<'ok' | 'same' | 'no_room' | 'not_found' | 'member' | 'busy'> {
    const room = this.getRoom(code);
    if (!room) return 'no_room';
    if (this.busy.has(code) || this.closing) return 'busy';
    // 페이서는 메이플 전용 (넥슨 시계열 비교). 메이플 멤버가 없고 다른 게임 멤버만 있는 방은 거절
    if (room.members.length && !room.members.some((m) => memberGame(m) === 'maple')) return 'not_found';
    const asked = nickname.trim().normalize('NFC');
    const current = room.settings?.pacer;
    if (current && current.name.toLowerCase() === asked.toLowerCase()) return 'same';
    if (room.members.some((m) => !m.hidden && memberGame(m) === 'maple' && m.name.toLowerCase() === asked.toLowerCase())) return 'member';
    const missKey = `${code}|${asked}`;
    if (this.now() - (this.missing.get(missKey) ?? -Infinity) < MISSING_NICKNAME_TTL_MS) return 'not_found';
    const guard = this.lock(code);
    try {
      const meter = this.addMeter(room);
      const adapter = this.adapter('maple');
      const resolved = await adapter.resolveId(asked, meter);
      if (resolved === 'missing') this.missing.set(missKey, this.now());
      if (!resolved || resolved === 'missing') return 'not_found';
      const found = resolved.id;
      // 숨긴 멤버도 (되돌리면 멤버와 페이서로 겹쳐 그려짐)
    if (room.members.some((m) => m.id === resolved.display)) return 'member';
      if (current?.ocid === found) return 'same';
      const live = await adapter.snapshot(found, undefined, meter, false);
      if (!live) return 'not_found';
      live.point.d = kstDate(this.now());
      const entry = { ocid: found, name: live.meta.name || asked, cls: live.meta.cls, created: live.meta.created, series: [live.point], at: this.now() };
      return this.changeSettings(code, (s) => {
        s.pacer = entry;
      }) === 'no_room' ? 'no_room' : 'ok';
    } finally {
      guard.release();
    }
  }

  /** 페이서 지우기 */
  clearPacer(code: string): 'ok' | 'same' | 'no_room' {
    return this.changeSettings(code, (s) => {
      s.pacer = null;
    });
  }

  /** 멤버 꾸미기와 두 배 도전 (routes/member-prefs.ts). 검증은 경로가, 바뀐 것만 방 활동 (changeSettings 와 같은 규칙) */
  updateSettings(code: string, apply: (s: RoomSettings) => void): 'ok' | 'same' | 'no_room' {
    return this.changeSettings(code, apply);
  }

  /** 시즌 끝내기 (routes/seasons.ts): 얼린 시즌을 보관함에 넣고 새 시즌 시작일로. 한 번에 저장 */
  endSeason(code: string, list: FrozenSeason[], nextStart: string): 'ok' | 'no_room' {
    const room = this.getRoom(code);
    if (!room) return 'no_room';
    room.seasons = list;
    const result = this.changeSettings(code, (s) => {
      s.seasonStart = nextStart;
      s.seasonEnd = null;
    });
    if (result === 'same') {
      room.editedAt = this.now();
      this.save();
    }
    return 'ok';
  }

  /** 페이서가 있는 방 (매일 수집 순서) */
  pacerRooms(): string[] {
    return this.dailyOrder().filter((code) => Boolean(this.getRoom(code)?.settings?.pacer));
  }

  /** 페이서 매일 수집 계량기 = 방 몫. 매일 수집처럼 오늘 기록을 아직 못 받은 멤버 몫은 남김 */
  pacerMeter(code: string): CallMeter | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const today = kstDate(this.now());
    const waiting = room.members.filter((m) => !m.hidden && memberGame(m) === 'maple' && (!m.liveAt || kstDate(m.liveAt) !== today)).length;
    return this.meter(room, Math.min(this.roomDailyCalls, waiting * CONFIRM_CALLS));
  }

  /** 페이서 점 저장 (방 활동 아님, 파생 캐시만 무효화) */
  savePacerPoint(code: string, ocid: string, point: Point): void {
    const room = this.getRoom(code);
    const p = room?.settings?.pacer;
    if (!room || !p || p.ocid !== ocid) return;
    p.series = mergePacerPoint(p.series, point);
    room.settings!.rev = (room.settings!.rev ?? 0) + 1;
    this.save();
  }

  /**
   * 주간 계정 수집 (collect/weekly.ts) 이 쓰지 않고 남길 전역 호출 수.
   * = 오늘 남은 방 몫 합 + 오늘 더 만들 수 있는 방의 몫 + 남은 상세 몫 + 남은 멤버 추가 몫 + 여유 (주간 멤버 한 묶음).
   * 방 몫, 상세 몫, 멤버 추가 몫은 예산을 나눈 것이라 주간이 이 아래로 쓰면 낮 갱신, 상세 탭, 추가가 budget 으로 굶음.
   * 추가에 쓴 호출은 방 몫에도 세므로 남은 방 몫과 남은 추가 몫이 겹칠 수 있음 (이중으로 남기는 셈이지만 모자라는 쪽보다 나음)
   */
  weeklyReserve(): number {
    const today = kstDate(this.now());
    const rooms = Object.values(this.state.rooms);
    // 보장 몫만 남김. 풀 여유 (roomLimit 의 덤) 는 방마다 겹쳐 세지 않게 뺌 (남으면 주간이 써도 됨)
    const roomLeft = rooms.reduce((n, room) => n + Math.max(0, this.roomDailyCalls - this.spentToday(room)), 0);
    const newRooms = this.newRoomsToday();
    const detailLeft = Math.max(0, this.detailDailyCalls - this.client.poolUsed('detail', today));
    const addLeft = Math.max(0, this.addDailyCalls - (this.state.addCallsToday?.day === today ? this.state.addCallsToday.count : 0));
    return roomLeft + newRooms * this.roomDailyCalls + detailLeft + addLeft + WEEKLY_MARGIN_CALLS;
  }

  /** 오늘 넥슨 전체 예산에서 남은 호출 수 */
  get budgetLeft(): number {
    return this.adapter().callsLeft;
  }

  /** 방의 게임 기준 오늘 남은 호출 수 (메이플 = 넥슨, TFT = Riot) */
  budgetLeftOf(code: string, game?: GameId): number {
    const room = this.getRoom(code);
    return this.callsLeftFor(game ?? (room ? defaultGameOf(room) : undefined));
  }

  /** 주간 계정 수집 (collect/weekly.ts) 이 같은 클라이언트 (하루 예산 하나) 로 부르고, 멤버 weekly 를 고친 뒤 저장 */
  get nexon(): NexonMapleClient {
    return this.client;
  }
  persist(): void {
    this.save();
  }
}
