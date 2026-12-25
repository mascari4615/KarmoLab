/**
 * KarmoGG 서버 진입.
 * - NEXON_API_KEY              넥슨 오픈 API 키 (없으면 조회만, 추가와 갱신은 503). 운영은 Dash 환경 변수 칸이 먼저 (api-keys.ts)
 * - MAPLE_ROOM_DATA            저장 폴더 (기본 이 앱의 data/)
 * - NODE_ENV=production        방 만들기와 라이엇 ID 추가를 소유자만으로 잠금 (owner-secret.ts, 값은 서버가 스스로 만듦)
 * - MAPLE_ROOM_CREATES_PER_DAY 서비스 전체 하루 방 생성 상한 (기본 5)
 * - MAPLE_ROOM_MAX_ROOMS       방 수 상한 (기본 20). 방별 몫 = 예산 / 이 값이라 예산과 같이 올림
 * - MAPLE_ROOM_DAILY_BUDGET    하루 넥슨 호출 예산 (기본 900). 방별 몫 = 예산 / 방 상한
 * - AUTH_KEY_KARMOGG           계정 서버 내부 API 열쇠 (32자 이상, 계정 서버와 같은 값). 없으면 로그인만 닫힘
 * - MAPLE_ROOM_AUTH_URL        계정 서버 내부 API (기본 http://127.0.0.1:4641 = 같은 기계의 apps/auth)
 * - MAPLE_ROOM_IP_SECRET       IP 가명 열쇠의 비밀 (32자 이상). 없으면 메모리 무작위와 경고 (재시작하면 IP 상한이 비워짐)
 * - RIOT_API_KEY               Riot 키 (개발용). 운영은 Dash 환경 변수 칸의 값만 (api-keys.ts)
 * - RIOT_DAILY_CAP            하루 Riot 호출 상한 (기본 1000, 넥슨 예산과 별개)
 * - TFT_FIXTURES=1             시험 서버 전용: 가짜 TFT 원본 (실제 Riot 데이터 아님). 운영에서 켜지 말 것
 * - PORT                       듣는 포트 (기본 4630)
 * - HOST                       듣는 주소 (기본 127.0.0.1). 루프백일 때만 CF-Connecting-IP 를 믿음
 * - 매일 수집                    KST 02:10 뒤 하루 한 번 모든 방 (collect/daily-run.ts). 마지막 실행은 data/maple-room-daily.json
 * - SIGTERM, SIGINT           새 요청을 끊고 진행 중 작업을 10초까지 기다려 저장한 뒤 종료 (nssm 재시작 대비)
 */
import { loadOwnerSecret } from './owner-secret.ts';
import { KEY_MIN_LENGTH, SESSIONS_FILE, Sessions } from './session.ts';
import { MachineKeys, apiKey, rejectKey } from './api-keys.ts';
import { tftMode } from './games/tft-runtime.ts';
import { codeOfKey } from './room-view.ts';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NexonMapleClient, DEFAULT_DAILY_CALLS, detailDailyCallsFor, kstDate } from './collect/nexon.ts';
import { MAX_ROOMS, MapleRoomStore, addDailyCallsFor, roomDailyCallsFor } from './store.ts';
import { VoteStore } from './votes.ts';
import { SocialStore } from './social.ts';
import { DISCORD_DIR, DiscordPlays } from './discord-plays.ts';
import { createHandler, DEFAULT_PORT } from './app.ts';
import { isLoopbackHost } from './http.ts';
import { DetailCollector } from './collect/detail.ts';
import { DailyCollector } from './collect/daily-run.ts';
import { History } from './history.ts';
import { accessLogTo, pruneOldFiles } from './retention.ts';
import { IP_SECRET_ENV, IP_SECRET_MIN_LENGTH, ipSecret, removeLegacyKeyFile } from './daily-hmac.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.resolve(process.env.MAPLE_ROOM_DATA || path.join(appRoot, 'data'));
const port = Number(process.env.PORT || DEFAULT_PORT);
const host = process.env.HOST || '127.0.0.1';

/** 양의 정수 환경 변수, 아니면 undefined (기본값 사용) */
const positiveInt = (raw: string | undefined): number | undefined => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

