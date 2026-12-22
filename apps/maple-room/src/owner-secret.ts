/**
 * 소유자 값. 이 값을 보낸 요청만 방을 만들고 라이엇 ID 를 추가함. 운영에서는 서버가 스스로 만들어 데이터 폴더에 두고, 사람이 정하거나 볼 일이 없음
 * - 읽는 쪽은 memo `laptop-ops/src/routes/karmogg.ts` (Dash 소유자 확인 뒤 대신 요청). 파일 이름은 두 곳이 같아야 함
 * - 데이터 폴더는 SYSTEM 과 관리자만 (deploy/install-mois2.ps1)
 * - 파일을 못 쓰면 메모리 무작위 값 = 아무도 못 함 (열어 두는 쪽으로 실패하지 않음)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const OWNER_SECRET_FILE = 'owner-secret.txt';
const SHAPE = /^[0-9a-f]{64}$/;

export function loadOwnerSecret(dataDir: string, production: boolean): string | undefined {
  if (!production) return undefined;
  return loadOrMakeSecret(dataDir, OWNER_SECRET_FILE, '소유자 값 저장 실패, 방 만들기와 라이엇 ID 추가 닫힘');
}

/** 데이터 폴더의 64자 16진 비밀. 없으면 만들어 저장, 저장 못 하면 메모리 값 */
export function loadOrMakeSecret(dataDir: string, fileName: string, failNote: string): string {
  const file = path.join(dataDir, fileName);
  try {
    const saved = fs.readFileSync(file, 'utf8').trim();
    if (SHAPE.test(saved)) return saved;
  } catch {
    /* 없음 = 새로 만듦 */
  }
  const made = crypto.randomBytes(32).toString('hex');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, made, { mode: 0o600 });
  } catch (error) {
    console.error(`[maple-room] ${failNote}:`, (error as NodeJS.ErrnoException).code ?? 'unknown');
  }
  return made;
}
