/**
 * 북마크 방 화면과 모델의 경계 타입 (화면 bookmark-room.ts, 모델 bookmarks.ts)
 */
import type { DashPanelCtx, DashRepoWrite } from './kit';
import type { JudgeEvent, Verdict, Vote } from './bookmark-judge';
import type { CardPic } from './bookmark-view';
import type { DetailData, TagGroup } from './bookmark-detail';

/** 거르기에 쓰는 칸. 덱 (사람이 묶은 것), 태그 (topic), 형태. 영역과 왜 담았나는 덱에 합쳐 보임 */
export type TagAxis = 'deck' | 'topic' | 'form';
export const TAG_AXES: readonly TagAxis[] = ['form', 'topic', 'deck'];
export type Tagging = { intent: string[]; topic: string[]; deck: string[]; domain: string | null };
export type RoomItem = { id: string; src?: string; url?: string | null; addedAt?: string | null; recordedAt?: string | null; author?: string | null; subhead?: string | null; pending?: string | null; bot?: boolean;
  fact?: boolean; said?: boolean; ask?: boolean; old?: boolean; doc?: boolean; images?: string[]; /** 덱 안의 갈래 */ part?: string; /** 같은 날 들어온 것끼리의 차례 (덱 파일에 적힌 순서) */ order?: string };
export type RoomState = { intent: string[]; topic: string[]; deck: string[]; domain: string | null; priority: string | null; status: string; verdict: Verdict | null; vote: Vote | null; note: string; tagged: boolean; topicByUser: boolean };
export type SendResult = 'sent' | 'queued' | 'denied' | 'collided';
export type RoomModel = {
  ctx: DashPanelCtx<DashRepoWrite>;
  items: RoomItem[];
  stateOf(it: RoomItem): RoomState;
  isPending(it: RoomItem): boolean;
  title(it: RoomItem): string;
  haystack(it: RoomItem): string;
  /** 본문을 아직 못 읽음. 그동안 편집기를 안 띄움 */
  unread(it: RoomItem): boolean;
  pic(it: RoomItem): CardPic | null;
  who(it: RoomItem): string;
  detail(it: RoomItem): Pick<DetailData, 'image' | 'images' | 'video' | 'playable' | 'viewable' | 'blurb' | 'youtube' | 'link' | 'preview'>;
  tagGroups(it: RoomItem): TagGroup[];
  /** 지금 달린 태그 값 (사람이 바꾼 것 반영) */
  tagsOf(it: RoomItem, axis: TagAxis): string[];
  axisLabel(axis: TagAxis): string;
  tagLabel(axis: TagAxis, value: string): string;
  /** 새로 달 수 있는 태그 (아무것도 안 켜진 상태) */
  tagChoices(): TagGroup[];
  nowCap(): number;
  sendJudge(id: string, events: JudgeEvent[]): Promise<SendResult>;
  sendNote(id: string, note: string): Promise<SendResult>;
  sendTag(id: string, tag: Tagging): Promise<SendResult>;
  /** 여러 항목을 커밋 하나로 */
  sendMany(jobs: Array<{ id: string; events?: JudgeEvent[]; tag?: Tagging }>): Promise<SendResult>;
  sendWord(r: SendResult): string;
  openMedia(it: RoomItem, trigger: HTMLElement): void;
  retryPreview(id: string): Promise<void>;
  onChange: (() => void) | null;
  onPictures?: (() => void) | null;
  /** 항목이 새 자료로 바뀜 (`items` 는 같은 배열) */
  onItems?: (() => void) | null;
  /** 글을 쓰는 중이라 자료를 바꾸면 안 되나 */
  busy?: () => boolean;
};