// 옛 가명 열쇠 파일 정리 (종료 조건은 daily-hmac.ts removeLegacyKeyFile). 비밀이 없으면 여기서 경고 한 줄
removeLegacyKeyFile(dataDir);
ipSecret();

const dailyBudget = positiveInt(process.env.MAPLE_ROOM_DAILY_BUDGET) ?? DEFAULT_DAILY_CALLS;
const maxRooms = positiveInt(process.env.MAPLE_ROOM_MAX_ROOMS) ?? MAX_ROOMS;
const client = new NexonMapleClient(() => apiKey('NEXON_API_KEY'), undefined, 250, dailyBudget, path.join(dataDir, 'nexon-budget.json'));
client.onBadKey = (key) => rejectKey('NEXON_API_KEY', key);
const store = new MapleRoomStore(client, path.join(dataDir, 'maple-room-state.json'), undefined, {
  createsPerDay: positiveInt(process.env.MAPLE_ROOM_CREATES_PER_DAY),
  maxRooms,
  // 방별 몫은 예산과 같은 비율로 (예산 / 방 상한)
  roomDailyCalls: roomDailyCallsFor(dailyBudget, maxRooms),
  // 방 몫 풀 = 보장 몫 x 방 상한. 방이 적은 날 남는 몫을 먼저 온 방의 과거 채우기에 씀 (합은 예산 안)
  roomPoolCalls: roomDailyCallsFor(dailyBudget, maxRooms) * maxRooms,
  // 멤버 추가 전용 몫 (서비스 전체 = 예산의 10%, 방 몫과 상세 몫과 합쳐 예산 안)
  addDailyCalls: addDailyCallsFor(dailyBudget),
  // 주간 수집이 남길 몫 계산용 (상세 탭 몫과 같은 값)
  detailDailyCalls: detailDailyCallsFor(dailyBudget),
});
const votes = new VoteStore(path.join(dataDir, 'maple-room-votes.json'), undefined, 2000);
// 놀이 저장은 2초 디바운스 (쓰기가 몰려도 파일 전체 저장은 2초에 한 번). 종료 때 flush
const social = new SocialStore(path.join(dataDir, 'maple-room-social.json'), undefined, 2000);
// 멤버에서 밀려나는 판과 날을 달마다 남김 (「우리」 의 달 보기)
const history = new History(path.join(dataDir, 'history'));
const production = process.env.NODE_ENV === 'production';
const ownerSecret = loadOwnerSecret(dataDir, production);
// 롤토체스를 모두에게 여는 스위치. 저장소 변수 MAPLE_ROOM_TFT_OPEN -> 배포가 넣음. 정확히 'true' 만 켬
const tftOpen = process.env.MAPLE_ROOM_TFT_OPEN === 'true';
// 운영의 접속 기록은 날짜별 파일로 (30일 뒤 삭제, retention.ts). 개발은 화면 출력 그대로
const accessDir = path.join(dataDir, 'access');
// 로그인 세션. 열쇠가 있으면 계정 서버의 변경 목록을 읽어 끊음
const authKey = process.env.AUTH_KEY_KARMOGG;
if ((authKey?.length ?? 0) < KEY_MIN_LENGTH) console.warn(`[maple-room] AUTH_KEY_KARMOGG 없음 또는 ${KEY_MIN_LENGTH}자 미만, 로그인 닫힘`);
const sessions = new Sessions({ authUrl: process.env.MAPLE_ROOM_AUTH_URL || undefined, key: authKey, file: path.join(dataDir, SESSIONS_FILE) });
sessions.start();
const server = http.createServer(
  createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), {
    ownerSecret,
    sessions,
    tftOpen,
    accessLog: production ? accessLogTo(accessDir) : undefined,
    trustProxy: isLoopbackHost(host),
    // 상세 탭도 같은 클라이언트 = 하루 예산 하나
    // 상세 몫은 예산의 10% (방 몫, 추가 몫과 합쳐 예산 안), 사용 수는 호출 수 파일에
    collector: new DetailCollector(client, undefined, detailDailyCallsFor(dailyBudget)),
    votes,
    imageCacheDir: path.join(dataDir, 'img-cache'),
    social,
    discord: new DiscordPlays(path.join(dataDir, DISCORD_DIR)),
    history,
  }),
);

