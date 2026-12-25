import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';

/**
 * 뜻을 재는 라이브러리를 처음 쓸 때 받아 둠
 *
 * - 묶음에 안 넣음. 8MB 짜리 묶음이 몇 배가 되고 판이 나올 때마다 다시 받음
 * - 설치 폴더에 안 둠. 런처가 판을 바꿀 때 폴더째 갈아 끼워 지워짐
 * - npm 을 안 부름. Windows 에서 창이 뜨거나 못 찾는 일이 있고, 안 쓰는 다른 운영체제 것까지 300MB 넘게 풂
 * - 버전과 해시는 묶을 때 package-lock.json 에서 옮겨 적은 것 (`scripts/meaning-parts.mjs`). 하나라도 다르면 안 씀
 */
export interface LibraryPart {
  /** 풀 자리. node_modules/... */
  path: string;
  url: string;
  /** sha512-... */
  integrity: string;
  os?: string[];
  cpu?: string[];
}

export interface LibraryOptions {
  platform?: string;
  arch?: string;
  note?: (message: string) => void;
}

const fits = (list: string[] | undefined, mine: string): boolean => list === undefined || list.includes(mine);

/** 받아 둔 자리를 돌려줌. 없으면 받음. 다 풀고 나서 이름을 바꾸므로 끊긴 것을 쓰는 일은 없음 */
export async function readyLibrary(parts: readonly LibraryPart[], folder: string, options: LibraryOptions = {}): Promise<string> {
  const platform = options.platform ?? process.platform;
  const arch = options.arch ?? process.arch;
  const mine = parts.filter((p) => fits(p.os, platform) && fits(p.cpu, arch));
  if (mine.length === 0) throw new Error('받을 목록이 비었음');
  const key = createHash('sha256').update(mine.map((p) => `${p.path} ${p.integrity}`).join('\n')).digest('hex').slice(0, 12);
  const place = join(folder, `lib-${key}`);
  if (existsSync(place)) return place;

  options.note?.('뜻 기억에 쓸 라이브러리를 받는 중 (처음 한 번)');
  const making = `${place}.new`;
  rmSync(making, { recursive: true, force: true });
  let bytes = 0;
  for (const part of mine) {
    const response = await fetch(part.url);
    if (response.ok === false) throw new Error(`${response.status} ${part.url}`);
    const body = Buffer.from(await response.arrayBuffer());
    if (`sha512-${createHash('sha512').update(body).digest('base64')}` !== part.integrity) throw new Error(`해시가 다름 ${part.url}`);
    bytes += body.length;
    unpackTar(gunzipSync(body), join(making, part.path), (name) => wanted(name, platform, arch));
  }
  await swapIn(making, place);
  // 지난 판의 것. 다른 프로세스가 쥐고 있으면 다음에
  for (const name of readdirSync(folder)) {
    if (/^lib-/.test(name) === false || join(folder, name) === place) continue;
    try { rmSync(join(folder, name), { recursive: true, force: true }); } catch { /* 다음 판에 다시 */ }
  }
  options.note?.(`뜻 기억에 쓸 라이브러리를 받았다 (${Math.round(bytes / 1e6)}MB)`);
  return place;
}

/** 묶음에 같이 든 목록 */
export function readParts(file: string): LibraryPart[] {
  return JSON.parse(readFileSync(file, 'utf8')) as LibraryPart[];
}

/** onnxruntime-node 는 운영체제 다섯의 실행 파일을 한 꾸러미에 담음. 이 컴퓨터 것만 */
function wanted(name: string, platform: string, arch: string): boolean {
  const binary = /^bin\/napi-v\d+\/([^/]+)\/([^/]+)\//.exec(name);
  return binary === null || (binary[1] === platform && binary[2] === arch);
}

/** 갓 푼 폴더를 백신이 잠깐 쥐면 Windows 가 이름 바꾸기를 거절함 */
async function swapIn(from: string, to: string): Promise<void> {
  for (let left = 10; ; left -= 1) {
    try {
      renameSync(from, to);
      return;
    } catch (e) {
      if (existsSync(to)) return;
      if (left === 0) throw e;
      await new Promise((done) => setTimeout(done, 500));
    }
  }
}

/** npm 꾸러미 풀기. 맨 앞 폴더 (package/) 는 떼고, 보통 파일만. 폴더 밖으로 나가는 이름은 거절 */
export function unpackTar(tar: Buffer, into: string, keep: (name: string) => boolean = () => true): void {
  const text = (at: number, length: number): string => tar.toString('utf8', at, at + length).replace(/\0[\s\S]*$/, '');
  const root = resolve(into);
  mkdirSync(root, { recursive: true });
  let longName: string | null = null;
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0;) {
    const size = parseInt(text(at + 124, 12).trim() || '0', 8);
    const type = text(at + 156, 1);
    const start = at + 512;
    at = start + Math.ceil(size / 512) * 512;
    if (type === 'x') {
      longName = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(tar.toString('utf8', start, start + size))?.[1] ?? null;
      continue;
    }
    if (type === 'L') {
      longName = text(start, size);
      continue;
    }
    const header = start - 512;
    const prefix = text(header + 257, 5) === 'ustar' ? text(header + 345, 155) : '';
    const full: string = longName ?? (prefix === '' ? text(header, 100) : `${prefix}/${text(header, 100)}`);
    longName = null;
    const name = full.split('/').slice(1).join('/');
    if ((type !== '0' && type !== '') || name === '' || keep(name) === false) continue;
    const path = resolve(root, name);
    if (path.startsWith(root + sep) === false) throw new Error(`폴더 밖의 이름 ${full}`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, tar.subarray(start, start + size));
  }
}
