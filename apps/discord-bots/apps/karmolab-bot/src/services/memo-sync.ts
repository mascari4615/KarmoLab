/**
 * prod memo 자동 동기 (TASK-KAR-MEMOSYNC part4. heartbeat/charstate 패턴 미러)
 *
 * 현 memo-sync 는 *github.io deploy 안에서만* 실행(karmolab-bot-path push 트리거).
 * memo-only 변경(TASK, agent core.md, rules)은 deploy 가 안 일어나면 prod
 * 미반영. 실증: wm-worker `status:inactive`(2026-05-19) 적용에 deploy
 * *수동 트리거* 강제됨. 본 모듈은 prod 봇이 *스스로* memo 클론을
 * `git fetch <auth> main` + `git reset --hard FETCH_HEAD` 로 동기화한다
 *. (a) **주기**(env interval, heartbeat 동형 timer) (b) **이벤트 전**
 * (worker cadence tick 직전 freshness hook = agent-cadence 측 호출).
 *
 * **근본 enable**: KAR-MEMOSYNC part2/3 이 reset --hard 를 결정적, 안전하게
 * 만들었다. 캐릭터 런타임은 git untrack(`commitIfDirty` no-op) 이라
 * 봇이 tracked 정본을 mutate 안 함 → origin divergence *구조적으로 0* →
 * reset --hard 를 *자주 돌려도 무해*. 빈도를 올리는 게 비로소 가능해진 것.
 *
 * 동기화 시맨틱 = `deploy-discord-bots.yml` § "Sync prod memo" 스텝과
 * **동일**(평행정의 X. 같은 로직을 봇 서비스로 미러):
 *   1. `git fetch <authUrl> main`  (MEMO_GITHUB_PAT 인증. memo=private)
 *   2. `local == FETCH_HEAD` 면 skip (이미 최신, deploy 스텝의 동일 판정)
 *   2.5 tracked 미커밋 편집이 있으면 reset 보류 + 장애 alert (2026-09-21.
 *      개발 노트북에선 이 경로가 공유 checkout 이라 남의 편집을 지우던 것)
 *   3. `git reset --hard FETCH_HEAD` (tracked=origin byte-identical,
 *      untracked 런타임은 reset 이 *안 건드림* = 생존)
 *
 * 봇이 canon read 중 reset = 짧은 윈도우(deploy 도 동일, 수용). 단 봇
 * 자기 프로세스 안의 race: reset 이 worker spawn 과 안 겹치게. 본 모듈은
 * "1회 sync" 만 제공하고 *언제* 도는지(tick 경계)는 호출부가 결정한다
 * (agent-cadence 가 worker tick *직전* 직렬 호출 → spawn 과 시간 분리).
 *
 * 실패(fetch/reset) = silent 금지(KAR-MEMOSYNC part1 정신) → heartbeat
 * 동형 ops-self-report 상태 전이 alert.
 *
 * 순수부(planMemoSync)는 git exec 주입으로 단위 테스트 가능
 * (실 네트워크, 실 git, 실 GitHub 무관).
 *
 * 환경:
 *  - MEMO_GITHUB_PAT (또는 GITHUB_TOKEN) . memo private fetch 토큰 (미설정 시 비활성)
 *  - MEMO_REPO_PATH                       . 로컬 memo 클론 경로 (미설정 시 비활성)
 *  - KARMOLAB_BOT_MEMOSYNC_REPO_SLUG           . 기본 'Mascari4615/memo'
 *  - KARMOLAB_BOT_MEMOSYNC_BRANCH              . 기본 'main'
 *  - KARMOLAB_BOT_MEMOSYNC_INTERVAL_MIN        . 간격(분, 기본 10, 최소 1)
 */

import { execFile } from 'child_process';
import { DEFAULT_AUTHOR_EMAIL, rebaseOntoFetched, unpushedCommits, withMemoRepo } from './memo-repo';

