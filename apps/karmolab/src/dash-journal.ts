/**
 * dash 그림일지 번들. 방을 열거나 홈 큰 칸을 채울 때만 `mydash/journal.ts` 가 부름
 * 따로 묶는 까닭은 `dash-calendar.ts` 와 같음
 */
import { homeTile, openRoom } from './widgets/mydash/journal-room';

(window as unknown as Record<string, unknown>).KarmoDashJournal = { openRoom, homeTile };

export {};
