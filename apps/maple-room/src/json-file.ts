/**
 * 놀이 저장소 (votes.ts, social.ts) 의 JSON 파일 쓰기. 임시 파일 뒤 rename, 실패는 로그만 (요청은 500 이 아님).
 * - delayMs > 0 이면 디바운스: 쓰기가 몰려도 delayMs 안에는 한 번만 씀 (쓰기마다 큰 파일 전체를 동기 저장해 이벤트 루프를 붙잡지 않게)
 * - flush() = 미룬 저장을 지금. 종료 때 부름
 * - path 가 null 이면 아무것도 안 함 (시험의 메모리 저장소)
 */
import fs from 'node:fs';
import path from 'node:path';

export class JsonFile {
  private timer: NodeJS.Timeout | null = null;
  private readonly filePath: string | null;
  private readonly delayMs: number;
  private readonly snapshot: () => unknown;

  constructor(filePath: string | null, snapshot: () => unknown, delayMs = 0) {
    this.filePath = filePath;
    this.snapshot = snapshot;
    this.delayMs = delayMs;
  }

  /** 저장 예약 (delayMs 0 이면 바로) */
  save(): void {
    if (!this.filePath) return;
    if (this.delayMs <= 0) return this.write();
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.delayMs);
    this.timer.unref();
  }

  /** 미룬 저장이 있으면 지금 씀 */
  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      this.write();
    }
  }

  private write(): void {
    if (!this.filePath) return;
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.snapshot()));
      fs.renameSync(tmp, this.filePath);
    } catch (error) {
      // 파일 경로는 로그에 안 남김 (오류 코드만)
      console.error('[maple-room] 놀이 저장 실패:', (error as NodeJS.ErrnoException).code ?? 'unknown');
      try {
        fs.rmSync(tmp, { force: true });
      } catch {
        /* 임시 파일 정리 실패 무시 */
      }
    }
  }
}
