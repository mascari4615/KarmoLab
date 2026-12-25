import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

/**
 * 미리 깨워 두는 claude CLI.
 *
 * 한 마디마다 프로그램을 새로 띄우면 준비에만 몇 초가 든다. 실측 (2026-12-24, haiku, 리눅스) 첫 낱말까지
 * 옛 길 3.4~3.9초, 새로 띄워도 군살을 빼면 1.0초, 미리 깨워 둔 것에 말을 걸면 0.5초.
 *
 * 군살 = 코딩 도구, MCP, 설정, 스킬. 말만 하는 자리라 하나도 안 쓰는데 매번 2만 6천 토큰씩 딸려 갔다.
 * 시스템 글은 말할 때 정해지므로 깨운 뒤에 `initialize` 로 넣는다. 이걸 모르는 옛 CLI 면 LiveUnsupported 를 던지고,
 * 부르는 쪽이 한 번씩 새로 띄우는 옛 길로 물러선다.
 */

/** 말과 함께 보내는 조각. 그림은 파일 이름이 아니라 내용째로 (도구로 다시 읽는 한 바퀴를 아낌) */
export type LivePart =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } };

export interface LiveOptions {
  command: string;
  /** 빈 폴더. 주워 읽을 지침 파일이 없는 자리 */
  cwd: string;
  /** 띄울 때마다 물음. 자격을 옮긴 설정 폴더가 바뀔 수 있음 */
  env?: () => NodeJS.ProcessEnv;
  model: () => string;
  /** 생각의 깊이 (low, medium, high). 없으면 CLI 기본 */
  effort?: () => string | undefined;
  /** 깨워 둔 것을 이만큼 안 쓰면 재움 */
  idleMs?: number;
  /** 못 띄웠을 때 다시 해 보기까지 */
  retryMs?: number;
  log?: (message: string) => void;
}

export interface LiveTurn {
  onDelta?: (chunk: string) => void;
  timeoutMs?: number;
}

export interface LiveSession {
  /** 미리 깨워 둔 것이었나 */
  readonly wasWarm: boolean;
  /** 말을 보내고 답 전체를 받음. 이어서 또 부르면 앞에 한 말을 기억한 채로 답함 */
  send(content: string | LivePart[], turn?: LiveTurn): Promise<string>;
  /** 다 썼음. 하던 말이 있으면 끊김 */
  close(): void;
}

/** 이 길로는 말을 못 걺. lasting 이면 이 자리의 CLI 가 이 방식을 모르는 판이고, 아니면 지금만 안 되는 것 */
export class LiveUnsupported extends Error {
  constructor(message: string, readonly lasting = false) {
    super(message);
  }
}

const SLIM = [
  '--print', '--no-session-persistence',
  '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
  '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands',
];

/** 이보다 긴 시스템 글은 띄울 때 안 넣고 깨운 뒤에 넣음. 윈도우 명령줄은 다 합쳐 3만 2천 자까지 */
const MAX_ARG = 12_000;
/** 지금만 안 되는 것이면 이만큼 뒤에 다시 해 봄. CLI 가 스스로 새 판으로 바뀌는 사이가 이럼 */
const RETRY_MS = 60_000;

interface Waiting {
  text: string;
  onDelta?: (chunk: string) => void;
  resolve: (text: string) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

class Live implements LiveSession {
  wasWarm = false;
  private readonly child: ChildProcessWithoutNullStreams | null = null;
  private pending = '';
  private stderr = '';
  private heard = false;
  private gone: Error | null = null;
  private waiting: Waiting | null = null;
  /** 답은 다 왔지만 CLI 가 뒷정리 중. 이때 온 result 는 다음 말의 것이 아님 */
  private leftover = 0;

