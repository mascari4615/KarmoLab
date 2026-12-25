import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';

/**
 * 뜻을 재는 라이브러리와 모델을 처음 쓸 때 받아 둠
 *
 * - 묶음에 안 넣음. 8MB 짜리 묶음이 몇 배가 되고 판이 나올 때마다 다시 받음
 * - 설치 폴더에 안 둠. 런처가 판을 바꿀 때 폴더째 갈아 끼워 지워짐
 * - npm 을 안 부름. Windows 에서 창이 뜨거나 못 찾는 일이 있고, 안 쓰는 다른 운영체제 것까지 300MB 넘게 풂
 * - 라이브러리의 버전과 해시는 묶을 때 package-lock.json 에서 옮겨 적은 것 (`scripts/meaning-parts.mjs`), 모델은 `meaningModel` 에 적은 것
 * - 다 받아 해시까지 맞은 것만 제 이름을 얻음. 두 프로세스가 같이 받아도 서로의 작업 폴더를 안 건드림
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

export interface ModelFiles {
  name: string;
  /** 저장소의 커밋. main 을 받으면 어느 날 내용이 바뀌어 섞임 */
  revision: string;
  /** 파일 이름과 sha256 */
  files: Record<string, string>;
}

export interface DownloadOptions {
  platform?: string;
  arch?: string;
  /** 모델을 받는 곳. 시험에서만 바꿈 */
  host?: string;
  note?: (message: string) => void;
}

const BROKEN = 'broken';
const DAY = 24 * 60 * 60_000;
const fits = (list: string[] | undefined, mine: string): boolean => list === undefined || list.includes(mine);
const remove = (path: string): void => { try { rmSync(path, { recursive: true, force: true }); } catch { /* 누가 쥐고 있으면 다음에 */ } };

/** 받아 둔 자리를 돌려줌. 없으면 받음 */
export async function readyLibrary(parts: readonly LibraryPart[], folder: string, options: DownloadOptions = {}): Promise<string> {
  const platform = options.platform ?? process.platform;
  const arch = options.arch ?? process.arch;
  const mine = parts.filter((p) => fits(p.os, platform) && fits(p.cpu, arch));
  if (mine.length === 0) throw new Error('받을 목록이 비었음');
  const key = createHash('sha256').update(mine.map((p) => `${p.path} ${p.integrity}`).join('\n')).digest('hex').slice(0, 12);
  const place = join(folder, `lib-${key}`);
  if (existsSync(join(place, BROKEN))) discard(place);
  if (existsSync(place)) return place;

  options.note?.('뜻 기억에 쓸 라이브러리를 받는 중 (처음 한 번)');
  const making = join(folder, `work-${randomUUID()}`);
  const packages = join(folder, `download-${key}`);
  let bytes = 0;
  try {
    for (const part of mine) {
      // 받은 꾸러미는 다 풀 때까지 남김. 끊긴 뒤 처음부터 안 받게
      const file = join(packages, `${createHash('sha256').update(part.integrity).digest('hex').slice(0, 16)}.tgz`);
      await download(part.url, file, 'sha512', part.integrity.replace(/^sha512-/, ''));
      const body = readFileSync(file);
      bytes += body.length;
      unpackTar(gunzipSync(body), join(making, part.path), (name) => wanted(name, platform, arch));
    }
    await swapIn(making, place);
  } catch (e) {
    // 같이 받던 다른 프로세스가 먼저 끝내고 꾸러미를 치움
    if (existsSync(place)) return place;
    throw e;
  } finally {
    remove(making);
  }
  remove(packages);
  sweep(folder, 'lib-', place);
  options.note?.(`뜻 기억에 쓸 라이브러리를 받았다 (${Math.round(bytes / 1e6)}MB)`);
  return place;
}

/** 모델을 받아 둔 자리. 그 안에 저장소 이름 그대로의 폴더 */
export async function readyModel(model: ModelFiles, folder: string, options: DownloadOptions = {}): Promise<string> {
  const place = join(folder, `model-${model.revision.slice(0, 12)}`);
  if (existsSync(join(place, BROKEN))) {
    dropBroken(model, place);
    remove(join(place, BROKEN));
  }
  const missing = Object.entries(model.files).filter(([name]) => existsSync(join(place, model.name, name)) === false);
  if (missing.length === 0) return place;
  options.note?.('뜻 기억에 쓸 모델을 받는 중 (처음 한 번, 약 220MB)');
  for (const [name, hash] of missing) {
    await download(`${options.host ?? 'https://huggingface.co'}/${model.name}/resolve/${model.revision}/${name}`, join(place, model.name, name), 'sha256', hash);
  }
  sweep(folder, 'model-', place);
  options.note?.('뜻 기억에 쓸 모델을 받았다');
  return place;
}

