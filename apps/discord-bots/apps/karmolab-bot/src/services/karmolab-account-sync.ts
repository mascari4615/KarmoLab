/**
 * 계정 서버의 변경을 봇에 반영한다: 신원 사본, 사회 데이터, 흔적, 봇 로그인.
 *
 * 처음은 사본 (snapshot), 그 뒤는 변경 목록. cursor 이동은 반영이 **다 적힌 뒤**
 * 같은 변경을 두 번 받아도 같은 결과
 */
import { authClientFromEnv, type AuthChange, type AuthClient } from './karmolab-auth-client';
import { getKarmolabAccountStore, type KarmolabAccountStore } from './karmolab-accounts';
import { getKarmolabTraceStore, type KarmolabTraceStore } from './karmolab-traces';

const POLL_MS = 3000;

export class AccountSync {
  private queue: Promise<void> = Promise.resolve();
  private failing = false;

  constructor(
    readonly client: AuthClient,
    private readonly store: KarmolabAccountStore,
    private readonly traces: KarmolabTraceStore,
  ) {}

  /** 지금까지의 변경을 반영. 겹쳐 불러도 한 줄로 돈다. 실패하면 던짐 */
  catchUp(): Promise<void> {
    const run = this.queue.then(() => this.read());
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async read(): Promise<void> {
    const { mirror } = this.store;
    if (!mirror.epoch) return this.resync(mirror.lost);
    for (;;) {
      const page = await this.client.changes(mirror.cursor, mirror.epoch);
      if (page === 'reset') return this.resync(true);
      for (const change of page.changes) this.apply(change);
      this.traces.flush();
      mirror.advance(page.cursor);
      if (!page.more) return;
    }
  }

  private apply(change: AuthChange): void {
    const { store } = this;
    if (change.type === 'account.updated') {
      // null = 그사이 삭제 또는 병합. 뒤의 변경이 처리
      if (change.account) store.mirror.upsert(change.account);
    } else if (change.type === 'account.deleted') {
      this.forget(change.accountId, change.handles);
    } else if (change.type === 'account.merged') {
      this.absorb(change.keepId, change.mergedId, change.keepHandle, change.mergedHandle);
    } else if (change.type === 'session.revoked') {
      store.sessions.revoke(change.sessionIds);
    }
  }

  private forget(accountId: string, handles: string[]): void {
    this.store.forgetAccount(accountId, handles);
    this.traces.forgetAuthor(accountId);
    this.traces.flush();
    this.store.mirror.remove(accountId);
  }

  private absorb(keepId: string, mergedId: string, keepHandle: string, mergedHandle: string): void {
    this.store.absorbAccount(keepId, mergedId, keepHandle, mergedHandle);
    this.traces.reassignAuthor(mergedId, keepId, keepHandle);
    this.traces.flush();
    this.store.mirror.merge(keepId, mergedId, mergedHandle);
  }

  /**
   * 사본부터 다시. 사본에 없는 계정 정리는 **삭제나 병합이 확인된 것만**
   * (되살린 장부에는 최근 계정이 그냥 없을 수 있다).
   * @param lost 그사이 끊긴 것을 알 수 없음. 봇 로그인 전부 폐기, 화면이 재연결
   */
  private async resync(lost: boolean): Promise<void> {
    const snapshot = await this.client.snapshot();
    const present = new Set(snapshot.accounts.map((account) => account.id));
    const tombstones = new Set(snapshot.tombstones);
    const aliases = new Map(snapshot.aliases.map((alias) => [alias.handle, alias.accountId]));
    for (const old of this.store.mirror.all()) {
      if (present.has(old.id)) continue;
      const keepId = aliases.get(old.handle);
      const keep = keepId ? snapshot.accounts.find((account) => account.id === keepId) : null;
      if (tombstones.has(old.handle)) this.forget(old.id, [old.handle]);
      else if (keep) this.absorb(keep.id, old.id, keep.handle, old.handle);
    }
    if (lost) this.store.sessions.destroyAll();
    this.store.mirror.replaceAll(snapshot);
  }

  /** 보안 기록에 남김. 못 남겨도 바꾼 것은 그대로 */
  noteVisibility(accountId: string, detail: string, device: string): void {
    void this.client.noteVisibility(accountId, detail, device).catch((error) => {
      console.warn('[karmolab-sync] 보안 기록을 못 남겼다:', error instanceof Error ? error.message : error);
    });
  }

  start(intervalMs = POLL_MS): NodeJS.Timeout {
    const tick = () =>
      void this.catchUp().then(
        () => {
          if (this.failing) console.log('[karmolab-sync] 계정 서버에 다시 닿음');
          this.failing = false;
        },
        (error) => {
          // 3초마다 같은 줄 반복 방지
          if (!this.failing) console.error('[karmolab-sync] 계정 변경을 못 읽음:', error instanceof Error ? error.message : error);
          this.failing = true;
        },
      );
    tick();
    return setInterval(tick, intervalMs).unref();
  }
}

let singleton: AccountSync | null | undefined;

/** `AUTH_KEY_KL` 이 없으면 null */
export function getKarmolabAccountSync(): AccountSync | null {
  if (singleton === undefined) {
    const client = authClientFromEnv();
    singleton = client ? new AccountSync(client, getKarmolabAccountStore(), getKarmolabTraceStore()) : null;
  }
  return singleton;
}

/** 다음 주기를 안 기다리고 지금 한 번 반영 (audit:cron 의 수동 실행 진입) */
export async function runKarmolabAccountSyncTick(): Promise<void> {
  await getKarmolabAccountSync()?.catchUp();
}

export function startKarmolabAccountSync(): void {
  const sync = getKarmolabAccountSync();
  if (!sync) console.warn('[karmolab-sync] AUTH_KEY_KL 없음. 로그인과 계정 갱신이 꺼짐');
  else sync.start();
}