  constructor(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv | undefined, private model: string, readonly effort: string | undefined) {
    const notStarted = (e: Error) => this.end(new LiveUnsupported(`두뇌를 실행하지 못했다 (${command}): ${e.message}`));
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: env ?? process.env });
    } catch (e) {
      // 파일이 잠겨 있거나 막혔을 때는 신호가 아니라 그 자리에서 던짐. 안 받으면 귀띔 하나에 프로그램이 통째로 죽음
      notStarted(e as Error);
      return;
    }
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => this.read(chunk));
    child.stderr.on('data', (chunk: string) => { this.stderr = (this.stderr + chunk).slice(-2000); });
    // 이미 죽은 것에 쓰면 EPIPE. 까닭은 close 가 알려 줌
    child.stdin.on('error', () => {});
    child.on('error', notStarted);
    child.on('close', (code) => {
      const why = `두뇌 종료 코드 ${code}: ${this.stderr.trim().slice(0, 400)}`;
      // 한 마디도 못 하고 스스로 끝남. 인자를 모르는 판이면 다시 해 봐야 헛일
      this.end(this.heard || code === null ? new Error(why) : new LiveUnsupported(why, /unknown option|unknown argument|invalid/i.test(this.stderr)));
    });
  }

  get alive(): boolean {
    return this.gone === null;
  }

  /** 깨운 뒤에 정해진 시스템 글을 넣음 */
  setSystem(systemPrompt: string): void {
    this.write({ type: 'control_request', request_id: 'system', request: { subtype: 'initialize', systemPrompt } });
  }

  /** 깨워 둔 채로 머리를 바꿔 끼움. 큰 머리를 쓰는 말마다 새로 띄우지 않게 */
  useModel(model: string): void {
    if (model === this.model) return;
    this.model = model;
    this.write({ type: 'control_request', request_id: 'model', request: { subtype: 'set_model', model } });
  }

  send(content: string | LivePart[], turn: LiveTurn = {}): Promise<string> {
    const timeoutMs = turn.timeoutMs ?? 120_000;
    return new Promise<string>((resolve, reject) => {
      if (this.gone !== null) {
        reject(this.gone);
        return;
      }
      const timer = setTimeout(() => {
        this.end(new Error(`두뇌가 ${timeoutMs}ms 안에 답하지 않았다`));
        this.close();
      }, timeoutMs);
      this.waiting = { text: '', onDelta: turn.onDelta, resolve, reject, timer };
      this.write({ type: 'user', message: { role: 'user', content } });
    });
  }

  close(): void {
    try {
      this.child?.kill();
    } catch { /* 이미 죽었으면 그만 */ }
  }

  private write(message: unknown): void {
    this.child?.stdin.write(`${JSON.stringify(message)}\n`);
  }

  private end(why: Error): void {
    this.gone ??= why;
    const waiting = this.waiting;
    if (waiting === null) return;
    this.waiting = null;
    clearTimeout(waiting.timer);
    waiting.reject(why);
  }

  private answered(text: string): void {
    const waiting = this.waiting;
    if (waiting === null) return;
    this.waiting = null;
    clearTimeout(waiting.timer);
    waiting.resolve(text);
  }

  /** 한 줄에 하나씩 JSON. 줄이 끊겨 올 수 있어 모았다 자름 */
  private read(chunk: string): void {
    this.pending += chunk;
    for (let cut = this.pending.indexOf('\n'); cut >= 0; cut = this.pending.indexOf('\n')) {
      const line = this.pending.slice(0, cut).trim();
      this.pending = this.pending.slice(cut + 1);
      if (line === '') continue;
      this.heard = true;
      try {
        this.hear(JSON.parse(line));
      } catch { /* 못 읽는 줄은 넘김 */ }
    }
  }

  private hear(event: any): void {
    if (event?.type === 'control_response') {
      const { subtype, error } = event.response ?? {};
      if (subtype === 'error') this.end(new LiveUnsupported(`깨운 뒤에 준 것을 안 받는다: ${String(error).slice(0, 200)}`, true));
      return;
    }
    if (event?.type === 'stream_event') {
      const delta = event.event?.delta;
      if (event.event?.type === 'content_block_delta' && typeof delta?.text === 'string' && this.waiting !== null) {
        this.waiting.text += delta.text;
        this.waiting.onDelta?.(delta.text);
      }
      // 마지막 글자가 온 때. result 는 뒷정리까지 마친 2초쯤 뒤에 와서 안 기다림
      if (event.event?.type === 'message_delta' && delta?.stop_reason === 'end_turn' && this.waiting !== null) {
        this.leftover += 1;
        this.answered(this.waiting.text.trim());
      }
      return;
    }
    if (event?.type !== 'result') return;
    if (this.leftover > 0) {
      this.leftover -= 1;
      return;
    }
    // 여기까지 왔으면 글자 흐름 없이 끝난 것. 로그인이 풀렸거나 한도에 걸렸을 때의 말도 이리로 옴
    const text = String(event.result ?? '').trim();
    if (event.is_error === true) this.end(new Error(`두뇌가 거절했다: ${text.slice(0, 400)}`));
    else this.answered(this.waiting?.text.trim() || text);
  }
}

