/**
 * 입체 판을 자판과 화면낭독기로 고르는 길. 카드 상 (`card-stage.ts`) 과 바둑판 (`three-board.ts`) 이 함께 씀
 *
 * 입체는 그림판 하나라 껍데기의 화살표와 Enter (`arcade.ts` 키로 논다) 가 고를 단추가 없었음.
 * 고를 수 있는 자리마다 투명 단추를 얹음 (한붓그리기와 같은 길). 마우스는 통과시켜 끌기와 누르기는 그림판이 그대로 받음
 */
import { Vector3, type PerspectiveCamera } from '/packages/3d/vendor/three.module.min.js';

export interface KeySpot {
  id: string;
  /** 읽어 줄 이름 */
  name: string;
  /** 상 위 자리 */
  x: number;
  z: number;
}

export interface StageKeys {
  set(spots: KeySpot[]): void;
  /** 단추를 지금 카메라에서 보이는 자리로. 그린 뒤마다 불러도 됨 (바뀐 게 없으면 아무 일도 안 함) */
  place(): void;
  dispose(): void;
}

/** @param size 자리 하나의 폭과 깊이, 그리고 높이 */
export function mountStageKeys(host: HTMLElement, camera: PerspectiveCamera, size: { w: number; d: number; y: number }, pick: (id: string) => void): StageKeys {
  const box = document.createElement('div');
  box.className = 'ac-stagekeys';
  host.appendChild(box);
  box.addEventListener('click', (ev) => {
    const id = (ev.target as HTMLElement).closest<HTMLElement>('button')?.dataset.id;
    if (id) pick(id);
  });
  let spots: KeySpot[] = [];
  let placed = '';
  const p = new Vector3();
  return {
    set(next) {
      /* 요소는 다시 씀. 새로 만들면 짚고 있던 초점이 날아감 */
      while (box.children.length > next.length) box.lastElementChild?.remove();
      while (box.children.length < next.length) {
        const b = document.createElement('button');
        b.type = 'button';
        box.appendChild(b);
      }
      next.forEach((k, i) => {
        const b = box.children[i] as HTMLButtonElement;
        b.dataset.id = k.id;
        b.dataset.x = String(k.x);
        b.dataset.z = String(k.z);
        b.setAttribute('aria-label', k.name);
      });
      if (next.length !== spots.length || next.some((k, i) => k.x !== spots[i].x || k.z !== spots[i].z)) placed = '';
      spots = next;
    },
    place() {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h || !spots.length) return;
      camera.updateMatrixWorld();
      const now = [w, h, camera.aspect, ...camera.matrixWorld.elements].map((n) => n.toFixed(3)).join();
      if (now === placed) return;
      placed = now;
      spots.forEach((k, i) => {
        const xs: number[] = [];
        const ys: number[] = [];
        for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          p.set(k.x + (dx * size.w) / 2, size.y, k.z + (dz * size.d) / 2).project(camera);
          xs.push(((p.x + 1) / 2) * w);
          ys.push(((1 - p.y) / 2) * h);
        }
        const left = Math.min(...xs);
        const top = Math.min(...ys);
        (box.children[i] as HTMLElement).style.cssText =
          `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${(Math.max(...xs) - left).toFixed(1)}px;height:${(Math.max(...ys) - top).toFixed(1)}px`;
      });
    },
    dispose: () => box.remove()
  };
}
