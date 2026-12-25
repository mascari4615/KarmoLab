// 공지 글 (HTML) 을 빈 줄 없는 줄들로
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
export const lines = (html) =>
  html
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (m, k) => ENT[k] ?? m)
    .replace(/[ \t\u00a0\u200b]+/g, ' ')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