const DEFAULT_REPO_SLUG = 'Mascari4615/memo';
const DEFAULT_BRANCH = 'main';
const DEFAULT_INTERVAL_MIN = 10;
const MIN_INTERVAL_MIN = 1;
const DEFAULT_TIMEOUT_MS = 30_000;
/**
 * fetch, reset, push, rebase 전용 제한 (memo-push 도 쓴다). memo 는 수 GB 저장소라 노트북이 바쁘거나 밀린 커밋이 많으면 30초를 넘긴다.
 * 중간에 죽은 fetch 는 받은 것을 버리고 다음 tick 에 처음부터 다시 받고, 중간에 죽은 reset 은
 * index.lock 을 남길 수 있다. 기본 간격(10분) 안에 둘 다 끝나는 값.
 */
export const TRANSFER_TIMEOUT_MS = 180_000;

export interface MemoSyncConfig {
  token: string;
  /** 로컬 memo 클론 루트 (git -C 대상). */
  memoRepoPath: string;
  /** `owner/repo`. 기본 'Mascari4615/memo'. */
  repoSlug: string;
  /** 동기 대상 브랜치. 기본 'main'. */
  branch: string;
}

/**
 * git 호출 추상화 (테스트 주입). 모든 메서드는 cwd=memoRepoPath 에서 도는
 * git 서브커맨드 1회를 수행하고, 실패는 throw (호출부가 상태 전이로 환산).
 * 토큰은 fetch URL 안에만 들어가고 어디에도 인쇄하지 않는다.
 */
export interface GitRunner {
  /** `git fetch <authUrl> <branch>`. 실패 throw. */
  fetch(cfg: MemoSyncConfig): Promise<void>;
  /** `git rev-parse HEAD` → 현 로컬 커밋 SHA. */
  headSha(cfg: MemoSyncConfig): Promise<string>;
  /** `git rev-parse FETCH_HEAD` → 직전 fetch 가 가리킨 SHA. */
  fetchHeadSha(cfg: MemoSyncConfig): Promise<string>;
  /** `git reset --hard FETCH_HEAD`. 실패 throw. */
  resetHard(cfg: MemoSyncConfig): Promise<void>;
  /**
   * `git status --porcelain --untracked-files=no` → tracked 파일 중 미커밋 편집 경로 목록.
   * untracked 는 안 센다 (봇 런타임 산출물, reset 이 안 건드리는 것).
   */
  trackedDirty(cfg: MemoSyncConfig): Promise<string[]>;
  /** 원격에 아직 없는 로컬 커밋. `bot` = 봇이 만든 것 */
  unpushed(cfg: MemoSyncConfig): Promise<{ sha: string; bot: boolean }[]>;
  /** 로컬 커밋을 FETCH_HEAD 위로 옮겨 push. 실패 throw. */
  pushLocal(cfg: MemoSyncConfig): Promise<void>;
}

/** `git status --porcelain -z` 한 칸. XY 두 글자 + 공백 + 경로. */
export interface StatusEntry {
  xy: string;
  path: string;
}

/** `-z` 여야 한다. 없으면 git 이 한글 경로를 `"\\352..."` 로 적어 이력도 blob 도 못 찾는다 (2026-12-24 재현) */
export function parsePorcelain(out: string): StatusEntry[] {
  const cells = out.split('\0');
  const entries: StatusEntry[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].length <= 3) continue;
    const xy = cells[i].slice(0, 2);
    entries.push({ xy, path: cells[i].slice(3) });
    // 이름 바꿈과 복사는 옛 이름이 다음 칸에 따로 온다
    if (/[RC]/.test(xy)) i += 1;
  }
  return entries;
}

