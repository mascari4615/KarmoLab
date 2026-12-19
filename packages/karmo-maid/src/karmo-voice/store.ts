/**
 * KarmoVoice 저장소. 사운드보드 목록, 소리 파일, 설정, 자주 쓰는 말
 *
 * - 자리: `%APPDATA%\KarmoMaid\karmo-voice\` (Windows 밖은 `~/.karmo-maid/karmo-voice`)
 * - 소리 파일은 공개 저장소에 두지 않음 (남의 밈 소리). 백업은 비공개 tts-mic 저장소
 * - 처음 열 때 옛 Python 판 (`tts-mic` 폴더) 의 목록, 소리, 설정, 자주 쓰는 말을 한 번 복사
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, extname, join } from 'node:path';

export interface Sound {
  /** sounds 폴더 안 파일 이름 */
  file: string;
  name: string;
  /** 소리별 음량 0..200 */
  vol: number;
  /** 단축키 번호 1..9, 0 없음 */
  slot: number;
  group: string;
  emoji: string;
  fav: boolean;
  /** 휠 칸 1..8, 0 없음 */
  wheel: number;
}

export interface VoiceConfig {
  voice: string;
  /** 말 빠르기 -50..100 (%) */
  rate: number;
  /** 높낮이 -50..50 (Hz) */
  pitch: number;
  effect: string;
  /** 디코 음량 0..200 (%) */
  vol: number;
  /** 내 귀 음량 0..150 (%) */
  mon_vol: number;
  /** 사운드보드 음량 0..200 (%) */
  sb_vol: number;
  monitor: boolean;
  ear: string;
  mic: string;
  mic_vol: number;
  alpha: number;
  x: number | null;
  y: number | null;
  tab: string;
  panel_open: boolean;
  board_group: string;
  mid_wheel: boolean;
}

export const DEFAULT_CONFIG: VoiceConfig = {
  voice: 'ko-KR-SunHiNeural',
  rate: 0,
  pitch: 0,
  effect: '없음',
  vol: 100,
  mon_vol: 60,
  sb_vol: 60,
  monitor: true,
  ear: '',
  mic: '',
  mic_vol: 100,
  alpha: 88,
  x: null,
  y: null,
  tab: '사운드보드',
  panel_open: false,
  board_group: '전체',
  mid_wheel: true,
};

export const DEFAULT_PHRASES = ['잠깐만요', 'ㅋㅋㅋㅋ', '좋아요', '고마워요', '가자', '미안해요'];

export const EFFECTS = ['없음', '다람쥐', '거인', '로봇', '무전기', '전화', '메아리', '동굴'] as const;

/** 옛 Python 판 목소리 이름 -> edge 목소리 */
const LEGACY_VOICES: Record<string, string> = {
  '선희 (여)': 'ko-KR-SunHiNeural',
  '인준 (남)': 'ko-KR-InJoonNeural',
  '현수 (남)': 'ko-KR-HyunsuMultilingualNeural',
};

const AUDIO_EXT = new Set(['.mp3', '.wav', '.ogg', '.flac']);

/** 이름 보고 고르는 기본 이모지 (Python 판 `_KEYWORDS` 이식) */
const KEYWORDS: ReadonlyArray<[RegExp, string]> = [
  [/랄로/, '🧔'], [/클템/, '🎙️'], [/웃음|laugh|ㅋ/i, '😂'], [/박수|clap|cheer/i, '👏'], [/에어혼|airhorn/i, '📯'],
  [/트럼본|trombone/i, '🎺'], [/드럼|drum/i, '🥁'], [/실패|fail|wasted/i, '💀'], [/레벨|level|코인|coin/i, '🏆'],
  [/쿵|boom/i, '💥'], [/fbi/i, '🚨'], [/어몽|among|sus/i, '🔪'], [/마리오|mario/i, '🍄'], [/마크|minecraft/i, '⛏️'],
  [/봉크|bonk/i, '🔨'], [/고양이|cat/i, '🐱'], [/공포|horror/i, '👻'], [/오류|error/i, '⚠️'], [/디코|discord/i, '🎧'],
  [/와우|wow/i, '😮'], [/브로|bruh/i, '😐'], [/페이커|faker|쵸비|롤|lol|펜타|킬/i, '🎮'], [/파이프|pipe/i, '🔩'],
];

export function defaultEmoji(s: Pick<Sound, 'name' | 'group'>): string {
  const text = `${s.name} ${s.group}`;
  for (const [re, e] of KEYWORDS) if (re.test(text)) return e;
  return '🔊';
}

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

