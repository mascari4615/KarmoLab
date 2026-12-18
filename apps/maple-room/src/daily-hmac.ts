/**
 * IP 같은 좁은 값의 가명. 평범한 해시는 IPv4 전체 (약 43억) 대입으로 되돌려지므로 비밀 열쇠로 HMAC.
 * - 열쇠는 메모리에만, KST 날짜가 바뀌면 새로 만듦 (날 사이 같은 IP 를 잇지 못함)
 * - 재시작해도 새 열쇠. 그날 IP 별 방 생성 수가 처음부터 다시 세어지는 대가 (전역 하루 상한은 파일에 남아 그대로)
 */
import crypto from 'node:crypto';
import { kstDate } from './collect/nexon.ts';

export class DailyHmac {
  private day = '';
  private key: Buffer = Buffer.alloc(0);
  private readonly now: () => number;
  private readonly bucket: (ms: number) => string;

  /** bucket = 열쇠를 바꾸는 단위 (기본 KST 날짜). 주 단위로 세는 제한은 주 시작으로 (주 안에서 같은 IP 가 같은 가명) */
  constructor(now: () => number = Date.now, bucket: (ms: number) => string = kstDate) {
    this.now = now;
    this.bucket = bucket;
  }

  /** 16진 len 자 */
  tag(value: string, len = 16): string {
    const today = this.bucket(this.now());
    if (today !== this.day) {
      this.day = today;
      this.key = crypto.randomBytes(32);
    }
    return crypto.createHmac('sha256', this.key).update(value).digest('hex').slice(0, len);
  }
}