/**
 * 순수 판정: status 항목 중 **잃을 내용이 있는 편집**만 고른다.
 *
 * 왜 status 그대로 안 쓰나 (2026-09-21 실측, 첫 가드 배포 직후):
 *  - ` D` (디스크에 없음) 는 lane push 의 공유 트리 따라잡기(`reset --mixed`)가 origin 이 새로
 *    추가한 파일을 디스크에 안 써서 생긴 유령이다. reset --hard 가 되살릴 뿐 잃는 것이 없다.
 *  - ` M` 도 대부분 같은 잔재다. 디스크가 **옛 커밋의 그 파일 그대로**인 것. 진짜 편집은
 *    디스크 내용이 그 경로의 최근 어느 커밋과도 다르다.
 * 그래서 M 계열만 보고, 디스크 blob 이 그 경로의 최근 이력 blob 어디에도 없을 때만 센다.
 * 이걸 안 가르면 봇의 10분 되감기(= 유령을 치우던 안전망)가 잔재 앞에서 영영 멈춘다.
 *
 * @param entries    parsePorcelain 결과
 * @param diskBlob   path → 디스크 내용의 blob sha (없으면 undefined)
 * @param historyBlobs path → 그 경로의 최근 이력 blob sha 집합
 */
export function realEdits(
  entries: StatusEntry[],
  diskBlob: (path: string) => string | undefined,
  historyBlobs: (path: string) => Set<string>,
): string[] {
  const out: string[] = [];
  for (const { xy, path } of entries) {
    const worktree = xy[1];
    const index = xy[0];
    // 디스크에 없음 = 잃을 내용 없음. 인덱스에만 있는 변경(스테이지)은 편집으로 센다.
    if (worktree === 'D' && index === ' ') continue;
    if (index !== ' ' && index !== 'D') { out.push(path); continue; }
    const blob = diskBlob(path);
    if (blob === undefined) continue;
    if (historyBlobs(path).has(blob)) continue;
    out.push(path);
  }
  return out;
}

/** 미커밋 편집 때문에 reset 을 보류한 실패. 상태 전이 alert 로 올라간다. */
export class MemoSyncDirtyError extends Error {
  constructor(readonly files: string[]) {
    const head = files.slice(0, 5).join(', ');
    const more = files.length > 5 ? ` 외 ${files.length - 5}` : '';
    super(`미커밋 편집 ${files.length}개 있어 reset 보류 (${head}${more}). 커밋하거나 되돌려야 동기 재개`);
    this.name = 'MemoSyncDirtyError';
  }
}

/** 사람이 만든 커밋이 원격에 없어 reset 을 보류한 실패 */
export class MemoSyncUnpushedError extends Error {
  constructor(shas: string[]) {
    super(`안 올라간 커밋 ${shas.length}개 있어 reset 보류 (${shas.slice(0, 5).map((s) => s.slice(0, 7)).join(', ')}). push 해야 동기 재개`);
    this.name = 'MemoSyncUnpushedError';
  }
}

export interface MemoSyncPlan {
  /** 이미 최신(local == FETCH_HEAD) → reset 생략. */
  skip: boolean;
  /** 동기 전 로컬 SHA (로그용, 7자 trim). */
  localSha: string;
  /** fetch 가 가리킨 원격 SHA (로그용, 7자 trim). */
  remoteSha: string;
}

/**
 * 순수 계획: fetch 후 local/FETCH_HEAD SHA 를 비교해 skip 판정.
 * 부수효과는 GitRunner.fetch(IO) 1회뿐. reset 여부만 *결정*한다.
 * deploy 스텝의 `if ($local -eq $remote) { ...exit 0 }` 와 동일 판정.
 */
export async function planMemoSync(
  cfg: MemoSyncConfig,
  git: GitRunner,
): Promise<MemoSyncPlan> {
  await git.fetch(cfg);
  const local = (await git.headSha(cfg)).trim();
  const remote = (await git.fetchHeadSha(cfg)).trim();
  const short = (s: string): string => (s.length >= 7 ? s.slice(0, 7) : s);
  return {
    skip: local !== '' && local === remote,
    localSha: short(local),
    remoteSha: short(remote),
  };
}

/**
 * 1회 동기: fetch → skip 판정 → 변경 시 reset --hard.
 * 반환 = 사람이 읽는 결과 사유 (성공). 실패는 throw.
 * deploy "Sync prod memo" 스텝의 결정적 시퀀스와 동일.
 */