// 천천히 보내는 요청이 연결을 오래 붙잡지 않게 (기본 300초)
server.requestTimeout = 10_000;
server.headersTimeout = 10_000;

// 오래된 방 정리 주기 1시간 (방 생성이 없는 날 대비)
// 없어진 방의 투표와 놀이 기록도 같이 정리
const sweep = () => {
  // 서비스 출력 폴더 = 데이터 폴더 옆 logs (deploy/install-mois2.ps1)
  pruneOldFiles({ dataDir, accessDir, serviceLogDir: production ? path.join(dataDir, '..', 'logs') : null });
  // 정리보다 먼저: 정리되는 방의 마지막 기록까지
  for (const code of store.roomCodes()) history.record(code, store.getRoom(code)!.members);
  store.sweep();
  history.forget((code) => !!store.getRoom(code), (code) => store.retiredAt(code));
  votes.forget((key) => !!store.getRoom(codeOfKey(key)));
  social.forget((key) => !!store.getRoom(codeOfKey(key)));
  social.pruneAll(kstDate(Date.now()));
};
const sweeper = setInterval(sweep, 3600e3);
sweeper.unref();
sweep();

// 매일 자동 수집 (KST 02:10 뒤 하루 한 번, 마지막 실행 날짜는 파일에). 키가 없으면 안 돎
let stopping = false;
const keys = production && process.platform === 'win32' ? new MachineKeys() : null;
const daily = new DailyCollector(store, path.join(dataDir, 'maple-room-daily.json'));
let dailyStarted = false;
const startDaily = () => {
  if (dailyStarted || stopping || !store.hasAnyKey) return;
  dailyStarted = true;
  daily.start();
  store.resumeRecent();
};

async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`[maple-room] ${signal}, 진행 중 작업을 마치고 종료`);
  clearInterval(sweeper);
  keys?.stop();
  sessions.stop();
  // 매일 수집은 다음 방으로 안 넘어감. 진행 중인 방은 store.shutdown 이 기다리고, 끝낸 방 기록까지 남긴 뒤 종료 (상한 10초)
  // 주간 수집은 방 잠금 밖이라 shutdown 이 안 기다림: 같은 10초 안에 지금 멤버를 마치게 기다리고 그 값까지 한 번 더 저장 (nssm 12초)
  const dailyStopped = daily.stop();
  server.close();
  server.closeIdleConnections();
  // allSettled: 매일 수집이 오류로 끝나도 아래 저장과 flush 는 함
  await Promise.allSettled([store.shutdown(10_000), Promise.race([dailyStopped, new Promise((resolve) => setTimeout(resolve, 10_000))])]);
  store.persist();
  social.flush();
  votes.flush();
  process.exit(0);
}
process.once('SIGTERM', () => void stop('SIGTERM'));
process.once('SIGINT', () => void stop('SIGINT'));

// Dash 환경 변수 칸의 키를 먼저 읽고 들음. 그 뒤로는 바뀔 때마다 (재시작 없이)
await keys?.check();
const resumeStopped = () => void store.resumeStopped().catch((error) => console.error('[maple-room] 멈춘 방 다시 받기 실패:', error));
if (!stopping) keys?.start(() => {
  startDaily();
  resumeStopped();
});
startDaily();
if (!stopping) resumeStopped();
const tftStatus = { fixtures: '가짜 데이터 (TFT_FIXTURES)', key: '키 있음', none: '없음' }[tftMode() ?? 'none'];
if (!stopping) server.listen(port, host, () => {
  console.log(`[maple-room] TFT: ${tftStatus}`);
  console.log(`[maple-room] http://${host}:${port}/ (넥슨 키 ${store.hasKey ? '있음' : '없음'}, 롤토체스 ${ownerSecret && !tftOpen ? '소유자만' : '열림'}, IP 비밀 ${(process.env[IP_SECRET_ENV]?.length ?? 0) >= IP_SECRET_MIN_LENGTH ? '있음' : '없음'}, 저장 ${dataDir}, 하루 예산 ${dailyBudget})`);
});