/** 한글 음절을 초성으로. 나머지는 소문자 그대로 */
export function choseong(s: string): string {
  let out = '';
  for (const ch of s) {
    const code = ch.charCodeAt(0) - 0xac00;
    out += code >= 0 && code < 11172 ? CHO[Math.floor(code / 588)] : ch.toLowerCase();
  }
  return out;
}

/** 이름이나 초성으로 찾기. 앞에서 맞는 것 먼저 */
export function matchSounds(items: readonly Sound[], query: string): Sound[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, '');
  if (q === '') return [...items];
  const scored: Array<[number, Sound]> = [];
  for (const it of items) {
    const name = it.name.toLowerCase().replace(/\s+/g, '');
    const cho = choseong(name);
    const at = name.indexOf(q);
    const atCho = cho.indexOf(q);
    if (at >= 0) scored.push([at, it]);
    else if (atCho >= 0) scored.push([100 + atCho, it]);
  }
  return scored.sort((a, b) => a[0] - b[0]).map(([, it]) => it);
}

/** 화면이 고칠 수 있는 칸. `file` 은 바꿀 수 없음 (경로) */
const PATCH_KEYS = ['name', 'vol', 'slot', 'group', 'emoji', 'fav', 'wheel'] as const;

/** 폴더 밖을 가리키지 않는 파일 이름 하나 */
export function isPlainName(file: unknown): file is string {
  return typeof file === 'string' && file.length > 0 && file === basename(file) && file !== '.' && file !== '..';
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 60) || 'sound';
}

export function defaultVoiceHome(): string {
  const appData = process.env.APPDATA;
  return appData ? join(appData, 'KarmoMaid', 'karmo-voice') : join(homedir(), '.karmo-maid', 'karmo-voice');
}

/** 옛 Python 판 폴더. `KARMO_VOICE_LEGACY` 로 바꿀 수 있음 */
export function defaultLegacyDir(): string {
  return process.env.KARMO_VOICE_LEGACY ?? join(homedir(), 'repos', 'karmoddrine', 'tts-mic');
}

export class VoiceStore {
  readonly home: string;
  readonly soundsDir: string;
  readonly cacheDir: string;
  items: Sound[] = [];
  config: VoiceConfig = { ...DEFAULT_CONFIG };
  phrases: string[] = [...DEFAULT_PHRASES];

  constructor(home: string = defaultVoiceHome(), legacyDir: string | null = defaultLegacyDir()) {
    this.home = home;
    this.soundsDir = join(home, 'sounds');
    this.cacheDir = join(home, 'cache');
    mkdirSync(this.soundsDir, { recursive: true });
    mkdirSync(this.cacheDir, { recursive: true });
    if (legacyDir !== null && !existsSync(join(home, 'soundboard.json'))) this.importLegacy(legacyDir);
    this.load();
  }

  /** 옛 Python 판에서 한 번 복사. 원본은 그대로 둠 (TTS 마이크 은퇴 전까지 같이 씀) */
  importLegacy(dir: string): number {
    const board = join(dir, 'soundboard.json');
    if (!existsSync(board)) return 0;
    const items = readJson<Partial<Sound>[]>(board, []);
    let copied = 0;
    for (const it of items) {
      if (!isPlainName(it.file)) continue;
      const from = join(dir, 'sounds', it.file);
      if (existsSync(from)) {
        copyFileSync(from, join(this.soundsDir, it.file));
        copied++;
      }
    }
    writeFileSync(join(this.home, 'soundboard.json'), JSON.stringify(items, null, 1));
    const cfg = readJson<Partial<VoiceConfig> & { voice?: string }>(join(dir, 'config.json'), {});
    if (cfg.voice && LEGACY_VOICES[cfg.voice]) cfg.voice = LEGACY_VOICES[cfg.voice];
    // 옛 창 자리는 Tk 기준이라 버림
    delete cfg.x;
    delete cfg.y;
    writeFileSync(join(this.home, 'config.json'), JSON.stringify({ ...DEFAULT_CONFIG, ...cfg }, null, 1));
    const phrases = join(dir, 'phrases.txt');
    if (existsSync(phrases)) copyFileSync(phrases, join(this.home, 'phrases.txt'));
    return copied;
  }

  load(): void {
    const raw = readJson<Partial<Sound>[]>(join(this.home, 'soundboard.json'), []);
    const known = new Set<string>();
    this.items = [];
    for (const r of raw) {
      if (!isPlainName(r.file) || !existsSync(join(this.soundsDir, r.file))) continue;
      known.add(r.file);
      this.items.push(this.normalize(r));
    }
    // 폴더에 직접 넣은 파일도 목록에 붙임
    for (const f of readdirSync(this.soundsDir).sort()) {
      if (known.has(f) || !AUDIO_EXT.has(extname(f).toLowerCase())) continue;
      this.items.push(this.normalize({ file: f, name: basename(f, extname(f)).replace(/^\d+\s*/, '') }));
    }
    this.config = { ...DEFAULT_CONFIG, ...readJson<Partial<VoiceConfig>>(join(this.home, 'config.json'), {}) };
    const phraseFile = join(this.home, 'phrases.txt');
    if (existsSync(phraseFile)) {
      const lines = readFileSync(phraseFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length > 0) this.phrases = lines;
    }
  }