export async function syncMemoOnce(
  cfg: MemoSyncConfig,
  git: GitRunner,
  logger: Pick<Console, 'log' | 'warn' | 'error'>,
): Promise<string> {
  const plan = await planMemoSync(cfg, git);
  if (plan.skip) {
    logger.log(`[MemoSync] 이미 최신 (${plan.localSha})`);
    return `최신 (${plan.localSha})`;
  }
  // ★ tracked 미커밋 편집이 있으면 reset 안 한다 (2026-09-21 실측). 설계 전제 "봇은 tracked 를
  //   안 만지니 reset --hard 무해" 는 prod 전용 클론 이야기다. 개발 노트북에선 MEMO_REPO_PATH 가
  //   에이전트, 사람과 같이 쓰는 공유 checkout 이라, 10분마다 남의 편집을 소리 없이 지웠다
  //   (memo `systems/lane-workspaces.md` 2026-09-17 절). 지우는 대신 멈추고 alert 로 올린다.
  //   untracked 는 안 본다. 봇 런타임 산출물이고 reset 도 안 건드리는 것들이다.
  const dirty = await git.trackedDirty(cfg);
  if (dirty.length > 0) throw new MemoSyncDirtyError(dirty);
  // ★ 안 올라간 커밋도 같다. reset 하면 파일째 사라진다 (봇이 저장됨 이라고 답한 메모가 지워지는 것을 재현, 2026-12-24).
  //   봇 커밋이면 마저 올리고, 사람 것이면 대신 올리지 않고 멈춘다.
  const unpushed = await git.unpushed(cfg);
  if (unpushed.some((c) => !c.bot)) throw new MemoSyncUnpushedError(unpushed.map((c) => c.sha));
  if (unpushed.length > 0) {
    await git.pushLocal(cfg);
    logger.log(`[MemoSync] 못 올린 봇 커밋 ${unpushed.length}개를 마저 올림`);
    return `못 올린 커밋 ${unpushed.length}개 push`;
  }
  await git.resetHard(cfg);
  logger.log(
    `[MemoSync] reset --hard ${plan.localSha} -> ${plan.remoteSha} (prod==origin, 런타임 untracked 보존)`,
  );
  return `동기 ${plan.localSha} -> ${plan.remoteSha}`;
}

export interface MemoSyncAlert {
  /** true = unhealthy→healthy 복구, false = healthy→unhealthy 장애. */
  healthy: boolean;
  reason: string;
}

interface TickResult {
  healthy: boolean;
}

/**
 * 1 tick: 동기 시도 → 성공/실패를 *상태 전이* 로 환산해 alert.
 * prevHealthy=null(첫 tick) 은 실패일 때만 alert (첫 성공=무음).
 * heartbeat.runHeartbeatTick 동형.
 */
export async function runMemoSyncTick(
  cfg: MemoSyncConfig,
  prevHealthy: boolean | null,
  deps: {
    git: GitRunner;
    alert?: (event: MemoSyncAlert) => void;
    logger: Pick<Console, 'log' | 'warn' | 'error'>;
  },
): Promise<TickResult> {
  const { git, alert, logger } = deps;
  let healthy: boolean;
  let reason: string;
  try {
    reason = await withMemoRepo(cfg.memoRepoPath, () => syncMemoOnce(cfg, git, logger));
    healthy = true;
  } catch (e: unknown) {
    healthy = false;
    reason = `memo 동기 실패: ${e instanceof Error ? e.message : String(e)}`;
  }

  if (!healthy) {
    logger.warn(`[MemoSync] ${reason}`);
  }

  if (prevHealthy !== healthy) {
    if (prevHealthy === null && healthy) {
      // 첫 tick 정상 → alert 없음
    } else if (healthy) {
      alert?.({ healthy: true, reason: `memo 동기 복구. ${reason}` });
    } else {
      alert?.({ healthy: false, reason });
    }
  }
  return { healthy };
}

/**
 * 인증 URL 조립. 토큰은 URL 안에만, 로그/에러 어디에도 인쇄 X.
 * deploy 스텝과 동일: `https://x-access-token:<PAT>@github.com/<slug>.git`.
 */
