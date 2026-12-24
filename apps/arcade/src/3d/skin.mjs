/**
 * 캐릭터 스킨. 여덟 자리 (0 딸기 ~ 7 고양이) 는 그대로 두고 생김새만 통째로 갈아끼움
 * 스킨 하나는 make(i) 가 사람 하나를 돌려주는 함수. 사람은 who.mjs 의 person() 이 돌려주는 것과 같은 모양이면 됨
 */
import { CAST, person } from './cast.mjs';
import { DOLLS, doll } from './doll.mjs';

export const SKINS = [
  { name: '아이들', make: (i) => doll(DOLLS[i]) },
  { name: '탈', make: (i) => person(CAST[i]) },
];
let now = 0;
export const setSkin = (n) => { now = ((n % SKINS.length) + SKINS.length) % SKINS.length; };
/** 장면 하나에 나오는 사람들. 매번 hide() 로 다 치우고 get(i) 로 이번에 나올 사람만 꺼냄 */
export class Folk {
  /** scale 은 키, tint 는 밤 장면처럼 전체에 입히는 색, init(p) 은 처음 만들 때 한 번 (손에 물건 쥐여 주기 등) */
  constructor(scene, { scale = 1, tint, init } = {}) {
    Object.assign(this, { scene, scale, tint, init, all: new Map() });
  }

  hide() {
    for (const p of this.all.values()) p.g.visible = false;
  }

  /** i 번 사람을 차렷 자세로. 한 장면에 같은 사람이 둘 필요하면 slot 을 다르게 */
  get(i, slot = 0) {
    const key = `${now}.${i}.${slot}`;
    let p = this.all.get(key);
    if (!p) {
      p = SKINS[now].make(i);
      if (this.tint) p.g.traverse((x) => x.material?.color?.set(this.tint));
      this.init?.(p, i);
      this.scene.add(p.g);
      this.all.set(key, p);
    }
    p.g.visible = true;
    p.g.position.set(0, 0, 0);
    p.g.rotation.set(0, 0, 0);
    p.g.scale.setScalar(this.scale);
    p.hips.position.set(0, p.base, 0);
    p.hips.rotation.set(0, 0, 0);
    p.head.rotation.set(0, 0, 0);
    for (const a of p.arms) { a.a.rotation.set(0, 0, 0); a.b.rotation.set(0, 0, 0); }
    for (const l of p.legs) l.a.rotation.set(0, 0, 0);
    p.face('open', 'smile');
    return p;
  }
}
