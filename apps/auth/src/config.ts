// 환경 변수 한곳. 주소는 루프백 고정 (바깥은 터널이, 내부 API 는 같은 기계만)
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOST = '127.0.0.1';
const DEFAULT_DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');

export interface Config {
  dataDir: string;
  createDb: boolean;
  publicPort: number;
  internalPort: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    dataDir: env.AUTH_DATA?.trim() || DEFAULT_DATA,
    createDb: env.AUTH_CREATE_DB === '1',
    publicPort: Number(env.AUTH_PUBLIC_PORT) || 4640,
    internalPort: Number(env.AUTH_INTERNAL_PORT) || 4641,
  };
}
