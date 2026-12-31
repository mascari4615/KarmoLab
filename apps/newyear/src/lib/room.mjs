/**
 * 방. 시간과 영상이 같으면 같은 방. 화면과 Worker 가 같이 씀
 * 이름은 시간.영상
 *   시간  ny (새해) 또는 1970년부터 센 분
 *   영상  장면 id 또는 yt~유튜브id~그 순간 (0.1초 단위)
 */
import { SCENES } from '../scenes.mjs';

export const HOME = `ny.${SCENES[0].id}`;
/** 그 순간이 지난 방을 두는 시간 */
export const ROOM_KEEP_MS = 60 * 60 * 1000;
const FAR_MS = 366 * 86400000;
const MAX_HIT_SEC = 3 * 3600;

export const roomKey = (at, scene) => `${at === null ? 'ny' : Math.round(at / 60000)}.${scene.id}`;

/** 직접 넣은 유튜브 영상을 장면으로. 틀린 값이면 null */
export function ownScene(videoId, hit) {
  const tenths = Math.round(hit * 10);
  if (!/^[\w-]{11}$/.test(videoId) || !Number.isFinite(hit) || tenths < 0 || tenths > MAX_HIT_SEC * 10) return null;
  return { id: `yt~${videoId}~${tenths}`, own: true, title: 'YouTube video', videoId, hit: tenths / 10 };
}

/** 이름을 방으로. at 은 그 순간 (ms), 새해면 null. 없는 영상, 너무 먼 시간, 이미 끝난 방은 null */
export function readRoom(key, nowMs) {
  const [, time, video] = /^(ny|\d{1,9})\.([\w~-]{1,40})$/.exec(key || '') || [];
  if (!time) return null;
  const [, id, tenths] = /^yt~([\w-]{11})~(\d{1,6})$/.exec(video) || [];
  const scene = id ? ownScene(id, Number(tenths) / 10) : SCENES.find((x) => x.id === video);
  if (!scene) return null;
  const at = time === 'ny' ? null : Number(time) * 60000;
  if (at !== null && (at < nowMs - ROOM_KEEP_MS || at > nowMs + FAR_MS)) return null;
  return { key: roomKey(at, scene), at, scene };
}

/** 이름을 방으로. 시간이 지나 닫힌 방이면 같은 영상의 새해 방 */
export const openRoom = (key, nowMs) => readRoom(key, nowMs) || readRoom((key || '').replace(/^\d+/, 'ny'), nowMs);

/** 유튜브 주소나 id 에서 id. 아니면 null */
export function videoIdOf(text) {
  const raw = text.trim();
  if (/^[\w-]{11}$/.test(raw)) return raw;
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? url.pathname.slice(1) : host === 'youtube.com' ? url.searchParams.get('v') || url.pathname.split('/')[2] : null;
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch {
    return null;
  }
}

/** 1:23.4 또는 83.4 를 초로. 아니면 null */
export function secondsOf(text) {
  const m = /^(?:(?:(\d+):)?(\d{1,2}):)?(\d+(?:\.\d+)?)$/.exec(text.trim());
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3]) : null;
}