/**
 * 안 열린 자리에 표시. 백신이나 정전으로 상한 것이 영영 남지 않게 다음 프로세스가 치우고 다시 받음.
 * 그 자리에서 안 치우는 까닭: Windows 는 방금 연 DLL 이 든 폴더를 못 지움
 */
export function markBroken(place: string): void {
  try { writeFileSync(join(place, BROKEN), ''); } catch { /* 못 적으면 다음에 또 안 열림 */ }
}

/** 해시가 다른 것만 치움. 멀쩡한 200MB 를 다시 안 받게 */
function dropBroken(model: ModelFiles, place: string): void {
  for (const [name, hash] of Object.entries(model.files)) {
    const file = join(place, model.name, name);
    if (existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex') !== hash) remove(file);
  }
}

/** 폴더를 치움. 이름부터 바꿔, 지우다 말아도 반쯤 지운 것이 제 이름으로 안 남음 */
function discard(place: string): void {
  const old = join(dirname(place), `old-${randomUUID()}`);
  try { renameSync(place, old); } catch { return; /* 다른 프로세스가 쓰는 중 */ }
  remove(old);
}

/** 묶음에 같이 든 목록 */
export function readParts(file: string): LibraryPart[] {
  return JSON.parse(readFileSync(file, 'utf8')) as LibraryPart[];
}

/** 지난 판의 것과, 하루 넘게 버려진 받다 만 것 */
function sweep(folder: string, kind: string, keep: string): void {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (name.startsWith(kind)) {
      if (path !== keep) discard(path);
    } else if (name.startsWith('old-') || (/^(work|download)-/.test(name) && Date.now() - statSync(path).mtimeMs > DAY)) remove(path);
  }
}

/** 옆 이름에 받으며 해시를 재고, 맞으면 제 이름으로. 이미 있으면 안 받음 */
async function download(url: string, to: string, kind: 'sha256' | 'sha512', expected: string): Promise<void> {
  if (existsSync(to)) return;
  mkdirSync(dirname(to), { recursive: true });
  // 받다 꺼진 지난번 것
  for (const name of readdirSync(dirname(to))) {
    const old = join(dirname(to), name);
    if (name.endsWith('.part') && Date.now() - statSync(old).mtimeMs > DAY) remove(old);
  }
  const response = await fetch(url);
  if (response.ok === false || response.body === null) throw new Error(`${response.status} ${url}`);
  const part = `${to}.${randomUUID()}.part`;
  const hash = createHash(kind);
  try {
    const file = await open(part, 'w');
    try {
      for await (const chunk of response.body) {
        hash.update(chunk as Uint8Array);
        await file.writeFile(chunk as Uint8Array);
      }
      // 정전 뒤에 빈 파일이 제 이름으로 남지 않게
      await file.sync();
    } finally {
      await file.close();
    }
    if (hash.digest(kind === 'sha512' ? 'base64' : 'hex') !== expected) throw new Error(`해시가 다름 ${url}`);
    await swapIn(part, to);
  } finally {
    remove(part);
  }
}

/** 갓 만든 것을 백신이 잠깐 쥐면 Windows 가 이름 바꾸기를 거절함. 다른 프로세스가 먼저 끝냈으면 그쪽 것 */
async function swapIn(from: string, to: string): Promise<void> {
  for (let left = 10; ; left -= 1) {
    if (existsSync(to)) return;
    try {
      renameSync(from, to);
      return;
    } catch (e) {
      if (left === 0 || existsSync(from) === false) throw e;
      await new Promise((done) => setTimeout(done, 500));
    }
  }
}

/** onnxruntime-node 는 운영체제 다섯의 실행 파일을 한 꾸러미에 담음. 이 컴퓨터 것만 */
function wanted(name: string, platform: string, arch: string): boolean {
  const binary = /^bin\/napi-v\d+\/([^/]+)\/([^/]+)\//.exec(name);
  return binary === null || (binary[1] === platform && binary[2] === arch);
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
