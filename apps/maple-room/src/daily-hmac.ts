/**
 * IP 같은 좁은 값의 가명. 평범한 해시는 IPv4 전체 (약 43억) 대입으로 되돌려지므로 비밀 열쇠로 HMAC.
 * - 열쇠는 단위 (기본 KST 날짜, 투표는 주 시작) 마다 새로 만듦 (단위 사이 같은 IP 를 잇지 못함)
 * - keyFile 이 있으면 단위별 열쇠를 데이터 폴더 파일에 남겨 재시작 (배포) 뒤에도 같은 단위 안에서 같은 가명.
 *   그래서 IP 별 하루, 한 주 상한이 배포마다 비워지지 않음 (점검 6차 중2). 단위 날짜가 7일 넘게 지난 열쇠는 지움.
 *   대가: 데이터 폴더 (설치 스크립트가 서비스 계정만 읽게 잠금) 를 가진 사람은 7일 안 가명을 되돌릴 수 있음
 * - 한 파일을 여러 용도 (purpose) 가 같이 씀. 용도마다 열쇠가 다름
 * - keyFile 이 없으면 메모리만 (시험, 접근 로그)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { kstDate } from './collect/nexon.ts';
import { addDays } from './derive/common.ts';

/** 열쇠를 남겨 두는 일수 (단위 시작 날짜 기준) */
export const HMAC_KEY_KEEP_DAYS = 7;

/** 저장본 옆 열쇠 파일 이름 */
export const HMAC_KEY_FILE = 'maple-room-keys.json';

/** 저장본 경로 -> 같은 폴더의 열쇠 파일. 저장본이 없으면 (메모리 저장소) null */
export const keyFileBeside = (statePath: string | null): string | null => (statePath ? path.join(path.dirname(statePath), HMAC_KEY_FILE) : null);

interface KeyFile {
  version: 1;
  /** '용도|단위' -> 16진 열쇠 */
  keys: Record<string, string>;
}

function readKeys(file: string): KeyFile {
  try {
    if (!fs.existsSync(file)) return { version: 1, keys: {} };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<KeyFile>;
    const keys = parsed && typeof parsed.keys === 'object' && parsed.keys ? parsed.keys : {};
    return { version: 1, keys: Object.fromEntries(Object.entries(keys).filter(([, v]) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v))) };
  } catch {
    // 깨진 열쇠 파일은 새 열쇠로 (상한이 한 번 비워지는 것 말고는 잃는 것 없음). 경로는 로그에 안 남김
    console.error('[maple-room] 가명 열쇠 파일 읽기 실패, 새 열쇠로 시작');
    return { version: 1, keys: {} };
  }
}

function writeKeys(file: string, data: KeyFile): void {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
  } catch (error) {
    console.error('[maple-room] 가명 열쇠 저장 실패:', (error as NodeJS.ErrnoException).code ?? 'unknown');
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* 임시 파일 정리 실패 무시 */
    }
  }
}

export interface DailyHmacOptions {
  /** 열쇠 파일 (없으면 메모리만) */
  keyFile?: string | null;
  /** 같은 파일 안 용도 이름 (store, social, votes 따로) */
  purpose?: string;
}

export class DailyHmac {
  private day = '';
  private key: Buffer = Buffer.alloc(0);
  private readonly now: () => number;
  private readonly bucket: (ms: number) => string;
  private readonly keyFile: string | null;
  private readonly purpose: string;

  /** bucket = 열쇠를 바꾸는 단위 (기본 KST 날짜). 주 단위로 세는 제한은 주 시작으로 (주 안에서 같은 IP 가 같은 가명) */
  constructor(now: () => number = Date.now, bucket: (ms: number) => string = kstDate, options: DailyHmacOptions = {}) {
    this.now = now;
    this.bucket = bucket;
    this.keyFile = options.keyFile ?? null;
    this.purpose = options.purpose ?? 'default';
  }

  /** 16진 len 자 */
  tag(value: string, len = 16): string {
    const today = this.bucket(this.now());
    if (today !== this.day) {
      this.day = today;
      this.key = this.keyFor(today);
    }
    return crypto.createHmac('sha256', this.key).update(value).digest('hex').slice(0, len);
  }

  /** 이 단위의 열쇠. 파일에 있으면 그것, 없으면 새로 만들어 남기고 오래된 열쇠는 지움 */
  private keyFor(unit: string): Buffer {
    if (!this.keyFile) return crypto.randomBytes(32);
    const data = readKeys(this.keyFile);
    const name = `${this.purpose}|${unit}`;
    const have = data.keys[name];
    const oldest = addDays(kstDate(this.now()), -HMAC_KEY_KEEP_DAYS);
    let changed = false;
    for (const k of Object.keys(data.keys)) {
      const u = k.slice(k.indexOf('|') + 1);
      if (u < oldest) {
        delete data.keys[k];
        changed = true;
      }
    }
    const key = have ? Buffer.from(have, 'hex') : crypto.randomBytes(32);
    if (!have) {
      data.keys[name] = key.toString('hex');
      changed = true;
    }
    if (changed) writeKeys(this.keyFile, data);
    return key;
  }
}
