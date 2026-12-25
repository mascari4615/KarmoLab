/**
 * apps/karmo-files/.env 를 process.env 에 넣는다. 값은 로그에 안 찍음.
 */
import { existsSync } from 'node:fs';
import { readFile, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function loadEnvFile(path) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    return false;
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (process.env[k] === undefined) process.env[k] = v;
  }
  return true;
}

/**
 * 폴더 이름이 `apps/files` 였을 때 (2026-12-25 까지) 의 `.env` 를 새 자리로 옮김. git 이 안 옮기는 파일이라서.
 * 새 자리에 이미 있으면 그대로. 삭제 시점: 쓰는 PC 에 `apps/files/.env` 가 없어질 때 (`vault_upload.rs` 와 같이)
 */
export async function adoptOldEnv(app) {
  const old = join(app, '..', 'files', '.env');
  const local = join(app, '.env');
  if (existsSync(old) && !existsSync(local)) await rename(old, local);
  return local;
}

export async function loadFilesEnv() {
  const here = dirname(fileURLToPath(import.meta.url));
  const local = await adoptOldEnv(join(here, '..'));
  await loadEnvFile(local);
}