  private normalize(r: Partial<Sound>): Sound {
    const base: Sound = {
      file: r.file as string,
      name: r.name ?? basename(r.file as string, extname(r.file as string)),
      vol: typeof r.vol === 'number' ? r.vol : 100,
      slot: typeof r.slot === 'number' ? r.slot : 0,
      group: r.group || '밈',
      emoji: '',
      fav: r.fav === true,
      wheel: typeof r.wheel === 'number' ? r.wheel : 0,
    };
    base.emoji = r.emoji || defaultEmoji(base);
    return base;
  }

  save(): void {
    writeFileSync(join(this.home, 'soundboard.json'), JSON.stringify(this.items, null, 1));
  }

  saveConfig(patch: Partial<VoiceConfig>): VoiceConfig {
    this.config = { ...this.config, ...patch };
    writeFileSync(join(this.home, 'config.json'), JSON.stringify(this.config, null, 1));
    return this.config;
  }

  savePhrases(lines: string[]): void {
    this.phrases = lines.map((l) => l.trim()).filter(Boolean);
    writeFileSync(join(this.home, 'phrases.txt'), this.phrases.join('\n') + '\n');
  }

  groups(): string[] {
    const seen: string[] = [];
    for (const it of this.items) if (!seen.includes(it.group)) seen.push(it.group);
    return seen;
  }

  find(file: string): Sound | undefined {
    return this.items.find((it) => it.file === file);
  }

  path(it: Sound): string {
    return join(this.soundsDir, it.file);
  }

  /** 휠 8칸. 지정한 칸 먼저, 빈칸은 즐겨찾기, 그다음 단축키, 그다음 나머지 순서로 채움 */
  wheelItems(): Sound[] {
    const cells: Array<Sound | undefined> = new Array(8).fill(undefined);
    for (const it of this.items) if (it.wheel >= 1 && it.wheel <= 8) cells[it.wheel - 1] = it;
    const used = new Set(cells.filter(Boolean));
    const rest = [
      ...this.items.filter((it) => it.fav),
      ...this.items.filter((it) => it.slot > 0).sort((a, b) => a.slot - b.slot),
      ...this.items,
    ];
    for (let i = 0; i < 8; i++) {
      if (cells[i]) continue;
      const next = rest.find((it) => !used.has(it));
      if (!next) break;
      cells[i] = next;
      used.add(next);
    }
    return cells.filter((c): c is Sound => c !== undefined);
  }

  /** 소리 하나 고치기. 단축키와 휠 칸은 한 소리만 가짐 */
  update(file: string, patch: Partial<Omit<Sound, 'file'>>): Sound | null {
    const it = this.find(file);
    if (!it) return null;
    if (typeof patch.slot === 'number' && patch.slot > 0) {
      for (const o of this.items) if (o !== it && o.slot === patch.slot) o.slot = 0;
    }
    if (typeof patch.wheel === 'number' && patch.wheel > 0) {
      for (const o of this.items) if (o !== it && o.wheel === patch.wheel) o.wheel = 0;
    }
    for (const key of PATCH_KEYS) {
      if (patch[key] !== undefined) (it as unknown as Record<string, unknown>)[key] = patch[key];
    }
    this.save();
    return it;
  }

  move(file: string, step: number): void {
    const i = this.items.findIndex((it) => it.file === file);
    const j = i + step;
    if (i < 0 || j < 0 || j >= this.items.length) return;
    [this.items[i], this.items[j]] = [this.items[j], this.items[i]];
    this.save();
  }

  remove(file: string): void {
    const it = this.find(file);
    if (!it) return;
    this.items = this.items.filter((o) => o !== it);
    try {
      unlinkSync(this.path(it));
    } catch {
      /* 이미 없음 */
    }
    this.save();
  }

  addBytes(name: string, data: Buffer, group: string, ext = '.mp3'): Sound {
    let file = `${safeName(name)}${ext}`;
    for (let n = 2; existsSync(join(this.soundsDir, file)); n++) file = `${safeName(name)} ${n}${ext}`;
    const tmp = join(this.soundsDir, `${file}.part`);
    writeFileSync(tmp, data);
    renameSync(tmp, join(this.soundsDir, file));
    const it = this.normalize({ file, name, group });
    this.items.push(it);
    this.save();
    return it;
  }
}
