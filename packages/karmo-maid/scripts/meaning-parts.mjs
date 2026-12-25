/**
 * 뜻 기억의 라이브러리를 이루는 꾸러미 목록을 package-lock.json 에서 뽑음. pack.mjs 가 묶음에 담고,
 * 쓰는 PC 는 처음 필요할 때 이 버전과 해시 그대로 받음 (`src/memory/meaning-library.ts`)
 */

/** Node 에서 글만 잴 때 안 부르는 것. 브라우저용, 설치할 때만 쓰는 것, 그림용 wasm */
const UNUSED = new Set(['onnxruntime-web', 'adm-zip', 'global-agent', '@img/sharp-wasm32']);

export function partsFrom(lock, name = '@huggingface/transformers') {
  const all = lock.packages;
  /** Node 가 찾는 순서대로 가까운 node_modules 부터 */
  const place = (from, wanted) => {
    for (let at = from; ;) {
      const path = `${at === '' ? '' : `${at}/`}node_modules/${wanted}`;
      if (all[path] !== undefined) return path;
      if (at === '') return null;
      const up = at.lastIndexOf('/node_modules/');
      at = up < 0 ? '' : at.slice(0, up);
    }
  };
  const parts = new Map();
  const follow = (from, wanted) => {
    if (UNUSED.has(wanted)) return;
    const path = place(from, wanted);
    if (path === null || parts.has(path)) return;
    const { resolved, integrity, os, cpu, dependencies, optionalDependencies } = all[path];
    if (!resolved?.startsWith('https://registry.npmjs.org/') || !integrity?.startsWith('sha512-')) throw new Error(`주소나 해시가 없음 ${path}`);
    parts.set(path, { path, url: resolved, integrity, os, cpu });
    for (const next of Object.keys({ ...dependencies, ...optionalDependencies })) follow(path, next);
  };
  follow('', name);
  if (parts.size === 0) throw new Error(`package-lock.json 에 ${name} 이 없음`);
  return [...parts.values()];
}
