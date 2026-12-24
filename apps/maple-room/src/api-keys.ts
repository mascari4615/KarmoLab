/**
 * 게임 API 키 (NEXON_API_KEY, RIOT_API_KEY = 롤토체스, RIOT_LOL_API_KEY = 롤, STEAM_API_KEY, LOSTARK_API_KEY) 를 읽는 한 자리
 * - 운영 (Windows, NODE_ENV=production): Dash 머신 방, Mois2, 환경 변수 칸이 쓰는 기계 범위 환경 변수를 직접 읽음.
 *   서비스의 process.env 는 켤 때 환경 그대로라 새 값을 못 봄. 그래서 레지스트리를 주기로 다시 읽어 재시작 없이 바꿈
 * - 그 밖 (개발, 시험): process.env 그대로
 * - 넥슨만 옮기는 동안 배포가 넣은 값 (process.env) 으로 돌아감. 옮기기가 끝나면 DEPLOY_FALLBACK 을 비움
 * - Riot 은 안 돌아감: 재부팅하면 process.env 에도 기계 값이 들어와, Dash 에서 지운 키가 되살아나기 때문
 * - 값은 로그, 응답, 명령줄 어디에도 안 남김. 기계 범위라 그 PC 의 다른 프로그램은 평문으로 읽을 수 있음
 */
import { execFile } from 'node:child_process';
import path from 'node:path';

export const KEY_NAMES = ['NEXON_API_KEY', 'RIOT_API_KEY', 'RIOT_LOL_API_KEY', 'STEAM_API_KEY', 'LOSTARK_API_KEY'] as const;
export type KeyName = (typeof KEY_NAMES)[number];
export type KeyEnv = Record<string, string | undefined>;

/** 배포가 넣은 값으로 돌아가도 되는 이름. 종료 조건 = 넥슨 키를 Dash 로 옮기고 GitHub secret 을 지우는 커밋 */
export const DEPLOY_FALLBACK: readonly KeyName[] = ['NEXON_API_KEY'];
export const KEY_CHECK_MS = 15_000;
export const MACHINE_ENV_KEY = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment';

/** 읽기 결과. value null = 확실히 없음, 'failed' = 못 읽음 (지금 키를 그대로 둠) */
export type MachineRead = { value: string | null } | 'failed';
type ReadMachine = (name: KeyName) => Promise<MachineRead>;

/** 기계 값. null 이면 아직 이 방식이 아님 (process.env 를 씀) */
let machine: Map<KeyName, string | null> | null = null;
const versions = new Map<KeyName, number>();
/** 원본이 거절한 Dash 값. 다른 값을 넣으면 다시 씀 */
const rejected = new Map<KeyName, string>();
const dashKey = (name: KeyName): string | null => {
  const value = machine?.get(name) ?? null;
  return value === rejected.get(name) ? null : value;
};

/** 지금 쓸 키. env 를 따로 준 호출 (시험) 에는 기계 값이 안 섞임 */
export function apiKey(name: KeyName, env: KeyEnv = process.env): string | null {
  const own = env[name]?.trim() || null;
  if (env !== process.env || !machine) return own;
  return dashKey(name) ?? (DEPLOY_FALLBACK.includes(name) ? own : null);
}

/** 키가 바뀔 때마다 오르는 수 (거절 로그를 키마다 한 번 남기는 용도) */
export const keyVersion = (name: KeyName): number => versions.get(name) ?? 0;

/**
 * 원본이 이 키를 틀렸다고 답함. 돌아갈 배포 값이 있으면 바꾸고 true (부른 쪽이 새 키로 다시)
 * - 돌아갈 값이 없으면 그대로 두고 false. 원본의 잠깐 오류로 쓰던 키를 버리지 않게
 */
export function rejectKey(name: KeyName, value: string, log: (line: string) => void = (line) => console.warn(line)): boolean {
  if (dashKey(name) !== value || !DEPLOY_FALLBACK.includes(name)) return false;
  const own = process.env[name]?.trim();
  if (!own || own === value) return false;
  rejected.set(name, value);
  versions.set(name, keyVersion(name) + 1);
  log(`[maple-room] ${name}: Dash 값을 원본이 거절함, 배포 값`);
  return true;
}

/** 시험이 개발 방식으로 되돌릴 자리 */
export function forgetMachineKeys(): void {
  machine = null;
  rejected.clear();
}

const regQuery = (root: string, name: string): Promise<string | null> =>
  new Promise((resolve) => {
    const exe = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe');
    execFile(exe, ['query', root, '/v', name], { windowsHide: true, timeout: 10_000 }, (error, stdout) => resolve(error ? null : stdout));
  });

/** reg.exe 로 한 값. 없음과 실패가 같은 종료 코드라, 늘 있는 값 (probe) 이 읽히는지로 가름 */
export async function readMachineKey(name: string, root = MACHINE_ENV_KEY, probe = 'ComSpec'): Promise<MachineRead> {
  const out = await regQuery(root, name);
  if (out !== null) {
    const hit = new RegExp(`^\\s+${name}\\s+REG_(?:EXPAND_)?SZ[ \\t]*(.*)$`, 'm').exec(out);
    return hit ? { value: hit[1].trim() || null } : 'failed';
  }
  return (await regQuery(root, probe)) === null ? 'failed' : { value: null };
}

/** 기계 환경 변수 지킴이. check 는 겹쳐 불러도 하나만 돎 */
export class MachineKeys {
  private readonly read: ReadMachine;
  private readonly log: (line: string) => void;
  private running: Promise<boolean> | null = null;
  private timer: NodeJS.Timeout | undefined;
  private readonly said = new Map<KeyName, string>();

  constructor(o: { read?: ReadMachine; log?: (line: string) => void } = {}) {
    this.read = o.read ?? ((name) => readMachineKey(name));
    this.log = o.log ?? ((line) => console.log(line));
  }

  /** 모든 이름을 다시 읽음. 쓸 키가 하나라도 바뀌었으면 true */
  check(): Promise<boolean> {
    this.running ??= this.readAll().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  start(onChange: () => void, intervalMs = KEY_CHECK_MS): void {
    this.timer = setInterval(() => void this.check().then((changed) => changed && onChange()), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  private async readAll(): Promise<boolean> {
    const results = await Promise.all(KEY_NAMES.map((name) => this.read(name).catch((): MachineRead => 'failed')));
    const before = KEY_NAMES.map((name) => apiKey(name));
    machine ??= new Map();
    let changed = false;
    KEY_NAMES.forEach((name, i) => {
      const got = results[i];
      let note = '';
      if (got === 'failed') {
        note = '기계 환경 변수를 못 읽음';
      } else {
        // 머리글에 그대로 들어가는 값이라 공백 없는 ASCII 만. 로스트아크 키는 긴 JWT
        const ok = got.value !== null && /^[\x21-\x7e]{1,2000}$/.test(got.value);
        machine!.set(name, ok ? got.value : null);
        const using = dashKey(name) ? 'Dash 값' : apiKey(name) ? '배포 값' : '키 없음';
        note = got.value !== null && !ok ? `Dash 값의 모양이 이상해 안 씀, ${using}` : ok && !dashKey(name) ? `Dash 값을 원본이 거절함, ${using}` : using;
      }
      if (apiKey(name) !== before[i]) {
        versions.set(name, keyVersion(name) + 1);
        changed = true;
      } else if (this.said.get(name) === note) return;
      this.said.set(name, note);
      this.log(`[maple-room] ${name}: ${note}`);
    });
    return changed;
  }
}
