/**
 * 계정 신원의 읽기 전용 사본. 정본은 계정 서버, 채우는 것은 `karmolab-account-sync` 하나
 * 읽은 위치 (cursor, epoch) 는 사본과 같은 파일
 */
import fs from 'fs';
import path from 'path';
import type { AuthAccount, AuthSnapshot } from './karmolab-auth-client';
import { readStateFile, writeStateFile } from './karmolab-state-file';

const FILE = 'karmolab-accounts-mirror-state.json';

interface MirrorState {
  version: 1;
  epoch: string | null;
  cursor: number;
  accounts: Record<string, AuthAccount>;
  /** 옛 이름 -> 계정 id (합쳐진 계정의 이름) */
  aliases: Record<string, string>;
}

const empty = (): MirrorState => ({ version: 1, epoch: null, cursor: 0, accounts: {}, aliases: {} });

export class AccountMirror {
  private state: MirrorState;
  private readonly file: string;
  private handles = new Map<string, string>();
  /** 사본 파일이 있는데 못 읽음. 어디까지 받았는지 몰라 끊긴 로그인을 알 수 없음 */
  private unreadable = false;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, FILE);
    this.state = empty();
    try {
      if (fs.existsSync(this.file)) {
        const loaded = readStateFile<MirrorState>(this.file);
        if (loaded?.version !== 1 || !loaded.accounts || !loaded.aliases) throw new Error('사본 모양이 아님');
        this.state = loaded;
      }
    } catch (error) {
      // 사본이라 버려도 무방. 계정 서버에서 처음부터 다시 읽고 봇 로그인은 끊음
      console.error('[karmolab-mirror] 사본을 못 읽어 처음부터 받는다:', error);
      this.unreadable = true;
    }
    this.reindex();
  }

  private reindex(): void {
    this.handles = new Map(Object.entries(this.state.aliases));
    for (const account of Object.values(this.state.accounts)) this.handles.set(account.handle, account.id);
  }

  /** 저장 실패는 던짐. 못 적은 것을 읽었다고 치지 않게 */
  private commit(): void {
    this.reindex();
    writeStateFile(this.file, this.state);
  }

  get lost(): boolean {
    return this.unreadable;
  }

  get epoch(): string | null {
    return this.state.epoch;
  }

  get cursor(): number {
    return this.state.cursor;
  }

  byId(id: string): AuthAccount | null {
    return this.state.accounts[id] ?? null;
  }

  idByHandle(handle: string): string | null {
    return this.handles.get(String(handle ?? '').toLowerCase()) ?? null;
  }

  byDiscordId(discordId: string): AuthAccount | null {
    return this.all().find((account) => account.discordId === discordId) ?? null;
  }

  all(): AuthAccount[] {
    return Object.values(this.state.accounts);
  }

  upsert(account: AuthAccount): void {
    this.state.accounts[account.id] = account;
    this.commit();
  }

  remove(accountId: string): void {
    delete this.state.accounts[accountId];
    for (const [handle, id] of Object.entries(this.state.aliases)) {
      if (id === accountId) delete this.state.aliases[handle];
    }
    this.commit();
  }

  /** 지운 쪽의 이름과 옛 이름은 받는 쪽을 가리킴 */
  merge(keepId: string, mergedId: string, mergedHandle: string): void {
    delete this.state.accounts[mergedId];
    for (const [handle, id] of Object.entries(this.state.aliases)) {
      if (id === mergedId) this.state.aliases[handle] = keepId;
    }
    this.state.aliases[mergedHandle] = keepId;
    this.commit();
  }

  replaceAll(snapshot: AuthSnapshot): void {
    this.state = {
      version: 1,
      epoch: snapshot.epoch,
      cursor: snapshot.cursor,
      accounts: Object.fromEntries(snapshot.accounts.map((account) => [account.id, account])),
      aliases: Object.fromEntries(snapshot.aliases.map((alias) => [alias.handle, alias.accountId])),
    };
    this.commit();
    this.unreadable = false;
  }

  advance(cursor: number): void {
    if (cursor === this.state.cursor) return;
    this.state.cursor = cursor;
    this.commit();
  }
}
