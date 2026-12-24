/** 한글 식별자 세기. `audit-identifier-lang` (저장소 전체) 과 `audit-pushed-text` (밀 커밋) 가 같이 씀 */
import path from 'node:path';

const HANGUL = /[가-힣]/;
const EXTS = new Set(['.js', '.mjs', '.cjs', '.ts', '.tsx']);

/* 생성물, 외부 코드는 세지 않는다. 사람이 이름을 짓는 자리가 아니다. */
const SKIP = [
  /(^|\/)node_modules\//,
  /(^|\/)dist\//,
  /(^|\/)_site\//,
  /(^|\/)target\//,
  /(^|\/)assets\/js\/dist\//,
  /\.min\.(js|mjs)$/,
  /(^|\/)apps\/karmolab\/js\//, /* 빌드 산출물 */
];

/** 이름을 세는 파일인가 (저장소 뿌리 기준 경로) */
export const countsNames = (rel) => EXTS.has(path.extname(rel)) && !SKIP.some((re) => re.test(rel));

/** `[{ line, name }]`. `ts` 는 부르는 쪽이 빌려 온 TypeScript 파서 */
export function hangulIdentifiers(ts, rel, src) {
  if (!HANGUL.test(src)) return []; /* 대부분 여기서 끝난다. 파싱은 필요한 파일에만 */
  const hits = [];
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, /* setParentNodes */ false, ts.ScriptKind.TSX);
  const visit = (node) => {
    /* 이름을 담는 노드만 본다. 문자열 리터럴로 쓴 속성 이름(`{'가': 1}`)은 자료로 보고 넘긴다.
       그건 이름을 지은 것이 아니라 값을 적은 것이다. */
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
      const name = node.escapedText?.toString() ?? node.text ?? '';
      if (HANGUL.test(name)) hits.push({ line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, name });
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sf, visit);
  return hits;
}
