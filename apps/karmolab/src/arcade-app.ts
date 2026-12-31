/**
 * arcade.mascari4615.com 의 판 묶음 (memo change.karmotoys)
 *
 * KarmoToys 셸 (`toolbox.js`) 을 안 실음. 첫 화면 (`arcade-lobby.ts`) 에서 게임을 고르거나 링크로 들어왔을 때만 받음
 * 게임 화면들이 부르는 `Toolbox` 는 여기 몇 줄이 전부. 기록의 열쇠와 꼴은 KarmoToys 와 같음 (`toolbox_user_data`)
 */
import { t } from './lib/i18n';
import { openArcade } from './widgets/arcade/arcade';
import type { ArcadeBoard, ArcadeHost } from './widgets/arcade/host';

const USER_DATA_KEY = 'toolbox_user_data';
interface UserData {
  progress?: Record<string, number>;
  achievements?: string[];
}

function userData(): UserData {
  try {
    return (JSON.parse(localStorage.getItem(USER_DATA_KEY) || '{}') as UserData) || {};
  } catch {
    return {};
  }
}
function save(data: UserData): void {
  try {
    localStorage.setItem(USER_DATA_KEY, JSON.stringify(data));
  } catch {
    /* 못 적어도 판은 돈다 */
  }
}

/** 게임 화면이 걸어 둔 뒷정리. 첫 화면으로 돌아올 때 한 번에 */
const leftovers: Array<() => void> = [];
function tidy(): void {
  for (const fn of leftovers.splice(0)) fn();
}

function install(note: (text: string) => void): void {
  (window as unknown as { Toolbox: unknown }).Toolbox = {
    onDispose: (fn: () => void): void => { leftovers.push(fn); },
    async copyText(text: string, opts: { message?: string } = {}): Promise<void> {
      try {
        await navigator.clipboard.writeText(text);
        note(opts.message || t('arcade.copy.done'));
      } catch {
        prompt(t('arcade.btn.copy'), text);
      }
    },
    getProgress: (key: string): number => userData().progress?.[key] || 0,
    setProgress(key: string, value: number): number {
      const data = userData();
      data.progress = { ...data.progress, [key]: value };
      save(data);
      return value;
    },
    completeAchievement(id: string, meta: { title?: string } = {}): boolean {
      const data = userData();
      const had = data.achievements ?? [];
      if (had.includes(id)) return false;
      save({ ...data, achievements: [...had, id] });
      if (meta.title) note(meta.title);
      return true;
    }
  };
}

export type MountBoard = (container: HTMLElement, host: ArcadeHost, note: (text: string) => void) => Promise<ArcadeBoard>;

const mount: MountBoard = (container, host, note) => {
  install(note);
  return openArcade(container, {
    ...host,
    show(screen) {
      if (screen === 'lobby') tidy();
      host.show(screen);
    }
  });
};
(window as unknown as { __ARCADE_BOARD?: MountBoard }).__ARCADE_BOARD = mount;
