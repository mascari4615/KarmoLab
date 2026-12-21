/* 북마크 방의 카드 출처.
   원본은 private memo 의 `cards/<이름>.md`. 생성 파일을 거치지 않고 바로 읽어, 작업 상태를 고치면 다음 열기에 반영.
   `cards/links/` 의 링크 줄은 summary.json 에 이미 있어 여기서는 안 읽음. */
import type { DashRepoWrite } from './kit';

export type CardItem = {
  id: string;
  src: 'card';
  url: string;
  label: string;
  subhead: string;
  addedAt: string;
  recordedAt: string;
  note: string;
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
    src: 'card',
    url: /^https?:\/\//.test(meta.source || '') ? meta.source : BLOB + path,
    label: (meta.status ? '[' + meta.status + '] ' : '') + meta.title,
    subhead: KIND[meta.type] || meta.type,
    addedAt: added,
    recordedAt: added,
    note: match[2].trim().split('\n').find((line) => line && !line.startsWith('#')) || '',
    axes: { intent: [], deck: list(meta.decks), topic: list(meta.tags), status: 'tagged' },
  };
}

/** 카드를 못 읽어도 북마크 방은 그려야 하므로 실패는 빈 목록 */
export async function loadCardItems(repo: DashRepoWrite): Promise<CardItem[]> {
  try {
    const files = (await repo.list(DIR)).filter((e) => e.type === 'file' && e.name.endsWith('.md') && e.name !== 'README.md');
    const items = await Promise.all(files.map((e) => repo.readText(e.path).then((raw) => parseCardItem(e.path, raw)).catch(() => null)));
    return items.filter((it): it is CardItem => !!it);
  } catch {
    return [];
  }
}
