/**
 * 메이플 친구방 서버 진입.
 * - NEXON_API_KEY              넥슨 오픈 API 키 (없으면 조회만, 추가와 갱신은 503)
 * - MAPLE_ROOM_DATA            저장 폴더 (기본 이 앱의 data/)
 * - MAPLE_ROOM_CREATE_SECRET   설정하면 방 생성에 X-Create-Secret 필요 (없으면 IP 당 하루 제한만)
 * - MAPLE_ROOM_CREATES_PER_DAY 서비스 전체 하루 방 생성 상한 (기본 5)
 * - MAPLE_ROOM_DAILY_BUDGET    하루 넥슨 호출 예산 (기본 900). 방별 몫 = 예산 / 방 상한
 * - MAPLE_ROOM_IP_SECRET       IP 가명 열쇠의 비밀 (32자 이상). 없으면 메모리 무작위와 경고 (재시작하면 IP 상한이 비워짐)
 * - RIOT_API_KEY               Riot 개인 API 키 (TFT 방을 엶. 값은 어디에도 기록하지 않음)
 * - RIOT_DAILY_CAP            하루 Riot 호출 상한 (기본 1000, 넥슨 예산과 별개)
 * - TFT_FIXTURES=1             시험 서버 전용: 가짜 TFT 원본 (실제 Riot 데이터 아님). 운영에서 켜지 말 것
 * - PORT                       듣는 포트 (기본 4630)
 * - HOST                       듣는 주소 (기본 127.0.0.1). 루프백일 때만 CF-Connecting-IP 를 믿음
 * - 매일 수집                    KST 02:10 뒤 하루 한 번 모든 방 (collect/daily-run.ts). 마지막 실행은 data/maple-room-daily.json
 * - SIGTERM, SIGINT           새 요청을 끊고 진행 중 작업을 10초까지 기다려 저장한 뒤 종료 (nssm 재시작 대비)
 */
import { codeOfKey } from './room-view.ts';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NexonMapleClient, DEFAULT_DAILY_CALLS, detailDailyCallsFor, kstDate } from './collect/nexon.ts';
import { MAX_ROOMS, MapleRoomStore, addDailyCallsFor, roomDailyCallsFor } from './store.ts';
import { VoteStore } from './votes.ts';
import { SocialStore } from './social.ts';
import { createHandler, DEFAULT_PORT } from './app.ts';
import { isLoopbackHost } from './http.ts';
import { DetailCollector } from './collect/detail.ts';
import { DailyCollector } from './collect/daily-run.ts';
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
const client = new NexonMapleClient(process.env.NEXON_API_KEY, undefined, 250, dailyBudget, path.join(dataDir, 'nexon-budget.json'));
const store = new MapleRoomStore(client, path.join(dataDir, 'maple-room-state.json'), undefined, {
  createsPerDay: positiveInt(process.env.MAPLE_ROOM_CREATES_PER_DAY),
  // 방별 몫은 예산과 같은 비율로 (예산 / 방 상한)
  roomDailyCalls: roomDailyCallsFor(dailyBudget),
  // 방 몫 풀 = 보장 몫 x 방 상한. 방이 적은 날 남는 몫을 먼저 온 방의 과거 채우기에 씀 (합은 예산 안)
  roomPoolCalls: roomDailyCallsFor(dailyBudget) * MAX_ROOMS,
  // 멤버 추가 전용 몫 (서비스 전체 = 예산의 10%, 방 몫과 상세 몫과 합쳐 예산 안)
  addDailyCalls: addDailyCallsFor(dailyBudget),
  // 주간 수집이 남길 몫 계산용 (상세 탭 몫과 같은 값)
  detailDailyCalls: detailDailyCallsFor(dailyBudget),
});
const votes = new VoteStore(path.join(dataDir, 'maple-room-votes.json'), undefined, 2000);
// 놀이 저장은 2초 디바운스 (쓰기가 몰려도 파일 전체 저장은 2초에 한 번). 종료 때 flush
const social = new SocialStore(path.join(dataDir, 'maple-room-social.json'), undefined, 2000);
const server = http.createServer(
  createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), {
    createSecret: process.env.MAPLE_ROOM_CREATE_SECRET || undefined,
    trustProxy: isLoopbackHost(host),
    // 상세 탭도 같은 클라이언트 = 하루 예산 하나
    // 상세 몫은 예산의 10% (방 몫, 추가 몫과 합쳐 예산 안), 사용 수는 호출 수 파일에
    collector: new DetailCollector(client, undefined, detailDailyCallsFor(dailyBudget)),
    votes,
    imageCacheDir: path.join(dataDir, 'img-cache'),
    social,
  }),
);

// 천천히 보내는 요청이 연결을 오래 붙잡지 않게 (기본 300초)
server.requestTimeout = 10_000;
server.headersTimeout = 10_000;

// 오래된 방 정리 주기 1시간 (방 생성이 없는 날 대비)
// 없어진 방의 투표와 놀이 기록도 같이 정리
const sweep = () => {
  store.sweep();
  votes.forget((key) => !!store.getRoom(codeOfKey(key)));
  social.forget((key) => !!store.getRoom(codeOfKey(key)));
  social.pruneAll(kstDate(Date.now()));
};
const sweeper = setInterval(sweep, 3600e3);
sweeper.unref();
sweep();

// 매일 자동 수집 (KST 02:10 뒤 하루 한 번, 마지막 실행 날짜는 파일에). 키가 없으면 안 돎
const daily = new DailyCollector(store, path.join(dataDir, 'maple-room-daily.json'));
if (store.hasAnyKey) daily.start();

let stopping = false;
async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`[maple-room] ${signal}, 진행 중 작업을 마치고 종료`);
  clearInterval(sweeper);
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

const tftStatus = process.env.TFT_FIXTURES === '1' ? '가짜 데이터 (TFT_FIXTURES)' : process.env.RIOT_API_KEY?.trim() ? '키 있음' : '없음';
server.listen(port, host, () => {
  console.log(`[maple-room] TFT: ${tftStatus}`);
  console.log(`[maple-room] http://${host}:${port}/ (넥슨 키 ${store.hasKey ? '있음' : '없음'}, 생성 비밀 ${process.env.MAPLE_ROOM_CREATE_SECRET ? '있음' : '없음'}, IP 비밀 ${(process.env[IP_SECRET_ENV]?.length ?? 0) >= IP_SECRET_MIN_LENGTH ? '있음' : '없음'}, 저장 ${dataDir}, 하루 예산 ${dailyBudget})`);
});
