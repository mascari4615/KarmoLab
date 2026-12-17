/**
 * 단톡방 미리보기 그림 (og:image). 순수 Node (zlib) 로 PNG 를 만듦. 런타임 의존성 0.
 * - 글자는 못 그림 (글꼴 래스터 없음). 이름과 문장은 og:title, og:description 이 맡고 그림은 막대만
 * - 모양: 1200 x 630, 어두운 바탕, 왼쪽 주황 띠, 멤버마다 색 원 + 시즌 증가 막대 (긴 순). 1~3 위 원에 금, 은, 동 테
 */
import zlib from 'node:zlib';

export const OG_W = 1200;
export const OG_H = 630;

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** tokens.css 어두운 판과 같은 값 */
const BG = hex('#0d1220');
const GLOW = hex('#1a2440');
const TRACK = hex('#151c2d');
const ACC = hex('#ff8a3d');
const RINGS = [hex('#ffcc4d'), hex('#c9d3e6'), hex('#e39a62')];
const MUTED = hex('#2a3550');

export interface OgBar {
  /** #rrggbb */
  color: string;
  /** 0~1 (방 최고 대비) */
  value: number;
}

class Canvas {
  readonly px: Uint8Array;
  readonly w: number;
  readonly h: number;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h * 3);
  }
  set(x: number, y: number, c: RGB, a = 1): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    for (let k = 0; k < 3; k++) this.px[i + k] = Math.round(this.px[i + k] * (1 - a) + c[k] * a);
  }
  rect(x0: number, y0: number, w: number, h: number, c: RGB, r = 0): void {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, Math.ceil(y0 + h)); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, Math.ceil(x0 + w)); x++) {
        // 둥근 모서리: 모서리 원 밖은 거리로 반투명 (가장자리 부드럽게)
        const cx = Math.min(Math.max(x + 0.5, x0 + r), x0 + w - r);
        const cy = Math.min(Math.max(y + 0.5, y0 + r), y0 + h - r);
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const a = r > 0 ? Math.max(0, Math.min(1, r - d + 0.5)) : 1;
        if (a > 0) this.set(x, y, c, a);
      }
  }
  circle(cx: number, cy: number, r: number, c: RGB): void {
    this.rect(cx - r, cy - r, r * 2, r * 2, c, r);
  }
}

/** PNG 바이트 (RGB 8비트, 필터 0) */
export function encodePng(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // 비트 깊이
  ihdr[9] = 2; // RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** 미리보기 그림. bars 는 긴 순으로 받음 (최대 12) */
export function ogImage(bars: OgBar[]): Buffer {
  const c = new Canvas(OG_W, OG_H);
  // 바탕과 오른쪽 위 은은한 빛
  for (let y = 0; y < OG_H; y++)
    for (let x = 0; x < OG_W; x++) {
      const t = Math.max(0, 1 - Math.hypot(x - OG_W * 0.85, y) / 900);
      c.set(x, y, [BG[0] + (GLOW[0] - BG[0]) * t, BG[1] + (GLOW[1] - BG[1]) * t, BG[2] + (GLOW[2] - BG[2]) * t] as RGB);
    }
  c.rect(0, 0, 16, OG_H, ACC);
  const list = bars.slice(0, 12);
  const top = 70;
  const bottom = OG_H - 70;
  const n = Math.max(1, list.length);
  const gap = n > 6 ? 10 : 18;
  const rowH = Math.min(70, (bottom - top - gap * (n - 1)) / n);
  const y0 = top + (bottom - top - (rowH * n + gap * (n - 1))) / 2;
  const left = 90;
  const barX = left + rowH + 24;
  const barW = OG_W - barX - 80;
  list.forEach((b, i) => {
    const y = y0 + i * (rowH + gap);
    const r = rowH / 2;
    const col = /^#[0-9a-f]{6}$/i.test(b.color) ? hex(b.color) : MUTED;
    if (i < 3) c.circle(left + r, y + r, r, RINGS[i]);
    c.circle(left + r, y + r, i < 3 ? r - 5 : r, col);
    c.rect(barX, y + rowH * 0.2, barW, rowH * 0.6, TRACK, rowH * 0.3);
    const v = Math.max(0, Math.min(1, Number.isFinite(b.value) ? b.value : 0));
    c.rect(barX, y + rowH * 0.2, Math.max(rowH * 0.6, barW * v), rowH * 0.6, col, rowH * 0.3);
  });
  if (!list.length) c.rect(barX, OG_H / 2 - 20, barW, 40, TRACK, 20);
  return encodePng(OG_W, OG_H, c.px);
}