function authUrl(cfg: MemoSyncConfig): string {
  return `https://x-access-token:${cfg.token}@github.com/${cfg.repoSlug}.git`;
}

/** 에러 메시지에서 토큰이 새지 않도록 마스킹. */
function maskToken(msg: string, token: string): string {
  if (!token) return msg;
  return msg.split(token).join('***');
}

/**
 * execFile 실패를 사람이 읽는 사유로. 시간 초과로 죽은 git 은 stderr 가 비어 `Command failed: ...`
 * 만 남아 인증 실패나 네트워크 거부와 구분되지 않으므로 이름을 붙인다.
 * err.message 에는 이미 stderr 가 들어 있다.
 */
export function describeGitFailure(
  err: Error & { killed?: boolean; code?: unknown },
  args: string[],
  timeoutMs: number,
  token: string,
): string {
  // maxBuffer 초과도 자식을 죽이지만 문자열 code 가 붙는다. 시간 초과는 code 가 숫자나 null.
  if (err.killed && typeof err.code !== 'string') {
    // 앞에 붙는 `-c key=value` 짝은 건너뛰고 실제 서브커맨드 이름을 쓴다.
    let i = 0;
    while (args[i] === '-c') i += 2;
    return `git ${args[i]} 시간 초과 (${Math.round(timeoutMs / 1000)}초)`;
  }
  return maskToken(err.message, token);
}

/**
 * 실 git GitRunner. `child_process.execFile('git', ...)` 기반.
 * cwd=memoRepoPath, GIT_TERMINAL_PROMPT=0 (자격증명 프롬프트로 hang 절대 X,
 * 실패=즉시 throw. deploy 스텝과 동일 안전). agent-cadence 의 execSync
 * git 패턴과 동형이되 비차단 위해 execFile(async).
 */
export function createGitRunner(): GitRunner {
  const runWithInput = (
    cfg: MemoSyncConfig,
    args: string[],
    input: string | undefined,
    timeoutMs: number,
    // status --porcelain 은 첫 글자가 공백일 수 있다(` M`). trim 하면 경로가 한 글자 밀린다 (실측).
    keepRaw = false,
  ): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      const child = execFile(
        'git',
        ['-C', cfg.memoRepoPath, ...args],
        {
          timeout: timeoutMs,
          encoding: 'utf-8',
          windowsHide: true,
          maxBuffer: 64 * 1024 * 1024,
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        },
        (err, stdout) => {
          if (err) {
            reject(new Error(describeGitFailure(err, args, timeoutMs, cfg.token)));
            return;
          }
          resolve(keepRaw ? String(stdout) : String(stdout).trim());
        },
      );
      // 경로 목록은 stdin 으로. argv 에 펼치면 윈도우 명령줄 한도(32K)에 걸린다.
      if (input !== undefined && child.stdin) child.stdin.end(input);
    });
  const run = (cfg: MemoSyncConfig, args: string[], timeoutMs: number): Promise<string> =>
    runWithInput(cfg, args, undefined, timeoutMs);

  return {
    async fetch(cfg) {
      await run(cfg, ['fetch', authUrl(cfg), cfg.branch], TRANSFER_TIMEOUT_MS);
    },
    headSha(cfg) {
      return run(cfg, ['rev-parse', 'HEAD'], 15_000);
    },
    fetchHeadSha(cfg) {
      return run(cfg, ['rev-parse', 'FETCH_HEAD'], 15_000);
    },
    async resetHard(cfg) {
      await run(cfg, ['reset', '--hard', 'FETCH_HEAD'], TRANSFER_TIMEOUT_MS);
    },
    async trackedDirty(cfg) {
      const entries = parsePorcelain(
        await runWithInput(cfg, ['status', '--porcelain', '-z', '--untracked-files=no'], undefined, 15_000, true),
      );
      if (entries.length === 0) return [];
      // 디스크 blob 은 한 번에 (경로마다 git 을 띄우면 수천 개에서 몇십 분).
      const present = entries.filter((e) => e.xy[1] !== 'D').map((e) => e.path);
      const disk = new Map<string, string>();
      if (present.length > 0) {
        const hashes = (await runWithInput(
          cfg, ['hash-object', '--stdin-paths'], present.join('\n') + '\n', DEFAULT_TIMEOUT_MS,
        )).split('\n');
        present.forEach((p, i) => { if (hashes[i]) disk.set(p, hashes[i].trim()); });
      }
      // 경로별 최근 이력 blob. `--raw --no-abbrev` 한 줄 = `:mode mode oldsha newsha status`.
      const history = new Map<string, Set<string>>();
      for (const p of present) {
        const raw = await run(cfg, ['log', '-n', '50', '--format=', '--raw', '--no-abbrev', '--', p], 15_000);
        const blobs = new Set<string>();
        for (const line of raw.split('\n')) {
          const m = /^:\d+ \d+ ([0-9a-f]{40}) ([0-9a-f]{40})/.exec(line);
          if (m) { blobs.add(m[1]); blobs.add(m[2]); }
        }
        history.set(p, blobs);
      }
      return realEdits(entries, (p) => disk.get(p), (p) => history.get(p) ?? new Set());
    },
    async unpushed(cfg) {
      const bot = process.env.KARMOLAB_BOT_PUSH_AUTHOR_EMAIL?.trim() || DEFAULT_AUTHOR_EMAIL;
      const out: { sha: string; bot: boolean }[] = [];
      for (const sha of await unpushedCommits((args) => run(cfg, args, DEFAULT_TIMEOUT_MS))) {
        out.push({ sha, bot: (await run(cfg, ['show', '-s', '--format=%ae', sha], 15_000)) === bot });
      }
      return out;
    },
    async pushLocal(cfg) {
      await rebaseOntoFetched((args) => run(cfg, args, TRANSFER_TIMEOUT_MS));
      await run(cfg, ['push', authUrl(cfg), `HEAD:${cfg.branch}`], TRANSFER_TIMEOUT_MS);
    },
  };
}

