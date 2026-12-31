/* 북마크 방의 항목은 하나하나가 카드. 여기는 그중 직접 쓰는 것 (작업, 메모).
   원본은 private memo 의 `cards/<이름>.md`. 생성 파일을 거치지 않고 바로 읽어, 작업 상태를 고치면 다음 열기에 반영.
   memo 의 나머지 문서도 그 자체가 카드. 목록 (`data/cards/index.json`) 만 받고 본문은 열 때 원본에서 읽음.
   사실 카드는 `cards/decks/<이름>.md` 의 한 줄이 한 장 (읽는 규칙은 memo `scripts/cards/deck.mjs` 와 같음).
   `cards/links/` 의 링크 줄은 summary.json 에 이미 있어 여기서는 안 읽음. */
import type { DashRepoWrite } from './kit';

export type CardItem = {
  id: string;
  src: 'task' | 'memo' | 'doc';
  url: string;
  label: string;
  subhead: string;
  addedAt: string;
  recordedAt: string;
  note: string;
  /** memo 안 그림 경로. 첫 장이 표지 */
  images: string[];
  /** 문서 카드의 원본 경로. 본문을 아직 안 읽었으면 `unread` 이고 `note` 는 첫머리만 */
  path?: string;
  unread?: boolean;
  /** 받은 그림. 표지는 카드를 그릴 때, 나머지는 상세를 열 때 채움 */
  media?: { kind: 'memo'; photos: Array<{ url: string }> };
  /** 덱은 카드 묶음 (한 카드가 여러 덱), 태그는 북마크의 주제 축과 같은 것 */
  axes: { intent: string[]; deck: string[]; topic: string[]; status: string };
  /** 덱 파일의 한 줄 */
  fact?: boolean;
  /** 본문에 사용자가 한 말이 있음. 없으면 AI 해석이라 OK 나 아님을 기다림 */
  said?: boolean;
  /** 사용자에게 묻는 카드 (`### 물음`). 말이 있어도 OK 나 아님을 기다림 */
  ask?: boolean;
  /** 뒤집힌 카드 */
  old?: boolean;
  order?: string;
  /** 덱 안의 갈래 (`### 제목`) */
  part?: string;
  /** memo 의 원본 문서. 카드가 아니라 카드의 원본이라 "문서" 를 켜거나 찾을 때만 보임 */
  doc?: boolean;
};

const DIR = 'cards';
const BLOB = 'https://github.com/mascari4615/memo/blob/main/';
const list = (value = ''): string[] => value.replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);
const KIND: Record<string, string> = { task: '작업', memo: '메모', link: '링크', canon: '정본', decision: '결정' };

export function parseCardItem(path: string, raw: string): CardItem | null {
  const match = raw.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return null;
  const meta: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const pair = line.match(/^(\w+):\s*(.*)$/);
    if (pair) meta[pair[1]] = pair[2].trim();
  }
  if (!meta.id || !meta.title || !meta.type) return null;
  const added = meta.added || meta.measured || '';
  return {
    id: 'card:' + meta.id,
    src: meta.type === 'task' ? 'task' : 'memo',
    url: /^https?:\/\//.test(meta.source || '') ? meta.source : BLOB + path,
    label: (meta.status ? '[' + meta.status + '] ' : '') + meta.title,
    subhead: KIND[meta.type] || meta.type,
    addedAt: added,
    recordedAt: added,
    note: match[2].trim(),
    images: list(meta.images),
    axes: { intent: [], deck: list(meta.decks), topic: list(meta.tags), status: 'tagged' },
  };
}

const FACT = /^- (~~)?(.*?)(?:~~)?(?: \^([a-z0-9]{5}))?$/;
const SAID = /^사용자.*"[^"]+"/m;

