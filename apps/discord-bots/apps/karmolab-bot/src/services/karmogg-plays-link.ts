/**
 * KarmoGG 디스코드 게임 기록의 연결. 기록 규칙은 `karmogg-plays.ts`
 *
 * - 게임 상태 (GuildPresences) 는 개발자 포털에서 켜야 하는 권한. 꺼진 채 요청하면 로그인 자체가 거절되므로
 *   본 봇과 다른 연결. 권한이 켜진 것을 확인한 뒤에만 열기. 재시작 없이 5분마다 재확인
 * - 서버 사람들의 상태가 연결로 들어오지만 켠 사람 것만 남김. 둘째 연결은 사람과 상태를 캐시하지 않음
 * - KarmoGG 데이터 폴더가 없는 기계 (개발 PC) 에서는 안 돎
 */
import fs from 'fs';
import path from 'path';
import { ApplicationFlagsBitField, Client, Events, GatewayIntentBits, Options, RESTJSONErrorCodes, Status, type ClientOptions } from 'discord.js';
import { gamesIn, loadBook, PLAYS_FILE, PlayRecorder, readSettings, saveBook, SETTINGS_FILE, type Playing } from './karmogg-plays';
import { getKarmolabAccountStore } from './karmolab-accounts';

const TICK_MS = 60_000;
const PERMIT_EVERY_MS = 5 * 60_000;
/** 서버에 있는지 다시 확인하고 지금 상태를 새로 받는 간격 */
const MEMBER_EVERY_MS = 60 * 60_000;
/** 서버에 없던 사람은 더 자주 (방금 들어왔을 수 있음) */
const ABSENT_EVERY_MS = 5 * 60_000;
/** 끌 때 디스코드의 닫힘 응답을 기다리는 상한 */
const CLOSE_MS = 2_000;
const DEFAULT_DIR = 'C:/ProgramData/karmo-maple/data/discord';

interface Packet { t?: string | null; d?: unknown }
interface RawPresence { user?: { id?: string }; activities?: unknown }

/** 게이트웨이에서 온 상태를 켠 사람 것만 들고 있음 */
export class PresenceBoard {
  private readonly now = new Map<string, Playing[]>();
  private wanted = new Set<string>();

  want(discordIds: Iterable<string>): void {
    this.wanted = new Set(discordIds);
    for (const id of this.now.keys()) if (!this.wanted.has(id)) this.now.delete(id);
  }

  take({ t, d }: Packet): void {
    // 새 연결은 처음부터. 끊긴 동안 게임을 끈 사람은 다시 안 알려 줌
    if (t === 'READY') this.now.clear();
    else if (t === 'PRESENCE_UPDATE') this.put(d as RawPresence);
    else if (t === 'GUILD_CREATE' || t === 'GUILD_MEMBERS_CHUNK') for (const p of (d as { presences?: RawPresence[] }).presences ?? []) this.put(p);
  }

  private put(p: RawPresence): void {
    const id = p?.user?.id;
    if (id && this.wanted.has(id)) this.now.set(id, gamesIn(p.activities));
  }

  clear(): void {
    this.now.clear();
  }

  drop(discordId: string): void {
    this.now.delete(discordId);
  }

  of(discordId: string): Playing[] {
    return this.now.get(discordId) ?? [];
  }
}

export const SIDE_OPTIONS: ClientOptions = {
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildPresences],
  makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, PresenceManager: 0, GuildMemberManager: 0, UserManager: 0 }),
};

/** 지금 받는 중인가. client.isReady() 는 끊긴 뒤에도 true 라 샤드로 봄 */
export function receiving(side: Client | null): side is Client<true> {
  return Boolean(side?.isReady() && side.ws.shards.size > 0 && side.ws.shards.every((s) => s.status === Status.Ready));
}

/** 개발자 포털에서 게임 상태 권한이 켜져 있나 */
async function permitted(main: Client): Promise<boolean> {
  const app = await main.application?.fetch();
  return Boolean(app?.flags.any([ApplicationFlagsBitField.Flags.GatewayPresence, ApplicationFlagsBitField.Flags.GatewayPresenceLimited]));
}

export class PlaysLink {
  private readonly board = new PresenceBoard();
  /** null = 기록 파일을 아직 못 읽음. 빈 것으로 덮지 않음 */
  private recorder: PlayRecorder | null = null;
  private readonly checked = new Map<string, number>();
  private side: Client | null = null;
  private opening = false;
  private permitAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private unsaved = 0;

  constructor(
    private readonly main: Client,
    private readonly dir: string,
  ) {}

  start(): void {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
    void this.tick();
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.close();
  }

  private async close(): Promise<void> {
    const side = this.side;
    this.side = null;
    this.board.clear();
    if (side) await Promise.race([side.destroy().catch(() => undefined), new Promise((done) => setTimeout(done, CLOSE_MS).unref())]);
  }

