/**
 * IP 같은 좁은 값의 가명. 평범한 해시는 IPv4 전체 (약 43억) 대입으로 되돌려지므로 비밀 열쇠로 HMAC.
 * - 열쇠는 단위 (기본 KST 날짜, 투표는 주 시작) 마다 바뀜 (단위 사이 같은 IP 를 잇지 못함)
 * - secret 이 있으면 단위 열쇠 = HMAC(secret, 용도|단위). 비밀은 환경 변수 MAPLE_ROOM_IP_SECRET (배포가 서비스 레지스트리에 씀) 이라
 *   재시작 (배포) 뒤에도 같은 단위 안에서 같은 가명이고 IP 별 하루, 한 주 상한이 이어짐 (점검 6차 중2).
 *   열쇠를 데이터 폴더에 남기지 않으므로 데이터 폴더만 가진 사람은 가명을 되돌릴 수 없음 (전에는 maple-room-keys.json 에 7일치)
 * - 용도 (purpose) 마다 열쇠가 다름 (store, social, votes)
 * - secret 이 없으면 단위마다 메모리 무작위 열쇠 (시험, 접근 로그, 그림 대리)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { kstDate } from './collect/nexon.ts';

/** 비밀 환경 변수 이름 */
export const IP_SECRET_ENV = 'MAPLE_ROOM_IP_SECRET';
/** 비밀 최소 길이 (글자). 배포 값은 64자 16진 */
export const IP_SECRET_MIN_LENGTH = 32;

let fallback: Buffer | null = null;

/**
 * 저장소 (방 생성, 쓰기 놀이, 투표) 가 쓰는 비밀. 환경 변수가 없거나 짧으면 프로세스 하나 동안의 무작위 값과 경고 한 줄
 * (멈추지 않음. 대가는 재시작하면 IP 상한이 비워지는 것). 값은 로그에 안 남김
 */
export function ipSecret(env: NodeJS.ProcessEnv = process.env): Buffer {
  const raw = env[IP_SECRET_ENV];
  if (typeof raw === 'string' && raw.length >= IP_SECRET_MIN_LENGTH) return Buffer.from(raw, 'utf8');
  if (!fallback) {
    fallback = crypto.randomBytes(32);
    console.warn(`[maple-room] ${IP_SECRET_ENV} ${raw ? '너무 짧음' : '없음'}: IP 가명 열쇠를 메모리에서 만듦 (재시작하면 IP 별 상한이 비워짐)`);
  }
  return fallback;
}

/** 시험 전용: 대체 값을 비워 경고를 다시 보게 */
export function resetIpSecretFallback(): void {
  fallback = null;
}

/**
 * 옛 열쇠 파일 (데이터 폴더 maple-room-keys.json, 7일치 열쇠) 지우기. 서버 시작 때 한 번.
 * 종료 조건: MOIS2 데이터 폴더에 파일이 없음을 확인하고 2027-01-18 (옛 열쇠 보관 7일 + 여유) 이 지나면 이 함수와 server.ts 호출 줄을 지움
 */
export const LEGACY_KEY_FILE = 'maple-room-keys.json';
export function removeLegacyKeyFile(dataDir: string): boolean {
  const file = path.join(dataDir, LEGACY_KEY_FILE);
  try {
    if (!fs.existsSync(file)) return false;
    fs.rmSync(file, { force: true });
    console.log(`[maple-room] 옛 가명 열쇠 파일 지움 (${LEGACY_KEY_FILE})`);
    return true;
  } catch (error) {
    console.error('[maple-room] 옛 가명 열쇠 파일 지우기 실패:', (error as NodeJS.ErrnoException).code ?? 'unknown');
    return false;
  }
}

export interface DailyHmacOptions {
  /** 단위 열쇠를 만드는 비밀 (없으면 메모리 무작위) */
  secret?: Buffer | null;
  /** 용도 이름 (store, social, votes 따로) */
  purpose?: string;
}

export class DailyHmac {
  private day = '';
  private key: Buffer = Buffer.alloc(0);
  private readonly now: () => number;
  private readonly bucket: (ms: number) => string;
  private readonly secret: Buffer | null;
  private readonly purpose: string;

  /** bucket = 열쇠를 바꾸는 단위 (기본 KST 날짜). 주 단위로 세는 제한은 주 시작으로 (주 안에서 같은 IP 가 같은 가명) */
  constructor(now: () => number = Date.now, bucket: (ms: number) => string = kstDate, options: DailyHmacOptions = {}) {
    this.now = now;
    this.bucket = bucket;
    this.secret = options.secret ?? null;
    this.purpose = options.purpose ?? 'default';
  }

  /** 16진 len 자 */
  tag(value: string, len = 16): string {
    const today = this.bucket(this.now());
    if (today !== this.day) {
      this.day = today;
      this.key = this.secret ? crypto.createHmac('sha256', this.secret).update(`maple-room-ip|${this.purpose}|${today}`).digest() : crypto.randomBytes(32);
    }
    return crypto.createHmac('sha256', this.key).update(value).digest('hex').slice(0, len);
  }
}