/**
 * 덱 파일. 맨 앞 칸의 `- ` 한 줄이 카드, 들여 쓴 줄은 본문, `## 날짜` 는 들어온 날, `### 갈래` 는 태그, `~~글~~` 은 뒤집힌 카드
 * 표식 (`^k3f9x`) 없는 줄은 판정을 붙일 데가 없어 missed 로 셈
 */
export function parseDeck(path: string, raw: string): { cards: CardItem[]; missed: number } {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const meta: Record<string, string> = {};
  let at = 0;
  if (lines[0] === '---') {
    for (at = 1; at < lines.length && lines[at] !== '---'; at++) {
      const pair = lines[at].match(/^(\w+):\s*(.*)$/);
      if (pair) meta[pair[1]] = pair[2].trim();
    }
    at++;
  }
  const named = list(meta.decks);
  const deck = named.length ? named : [meta.title].filter(Boolean);
  const cards: CardItem[] = [];
  let card: CardItem | null = null, day = meta.added || '', topic: string[] = [], missed = 0;
  for (; at < lines.length; at++) {
    const line = lines[at];
    const start = line.match(FACT);
    if (start) {
      card = { id: 'card:' + start[3], src: 'memo', url: BLOB + path + '?plain=1#L' + (at + 1), label: start[2].trim(), subhead: '', addedAt: day, recordedAt: day, note: '', images: [],
        axes: { intent: [], deck, topic, status: 'tagged' }, fact: true, ask: topic[0] === '물음', part: topic[0] || '', old: !!start[1], order: path + ':' + String(at).padStart(5, '0') };
      if (start[3] && card.label) cards.push(card); else missed++;
    } else if (card && (!line.trim() || /^\s{2}/.test(line))) card.note += line.replace(/^\s{2}/, '') + '\n';
    else {
      card = null;
      day = line.match(/^## (\d{4}-\d{2}-\d{2})/)?.[1] || day;
      if (line.startsWith('#')) topic = [line.match(/^### (.+)/)?.[1].trim() || ''].filter(Boolean);
    }
  }
  for (const c of cards) {
    /* memo 안 그림은 카드의 그림 칸으로 */
    c.note = documentBody(path, c.note.replace(/!\[[^\]]*\]\(([^)\s]+)\)\n?/g, (all, target: string) => {
      if (/^[a-z]+:/i.test(target)) return all;
      c.images.push(decodeURIComponent(new URL(target, 'https://memo/' + path).pathname.slice(1)));
      return '';
    }));
    c.said = SAID.test(c.note);
  }
  return { cards, missed };
}

/* 비공개 저장소의 그림은 주소로 못 걸어 받아서 화면 안 주소로 바꿈. 화면이 닫힐 때까지 두고 쓰므로 거두지 않음
   GitHub 은 종류를 안 알려 줘 파일 이름으로 붙임 */
const TYPES: Record<string, string> = { svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };
const pictureUrl = (path: string, blob: Blob): string => URL.createObjectURL(new Blob([blob], { type: TYPES[path.split('.').pop()!.toLowerCase()] || blob.type }));
const pictures = new Map<string, Promise<string>>();
export function cardPicture(repo: DashRepoWrite, path: string): Promise<string> {
  let url = pictures.get(path);
  if (!url) {
    url = repo.readBlob ? repo.readBlob(path).then((blob) => pictureUrl(path, blob)).catch(() => { pictures.delete(path); return ''; }) : Promise.resolve('');
    pictures.set(path, url);
  }
  return url;
}

/* 문서 안 상대 링크는 GitHub 주소로. 그림은 상세의 그림 칸에 따로 나오므로 글에서는 링크만 */
export function documentBody(path: string, raw: string): string {
  const text = raw.replace(/\r\n/g, '\n').replace(/^\uFEFF?(---\n[\s\S]*?\n---\n)?/, '').trim().replace(/^# .*\n+/, '');
  const base = BLOB + path;
  return text.replace(/(!?)\[([^\]]*)\]\(([^)\s]+)\)/g, (all, bang: string, label: string, target: string) => {
    if (/^([a-z]+:|#)/i.test(target)) return all;
    let url: string;
    try { url = new URL(target, base).href; } catch { return all; }
    return '[' + (bang ? '그림: ' : '') + (label || target) + '](' + url + ')';
  });
}

type Indexed = { p: string; t: string; d?: string[]; a?: string; g?: string[]; s?: string; i?: string[] };
const INDEX = 'data/cards/index.json';

export function indexedCard(row: Indexed): CardItem {
  return {
    id: 'card:' + row.p,
    src: 'doc',
    doc: true,
    url: BLOB + row.p.replace(/ /g, '%20'),
    label: row.t,
    subhead: '문서',
    addedAt: row.a || '',
    recordedAt: row.a || '',
    note: row.s || '',
    images: row.i || [],
    path: row.p,
    unread: true,
    axes: { intent: [], deck: row.d || [], topic: row.g || [], status: 'tagged' },
  };
}

/** 목록이 아직 없으면 null. 그때는 `cards/` 를 통째로 읽던 방식 그대로 */
async function loadIndex(repo: DashRepoWrite): Promise<CardItem[] | null> {
  try {
    return (await repo.readJson<{ cards?: Indexed[] }>(INDEX)).cards?.map(indexedCard) ?? null;
  } catch (e) {
    if ((e as { kind?: string }).kind === 'notfound') return null;
    throw e;
  }
}

/** 동시에 읽을 카드 수 */
const LIMIT = 8;
/** 직접 쓰는 카드에 화면에서 한 판정 모음 (생성기가 씀) */
const EVENTS = 'data/bookmarks/card-events.json';

/** 카드를 못 읽어도 북마크 방은 그려야 함. 못 읽은 것은 failed 로 상태 줄에 알림 (없는 것과 구별) */
export async function loadCardItems(repo: DashRepoWrite): Promise<{ items: CardItem[]; events: unknown[]; failed: string }> {
  let events: unknown[] = [];
  try {
    events = (await repo.readJson<{ events?: unknown[] }>(EVENTS)).events || [];
  } catch (e) {
    /* 파일이 아직 없는 것은 정상. 못 읽은 채 카드를 보이면 다음 누름이 앞 판정을 덮어씀 */
    if ((e as { kind?: string }).kind !== 'notfound') return { items: [], events, failed: '판정을 못 읽어 숨김' };
  }
  try {
    const documents = await loadIndex(repo);
    const md = (entries: Awaited<ReturnType<DashRepoWrite['list']>>) => entries.filter((e) => e.type === 'file' && e.name.endsWith('.md') && e.name !== 'README.md');
    const here = await repo.list(DIR);
    const files = md(here);
    const items: CardItem[] = documents ?? [];
    let missed = 0;
    const decks = here.some((e) => e.type === 'dir' && e.name === 'decks') ? md(await repo.list(DIR + '/decks')) : [];
    for (let i = 0; i < decks.length; i += LIMIT) {
      const read = await Promise.all(decks.slice(i, i + LIMIT).map((e) => repo.readText(e.path).then((raw) => parseDeck(e.path, raw)).catch(() => ({ cards: [], missed: 1 }))));
      for (const got of read) { items.push(...got.cards); missed += got.missed; }
    }
    for (let i = 0; i < files.length; i += LIMIT) {
      const read = await Promise.all(files.slice(i, i + LIMIT).map((e) => repo.readText(e.path).then((raw) => ({ raw, card: parseCardItem(e.path, raw) })).catch(() => null)));
      for (const got of read) {
        if (!got?.card) { missed++; continue; }
        /* 목록이 있으면 문서를 베껴 묶은 카드 (`docs:`) 는 겹치므로 뺌 */
        if (!documents || !/^docs:/m.test(got.raw)) items.push(got.card);
      }
    }
    return { items, events, failed: missed ? missed + '장 못 읽음' : '' };
  } catch {
    return { items: [], events, failed: '목록 못 읽음' };
  }
}
