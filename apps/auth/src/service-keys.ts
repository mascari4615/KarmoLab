// 내부 API 열쇠. 서비스마다 하나, 열쇠가 곧 받는 쪽 (aud). 루프백에서 왔다는 것만으로는 믿지 않음
import crypto from 'node:crypto';
import type { Audience } from './http/origins.ts';

const KEY_ENV: Record<Audience, string> = { kl: 'AUTH_KEY_KL', karmogg: 'AUTH_KEY_KARMOGG' };
export const KEY_MIN_LENGTH = 32;

const digest = (value: string) => crypto.createHash('sha256').update(value).digest();

export function serviceKeys(env: NodeJS.ProcessEnv = process.env) {
  const keys: { aud: Audience; hash: Buffer }[] = [];
  for (const [aud, name] of Object.entries(KEY_ENV) as [Audience, string][]) {
    const value = env[name]?.trim() ?? '';
    if (value.length < KEY_MIN_LENGTH) {
      console.warn(`[auth] ${name} 이 없거나 ${KEY_MIN_LENGTH}자 미만, ${aud} 의 내부 API 는 닫힘`);
      continue;
    }
    const hash = digest(value);
    if (keys.some((key) => key.hash.equals(hash))) throw new Error(`${name} 이 다른 서비스 열쇠와 같음`);
    keys.push({ aud, hash });
  }
  return {
    /** `Authorization: Bearer <열쇠>` 의 서비스. 모르면 null */
    audienceOf(header: string | undefined): Audience | null {
      const token = /^Bearer (.+)$/.exec(header ?? '')?.[1];
      if (!token) return null;
      const hash = digest(token);
      return keys.find((key) => crypto.timingSafeEqual(key.hash, hash))?.aud ?? null;
    },
  };
}

export type ServiceKeys = ReturnType<typeof serviceKeys>;
