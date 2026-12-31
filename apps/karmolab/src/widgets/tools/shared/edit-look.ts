/** 편집 도구 안쪽 모양 (css/edit.css). 도구를 열 때 그때 받음 */
const HREF = '/apps/karmolab/css/edit.min.css';

let ready: Promise<void> | null = null;

/** 모양을 받은 뒤. 못 받아도 도구는 엶 */
export function editCss(): Promise<void> {
  ready ??= new Promise<void>((done) => {
    /* 도구 장은 문서에 이미 걸려 있음 (gen-tool-pages) */
    if (document.querySelector<HTMLLinkElement>(`link[rel=stylesheet][href="${HREF}"]`)?.sheet) {
      done();
      return;
    }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = HREF;
    link.onload = link.onerror = () => done();
    document.head.appendChild(link);
  });
  return ready;
}

/** 이 도구의 화면에 모양을 입힘. 남의 화면 안 (흐름 등) 이면 그 칸만 */
export function editLook(id: string, container: HTMLElement): void {
  const page = container.closest<HTMLElement>('.tool-page');
  (page?.id === 'page-' + id ? page : container).classList.add('ke-look');
}

/** 도구 하나만의 규칙. 마스코트의 `Mdd.injectCSS` 는 도구 장에서 늦게 와 그 사이 맨 모양이 보임 */
export function editStyle(id: string, css: string): void {
  const name = 'ke-style-' + id;
  if (document.getElementById(name)) return;
  const el = document.createElement('style');
  el.id = name;
  el.textContent = css;
  document.head.appendChild(el);
}
