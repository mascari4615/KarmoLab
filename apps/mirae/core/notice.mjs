// 공지 글 (HTML) 을 빈 줄 없는 줄들로
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'", middot: '·', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', times: '×', tilde: '~' },
  code = (k) => (/^#x/i.test(k) ? parseInt(k.slice(2), 16) : /^#\d/.test(k) ? +k.slice(1) : NaN),
  char = (k) => ENT[k] ?? (code(k) > 0 && code(k) < 0x110000 ? String.fromCodePoint(code(k)) : null);
export const lines = (html) =>
  html
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (m, k) => char(k) ?? m)
    .replace(/[ \t\u00a0\u200b]+/g, ' ')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
