// data.json 을 index.html 안에 넣어 한 파일로. 화면과 자료의 날짜가 어긋날 일이 없게
import fs from 'node:fs';
import path from 'node:path';
export function page(data) {
  const html = fs.readFileSync(new URL('./page/index.html', import.meta.url), 'utf8'),
    out = html.replace(/\/\*DATA\*\/\s*null/, () => JSON.stringify(data).replace(/</g, '\\u003c'));
  if (out === html) throw new Error('index.html 에 자료를 넣을 자리가 없음');
  return out;
}
if (path.basename(process.argv[1] ?? '') === 'page.mjs') {
  // 화면만 고칠 때: 받아 둔 dist/data.json 으로 다시 만듦
  const dist = new URL('./dist/', import.meta.url);
  fs.writeFileSync(new URL('index.html', dist), page(JSON.parse(fs.readFileSync(new URL('data.json', dist)))));
}
