/**
 * Myinstants 검색과 받기 (Python 판 `soundboard.search`, `fetch` 이식)
 *
 * - 결과 없음은 사이트가 404 로 답함. 오류가 아니라 빈 목록
 * - 그 밖의 실패는 이유를 담은 Error
 */
const BASE = 'https://www.myinstants.com';
const RESULT = /play\('(\/media\/sounds\/[^']+?\.mp3)'[^>]*?title="Play ([\s\S]*?) sound"/g;
const UA = 'Mozilla/5.0';

export interface FoundSound {
  title: string;
  url: string;
}

function unescapeHtml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** 검색 결과 페이지에서 소리 목록 뽑기. 시험이 쓰도록 따로 둠 */
export function parseResults(page: string, limit = 24): FoundSound[] {
  const out: FoundSound[] = [];
  const seen = new Set<string>();
  for (const m of page.matchAll(RESULT)) {
    const path = m[1];
    if (seen.has(path)) continue;
    seen.add(path);
    out.push({ title: unescapeHtml(m[2]).trim(), url: BASE + path });
    if (out.length >= limit) break;
  }
  return out;
}

export async function searchMyinstants(query: string, limit = 24): Promise<FoundSound[]> {
  const url = `${BASE}/en/search/?name=${encodeURIComponent(query)}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { 'user-agent': UA } });
  } catch (e) {
    throw new Error(`Myinstants 연결 실패 (${e instanceof Error ? e.message : String(e)})`);
  }
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Myinstants 응답 ${res.status}`);
  return parseResults(await res.text(), limit);
}

/** 소리 파일 받기. Myinstants 주소만 받음 */
export async function fetchSound(url: string): Promise<Buffer> {
  if (!url.startsWith(`${BASE}/media/`)) throw new Error('Myinstants 소리 주소가 아님');
  const res = await fetch(url, { headers: { 'user-agent': UA } });
  if (!res.ok) throw new Error(`받기 실패 ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
