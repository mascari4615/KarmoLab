/**
 * 패널: 그림일지. 하루마다 유튜브 썸네일 한 장, 7년 치를 한 벽에
 *
 * 화면은 전부 따로 묶은 번들 `dash-journal.js` (진입 `src/dash-journal.ts`). 여기는 등록과 받아 오기뿐
 * 정본: memo `data/journal/` (만드는 쪽 `scripts/journal/`), 설명 memo `projects/dash/features/journal.md`
 */
import { dashRegistry } from './kit';
import type { homeTile, openRoom } from './journal-room';
import { effectOn, registerMotionEffects } from './motion';

export type JournalBundle = { openRoom: typeof openRoom; homeTile: typeof homeTile };

/* 배포가 글자 그대로의 주소만 골라 담음 (site-closure.mjs) */
const SCRIPT = '/apps/karmolab/js/dash-journal.js';
let loading: Promise<JournalBundle> | null = null;
const found = (): JournalBundle | undefined => (window as unknown as { KarmoDashJournal?: JournalBundle }).KarmoDashJournal;

/** 처음 한 번만 받음. 실패하면 다음 부름에서 다시 */
export function loadJournal(): Promise<JournalBundle> {
  const ready = found();
  if (ready) return Promise.resolve(ready);
  if (!loading) {
    loading = new Promise<JournalBundle>((ok, no) => {
      const s = document.createElement('script');
      s.src = SCRIPT + '?v=' + encodeURIComponent(__KARMOLAB_BUILD__);
      s.onload = (): void => { const got = found(); if (got) ok(got); else no(new Error('그림일지 번들이 비어 있음')); };
      s.onerror = (): void => no(new Error('그림일지 번들을 못 받음'));
      document.head.appendChild(s);
    }).catch((e: unknown) => { loading = null; throw e; });
  }
  return loading;
}

registerMotionEffects([
  { id: 'journal-open', label: '그림 커지며 열기', about: '누른 그림이 커지며 열리고, 돌아가면 제자리로 작아짐', group: '그림일지', min: 'full' },
  { id: 'journal-play', label: '차례로 볼 때 겹쳐 넘기기', about: '차례로 볼 때 다음 그림이 서서히 나타남', group: '그림일지', min: 'reduced' },
]);

dashRegistry().register({
  id: 'journal',
  title: '그림일지',
  access: 'write',
  paths: ['data/journal/'],
  render: async (ctx) => {
    const bundle = await loadJournal();
    if (ctx.isCurrent()) await bundle.openRoom(ctx, { effectOn });
  },
});