export interface MemoSyncDeps {
  /** memo private fetch 토큰. 미설정 시 비활성. */
  token: string | undefined;
  /** 로컬 memo 클론 루트. 미설정 시 비활성. */
  memoRepoPath: string | undefined;
  /** `owner/repo`. 기본 'Mascari4615/memo'. */
  repoSlug?: string;
  /** 동기 대상 브랜치. 기본 'main'. */
  branch?: string;
  /** 동기 간격(분). 기본 10, 최소 1. */
  intervalMin?: number;
  /** git runner (테스트 주입). 기본 createGitRunner(). */
  git?: GitRunner;
  /** 상태 전이 시 호출되는 알림. */
  alert?: (event: MemoSyncAlert) => void;
  /** 로그 sink (테스트 주입). 기본 console. */
  logger?: Pick<Console, 'log' | 'warn' | 'error'>;
}

export interface MemoSyncHandle {
  /** 즉시 1회 tick (테스트, 수동 트리거용). */
  tickNow: () => Promise<void>;
  /**
   * 이벤트 전 freshness 보장. "마지막 sync 후 maxAgeMs 경과면 1회 sync".
   * 기존 tick 비차단(실패=계속, best-effort). agent-cadence 의 worker
   * cadence tick *직전* 호출(pre-tick staleness 가드. 워커가 항상 fresh
   * memo 로 픽). 동시 실행 안 겹치게 in-flight 1개로 직렬화.
   */
  ensureFresh: (maxAgeMs: number) => Promise<void>;
  /** interval 해제. */
  stop: () => void;
}

let activeStop: (() => void) | null = null;

/**
 * memo 자동 동기 시작. token/memoRepoPath 미설정 시 경고 후 no-op
 * (heartbeat/charstate 와 동일 graceful 정책. 동기 미설정으로 봇이
 * 깨지면 안 됨). 즉시 1회 후 interval 등록. 반환 handle 로 ensureFresh, stop.
 */
