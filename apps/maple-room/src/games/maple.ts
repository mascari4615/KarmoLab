/**
 * 메이플 어댑터. NexonMapleClient 를 감싸 위임만 함 (로직은 옮기지 않음).
 * 하루 호출 예산과 방 몫 meter, 429 재시도는 클라이언트 안쪽 그대로
 */
import type { NexonMapleClient } from '../collect/nexon.ts';
import { formatPct } from '../derive/common.ts';
import type { GameAdapter } from './adapter.ts';

/** ocid 앞 몇 자를 방 안 멤버 키로 쓰나 (저장된 멤버 id 와 같은 규칙) */
const MEMBER_KEY_LENGTH = 12;

export function createMapleAdapter(client: NexonMapleClient): GameAdapter {
  return {
    id: 'maple',
    displayName: '메이플스토리',
    get hasKey() {
      return client.hasKey;
    },
    supportsBackfill: true,
    get callsLeft() {
      return client.callsLeft;
    },
    async resolveId(nick, meter) {
      const found = await client.ocidOrMissing(nick, meter);
      if (found === null || found === 'missing') return found;
      return { id: found, display: found.slice(0, MEMBER_KEY_LENGTH) };
    },
    snapshot: (id, date, meter, withUnion) => client.point(id, date, meter, withUnion),
    progress: (p) => p.lv + (p.rate ?? 0) / 100,
    formatProgress: (p) => (p.rate == null ? `Lv.${p.lv}` : `Lv.${p.lv} ${formatPct(p.rate, 2)}%`),
    levelLabel: (p) => `Lv.${p.lv}`,
  };
}
