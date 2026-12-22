/* 북마크 방의 항목은 하나하나가 카드. 여기는 그중 직접 쓰는 것 (작업, 메모).
   원본은 private memo 의 `cards/<이름>.md`. 생성 파일을 거치지 않고 바로 읽어, 작업 상태를 고치면 다음 열기에 반영.
   memo 의 나머지 문서도 그 자체가 카드. 목록 (`data/cards/index.json`) 만 받고 본문은 열 때 원본에서 읽음.
   `cards/links/` 의 링크 줄은 summary.json 에 이미 있어 여기서는 안 읽음. */
import type { DashRepoWrite } from './kit';

export type CardItem = {
  id: string;
  src: 'task' | 'memo';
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

/* 비공개 저장소의 그림은 주소로 못 걸어 받아서 data 주소로 바꿈. 거둘 것이 없음 */
function dataUrl(blob: Blob): Promise<string> {
  return new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}
const pictures = new Map<string, Promise<string>>();
export function cardPicture(repo: DashRepoWrite, path: string): Promise<string> {
  let url = pictures.get(path);
  if (!url) {
    url = repo.readBlob ? repo.readBlob(path).then(dataUrl).catch(() => { pictures.delete(path); return ''; }) : Promise.resolve('');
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
    src: 'memo',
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
    const files = (await repo.list(DIR)).filter((e) => e.type === 'file' && e.name.endsWith('.md') && e.name !== 'README.md');
    const items: CardItem[] = documents ?? [];
    let missed = 0;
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