export class LiveClaude {
  private spare: Live | null = null;
  private restAt: NodeJS.Timeout | null = null;
  private lastSystem: string | undefined;
  private unsupported: { why: LiveUnsupported; until: number } | null = null;

  constructor(private readonly options: LiveOptions) {}

  /** 이 자리에서 쓸 수 있나. 모르는 판이면 껐다 켤 때까지, 지금만 안 된 것이면 잠깐 안 됨 */
  get usable(): boolean {
    if (this.unsupported !== null && Date.now() >= this.unsupported.until) this.unsupported = null;
    return this.unsupported === null;
  }

  /** 곧 말을 건다. 하나를 미리 깨워 두고, 안 쓰면 재움. 시스템 글을 이미 알면 같이 */
  warm(system?: string): void {
    if (!this.usable) return;
    if (system !== undefined) this.lastSystem = system;
    if (this.spare === null || !this.spare.alive || this.spare.effort !== this.options.effort?.()) {
      this.spare?.close();
      this.spare = this.launch(this.lastSystem);
    }
    if (this.restAt !== null) clearTimeout(this.restAt);
    this.restAt = setTimeout(() => this.rest(), this.options.idleMs ?? 90_000);
    this.restAt.unref();
  }

  /** 깨워 둔 것을 재움 */
  rest(): void {
    this.spare?.close();
    this.spare = null;
  }

  /**
   * 말할 자리를 엶. 깨워 둔 것이 있으면 그것을 씀.
   *
   * fresh = 뒤에서 하는 일. 사람 말을 위해 깨워 둔 것을 가로채지 않음
   */
  open(system: string | undefined, o: { fresh?: boolean } = {}): LiveSession {
    if (!this.usable && this.unsupported !== null) throw this.unsupported.why;
    const spare = o.fresh === true ? null : this.spare;
    if (spare !== null && spare.alive && spare.effort === this.options.effort?.()) {
      this.spare = null;
      spare.wasWarm = true;
      spare.useModel(this.options.model());
      if (system !== undefined) spare.setSystem(system);
      if (system !== undefined) this.lastSystem = system;
      return this.watched(spare);
    }
    if (o.fresh !== true && system !== undefined) this.lastSystem = system;
    return this.watched(this.launch(system));
  }

  /** 못 쓰는 판이라는 것을 한 번 겪으면 적어 둠. 매번 헛걸음하지 않게 */
  private watched(live: Live): LiveSession {
    const send = live.send.bind(live);
    live.send = (content, turn) => send(content, turn).catch((e: unknown) => {
      if (e instanceof LiveUnsupported) {
        this.unsupported = { why: e, until: e.lasting ? Infinity : Date.now() + (this.options.retryMs ?? RETRY_MS) };
        this.rest();
        this.options.log?.(`미리 깨워 두는 길을 못 쓴다. 옛 길로 간다: ${e.message}`);
      }
      throw e;
    });
    return live;
  }

  private launch(system: string | undefined): Live {
    const effort = this.options.effort?.();
    const model = this.options.model();
    const args = [...SLIM, '--model', model];
    if (effort !== undefined) args.push('--effort', effort);
    // 시스템 글을 나중에 못 받는 판이어도 누구인지는 지키게, 아는 만큼은 띄울 때 넣음
    const long = system !== undefined && system.length > MAX_ARG;
    if (system !== undefined && !long) args.push('--system-prompt', system);
    const live = new Live(this.options.command, args, this.options.cwd, this.options.env?.(), model, effort);
    if (long) live.setSystem(system);
    return live;
  }
}
