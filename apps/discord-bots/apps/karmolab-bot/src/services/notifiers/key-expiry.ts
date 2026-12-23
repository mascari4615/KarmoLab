/**
 * 롤토체스 개발 키 (RIOT_API_KEY) 만료 예고. 라이엇 개발 키는 재발급 24시간 뒤 만료.
 *
 * - 근거 = laptop-ops 가 Dash 등록 때 남기는 시각 (`laptop-ops/data/machine-env.json`, 이름과 시각만). 키 값은 안 읽음
 * - 재발급하고 조금 뒤에 등록하므로 실제 만료는 등록 24시간 뒤보다 조금 빠름
 * - 등록 한 번에 두 번까지: 만료 전 (기본 2시간), 만료 때. 다시 등록하면 처음부터
 * - 만료되지 않는 키로 바꾸면 Dash 벼루 관리에서 이 알림을 중지
 */
import fs from 'fs';
import path from 'path';
import type { Client } from 'discord.js';
import { channelIdFor } from '../channel-provision';
import { compactEmbed, notificationColors } from '../notification-format';
import { notificationServices } from '../notification-services';
import { createStateStore } from './state-store';

const HOUR = 3_600_000;
export const KEY_LIFE_MS = 24 * HOUR;
/** 만료 안내를 이만큼 늦었으면 안 보냄 (봇이 꺼져 있던 동안의 옛 안내) */
const LATE_MS = 6 * HOUR;
const CHECK_MS = 5 * 60_000;
const KEY_NAME = 'RIOT_API_KEY';

export type KeyNotice = 'soon' | 'expired';
export interface KeyExpiryState { setAt: number; sent: KeyNotice | null }

/** 지금 보낼 안내. sent 는 같은 등록 시각의 것만 침 */
export function dueKeyNotice(setAt: number, now: number, beforeMs: number, state: KeyExpiryState): KeyNotice | null {
  const sent = state.setAt === setAt ? state.sent : null;
  const expires = setAt + KEY_LIFE_MS;
  if (now >= expires) return sent !== 'expired' && now < expires + LATE_MS ? 'expired' : null;
  return sent === null && now >= expires - beforeMs ? 'soon' : null;
}

export function keyNoticeEmbed(notice: KeyNotice, setAt: number) {
  const at = Math.floor((setAt + KEY_LIFE_MS) / 1000);
  const how = '[라이엇에서 재발급](https://developer.riotgames.com/) 뒤 [Dash 머신 방](https://dash.mascari4615.com/#machines/Mois2) 환경 변수 RIOT_API_KEY 에 등록';
  return notice === 'soon'
    ? compactEmbed('롤토체스 개발 키 만료 예고', `<t:${at}:t> 쯤 만료 (<t:${at}:R>). ${how}`, notificationColors.attention)
    : compactEmbed('롤토체스 개발 키 만료', `KarmoGG 롤토체스 갱신 멈춤. ${how}`, notificationColors.error);
}

/** 등록 시각. 파일이 없거나 이름이 없으면 null */
export function readKeySetAt(file: string): number | null {
  try {
    const at = Date.parse((JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>)[KEY_NAME]);
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

const store = createStateStore<KeyExpiryState>({
  fileName: 'key-expiry-state.json',
  label: 'KeyExpiry',
  normalize: (p) => ({ setAt: typeof p.setAt === 'number' ? p.setAt : 0, sent: p.sent === 'soon' || p.sent === 'expired' ? p.sent : null }),
});

let timer: ReturnType<typeof setInterval> | null = null;
let stampFile = '';
/** 저장이 실패해도 이번 실행에서는 되풀이하지 않게 기억 */
let memory: KeyExpiryState | null = null;
let busy = false;

async function check(client: Client, ownerId: string): Promise<void> {
  const setAt = readKeySetAt(stampFile);
  if (setAt === null) return;
  const notice = dueKeyNotice(setAt, Date.now(), notificationServices.setting<number>('key-expiry', 'before') * HOUR, memory ?? store.load());
  if (!notice) return;
  const id = channelIdFor('ops-report');
  const channel = id ? await client.channels.fetch(id).catch(() => null) : null;
  if (!channel?.isSendable()) {
    console.warn('[KeyExpiry] 보낼 채널 없음');
    return;
  }
  const sent = await notificationServices.deliver('key-expiry', () => channel.send({
    ...(ownerId ? { content: `<@${ownerId}>` } : {}),
    embeds: [keyNoticeEmbed(notice, setAt)],
    allowedMentions: { parse: [], users: ownerId ? [ownerId] : [] },
  }));
  if (!sent) return;
  memory = { setAt, sent: notice };
  store.save(memory);
}

/** 한 번 확인. 앞 확인이 아직 보내는 중이면 건너뜀 */
export async function runKeyExpiryTick(client: Client, ownerId: string): Promise<void> {
  if (busy) return;
  busy = true;
  try { await check(client, ownerId); }
  catch (e) { console.warn('[KeyExpiry] 안내 실패:', e instanceof Error ? e.message : e); }
  finally { busy = false; }
}

/** memoRoot = laptop-ops 가 있는 memo 저장소. 시각 기록이 없는 기계 (개발 PC) 에서는 보낼 것이 없음 */
export function startKeyExpiryNotifier(client: Client, memoRoot: string, ownerId: string): void {
  stopKeyExpiryNotifier();
  stampFile = memoRoot ? path.join(memoRoot, 'laptop-ops', 'data', 'machine-env.json') : '';
  if (!stampFile) {
    console.warn('[KeyExpiry] MEMO_REPO_PATH 없음. 만료 예고 비활성');
    return;
  }
  timer = setInterval(() => void runKeyExpiryTick(client, ownerId), CHECK_MS);
  void runKeyExpiryTick(client, ownerId);
}
export function stopKeyExpiryNotifier(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
export const keyExpiryNotifierRunning = (): boolean => timer !== null;
export function keyExpiryNotifierDetail(): string {
  const setAt = stampFile ? readKeySetAt(stampFile) : null;
  if (setAt === null) return '키 등록 시각 기록 없음';
  return `${new Date(setAt + KEY_LIFE_MS).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })} 쯤 만료`;
}
