import { Script } from 'node:vm';

import type { LiveClaude, LiveSession } from '../brain/claude-live';

/** 지은 것 한 벌 */
export interface Draft {
  name: string;
  chant: string;
  after: string;
  code: string;
}

/** 무엇이 틀렸나. where = 어디서 (읽기, 처음, 그리기, 만지기, 빈 화면, 멎음), message 와 stack 은 두뇌가 고칠 때 볼 것 */
export interface Slip {
  where: string;
  message: string;
  stack?: string;
}

export const MAX_CODE = 20_000;
const HEAD = { name: '이름', chant: '영창', after: '뒷말' } as const;

const line = (text: string, max: number) => text.replace(/\s+/g, ' ').trim().replace(/^["'`]+|["'`]+$/g, '').slice(0, max);

/**
 * 흘러나오는 답을 갈라 읽음. 머리 (이름, 영창, 뒷말) 가 서면 바로 알려서, 코드가 다 나오기 전에 영창부터 함.
 *
 * 울타리 (```) 와 앞뒤 군말은 시켜도 가끔 붙어 오므로 여기서 떼어 냄
 */
export class DraftReader {
  private text = '';
  private codeFrom = -1;
  private inked = 0;
  private headSent = false;

  constructor(private readonly on: { head?: (head: Omit<Draft, 'code'>) => void; ink?: (piece: string) => void } = {}) {}

  push(chunk: string): void {
    this.text += chunk;
    if (this.codeFrom < 0) this.findCode();
    if (!this.headSent && this.codeFrom >= 0) {
      this.headSent = true;
      this.on.head?.(this.head());
    }
    if (this.codeFrom >= 0 && this.text.length > this.inked) {
      this.on.ink?.(this.text.slice(Math.max(this.inked, this.codeFrom)));
      this.inked = this.text.length;
    }
  }

  private findCode(): void {
    const cut = /^[ \t]*={3,}[ \t]*\r?\n/m.exec(this.text);
    if (cut !== null) this.codeFrom = cut.index + cut[0].length;
  }

  private head(): Omit<Draft, 'code'> {
    const text = this.codeFrom < 0 ? this.text : this.text.slice(0, this.codeFrom);
    const row = (key: string) => new RegExp(`^[\\s*#>-]*${key}\\**\\s*[:：]\\s*(.+)$`, 'm').exec(text)?.[1] ?? '';
    return { name: line(row(HEAD.name), 40), chant: line(row(HEAD.chant), 80), after: line(row(HEAD.after), 80) };
  }

  /** 다 읽었을 때의 한 벌. 코드가 없으면 code 가 빈 글 */
  finish(): Draft {
    // 가름줄을 빠뜨렸으면 코드처럼 생긴 첫 줄부터
    if (this.codeFrom < 0) this.codeFrom = this.text.search(/^(?:```|const |let |function |spell\()/m);
    const code = this.codeFrom < 0 ? '' : this.text.slice(this.codeFrom);
    return { ...this.head(), code: unfence(code) };
  }
}

function unfence(code: string): string {
  const fenced = /```[a-z]*\r?\n([\s\S]*?)(?:\r?\n```|$)/.exec(code);
  return (fenced?.[1] ?? code).replace(/\r/g, '').trim();
}

/** 돌리지 않고 글로만 봄. 멀쩡하면 null */
export function readSlip(draft: Draft): Slip | null {
  const { code } = draft;
  if (code === '') return { where: '읽기', message: '코드가 없다. 정해 준 꼴대로 === 아래에 자바스크립트를 쓴다' };
  if (code.length > MAX_CODE) return { where: '읽기', message: `너무 길다 (${code.length}자). 80줄 안쪽으로 줄인다` };
  if (!/\bspell\s*\(/.test(code)) return { where: '읽기', message: 'spell({ seconds, draw(t, dt) {} }) 을 부르지 않았다' };
  try {
    // 읽기만 하고 안 돌림. 화면의 액자가 씌우는 껍데기와 같은 껍데기
    new Script(`(function () {\n${code}\n});`, { filename: '마법', lineOffset: -1 });
    return null;
  } catch (e) {
    const stack = e instanceof Error ? String(e.stack ?? '') : '';
    const at = /마법:(\d+)/.exec(stack)?.[1];
    const text = at === undefined ? '' : (code.split('\n')[Number(at) - 1] ?? '').trim().slice(0, 160);
    return { where: '읽기', message: e instanceof Error ? e.message : String(e), stack: at === undefined ? '' : `마법 ${at}줄: ${text}` };
  }
}

export interface Order {
  wish: string;
  /** 고치는 것이면 지금 판과 바꿀 것 */
  base?: Draft;
  how?: string;
  /** 시간과 철, 이미 가진 이름처럼 두뇌가 알면 좋은 것 */
  notes?: string[];
}

export interface PenHooks {
  head?: (head: Omit<Draft, 'code'>) => void;
  ink?: (piece: string) => void;
}

/** 한 마법을 짓는 자리. 고칠 때는 앞에 지은 것을 기억한 채로 이어 씀 */
export interface Writing {
  readonly draft: Promise<Draft>;
  mend(trouble: Slip, hooks?: PenHooks): Promise<Draft>;
  close(): void;
}

export interface Pen {
  readonly model: string;
  warm(): void;
  write(order: Order, hooks?: PenHooks): Writing;
}

/** 이 한 줄이 없으면 열에 일곱은 6~9초를 말없이 궁리한 뒤에야 첫 글자가 나옴 (실측 2026-12-24, CLI 의 생각 끄기는 안 먹음).
    영창이 늦는 것보다 조금 덜 다듬은 마법이 나음. 고칠 때는 안 붙임 */
const NOW = '\n\n(미리 궁리하지 않는다. 지금 바로 "이름:" 부터 쓴다)';

const asText = (draft: Draft) => `이름: ${draft.name}\n영창: ${draft.chant}\n뒷말: ${draft.after}\n===\n${draft.code}`;

export function orderText(order: Order): string {
  const notes = (order.notes ?? []).filter((n) => n !== '').map((n) => `- ${n}`).join('\n');
  const tail = notes === '' ? '' : `\n\n참고 (꼭 넣을 것 아님)\n${notes}`;
  if (order.base === undefined) return `소원: ${order.wish}${tail}${NOW}`;
  return `전에 지은 마법이다.\n\n${asText(order.base)}\n\n이 사람이 바꿔 달라고 한다: ${order.how ?? order.wish}\n나머지는 그대로 두고, 바꾼 것 전체를 같은 꼴로 다시 쓴다.${tail}${NOW}`;
}

export function mendText(trouble: Slip): string {
  const stack = trouble.stack === undefined || trouble.stack === '' ? '' : `\n${trouble.stack}`;
  return `연습으로 돌려 보니 안 된다 (${trouble.where}).\n${trouble.message}${stack}\n\n까닭을 고쳐서 전체를 같은 꼴로 다시 쓴다. 이름과 영창과 뒷말은 그대로. 설명은 쓰지 않는다.`;
}

export interface ClaudePenOptions {
  live: LiveClaude;
  model: () => string;
  /** 인격 글. 바뀌면 다음 마법부터 */
  persona: () => string;
  /** spell-guide.md 의 글 */
  guide: () => string;
  timeoutMs?: number;
}

export function claudePen(options: ClaudePenOptions): Pen {
  const system = () => `${options.persona().trim()}\n\n---\n\n${options.guide().trim()}`;
  const timeoutMs = options.timeoutMs ?? 90_000;
  const ask = async (session: LiveSession, text: string, hooks: PenHooks) => {
    const reader = new DraftReader(hooks);
    // CLI 가 조각을 안 흘리고 통째로 준 때도 같은 길로
    let streamed = false;
    const whole = await session.send(text, {
      timeoutMs,
      onDelta: (chunk) => {
        streamed = true;
        reader.push(chunk);
      },
    });
    if (!streamed) reader.push(whole);
    return reader.finish();
  };
  return {
    get model() { return options.model(); },
    warm: () => options.live.warm(system()),
    write(order, hooks = {}) {
      const session = options.live.open(system());
      return {
        draft: ask(session, orderText(order), hooks),
        mend: (trouble, more = {}) => ask(session, mendText(trouble), more),
        close: () => session.close(),
      };
    },
  };
}
