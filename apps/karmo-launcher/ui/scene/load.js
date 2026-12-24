// 움직임 자료 한 장 (ui/rig/*.png) 읽기. 화소는 점마다 [깊이, 몸, 머리], 글 조각 rig 에 눈과 머리카락 자리 (만드는 법 scripts/rig/README.md)
import { COLS, POINTS, ROWS } from './rig.js';

/** PNG 바이트에서 rig 글 조각을 꺼냄. 없으면 null */
export function rigOf(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  for (let at = 8; at + 12 <= bytes.length; ) {
    const size = v.getUint32(at);
    const kind = word(at + 4);
    if (kind === 'tEXt' && word(at + 8) === 'rig\0') return JSON.parse(new TextDecoder('latin1').decode(bytes.subarray(at + 12, at + 8 + size)));
    if (kind === 'IDAT' || kind === 'IEND') break;
    at += size + 12;
  }
  return null;
}

/** data: 주소를 바이트로 (비공개 그림. CSP 가 data: 를 fetch 하지 못하게 막음) */
export function bytesOf(uri) {
  const s = atob(uri.slice(uri.indexOf(',') + 1));
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}

/** 자료 하나를 {rig, maps} 로 */
export async function readRig(src) {
  let bytes;
  if (src.startsWith('data:')) bytes = bytesOf(src);
  else {
    const r = await fetch(src);
    if (!r.ok) throw new Error(`${src} ${r.status}`);
    bytes = new Uint8Array(await r.arrayBuffer());
  }
  const rig = rigOf(bytes);
  if (!rig) throw new Error(`${src} 에 움직임 자료가 없음`);
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (image.width !== COLS + 1 || image.height !== ROWS + 1) throw new Error(`${src} 크기가 ${image.width}x${image.height}`);
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(image, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const maps = new Float32Array(POINTS * 3);
  for (let i = 0; i < POINTS; i++) for (let k = 0; k < 3; k++) maps[i * 3 + k] = d[i * 4 + k] / 255;
  return { rig, maps };
}