  /** 켠 사람이 있고 권한이 있을 때만 둘째 연결. 접속은 오래 걸릴 수 있어 매분 하는 일과 따로 돎 */
  private connect(anyone: boolean): void {
    if (!anyone) void this.close();
    else if (!this.side && !this.opening && Date.now() - this.permitAt >= PERMIT_EVERY_MS) {
      this.permitAt = Date.now();
      this.opening = true;
      this.open()
        .catch((error) => console.warn('[karmogg-plays] 권한 확인 실패:', error instanceof Error ? error.message : error))
        .finally(() => { this.opening = false; });
    }
  }

  private async open(): Promise<void> {
    if (!this.main.token || !(await permitted(this.main)) || !this.timer) return;
    const side = new Client(SIDE_OPTIONS);
    side.on(Events.Error, (e) => console.warn('[karmogg-plays] 연결 오류:', e.message));
    // raw 는 discord.js 형 정의에 없는 사건
    (side as unknown as NodeJS.EventEmitter).on(Events.Raw, (packet: Packet) => this.board.take(packet));
    // 다시 안 이어지는 끊김 (권한을 끔, 토큰이 바뀜). 치우면 다음 확인 때 새로 엶
    side.on(Events.ShardDisconnect, () => { if (this.side === side) void this.close(); });
    this.side = side;
    // 접속이 안 끝나도 여기부터는 side 가 막음
    this.opening = false;
    try {
      await side.login(this.main.token);
      this.checked.clear();
      console.log('[karmogg-plays] 게임 상태 받기 시작');
    } catch (error) {
      console.warn('[karmogg-plays] 연결 실패:', error instanceof Error ? error.message : error);
      if (this.side === side) await this.close();
    }
  }

  /** 봇과 같은 서버에 있나. null = 확인 못 함. 둘째 연결이 있으면 지금 상태도 같이 받음 (raw 로 도착) */
  private async inServer(discordId: string): Promise<boolean | null> {
    const side = receiving(this.side) ? this.side : null;
    let sure = true;
    for (const guild of (side ?? this.main).guilds.cache.values()) {
      try {
        if (!side) await guild.members.fetch(discordId);
        else if (!(await guild.members.fetch({ user: [discordId], withPresences: true, time: 10_000 })).has(discordId)) continue;
        return true;
      } catch (error) {
        if ((error as { code?: unknown }).code !== RESTJSONErrorCodes.UnknownMember) sure = false;
      }
    }
    return sure ? false : null;
  }

  private async look(recorder: PlayRecorder): Promise<void> {
    const { book } = recorder;
    const { mirror } = getKarmolabAccountStore();
    const ids = Object.keys(book.accounts).map((id): [string, string] => [id, mirror.byId(id)?.discordId ?? '']);
    this.board.want(ids.map(([, discordId]) => discordId).filter(Boolean));
    this.connect(ids.length > 0);
    book.on = receiving(this.side);
    await Promise.all(ids.map(async ([id, discordId]) => {
      const account = book.accounts[id]!;
      const due = Date.now() - (this.checked.get(discordId) ?? 0) >= (account.member ? MEMBER_EVERY_MS : ABSENT_EVERY_MS);
      if (discordId && due) {
        this.checked.set(discordId, Date.now());
        const found = await this.inServer(discordId);
        if (found === null) this.checked.set(discordId, Date.now() - MEMBER_EVERY_MS + ABSENT_EVERY_MS);
        else account.member = found;
        if (found === false) this.board.drop(discordId);
      }
      recorder.see(id, receiving(this.side) ? this.board.of(discordId) : null, Date.now());
    }));
  }

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const file = path.join(this.dir, PLAYS_FILE);
    try {
      if (!this.recorder) {
        const book = loadBook(file);
        if (!book) return;
        this.recorder = new PlayRecorder(book);
      }
      const { recorder } = this;
      const settings = readSettings(path.join(this.dir, SETTINGS_FILE));
      if (settings) {
        // 끈 사람의 기록은 디스코드 응답을 안 기다리고 지움
        if (recorder.sync(settings)) saveBook(file, recorder.book);
        await this.look(recorder).catch((error) => {
          recorder.book.on = false;
          console.warn('[karmogg-plays] 이번 분 건너뜀:', error instanceof Error ? error.message : error);
        });
      } else recorder.book.on = false;
      recorder.book.at = Date.now();
      this.unsaved = saveBook(file, recorder.book) ? 0 : this.unsaved + 1;
      if (this.unsaved === 5) console.error('[karmogg-plays] 기록 저장이 5번 이어서 실패');
    } finally {
      this.busy = false;
    }
  }
}

let link: PlaysLink | null = null;

export function startKarmoggPlays(main: Client): void {
  const dir = process.env.KARMOGG_DISCORD_DIR?.trim() || DEFAULT_DIR;
  if (link || !fs.existsSync(path.dirname(dir))) return;
  link = new PlaysLink(main, dir);
  link.start();
}

/** 다음 분을 안 기다리고 지금 한 번 (audit:cron 의 수동 실행 진입) */
export async function runKarmoggPlaysTick(): Promise<void> {
  await link?.tick();
}

export async function stopKarmoggPlays(): Promise<void> {
  await link?.stop();
  link = null;
}