export function startMemoSync(deps: MemoSyncDeps): MemoSyncHandle | null {
  stopMemoSync();

  const token = deps.token?.trim();
  const memoRepoPath = deps.memoRepoPath?.trim();
  const logger = deps.logger ?? console;
  if (!token) {
    logger.warn('[MemoSync] MEMO_GITHUB_PAT 미설정. memo 자동 동기 비활성');
    return null;
  }
  if (!memoRepoPath) {
    logger.warn('[MemoSync] MEMO_REPO_PATH 미설정. memo 자동 동기 비활성');
    return null;
  }

  const cfg: MemoSyncConfig = {
    token,
    memoRepoPath,
    repoSlug: deps.repoSlug?.trim() || DEFAULT_REPO_SLUG,
    branch: deps.branch?.trim() || DEFAULT_BRANCH,
  };
  const git = deps.git ?? createGitRunner();
  const intervalMin = Math.max(
    MIN_INTERVAL_MIN,
    Number.isFinite(deps.intervalMin) && deps.intervalMin !== undefined
      ? Math.floor(deps.intervalMin)
      : DEFAULT_INTERVAL_MIN,
  );
  const intervalMs = intervalMin * 60 * 1000;

  let prevHealthy: boolean | null = null;
  let lastSyncAt = 0;
  // in-flight 직렬화: interval tick 과 ensureFresh(pre-tick) 가 동시에
  // git reset 을 돌리지 않도록. 같은 promise 를 재사용.
  let inFlight: Promise<void> | null = null;

  const doTick = async (): Promise<void> => {
    const r = await runMemoSyncTick(cfg, prevHealthy, {
      git,
      alert: deps.alert,
      logger,
    });
    prevHealthy = r.healthy;
    lastSyncAt = Date.now();
  };

  const tickNow = async (): Promise<void> => {
    if (inFlight) {
      // 이미 진행 중인 sync 에 합류 (중복 reset 방지).
      await inFlight.catch(() => {});
      return;
    }
    inFlight = doTick().finally(() => {
      inFlight = null;
    });
    await inFlight.catch(() => {});
  };

  const ensureFresh = async (maxAgeMs: number): Promise<void> => {
    // 마지막 성공 sync 가 충분히 최근이면 skip (이벤트 전 노이즈 0).
    if (lastSyncAt !== 0 && Date.now() - lastSyncAt < maxAgeMs) return;
    // best-effort. 실패해도 호출부(worker tick) 비차단.
    await tickNow();
  };

  logger.log(
    `[MemoSync] memo 자동 동기 활성 (간격: ${intervalMin}분, ${cfg.repoSlug}@${cfg.branch}, ${cfg.memoRepoPath})`,
  );
  void tickNow();
  const timer = setInterval(() => void tickNow(), intervalMs);

  const stop = (): void => {
    clearInterval(timer);
    if (activeStop === stop) activeStop = null;
    if (activeHandle && activeHandle.stop === stop) activeHandle = null;
  };
  const handle: MemoSyncHandle = { tickNow, ensureFresh, stop };
  activeStop = stop;
  activeHandle = handle;
  return handle;
}

/**
 * 활성 핸들. agent-cadence 의 pre-tick freshness hook 이 import 사이클
 * 없이 도달하기 위한 모듈 레벨 접근자(heartbeat 의 activeStop 패턴 확장).
 * 미설정/비활성 = null → 호출부 graceful no-op.
 */
let activeHandle: MemoSyncHandle | null = null;

/** 활성 memo-sync 핸들 (없으면 null). pre-tick freshness hook 용. */
export function getActiveMemoSyncHandle(): MemoSyncHandle | null {
  return activeHandle;
}

/** 활성 memo-sync interval 해제 (graceful shutdown). */
export function stopMemoSync(): void {
  if (activeStop) activeStop();
}

/**
 * 수동 트리거. 현재 활성 memo-sync 의 tickNow 호출 (YB-038, 자동화 수동 전제 원칙).
 * 비활성(token/path 미설정 등) 시 `inactive` 반환.
 */
export async function triggerMemoSyncNow(): Promise<{ status: 'ok' | 'inactive' }> {
  if (!activeHandle) return { status: 'inactive' };
  await activeHandle.tickNow();
  return { status: 'ok' };
}
