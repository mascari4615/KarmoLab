/* 북마크 방의 항목은 하나하나가 카드. 여기는 그중 직접 쓰는 것 (작업, 메모).
   원본은 private memo 의 `cards/<이름>.md`. 생성 파일을 거치지 않고 바로 읽어, 작업 상태를 고치면 다음 열기에 반영.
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
  /** 받은 그림. 표지는 목록을 만들 때, 나머지는 상세를 열 때 채움 */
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

/** 표지는 방을 그린 뒤에 채움. 받는 동안 일반 북마크가 기다리지 않게 */
export async function loadCardCovers(repo: DashRepoWrite, items: CardItem[], painted: () => void): Promise<void> {
  const left = items.filter((it) => it.images.length);
  for (let i = 0; i < left.length; i += LIMIT) {
    await Promise.all(left.slice(i, i + LIMIT).map(async (it) => {
      const cover = await cardPicture(repo, it.images[0]);
      if (cover && !it.media) it.media = { kind: 'memo', photos: [{ url: cover }] };
    }));
    painted();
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
    const files = (await repo.list(DIR)).filter((e) => e.type === 'file' && e.name.endsWith('.md') && e.name !== 'README.md');
    const items: CardItem[] = [];
    let missed = 0;
    for (let i = 0; i < files.length; i += LIMIT) {
      const read = await Promise.all(files.slice(i, i + LIMIT).map((e) => repo.readText(e.path).then((raw) => parseCardItem(e.path, raw)).catch(() => null)));
      for (const it of read) if (it) items.push(it); else missed++;
    }
    return { items, events, failed: missed ? missed + '장 못 읽음' : '' };
  } catch {
    return { items: [], events, failed: '목록 못 읽음' };
  }
}
